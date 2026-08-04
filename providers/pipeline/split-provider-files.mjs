#!/usr/bin/env node
/**
 * split-provider-files.mjs — partition every provider into EXACTLY ONE of the
 * THREE runtime files (owner directive 2026-07-24 — the third file is a
 * deliberate exception to the old two-file rule):
 *
 *   providers.urls.json        — has a valid/working bio URL. The app imports
 *                                THIS file only, so this is the sole displayable set.
 *   providers.error-urls.json  — has a bio URL that ERRORED (bot-block, timeout,
 *                                TLS, thin render, 5xx…). Carries `bio_error` with
 *                                what went wrong. NEVER displayed; the recovery queue.
 *   providers.no-url.json      — no bio URL, or the URL is confirmed dead/wrong
 *                                (404 / DNS / 410). NEVER displayed.
 *
 * Routing (uses `bio_status` from apply-bio-status.mjs + the fetch-status reason):
 *   - endo-confirmed + valid display link (NOT bio_link_dead) → urls   (stays visible)
 *   - endo-confirmed + bio_link_dead (no working link)        → no-url  (HIDDEN on purpose;
 *                                                                bio_url stripped so a Sonnet
 *                                                                re-discovery can add a fresh one)
 *   - bio_status 'ok'                                         → urls
 *   - bio_status 'dead' (404/DNS/410) or no bio_url           → no-url  (bio_url stripped)
 *   - bio_status site-error (bot_blocked/tls_error/timeout/    → error-urls (+ bio_error)
 *       thin/blocked_host/error)
 *   - has a bio_url but never classified (uncached)           → urls    (unverified, kept)
 *
 * Idempotent: run it after apply-bio-status.mjs. Preserves the one-provider-one-file
 * invariant that data-integrity.mjs enforces across all three.
 *
 * USAGE  node providers/pipeline/split-provider-files.mjs [--dry-run]
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const F = {
  urls: resolve(ROOT, 'providers/runtime/providers.urls.json'),
  error: resolve(ROOT, 'providers/runtime/providers.error-urls.json'),
  nourl: resolve(ROOT, 'providers/runtime/providers.no-url.json'),
};
const STATUS_PATH = resolve(ROOT, 'providers/temp/bio/bio-fetch-status.json');
const DRY = process.argv.includes('--dry-run');
const rd = (p, fb) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : fb);
const wr = (p, providers) => writeFileSync(p, JSON.stringify({ generatedAt: '2026-07-24', providers }, null, 2) + '\n');

const isEndo = (p) => !!(p.verified || p.endometriosis_focus || p.performs_endometriosis_excision || p.endometriosis_center_of_excellence);
const SITE_ERROR = new Set(['bot_blocked', 'tls_error', 'timeout', 'thin', 'blocked_host', 'error']);

function main() {
  const all = [
    ...(rd(F.urls, { providers: [] }).providers),
    ...(rd(F.error, { providers: [] }).providers),
    ...(rd(F.nourl, { providers: [] }).providers),
  ];
  const status = rd(STATUS_PATH, { results: [] });
  const reasonByNpi = new Map((status.results || []).map((r) => [String(r.npi), r]));

  const out = { urls: [], error: [], nourl: [] };
  for (const p of all) {
    const npi = String(p.npi);
    const bs = p.bio_status;

    // A confirmed provider with no working link at all is hidden deliberately.
    if (isEndo(p) && p.bio_link_dead) {
      delete p.bio_url; p.bio_url_not_found = true; delete p.bio_error;
      out.nourl.push(p); continue;
    }
    if (!p.bio_url) { delete p.bio_error; p.bio_url_not_found = true; out.nourl.push(p); continue; }

    // Everyone else (confirmed or not) routes by the URL's fetch outcome: a
    // confirmed provider whose only link is bot-blocked/errored goes to error-urls
    // (hidden) just like any other — the app must never surface an unreachable link.
    if (bs === 'dead') {                         // 404/DNS/410 — the URL is wrong/gone
      delete p.bio_url; p.bio_url_not_found = true; delete p.bio_error; out.nourl.push(p);
    } else if (SITE_ERROR.has(bs)) {             // errored but potentially recoverable (VPN/manual)
      const r = reasonByNpi.get(npi);
      p.bio_error = (p.bio_error && p.bio_error.status === bs) ? p.bio_error
        : { status: bs, reason: (r && r.reason) || bs, http: (r && r.status) || null, at: '2026-07-24' };
      delete p.bio_url_not_found;
      out.error.push(p);
    } else {                                     // 'ok' or uncached-with-url → valid URL provider
      delete p.bio_error; delete p.bio_url_not_found; out.urls.push(p);
    }
  }

  // Sanity: disjoint + complete.
  const seen = new Set(); let dupe = 0;
  for (const k of ['urls', 'error', 'nourl']) for (const p of out[k]) { if (seen.has(String(p.npi))) dupe++; seen.add(String(p.npi)); }

  console.log(`[split] urls ${out.urls.length} · error-urls ${out.error.length} · no-url ${out.nourl.length} · total ${seen.size} (dupes ${dupe})${DRY ? ' [DRY RUN]' : ''}`);
  const errBy = {}; out.error.forEach((p) => { const s = p.bio_error?.status || '?'; errBy[s] = (errBy[s] || 0) + 1; });
  console.log('  error-urls by status:', JSON.stringify(errBy));
  const confirmedHidden = out.nourl.filter(isEndo).length;
  if (confirmedHidden) console.log(`  ${confirmedHidden} endo-confirmed provider(s) hidden (no working link) — awaiting a valid URL.`);

  if (DRY) { console.log('[split] DRY RUN — no files written.'); return; }
  wr(F.urls, out.urls);
  wr(F.error, out.error);
  wr(F.nourl, out.nourl);
  console.log('[split] wrote all three files. Run `node tests/data-integrity.mjs`.');
}
main();
