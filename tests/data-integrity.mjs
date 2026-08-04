#!/usr/bin/env node
/**
 * data-integrity.mjs — assert the provider data is clean and nobody is lost.
 *
 * THE MODEL: every provider lives in EXACTLY ONE of SIX files (final.json is the
 * 2026-07-24 owner directive — the displayable partition; to-review.json the 2026-07-27
 * adjudication queue; currently-fellows.json the 2026-07-31 in-training holding file;
 * the other three are pools):
 *   providers/runtime/providers.final.json      — the DISPLAYABLE set (the app reads THIS only):
 *                                                  working bio URL AND (MIGS-trained OR treats endo
 *                                                  OR human-kept) AND not awaiting adjudication
 *   providers/runtime/providers.to-review.json  — display eligibility DISPUTED between two
 *                                                  independent bio reads; never displayed
 *   providers/runtime/providers.urls.json       — working bio URL but NOT displayable; the re-extract pool
 *   providers/runtime/providers.error-urls.json — bio URL that errored (bio_error); never displayed
 *   providers/runtime/providers.no-url.json     — no URL, or URL confirmed dead; never displayed
 *   providers/runtime/providers.currently-fellows.json — fellowship NOT yet completed; never
 *                                                  displayed, re-check after graduation
 *
 * Checks:
 *   - all six files parse; final.json is non-empty;
 *   - every NPI is a valid 10-digit string, unique within its file;
 *   - NO NPI appears in more than one file (a provider is in exactly one list);
 *   - final.json: every record has a working http(s) bio_url (no bio_error / bio_link_dead) AND is
 *     MIGS-trained, endo-confirmed, or human-kept; a broken link is never displayed;
 *   - urls.json: every record has a bio_url, and NONE is displayable (no MIGS, no endo — those are
 *     promoted to final.json);
 *   - error-urls.json: every record has a bio_url AND a bio_error;
 *   - no-url.json: no record has a bio_url;
 *   - no endo-confirmed / MIGS-with-working-link provider is stranded in urls.json (they belong in final);
 *   - to-review.json: every record carries review_status + review_conflict, and none is 'pending' in final.json;
 *   - currently-fellows.json: every record is current_fellow, and no current fellow is displayed;
 *   - (coverage) every OB/GYN MD/DO in the NPPES cache appears in one of the six files;
 *   - (MIGS backbone) no seeded MIGS fellow fell out of all six files.
 *
 * USAGE  node tests/data-integrity.mjs   (exit 1 on any failure)
 */
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeNppes, ENDO_TAXONOMY_CODES, isMdOrDo } from '../providers/pipeline/fetch-providers.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const rd = (p) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null);

const finalFile = rd(resolve(ROOT, 'providers/runtime/providers.final.json'));
const reviewFile = rd(resolve(ROOT, 'providers/runtime/providers.to-review.json'));
const urlsFile = rd(resolve(ROOT, 'providers/runtime/providers.urls.json'));
const errorFile = rd(resolve(ROOT, 'providers/runtime/providers.error-urls.json'));
const noUrlFile = rd(resolve(ROOT, 'providers/runtime/providers.no-url.json'));
const fellowsFile = rd(resolve(ROOT, 'providers/runtime/providers.currently-fellows.json'));
const display = finalFile?.providers || [];
const review = reviewFile?.providers || [];
const withUrl = urlsFile?.providers || [];
const errUrl = errorFile?.providers || [];
const noUrl = noUrlFile?.providers || [];
const fellows = fellowsFile?.providers || [];

const isNpi = (v) => typeof v === 'string' && /^\d{10}$/.test(v);
const isHttps = (v) => typeof v === 'string' && /^https:\/\//.test(v);
const isHttp = (v) => typeof v === 'string' && /^https?:\/\//.test(v);
const isEndo = (p) => !!(p.verified || p.endometriosis_focus || p.performs_endometriosis_excision
  || p.endometriosis_center_of_excellence);
const isMigs = (p) => (p.fellowships || []).some((f) => /^(MIGS|FMIGS)$/i.test(f));
const workingUrl = (p) => !!p.bio_url && !p.bio_error && !p.bio_link_dead && !p.bio_url_not_found;
// A human ruled the provider displayable — a third admission reason alongside MIGS and endo
// (owner directive 2026-07-31). See build-final.mjs.
const isHumanKept = (p) => p.review_status === 'kept' && p.review_ruled_by === 'human';

let pass = 0; const fails = [];
const check = (cond, msg) => { if (cond) pass++; else { fails.push(msg); console.log('  ✗', msg); } };
const dupes = (arr) => { const seen = new Set(), d = new Set(); for (const x of arr) { if (seen.has(x)) d.add(x); seen.add(x); } return [...d]; };

// ---- all six files present and sane ----
// THE THREE POOL FILES ARE GITIGNORED (see .gitignore): urls / error-urls / no-url are
// local-only working data, regenerable by the pipeline. So a fresh clone — or a CI checkout,
// which is the same thing — legitimately holds only the three COMMITTED files and asserting the
// pools exist there is a guaranteed failure with nothing wrong. Require them only when this is a
// full working copy, and say plainly when it is not: a partial run must never be mistaken for a
// full verification just because it ends in "0 failed".
const POOLS_PRESENT = urlsFile !== null && errorFile !== null && noUrlFile !== null;
check(finalFile !== null, 'providers.final.json exists');
check(reviewFile !== null, 'providers.to-review.json exists');
check(fellowsFile !== null, 'providers.currently-fellows.json exists');
if (POOLS_PRESENT) {
  check(urlsFile !== null, 'providers.urls.json exists');
  check(errorFile !== null, 'providers.error-urls.json exists');
  check(noUrlFile !== null, 'providers.no-url.json exists');
}
check(display.length > 0, 'providers.final.json is non-empty');

// ---- NPI validity + per-file uniqueness ----
check([...display, ...review, ...withUrl, ...errUrl, ...noUrl, ...fellows].every((p) => isNpi(String(p.npi))), 'every NPI is a valid 10-digit string');
for (const [name, arr] of [['final', display], ['to-review', review], ['urls', withUrl], ['error-urls', errUrl], ['no-url', noUrl], ['currently-fellows', fellows]]) {
  const d = dupes(arr.map((p) => String(p.npi)));
  check(d.length === 0, `${name}: NPIs unique (dupes: ${d.slice(0, 5).join(',') || 'none'})`);
}

// ---- the core invariant: exactly one file per provider ----
const finalNpis = new Set(display.map((p) => String(p.npi)));
const reviewNpis = new Set(review.map((p) => String(p.npi)));
const urlNpis = new Set(withUrl.map((p) => String(p.npi)));
const errNpis = new Set(errUrl.map((p) => String(p.npi)));
const noUrlNpis = new Set(noUrl.map((p) => String(p.npi)));
const fellowNpis = new Set(fellows.map((p) => String(p.npi)));
const sets = [['final', finalNpis], ['to-review', reviewNpis], ['urls', urlNpis], ['error-urls', errNpis],
              ['no-url', noUrlNpis], ['currently-fellows', fellowNpis]];
const overlap = [];
for (let i = 0; i < sets.length; i++) for (let j = i + 1; j < sets.length; j++) {
  for (const n of sets[i][1]) if (sets[j][1].has(n)) overlap.push(`${n} (${sets[i][0]}+${sets[j][0]})`);
}
check(overlap.length === 0, `no NPI appears in more than one file (overlap: ${[...new Set(overlap)].slice(0, 5).join(', ') || 'none'})`);

// ---- each file matches its own definition ----
// final.json — the displayable set: working http(s) link AND (MIGS or endo). No broken links.
const finalNoWork = display.filter((p) => !workingUrl(p) || !isHttp(p.bio_url));
check(finalNoWork.length === 0, `final: every provider has a working http(s) bio_url (bad: ${finalNoWork.length})`);
// Three independent admission reasons: MIGS training, a bio-confirmed endo flag, or a human
// ruling. The third exists because 72 of the 78 providers kept in the 2026-07-31 review have
// neither of the first two — without it the reviewer's "yes" would silently do nothing.
const finalNotEligible = display.filter((p) => !isMigs(p) && !isEndo(p) && !isHumanKept(p));
check(finalNotEligible.length === 0, `final: every provider is MIGS-trained, endo-confirmed, or human-kept (bad: ${finalNotEligible.length})`);
const httpOnly = display.filter((p) => !isHttps(p.bio_url));
if (httpOnly.length) console.log(`  (note: ${httpOnly.length} displayed provider(s) are http-only — verified working, but not https: ${httpOnly.map((p) => p.npi).join(', ')})`);

check(withUrl.filter((p) => !p.bio_url).length === 0, `urls: every provider has a bio_url (missing: ${withUrl.filter((p) => !p.bio_url).length})`);
check(errUrl.filter((p) => !p.bio_url).length === 0, `error-urls: every provider has a bio_url (missing: ${errUrl.filter((p) => !p.bio_url).length})`);
check(errUrl.filter((p) => !p.bio_error).length === 0, `error-urls: every provider has a bio_error (missing: ${errUrl.filter((p) => !p.bio_error).length})`);
check(noUrl.filter((p) => p.bio_url).length === 0, `no-url: no provider has a bio_url (stray: ${noUrl.filter((p) => p.bio_url).length})`);

// ---- the partition rule: nobody DISPLAYABLE is stranded in urls.json ----
// A provider with a working link who is MIGS-trained or endo-confirmed must have been
// promoted to final.json; finding one in urls.json means build-final.mjs wasn't re-run.
// A human-kept record stranded here means the same thing: build-final.mjs wasn't re-run.
// (Human-DROPPED records legitimately live here — they carry no MIGS/endo signal.)
const strandedInUrls = withUrl.filter((p) => isMigs(p) || isEndo(p) || isHumanKept(p));
check(strandedInUrls.length === 0, `no MIGS/endo/human-kept provider is stranded in urls.json — belongs in final (stranded: ${strandedInUrls.length})`);

// ---- to-review.json: the adjudication queue ----
// Its records ARE MIGS/endo with working links — that is precisely why they cannot be
// parked in urls.json. What holds them out of the app is review_status:'pending', so
// that stamp must be present on every record, and absent from every displayed one.
// 'pending' = still disputed; 'dropped' = a human ruled against display and the record stays
// here permanently as the record of that decision. 'kept' must never be found here.
const reviewUnstamped = review.filter((p) => p.review_status !== 'pending' && p.review_status !== 'dropped');
check(reviewUnstamped.length === 0, `to-review: every record is review_status 'pending' or 'dropped' (bad: ${reviewUnstamped.length})`);
const reviewKept = review.filter((p) => p.review_status === 'kept');
check(reviewKept.length === 0, `to-review: no 'kept' record is stranded here — it belongs in final (stranded: ${reviewKept.length})`);
// EVERY held record must document why it is held — but the two provenances document it
// differently, and demanding the machine's fields of a human ruling is wrong. The two-read
// gate records the disagreement it found (review_conflict + both sides' review_evidence). A
// human ruling records itself: the reviewer's verdict IS the reason, and there is no
// machine conflict to cite — some human-dropped records never went through the gate at all
// (they were ruled straight out of urls.json, where nothing had ever disputed them).
const humanRuled = (p) => p.review_ruled_by === 'human';
const reviewNoReason = review.filter((p) => !humanRuled(p) && (!p.review_conflict || !p.review_evidence));
check(reviewNoReason.length === 0, `to-review: every machine-held record carries review_conflict + review_evidence (missing: ${reviewNoReason.length})`);
const ruledNoProvenance = review.filter((p) => humanRuled(p) && !p.review_ruled_at);
check(ruledNoProvenance.length === 0, `to-review: every human ruling carries review_ruled_at (missing: ${ruledNoProvenance.length})`);
const displayedBlocked = display.filter((p) => p.review_status === 'pending' || p.review_status === 'dropped');
check(displayedBlocked.length === 0, `final: no displayed provider is pending or human-dropped (bad: ${displayedBlocked.length})`);
if (review.length) {
  const byConflict = {};
  for (const p of review) byConflict[p.review_conflict] = (byConflict[p.review_conflict] || 0) + 1;
  console.log(`  (to-review ${review.length}: ${Object.entries(byConflict).map(([k, v]) => `${k}=${v}`).join(', ')})`);
}
// ---- currently-fellows.json: fellowship NOT yet completed ----
// These providers appear on a programme's CURRENT-fellow roster, so a fellowship badge would
// claim training that isn't finished. They are held rather than dropped: the point of the
// file is that they become displayable on graduation, so it must stay a live worklist and
// never leak into the app in the meantime.
const fellowsUnstamped = fellows.filter((p) => p.current_fellow !== true);
check(fellowsUnstamped.length === 0, `currently-fellows: every record is current_fellow:true (bad: ${fellowsUnstamped.length})`);
const displayedFellow = display.filter((p) => p.current_fellow === true);
check(displayedFellow.length === 0, `final: no current fellow is displayed (bad: ${displayedFellow.length})`);

// ---- half-applied location conflicts (WARNING, not yet a failing check) ----
// The card renders p.state, but searchSurgeons filters on p.states. When a location_conflict
// was resolved by updating only the FLAT city/state and leaving locations[]/states[] holding
// the stale registry address, the provider displays one state and is findable only in another
// — e.g. a Chapel Hill surgeon reachable solely from Michigan searches. resolve-location-
// conflicts.mjs cannot repair these: it acts on {resolved:false}, and these are already
// stamped resolved. Each needs a real current address, so this reports rather than fails.
const stateUnreachable = display.filter((p) => {
  const states = (p.states && p.states.length ? p.states : [p.state]).map((s) => (s || '').toUpperCase());
  return p.state && !states.includes(String(p.state).toUpperCase());
});
if (stateUnreachable.length) {
  console.log(`  ⚠ ${stateUnreachable.length} displayed provider(s) show a state they are NOT searchable in (half-applied location_conflict; needs a current address):`);
  for (const p of stateUnreachable) console.log(`      ${p.npi} ${p.name} — card "${p.state}", searchable ${(p.states || []).join('/')}`);
}

const endo = display.filter(isEndo);
check(endo.length > 0, 'at least one endo-confirmed provider is displayed');
// Endo-confirmed providers whose link is broken are legitimately hidden (unshown) in
// error-urls/no-url — a broken link is never displayed. They must not be lost (coverage
// below guarantees that), but they are not required to appear in final.json.
const hiddenEndo = [...errUrl, ...noUrl].filter(isEndo);

// ---- coverage: nobody from the NPPES universe is missing ----
const allNpis = new Set([...finalNpis, ...reviewNpis, ...urlNpis, ...errNpis, ...noUrlNpis, ...fellowNpis]);
const cacheDir = resolve(ROOT, 'providers/temp/nppes-cache');
// Needs the POOLS too: "nobody was lost" is a statement about all six files, so without them
// every provider held in a pool reads as missing. Meaningless rather than merely incomplete.
if (existsSync(cacheDir) && POOLS_PRESENT) {
  const universe = new Set();
  for (const f of readdirSync(cacheDir).filter((x) => x.endsWith('.json'))) {
    for (const rec of rd(resolve(cacheDir, f)) || []) {
      const n = normalizeNppes(rec);
      if (!n.zip || !n.state || !ENDO_TAXONOMY_CODES.has(n.taxonomyCode) || !isMdOrDo(n.credential)) continue;
      universe.add(String(n.id));
    }
  }
  const lost = [...universe].filter((n) => !allNpis.has(n));
  check(lost.length === 0, `coverage: every NPPES OB/GYN MD/DO is in one of the six files (missing: ${lost.length})`);
  console.log(`  (final ${display.length}, to-review ${review.length}, urls ${withUrl.length}, error-urls ${errUrl.length}, no-url ${noUrl.length}, currently-fellows ${fellows.length}, total ${allNpis.size}, NPPES universe ${universe.size}, endo-displayed ${endo.length}, endo-hidden ${hiddenEndo.length})`);
} else {
  console.log('  (nppes-cache not present — coverage check skipped)');
}

// ---- MIGS backbone: no seeded MIGS fellow silently fell out of all three files. ----
const seedPath = resolve(ROOT, 'providers/temp/migs/migs-seed.json');
// Same reason as coverage above: only answerable across all six files.
if (existsSync(seedPath) && POOLS_PRESENT) {
  const seed = rd(seedPath);
  const seedRecs = Array.isArray(seed) ? seed : (seed.providers || seed.matches || Object.values(seed));
  const EXCLUDED_TAX = new Set(['207VX0201X', '207VM0101X', '207VE0102X', '207VX0000X']);
  const taxOf = new Map();
  if (existsSync(cacheDir)) for (const f of readdirSync(cacheDir).filter((x) => x.endsWith('.json'))) {
    for (const rec of rd(resolve(cacheDir, f)) || []) {
      const t = (rec.taxonomies || []).find((x) => x.primary) || (rec.taxonomies || [])[0];
      if (rec.number && t) taxOf.set(String(rec.number), t.code);
    }
  }
  const lostMigs = [...new Set(seedRecs.filter((r) => r && r.npi).map((r) => String(r.npi)))]
    .filter((n) => !allNpis.has(n))
    .filter((n) => !EXCLUDED_TAX.has(taxOf.get(n) || ''));
  check(lostMigs.length === 0,
    `MIGS backbone: every seeded MIGS fellow is in one of the six files (missing: ${lostMigs.slice(0, 5).join(',') || 'none'})`);
  const migsTagged = [...display, ...review, ...withUrl, ...errUrl, ...noUrl, ...fellows].filter((p) => (p.fellowships || []).some((f) => /MIGS|FMIGS/i.test(f)));
  console.log(`  (MIGS-tagged providers: ${migsTagged.length}; seed NPIs: ${seedRecs.length})`);
}

// ---- Centers of Excellence (accredited facility registry + provider links) ----
const centersDoc = rd(resolve(ROOT, 'providers/runtime/centers.json'));
if (centersDoc) {
  const centers = centersDoc.centers || [];
  check(centers.length > 0, 'centers.json is non-empty');
  check(centers.every((c) => c.id && c.name && c.state && c.zip), 'every center has id/name/state/zip');
  const cids = new Set(centers.map((c) => c.id));
  check(cids.size === centers.length, 'center ids are unique');
  const badRef = [...display, ...review, ...withUrl, ...errUrl, ...noUrl, ...fellows].filter((p) => p.center_id && !cids.has(p.center_id));
  check(badRef.length === 0, `every provider.center_id references a real center (bad: ${badRef.length})`);
  const affiliatedAll = [...display, ...review, ...withUrl, ...errUrl, ...noUrl, ...fellows].filter((p) => p.center_id).length;
  console.log(`  (centers ${centers.length}, provider→center affiliations ${affiliatedAll}, displayed affiliated ${display.filter((p) => p.center_id).length})`);
}

const scope = POOLS_PRESENT
  ? 'full working copy — all six files'
  : 'COMMITTED DATA ONLY (pool files absent: fresh clone or CI) — pool and coverage checks skipped';
console.log(`\n[data-integrity] ${pass} passed, ${fails.length} failed · ${scope}`);
process.exit(fails.length ? 1 : 0);
