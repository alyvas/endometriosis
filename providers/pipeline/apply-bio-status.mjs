#!/usr/bin/env node
/**
 * apply-bio-status.mjs — stamp a per-record `bio_status` onto providers.urls.json
 * (tooling/transparency; owner directive 2026-07-24), and flag the handful of
 * endo-confirmed providers whose public bio link is verified dead so the app can
 * hide the "View bio" button rather than surface a 404.
 *
 * `bio_status` (derived from bio-fetch-status.json + whether bio-text/<npi>.txt exists):
 *   ok · bot_blocked · tls_error · timeout · thin · dead · blocked_host · uncached
 * It does NOT change which providers the finder shows — that stays gated on
 * endometriosis confirmation. It's a diagnostic field for the pipeline + reports.
 *
 * `bio_link_dead: true` is set for NPIs listed in bio/confirmed-dead-links.json
 * (produced by the confirmed-link liveness check) — the app reads it to suppress a
 * known-404 "View bio" link while keeping the provider searchable.
 *
 * USAGE  node providers/pipeline/apply-bio-status.mjs
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
// Stamp across every file that can hold a bio_url (urls + error-urls); no-url has
// none. split-provider-files.mjs then re-partitions on the fresh bio_status.
const FILES = ['providers.urls.json', 'providers.error-urls.json'].map((f) => resolve(ROOT, 'providers/runtime', f));
const STATUS_PATH = resolve(ROOT, 'providers/temp/bio/bio-fetch-status.json');
const DEADLINKS_PATH = resolve(ROOT, 'providers/temp/bio/confirmed-dead-links.json');
const TEXT_DIR = resolve(ROOT, 'providers/temp/bio/bio-text');
const rd = (p, fb) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : fb);

function statusFromReason(reason, httpStatus) {
  const w = `${reason || ''} ${httpStatus || ''}`;
  if (/http 403|access denied|forbidden|reference #/i.test(w)) return 'bot_blocked';
  if (/ERR_CERT|certificate|ssl|http 526/i.test(w)) return 'tls_error';
  if (/timeout|ERR_CONNECTION|ERR_TIMED_OUT|ECONN|refused|reset/i.test(w)) return 'timeout';
  if (/thin\/empty/i.test(w)) return 'thin';
  if (/http 404|http 410|ENOTFOUND|ERR_NAME_NOT_RESOLVED|dns|soft-404|not found/i.test(w)) return 'dead';
  if (/blocked host/i.test(w)) return 'blocked_host';
  if (/non-physician/i.test(w)) return 'non_physician';
  return 'error';
}

function main() {
  const status = rd(STATUS_PATH, { results: [] });
  const reasonByNpi = new Map((status.results || []).map((r) => [String(r.npi), r]));
  const deadLinks = new Set((rd(DEADLINKS_PATH, [])).map((d) => String(d.npi)));

  const tally = {};
  let linkDead = 0, total = 0;
  for (const file of FILES) {
    const doc = rd(file, null);
    if (!doc) continue;
    for (const p of doc.providers) {
      const npi = String(p.npi);
      let bs;
      if (existsSync(resolve(TEXT_DIR, `${npi}.txt`))) bs = 'ok';
      else if (reasonByNpi.has(npi)) bs = statusFromReason(reasonByNpi.get(npi).reason, reasonByNpi.get(npi).status);
      // Preserve a prior classification when the current status file has no fresh
      // entry (e.g. after a --urls-only run that only re-attempted a subset) — do
      // NOT downgrade a known bot_blocked/timeout/… to 'uncached' and lose it.
      else if (p.bio_status && p.bio_status !== 'uncached') bs = p.bio_status;
      else bs = 'uncached';
      p.bio_status = bs;
      tally[bs] = (tally[bs] || 0) + 1;
      total++;
      // Hide a known-dead public bio link (app reads this); clear it when live.
      if (deadLinks.has(npi)) { p.bio_link_dead = true; linkDead++; }
      else if (p.bio_link_dead) delete p.bio_link_dead;
    }
    writeFileSync(file, JSON.stringify(doc, null, 2) + '\n');
  }
  console.log('[bio-status] stamped bio_status on', total, 'records:', JSON.stringify(tally));
  console.log('[bio-status] bio_link_dead set on', linkDead, 'confirmed provider(s) with a verified-dead public link.');
}
main();
