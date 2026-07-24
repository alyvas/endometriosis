#!/usr/bin/env node
/**
 * data-integrity.mjs — assert the provider data is clean and nobody is lost.
 *
 * THE MODEL: every provider lives in EXACTLY ONE of FOUR files (final.json is the
 * 2026-07-24 owner directive — the displayable partition; the other three are pools):
 *   providers/runtime/providers.final.json      — the DISPLAYABLE set (the app reads THIS only):
 *                                                  working bio URL AND (MIGS-trained OR treats endo)
 *   providers/runtime/providers.urls.json       — working bio URL but NOT displayable; the re-extract pool
 *   providers/runtime/providers.error-urls.json — bio URL that errored (bio_error); never displayed
 *   providers/runtime/providers.no-url.json     — no URL, or URL confirmed dead; never displayed
 *
 * Checks:
 *   - all four files parse; final.json is non-empty;
 *   - every NPI is a valid 10-digit string, unique within its file;
 *   - NO NPI appears in more than one file (a provider is in exactly one list);
 *   - final.json: every record has a working http(s) bio_url (no bio_error / bio_link_dead) AND is
 *     MIGS-trained or endo-confirmed; a broken link is never displayed;
 *   - urls.json: every record has a bio_url, and NONE is displayable (no MIGS, no endo — those are
 *     promoted to final.json);
 *   - error-urls.json: every record has a bio_url AND a bio_error;
 *   - no-url.json: no record has a bio_url;
 *   - no endo-confirmed / MIGS-with-working-link provider is stranded in urls.json (they belong in final);
 *   - (coverage) every OB/GYN MD/DO in the NPPES cache appears in one of the four files;
 *   - (MIGS backbone) no seeded MIGS fellow fell out of all four files.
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
const urlsFile = rd(resolve(ROOT, 'providers/runtime/providers.urls.json'));
const errorFile = rd(resolve(ROOT, 'providers/runtime/providers.error-urls.json'));
const noUrlFile = rd(resolve(ROOT, 'providers/runtime/providers.no-url.json'));
const display = finalFile?.providers || [];
const withUrl = urlsFile?.providers || [];
const errUrl = errorFile?.providers || [];
const noUrl = noUrlFile?.providers || [];

const isNpi = (v) => typeof v === 'string' && /^\d{10}$/.test(v);
const isHttps = (v) => typeof v === 'string' && /^https:\/\//.test(v);
const isHttp = (v) => typeof v === 'string' && /^https?:\/\//.test(v);
const isEndo = (p) => !!(p.verified || p.endometriosis_focus || p.performs_endometriosis_excision
  || p.endometriosis_center_of_excellence);
const isMigs = (p) => (p.fellowships || []).some((f) => /^(MIGS|FMIGS)$/i.test(f));
const workingUrl = (p) => !!p.bio_url && !p.bio_error && !p.bio_link_dead && !p.bio_url_not_found;

let pass = 0; const fails = [];
const check = (cond, msg) => { if (cond) pass++; else { fails.push(msg); console.log('  ✗', msg); } };
const dupes = (arr) => { const seen = new Set(), d = new Set(); for (const x of arr) { if (seen.has(x)) d.add(x); seen.add(x); } return [...d]; };

// ---- all four files present and sane ----
check(finalFile !== null, 'providers.final.json exists');
check(urlsFile !== null, 'providers.urls.json exists');
check(errorFile !== null, 'providers.error-urls.json exists');
check(noUrlFile !== null, 'providers.no-url.json exists');
check(display.length > 0, 'providers.final.json is non-empty');

// ---- NPI validity + per-file uniqueness ----
check([...display, ...withUrl, ...errUrl, ...noUrl].every((p) => isNpi(String(p.npi))), 'every NPI is a valid 10-digit string');
for (const [name, arr] of [['final', display], ['urls', withUrl], ['error-urls', errUrl], ['no-url', noUrl]]) {
  const d = dupes(arr.map((p) => String(p.npi)));
  check(d.length === 0, `${name}: NPIs unique (dupes: ${d.slice(0, 5).join(',') || 'none'})`);
}

// ---- the core invariant: exactly one file per provider ----
const finalNpis = new Set(display.map((p) => String(p.npi)));
const urlNpis = new Set(withUrl.map((p) => String(p.npi)));
const errNpis = new Set(errUrl.map((p) => String(p.npi)));
const noUrlNpis = new Set(noUrl.map((p) => String(p.npi)));
const sets = [['final', finalNpis], ['urls', urlNpis], ['error-urls', errNpis], ['no-url', noUrlNpis]];
const overlap = [];
for (let i = 0; i < sets.length; i++) for (let j = i + 1; j < sets.length; j++) {
  for (const n of sets[i][1]) if (sets[j][1].has(n)) overlap.push(n);
}
check(overlap.length === 0, `no NPI appears in more than one file (overlap: ${[...new Set(overlap)].slice(0, 5).join(',') || 'none'})`);

// ---- each file matches its own definition ----
// final.json — the displayable set: working http(s) link AND (MIGS or endo). No broken links.
const finalNoWork = display.filter((p) => !workingUrl(p) || !isHttp(p.bio_url));
check(finalNoWork.length === 0, `final: every provider has a working http(s) bio_url (bad: ${finalNoWork.length})`);
const finalNotEligible = display.filter((p) => !isMigs(p) && !isEndo(p));
check(finalNotEligible.length === 0, `final: every provider is MIGS-trained or endo-confirmed (bad: ${finalNotEligible.length})`);
const httpOnly = display.filter((p) => !isHttps(p.bio_url));
if (httpOnly.length) console.log(`  (note: ${httpOnly.length} displayed provider(s) are http-only — verified working, but not https: ${httpOnly.map((p) => p.npi).join(', ')})`);

check(withUrl.filter((p) => !p.bio_url).length === 0, `urls: every provider has a bio_url (missing: ${withUrl.filter((p) => !p.bio_url).length})`);
check(errUrl.filter((p) => !p.bio_url).length === 0, `error-urls: every provider has a bio_url (missing: ${errUrl.filter((p) => !p.bio_url).length})`);
check(errUrl.filter((p) => !p.bio_error).length === 0, `error-urls: every provider has a bio_error (missing: ${errUrl.filter((p) => !p.bio_error).length})`);
check(noUrl.filter((p) => p.bio_url).length === 0, `no-url: no provider has a bio_url (stray: ${noUrl.filter((p) => p.bio_url).length})`);

// ---- the partition rule: nobody DISPLAYABLE is stranded in urls.json ----
// A provider with a working link who is MIGS-trained or endo-confirmed must have been
// promoted to final.json; finding one in urls.json means build-final.mjs wasn't re-run.
const strandedInUrls = withUrl.filter((p) => isMigs(p) || isEndo(p));
check(strandedInUrls.length === 0, `no MIGS/endo provider is stranded in urls.json — belongs in final (stranded: ${strandedInUrls.length})`);
const endo = display.filter(isEndo);
check(endo.length > 0, 'at least one endo-confirmed provider is displayed');
// Endo-confirmed providers whose link is broken are legitimately hidden (unshown) in
// error-urls/no-url — a broken link is never displayed. They must not be lost (coverage
// below guarantees that), but they are not required to appear in final.json.
const hiddenEndo = [...errUrl, ...noUrl].filter(isEndo);

// ---- coverage: nobody from the NPPES universe is missing ----
const allNpis = new Set([...finalNpis, ...urlNpis, ...errNpis, ...noUrlNpis]);
const cacheDir = resolve(ROOT, 'providers/temp/nppes-cache');
if (existsSync(cacheDir)) {
  const universe = new Set();
  for (const f of readdirSync(cacheDir).filter((x) => x.endsWith('.json'))) {
    for (const rec of rd(resolve(cacheDir, f)) || []) {
      const n = normalizeNppes(rec);
      if (!n.zip || !n.state || !ENDO_TAXONOMY_CODES.has(n.taxonomyCode) || !isMdOrDo(n.credential)) continue;
      universe.add(String(n.id));
    }
  }
  const lost = [...universe].filter((n) => !allNpis.has(n));
  check(lost.length === 0, `coverage: every NPPES OB/GYN MD/DO is in one of the four files (missing: ${lost.length})`);
  console.log(`  (final ${display.length}, urls ${withUrl.length}, error-urls ${errUrl.length}, no-url ${noUrl.length}, total ${allNpis.size}, NPPES universe ${universe.size}, displayed ${display.length}, endo-displayed ${endo.length}, endo-hidden ${hiddenEndo.length})`);
} else {
  console.log('  (nppes-cache not present — coverage check skipped)');
}

// ---- MIGS backbone: no seeded MIGS fellow silently fell out of all three files. ----
const seedPath = resolve(ROOT, 'providers/temp/migs/migs-seed.json');
if (existsSync(seedPath)) {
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
    `MIGS backbone: every seeded MIGS fellow is in one of the four files (missing: ${lostMigs.slice(0, 5).join(',') || 'none'})`);
  const migsTagged = [...display, ...withUrl, ...errUrl, ...noUrl].filter((p) => (p.fellowships || []).some((f) => /MIGS|FMIGS/i.test(f)));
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
  const badRef = [...display, ...withUrl, ...errUrl, ...noUrl].filter((p) => p.center_id && !cids.has(p.center_id));
  check(badRef.length === 0, `every provider.center_id references a real center (bad: ${badRef.length})`);
  const affiliatedAll = [...display, ...withUrl, ...errUrl, ...noUrl].filter((p) => p.center_id).length;
  console.log(`  (centers ${centers.length}, provider→center affiliations ${affiliatedAll}, displayed affiliated ${display.filter((p) => p.center_id).length})`);
}

console.log(`\n[data-integrity] ${pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
