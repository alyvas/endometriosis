#!/usr/bin/env node
/**
 * build-final.mjs — carve the app-DISPLAYABLE providers into a FOURTH runtime file,
 * providers.final.json, with NO overlap against the other three (owner directive
 * 2026-07-24).
 *
 * THE MODEL is now FOUR files; every provider still lives in EXACTLY ONE of them:
 *   providers.final.json       — the app imports THIS file only. The final, curated,
 *                                displayable set. A provider is included iff ALL hold:
 *                                  (1) they have a WORKING bio URL (they were in urls.json —
 *                                      no bio_error, not dead), AND
 *                                  (2) they are MIGS-fellowship-trained OR actively treat
 *                                      endometriosis (verified / *_endometriosis_* flag).
 *   providers.urls.json        — has a working bio URL but is NOT displayable
 *                                (no endo confirmation, no MIGS): the pool to re-extract
 *                                from as new signal is found.
 *   providers.error-urls.json  — bio URL that errored (carries bio_error); never displayed.
 *   providers.no-url.json      — no bio URL, or the URL is confirmed dead; never displayed.
 *
 * A BROKEN LINK IS NEVER DISPLAYED (owner directive 2026-07-24): only providers promoted
 * out of urls.json land in final.json. A provider with no working link — including the rare
 * endo-confirmed one whose bio URL errored or died — stays UNSHOWN in error-urls/no-url
 * rather than being surfaced with a dead "View bio" link. So `treatsEndometriosis` alone is
 * not enough; a working URL is a hard precondition for display.
 *
 * IDEMPOTENT: reads the union of all four files (so re-running recomputes the partition
 * from scratch) and rewrites all four. Run it as the LAST partition step, after
 * split-provider-files.mjs, before data-integrity.mjs.
 *
 * USAGE  node providers/pipeline/build-final.mjs [--dry-run]
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const F = {
  final: resolve(ROOT, 'providers/runtime/providers.final.json'),
  urls: resolve(ROOT, 'providers/runtime/providers.urls.json'),
  error: resolve(ROOT, 'providers/runtime/providers.error-urls.json'),
  nourl: resolve(ROOT, 'providers/runtime/providers.no-url.json'),
};
const DRY = process.argv.includes('--dry-run');
const rd = (p) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')).providers || [] : []);
const wr = (p, providers) => writeFileSync(p, JSON.stringify({ generatedAt: '2026-07-24', providers }, null, 2) + '\n');

const treatsEndo = (p) => !!(p.verified || p.endometriosis_focus
  || p.performs_endometriosis_excision || p.endometriosis_center_of_excellence);
const isMigs = (p) => (p.fellowships || []).some((f) => /^(MIGS|FMIGS)$/i.test(f));
// A working bio URL = one that is NOT parked in the error queue (no bio_error) and
// not flagged dead/missing. In practice: the record came from urls.json.
const hasWorkingUrl = (p) => !!p.bio_url && !p.bio_error && !p.bio_url_not_found && !p.bio_link_dead;
// Displayable ⇔ working link AND (MIGS OR treats endo). A broken link is never shown,
// so a working URL is a hard precondition even for endo-confirmed providers.
const isDisplayable = (p) => hasWorkingUrl(p) && (isMigs(p) || treatsEndo(p));

function main() {
  // Union of everything, then re-partition. Provenance is only used for reporting.
  const src = { final: rd(F.final), urls: rd(F.urls), error: rd(F.error), nourl: rd(F.nourl) };
  const all = [];
  for (const [file, arr] of Object.entries(src)) for (const p of arr) all.push({ p, file });

  // De-dup by NPI (a clean run has none; be defensive if a prior overlap slipped in).
  const byNpi = new Map();
  for (const { p, file } of all) {
    const npi = String(p.npi);
    if (!byNpi.has(npi)) byNpi.set(npi, { p, file });
  }

  const out = { final: [], urls: [], error: [], nourl: [] };
  for (const { p, file } of byNpi.values()) {
    if (isDisplayable(p)) { out.final.push(p); continue; }
    // Not displayable → return to whichever non-final file it belongs in. Prefer its
    // current file; a record that was somehow only in `final` routes by its own fields.
    if (file !== 'final') { out[file].push(p); continue; }
    if (p.bio_error) out.error.push(p);
    else if (!p.bio_url) out.nourl.push(p);
    else out.urls.push(p);
  }

  // Sanity: disjoint + complete.
  const seen = new Set(); let dupe = 0;
  for (const k of Object.keys(out)) for (const p of out[k]) { if (seen.has(String(p.npi))) dupe++; seen.add(String(p.npi)); }

  const endo = out.final.filter(treatsEndo).length;
  const migsOnly = out.final.filter((p) => !treatsEndo(p) && isMigs(p)).length;
  const states = new Set(out.final.flatMap((p) => (p.states && p.states.length ? p.states : [p.state]).filter(Boolean)));
  console.log(`[build-final] final ${out.final.length} (endo ${endo} + MIGS-only ${migsOnly}) across ${states.size} states`);
  console.log(`[build-final] urls ${out.urls.length} · error-urls ${out.error.length} · no-url ${out.nourl.length} · total ${seen.size} (dupes ${dupe})${DRY ? ' [DRY RUN]' : ''}`);

  if (DRY) { console.log('[build-final] DRY RUN — no files written.'); return; }
  wr(F.final, out.final);
  wr(F.urls, out.urls);
  wr(F.error, out.error);
  wr(F.nourl, out.nourl);
  console.log('[build-final] wrote all four files. Run `node tests/data-integrity.mjs`.');
}
main();
