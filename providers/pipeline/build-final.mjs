#!/usr/bin/env node
/**
 * build-final.mjs — carve the app-DISPLAYABLE providers into a FOURTH runtime file,
 * providers.final.json, with NO overlap against the other three (owner directive
 * 2026-07-24).
 *
 * THE MODEL is now SIX files; every provider still lives in EXACTLY ONE of them:
 *   providers.final.json       — the app imports THIS file only. The final, curated,
 *                                displayable set. A provider is included iff ALL hold:
 *                                  (1) they have a WORKING bio URL (they were in urls.json —
 *                                      no bio_error, not dead), AND
 *                                  (2) they are MIGS-fellowship-trained, OR actively treat
 *                                      endometriosis (verified / *_endometriosis_* flag), OR
 *                                      a HUMAN reviewer ruled them displayable
 *                                      (review_status:'kept' — see below), AND
 *                                  (3) they are NOT awaiting adjudication
 *                                      (review_status:'pending' — see apply-audit-split.mjs).
 *   providers.to-review.json   — display eligibility DISPUTED by two independent bio reads;
 *                                held out of the app until a human rules. Never displayed.
 *   providers.urls.json        — has a working bio URL but is NOT displayable
 *                                (no endo confirmation, no MIGS): the pool to re-extract
 *                                from as new signal is found.
 *   providers.error-urls.json  — bio URL that errored (carries bio_error); never displayed.
 *   providers.no-url.json      — no bio URL, or the URL is confirmed dead; never displayed.
 *   providers.currently-fellows.json — in a fellowship they have NOT yet completed. Never
 *                                displayed: the badge would claim training that isn't finished.
 *                                Kept as its own file rather than dropped because these are
 *                                FUTURE specialists — re-check them after graduation.
 *
 * HUMAN RULING AS AN ADMISSION TICKET (owner directive 2026-07-31). Until this round the only
 * ways into final.json were a MIGS fellowship or a bio-confirmed endo flag. The 2026-07-31
 * review kept 78 providers of whom 72 have NEITHER — urogynecologists whose pages evidence
 * minimally invasive surgery but never mention endometriosis. Under the old rule the
 * reviewer's "yes" was a no-op: they stayed invisible, indistinguishable from a "no". So
 * `review_status:'kept'` by a human is now a third, independent reason to display. It does
 * NOT tick any endometriosis flag — those providers rank LAST (see relevanceScore in
 * surgeons.js), which is the honest presentation: shown because a human vouched for them,
 * not because their page proves endometriosis care.
 *
 * A BROKEN LINK IS NEVER DISPLAYED (owner directive 2026-07-24): only providers promoted
 * out of urls.json land in final.json. A provider with no working link — including the rare
 * endo-confirmed one whose bio URL errored or died — stays UNSHOWN in error-urls/no-url
 * rather than being surfaced with a dead "View bio" link. So `treatsEndometriosis` alone is
 * not enough; a working URL is a hard precondition for display.
 *
 * IDEMPOTENT: reads the union of all six files (so re-running recomputes the partition
 * from scratch) and rewrites all six. Run it as the LAST partition step, after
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
  review: resolve(ROOT, 'providers/runtime/providers.to-review.json'),
  urls: resolve(ROOT, 'providers/runtime/providers.urls.json'),
  error: resolve(ROOT, 'providers/runtime/providers.error-urls.json'),
  nourl: resolve(ROOT, 'providers/runtime/providers.no-url.json'),
  fellows: resolve(ROOT, 'providers/runtime/providers.currently-fellows.json'),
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
// review_status gates promotion:
//   'pending' — two independent bio reads disagree (apply-audit-split.mjs); awaiting a human.
//   'dropped' — a HUMAN ruled they should not be displayed. This must block promotion just as
//               hard as 'pending': a dropped provider usually still has MIGS/endo flags and a
//               working URL, so without this check build-final would cheerfully re-display
//               everyone the reviewer just rejected.
//   'kept'    — a human approved them; they promote normally.
const isHeldFromDisplay = (p) => p.review_status === 'pending' || p.review_status === 'dropped';
// A human ruled this provider displayable. Stands on its own — see the header note.
const isHumanKept = (p) => p.review_status === 'kept' && p.review_ruled_by === 'human';
// A fellow still IN training. Their own file; never displayed, never dropped.
const isCurrentFellow = (p) => p.current_fellow === true;
// Displayable ⇔ working link AND (MIGS OR treats endo OR human-kept) AND not held by a
// review ruling AND not still in fellowship. A broken link is never shown, so a working URL
// is a hard precondition even for endo-confirmed providers.
const isDisplayable = (p) => !isHeldFromDisplay(p) && !isCurrentFellow(p) && hasWorkingUrl(p)
  && (isMigs(p) || treatsEndo(p) || isHumanKept(p));

function main() {
  // Union of everything, then re-partition. Provenance is only used for reporting.
  const src = { final: rd(F.final), review: rd(F.review), urls: rd(F.urls), error: rd(F.error),
                nourl: rd(F.nourl), fellows: rd(F.fellows) };
  const all = [];
  for (const [file, arr] of Object.entries(src)) for (const p of arr) all.push({ p, file });

  // De-dup by NPI (a clean run has none; be defensive if a prior overlap slipped in).
  const byNpi = new Map();
  for (const { p, file } of all) {
    const npi = String(p.npi);
    if (!byNpi.has(npi)) byNpi.set(npi, { p, file });
  }

  const out = { final: [], review: [], urls: [], error: [], nourl: [], fellows: [] };
  const ROUTED = new Set(['final', 'review', 'fellows']);  // files a record can be routed OUT of
  for (const { p, file } of byNpi.values()) {
    // Still in fellowship — checked FIRST, because these records are also review_status
    // 'dropped' and would otherwise be swallowed by the to-review branch below. Their file
    // exists precisely so "not yet qualified" stays distinguishable from "rejected".
    if (isCurrentFellow(p)) { out.fellows.push(p); continue; }
    // Awaiting a human ruling, or rejected by one: hold in to-review regardless of every
    // other signal. Rejected records stay here as a permanent record of the decision —
    // parking them in urls.json would trip the "nobody displayable is stranded" check.
    if (isHeldFromDisplay(p)) { out.review.push(p); continue; }
    if (isDisplayable(p)) { out.final.push(p); continue; }
    // Not displayable → return to whichever pool file it belongs in. Prefer its current
    // file; a record that was only in a routed file re-routes by its own fields.
    if (!ROUTED.has(file)) { out[file].push(p); continue; }
    if (p.bio_error) out.error.push(p);
    else if (!p.bio_url) out.nourl.push(p);
    else out.urls.push(p);
  }

  // Sanity: disjoint + complete.
  const seen = new Set(); let dupe = 0;
  for (const k of Object.keys(out)) for (const p of out[k]) { if (seen.has(String(p.npi))) dupe++; seen.add(String(p.npi)); }

  const endo = out.final.filter(treatsEndo).length;
  const migsOnly = out.final.filter((p) => !treatsEndo(p) && isMigs(p)).length;
  const keptOnly = out.final.filter((p) => !treatsEndo(p) && !isMigs(p)).length;
  const states = new Set(out.final.flatMap((p) => (p.states && p.states.length ? p.states : [p.state]).filter(Boolean)));
  console.log(`[build-final] final ${out.final.length} (endo ${endo} + MIGS-only ${migsOnly} + human-kept-only ${keptOnly}) across ${states.size} states`);
  console.log(`[build-final] to-review ${out.review.length} (pending/dropped — never displayed) · currently-fellows ${out.fellows.length} (in training — never displayed)`);
  console.log(`[build-final] urls ${out.urls.length} · error-urls ${out.error.length} · no-url ${out.nourl.length} · total ${seen.size} (dupes ${dupe})${DRY ? ' [DRY RUN]' : ''}`);

  if (DRY) { console.log('[build-final] DRY RUN — no files written.'); return; }
  wr(F.final, out.final);
  wr(F.review, out.review);
  wr(F.urls, out.urls);
  wr(F.error, out.error);
  wr(F.nourl, out.nourl);
  wr(F.fellows, out.fellows);
  console.log('[build-final] wrote all six files. Run `node tests/data-integrity.mjs`.');
}
main();
