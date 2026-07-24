#!/usr/bin/env node
/**
 * apply-extract-batch.mjs — reconcile a batch's extraction output (item 2g of the
 * roadmap: keep the directory clean & accurate).
 *
 * Reads providers/temp/bio-extract-batch<N>.json (from the extraction agent) and:
 *   - GOOD (name_matches !== false): merged into the canonical bio-extract.json by
 *     NPI (so apply-bio-extract can set/confirm endo flags).
 *   - BAD  (name_matches === false): the fetched page is the wrong person / a
 *     blocked or error page. Its cached bio-text/<npi>.txt is DELETED and its
 *     bio-urls.json entry REMOVED, so the provider re-enters the discovery pool on
 *     a later batch instead of being permanently parked on a wrong page. Logged to
 *     providers/temp/bio/bio-mismatch.json for review.
 *
 * USAGE  node providers/pipeline/apply-extract-batch.mjs <N>
 */
import { readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const N = process.argv[2];
if (!N) { console.error('usage: apply-extract-batch.mjs <N>'); process.exit(1); }
const TEMP = resolve(ROOT, 'providers/temp');
const rd = (p, fb) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : fb);
const wr = (p, d) => writeFileSync(p, JSON.stringify(d, null, 1) + '\n');

const batchPath = resolve(TEMP, `bio-extract-batch${N}.json`);
const batch = rd(batchPath, null);
if (!Array.isArray(batch)) { console.error(`missing/invalid ${batchPath}`); process.exit(1); }

const good = batch.filter((e) => e.name_matches !== false);
const bad = batch.filter((e) => e.name_matches === false);

// Merge GOOD into canonical bio-extract.json (by NPI, batch wins).
const extractPath = resolve(TEMP, 'bio/bio-extract.json');
const canon = new Map(rd(extractPath, []).map((e) => [String(e.npi), e]));
let added = 0, updated = 0;
for (const e of good) { const k = String(e.npi); (canon.has(k) ? updated++ : added++); canon.set(k, { ...e, npi: k }); }
wr(extractPath, [...canon.values()]);

// Purge BAD: delete cached text + drop URL entry so they re-enter discovery.
// The URL was wrong (wrong person / a roster or department page / blocked), so the
// provider no longer HAS a usable bio_url: strip it and MOVE the record to
// providers.no-url.json, keeping the one-provider-one-file invariant intact.
// EXCEPTION: an endo-confirmed / verified provider is a curated app-visible asset —
// never silently demote one on an extractor's say-so. Those are REPORTED for review
// (same guard as credential-audit.mjs / prune-dead-urls.mjs) and left in place.
const URLS_FILE = resolve(ROOT, 'providers/runtime/providers.urls.json');
const ERROR_FILE = resolve(ROOT, 'providers/runtime/providers.error-urls.json');
const NOURL_FILE = resolve(ROOT, 'providers/runtime/providers.no-url.json');
const urlsDoc = rd(URLS_FILE, { providers: [] });
const errorDoc = rd(ERROR_FILE, { providers: [] });
const noUrlDoc = rd(NOURL_FILE, { providers: [] });
const isConfirmed = (p) => !!(p && (p.verified || p.endometriosis_focus || p.performs_endometriosis_excision || p.endometriosis_center_of_excellence));

const allBad = new Set(bad.map((e) => String(e.npi)));
const byNpi = new Map([...urlsDoc.providers, ...errorDoc.providers].map((p) => [String(p.npi), p]));
const protectedConfirmed = [...allBad].filter((n) => isConfirmed(byNpi.get(n)));
const badNpis = new Set([...allBad].filter((n) => !protectedConfirmed.includes(n)));

let purged = 0;
for (const npi of badNpis) { const p = resolve(TEMP, `bio/bio-text/${npi}.txt`); if (existsSync(p)) { unlinkSync(p); purged++; } }
const moved = [...urlsDoc.providers, ...errorDoc.providers].filter((p) => badNpis.has(String(p.npi)));
urlsDoc.providers = urlsDoc.providers.filter((p) => !badNpis.has(String(p.npi)));
errorDoc.providers = errorDoc.providers.filter((p) => !badNpis.has(String(p.npi)));
for (const p of moved) { delete p.bio_url; delete p.bio_error; p.bio_url_not_found = true; noUrlDoc.providers.push(p); }
wr(URLS_FILE, urlsDoc);
wr(ERROR_FILE, errorDoc);
wr(NOURL_FILE, noUrlDoc);
if (protectedConfirmed.length) {
  console.log(`[apply-extract-batch ${N}] PROTECTED ${protectedConfirmed.length} endo-confirmed provider(s) the extractor called wrong-person — left in place, REVIEW THESE:`);
  protectedConfirmed.forEach((n) => {
    const e = bad.find((x) => String(x.npi) === n);
    console.log(`    ${n} ${(byNpi.get(n) || {}).name || ''} — page is: ${e && e.page_person ? e.page_person : 'not this person'}`);
  });
}
const urls = moved, keptUrls = []; // for the log line below

// Log quarantine (dedupe by NPI).
const q = new Map(rd(resolve(TEMP, 'bio/bio-mismatch.json'), []).map((x) => [String(x.npi), x]));
for (const e of bad) q.set(String(e.npi), { npi: String(e.npi), name: e.name, page_person: e.page_person || '', reason: 'name_mismatch_or_blocked', at: `batch${N}` });
wr(resolve(TEMP, 'bio/bio-mismatch.json'), [...q.values()]);

console.log(`[apply-extract-batch ${N}] good +${added}/${updated}~ merged | bad ${bad.length} purged (${purged} text, ${urls.length - keptUrls.length} urls) → re-enter discovery`);
