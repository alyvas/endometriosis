#!/usr/bin/env node
/**
 * credential-audit.mjs — reconcile each fetched bio's credential against the
 * NPPES record, and act on the mismatches (owner directive 2026-07-24: an MD/DO
 * directory must never surface a PA/NP page).
 *
 * A provider's discovered bio_url sometimes points at a DIFFERENT clinician with
 * the same/similar name (a name collision from discovery) — e.g. NPPES "KAREN
 * CLARK, MD" whose URL renders "Karen Teague Clark, PA-C". NPPES credentials are
 * also occasionally wrong. Using high-precision signals only (the bio's title +
 * JSON-LD name + name headline, and the NPPES credential/name — NOT deep body
 * prose, which names an MD's NP/PA colleagues), this classifies:
 *
 *   bio = non-physician, NPPES = MD/DO   → WRONG-PERSON bio. The provider is a
 *       real MD, the URL is garbage: DELETE bio_url and MOVE the record
 *       urls.json → no-url.json (mirrors the apply-extract-batch quarantine).
 *   bio = non-physician, NPPES ≠ MD/DO   → GENUINE non-physician: REMOVE the
 *       record from both files entirely (and from migs-seed.json if seeded).
 *
 * Both preserve data-integrity's invariants (the coverage universe is MD/DO-gated,
 * so neither trips "nobody lost"). Report → providers/temp/bio/credential-audit.json;
 * wrong-person cases are also appended to providers/temp/bio/bio-mismatch.json.
 *
 * USAGE
 *   node providers/pipeline/credential-audit.mjs            # classify + apply
 *   node providers/pipeline/credential-audit.mjs --dry-run  # classify + report only
 */
import { readFileSync, writeFileSync, existsSync, unlinkSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { classifyCredential } from './migs-lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const URLS_FILE = resolve(ROOT, 'providers/runtime/providers.urls.json');
const ERROR_FILE = resolve(ROOT, 'providers/runtime/providers.error-urls.json');
const NOURL_FILE = resolve(ROOT, 'providers/runtime/providers.no-url.json');
const SEED_FILE = resolve(ROOT, 'providers/temp/migs/migs-seed.json');
const TEXT_DIR = resolve(ROOT, 'providers/temp/bio/bio-text');
const MISMATCH_FILE = resolve(ROOT, 'providers/temp/bio/bio-mismatch.json');
const REPORT_PATH = resolve(ROOT, 'providers/temp/bio/credential-audit.json');

const DRY = process.argv.includes('--dry-run');
const rd = (p, fb) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : fb);
const wr = (p, d) => writeFileSync(p, JSON.stringify(d, null, 2) + '\n');

// The bio's own credential headline (independent of NPPES): title + JSON-LD name
// + the first name line of the body. High precision, avoids colleague mentions.
function bioHeadFor(npi) {
  const fp = resolve(TEXT_DIR, `${npi}.txt`);
  if (!existsSync(fp)) return null;
  const t = readFileSync(fp, 'utf8');
  const title = (t.match(/^# title: (.*)$/m) || [])[1] || '';
  const body = t.replace(/^(#.*\n)+\n?/, '');
  return `${title}\n${body.slice(0, 90)}`;
}

function main() {
  const urlsDoc = rd(URLS_FILE, { providers: [] });
  const errorDoc = rd(ERROR_FILE, { providers: [] });
  const noUrlDoc = rd(NOURL_FILE, { providers: [] });
  const rec = new Map();
  urlsDoc.providers.forEach((p) => rec.set(String(p.npi), { p, file: 'urls' }));
  errorDoc.providers.forEach((p) => rec.set(String(p.npi), { p, file: 'error' }));
  noUrlDoc.providers.forEach((p) => rec.set(String(p.npi), { p, file: 'no-url' }));

  // A confirmed/verified provider was vetted from their own bio — never remove
  // or demote one on a credential heuristic; protect the curated set.
  const isConfirmed = (p) => !!(p && (p.verified || p.endometriosis_focus || p.performs_endometriosis_excision || p.endometriosis_center_of_excellence));

  const wrongPerson = [];  // NPPES MD/DO + bio non-physician → strip URL, move to no-url
  const genuine = [];      // NPPES non-MD/DO + bio non-physician → remove entirely
  let protectedConfirmed = 0;
  for (const f of (existsSync(TEXT_DIR) ? readdirSync(TEXT_DIR) : [])) {
    if (!f.endsWith('.txt')) continue;
    const npi = f.replace(/\.txt$/, '');
    const r = rec.get(npi);
    if (!r) continue;
    const bioHead = bioHeadFor(npi);
    if (classifyCredential({ bioHead }) !== 'non_physician') continue;   // bio is a physician page → fine
    if (isConfirmed(r.p)) { protectedConfirmed++; continue; }            // never touch a confirmed provider
    const recClass = classifyCredential({ credential: r.p.credential, name: r.p.name });
    const row = { npi, name: r.p.name, credential: r.p.credential || '', file: r.file, title: (bioHead.split('\n')[0] || '').slice(0, 100) };
    (recClass === 'md_do' ? wrongPerson : genuine).push(row);
  }

  if (protectedConfirmed) console.log(`[cred-audit] protected ${protectedConfirmed} endo-confirmed/verified provider(s) from credential removal.`);
  console.log(`[cred-audit] non-physician bios found: ${wrongPerson.length} wrong-person (MD/DO record) → strip URL+move; ${genuine.length} genuine non-physician → remove${DRY ? ' [DRY RUN]' : ''}`);
  wrongPerson.forEach((r) => console.log(`   MOVE  ${r.npi} ${r.name} [${r.file}] :: ${r.title}`));
  genuine.forEach((r) => console.log(`   DROP  ${r.npi} ${r.name} cred=${JSON.stringify(r.credential)} [${r.file}] :: ${r.title}`));

  const report = {
    generatedAt: new Date().toISOString().slice(0, 10),
    wrongPersonMoved: wrongPerson.length,
    genuineRemoved: genuine.length,
    wrongPersonList: wrongPerson,
    genuineList: genuine,
  };
  wr(REPORT_PATH, report);
  console.log(`[cred-audit] report → ${REPORT_PATH.replace(ROOT + '/', '')}`);
  if (DRY) { console.log('[cred-audit] DRY RUN — no files changed.'); return; }
  if (!wrongPerson.length && !genuine.length) { console.log('[cred-audit] nothing to change.'); return; }

  const moveNpis = new Set(wrongPerson.map((r) => r.npi));
  const dropNpis = new Set(genuine.map((r) => r.npi));

  // WRONG-PERSON: strip bio_url, move → no-url (keep the real MD). They live in
  // urls or error-urls (a wrong-person page that rendered fine, or errored).
  const moved = [...urlsDoc.providers, ...errorDoc.providers].filter((p) => moveNpis.has(String(p.npi)));
  for (const p of moved) { delete p.bio_url; delete p.bio_error; p.bio_url_not_found = true; noUrlDoc.providers.push(p); }
  // Remove moved + genuine-dropped from urls and error-urls.
  const gone = (p) => moveNpis.has(String(p.npi)) || dropNpis.has(String(p.npi));
  urlsDoc.providers = urlsDoc.providers.filter((p) => !gone(p));
  errorDoc.providers = errorDoc.providers.filter((p) => !gone(p));
  noUrlDoc.providers = noUrlDoc.providers.filter((p) => !dropNpis.has(String(p.npi)));
  wr(URLS_FILE, urlsDoc);
  wr(ERROR_FILE, errorDoc);
  wr(NOURL_FILE, noUrlDoc);

  // Purge cached text for every touched NPI (the bio was the wrong person / a non-physician).
  for (const npi of [...moveNpis, ...dropNpis]) { const t = resolve(TEXT_DIR, `${npi}.txt`); if (existsSync(t)) unlinkSync(t); }

  // Keep the MIGS backbone check green: drop any GENUINE-removed NPI from the seed.
  const seed = rd(SEED_FILE, null);
  if (Array.isArray(seed) && [...dropNpis].some((n) => seed.find((r) => String(r.npi) === n))) {
    const before = seed.length;
    wr(SEED_FILE, seed.filter((r) => !dropNpis.has(String(r.npi))));
    console.log(`[cred-audit] removed ${before - seed.filter((r) => !dropNpis.has(String(r.npi))).length} NPI(s) from migs-seed.json`);
  }

  // Log wrong-person quarantine to the shared mismatch file (dedupe by NPI).
  const q = new Map(rd(MISMATCH_FILE, []).map((x) => [String(x.npi), x]));
  for (const r of wrongPerson) q.set(r.npi, { npi: r.npi, name: r.name, page_person: r.title, reason: 'credential_mismatch_wrong_person', at: 'credential-audit' });
  wr(MISMATCH_FILE, [...q.values()]);

  console.log(`[cred-audit] moved ${moved.length} wrong-person MD(s) → no-url; removed ${genuine.length} non-physician(s). urls now ${urlsDoc.providers.length}, no-url ${noUrlDoc.providers.length}.`);
  console.log('[cred-audit] next: run `node tests/data-integrity.mjs`.');
}
main();
