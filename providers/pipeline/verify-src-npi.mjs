#!/usr/bin/env node
/**
 * verify-src-npi.mjs — promote a needsRuling surgeon only if their NPI checks out against NPPES.
 *
 * WHY: the bio-URL research pass turns up NPIs two ways — a page prints the surgeon's full legal
 * name, which unblocks a registry lookup that failed on a nickname, or the researcher names one
 * of the provisional candidates as the right person. Both are LEADS. An NPI asserted by a
 * research summary and written into a provider record would silently bind one doctor's registry
 * address, phone and taxonomy to another, and nothing downstream would ever catch it.
 *
 * So each candidate NPI is fetched from NPPES and scored against what SRC published:
 *   surname must match          — a hard gate, not a score
 *   given name matches          the SRC name or the full legal name the bio page printed
 *   city / state match          SRC's listed practice address
 *   taxonomy / credential       OB/GYN family, MD or DO
 * A row is promoted only when exactly one candidate clears the bar, and it is stamped
 * `npi_ruled_by: 'nppes-verified'` with the reasons, so the provenance is never mistaken for a
 * deterministic name match from the original resolver pass.
 *
 * Rewrites data/src-bio-urls.json in place: promoted rows move needsRuling → providers.
 *
 * USAGE  node providers/pipeline/verify-src-npi.mjs [--dry-run]
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nameWords, STATE_CODE } from './src-provider-lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const FILE = resolve(ROOT, 'providers/pipeline/data/src-bio-urls.json');
const NPI_DOC = resolve(ROOT, 'providers/pipeline/data/src-surgeon-npi.json');
const DRY = process.argv.includes('--dry-run');

const CORE_TAX = new Set(['207V00000X', '207VG0400X', '207VF0040X']);
// 2088F0040X is the urology-side FPMRS twin of 207VF0040X — real urogynecologists register under it.
const NEAR_TAX = new Set(['207VX0201X', '207VE0102X', '207VM0101X', '207VB0002X', '207VX0000X', '2088F0040X']);
const norm = (s) => String(s || '').toUpperCase().replace(/[^A-Z]/g, '');
const isMdOrDo = (c) => /\b(m\.?\s?d|d\.?\s?o)\.?\b/i.test(String(c || '').replace(/\s+/g, ''));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function byNpi(npi) {
  try {
    const u = `https://npiregistry.cms.hhs.gov/api/?version=2.1&number=${npi}`;
    const j = await (await fetch(u, { signal: AbortSignal.timeout(20000) })).json();
    return (j.results || [])[0] || null;
  } catch { return null; }
}

/** Every 10-digit run in free text — the researcher may cite an NPI mid-sentence. */
const npisIn = (text) => [...String(text || '').matchAll(/\b(\d{10})\b/g)].map((m) => m[1]);

function judge(rec, row) {
  const tax = (rec.taxonomies || []).find((t) => t.primary) || (rec.taxonomies || [])[0] || {};
  const addrs = (rec.addresses || []).concat(rec.practiceLocations || []);
  const b = rec.basic || {};
  const srcWords = nameWords(row.name).map(norm);
  const pageWords = nameWords(row.full_name_from_page || '').map(norm);
  const surname = srcWords[srcWords.length - 1];

  // HARD GATE: a surname mismatch means it is simply a different person.
  // Compound surnames are the wrinkle, and they break BOTH ways:
  //   leading particle   SRC "Lisa Dos Santos"  → last word "Santos", NPPES "DOS SANTOS"
  //   double-barrelled   SRC "Johann Piquion"   → NPPES "PIQUION-JOSEPH" (also SCHIAVONE-FORLENZA)
  // SRC frequently prints only one half. Accept the last word, the last two words joined, anything
  // the bio page printed, and a prefix/suffix extension of the last word. The length floor on the
  // prefix case stops a short surname ("Lee") from matching an unrelated longer one.
  const recSurname = norm(b.last_name);
  const joinedTwo = srcWords.length > 1 ? srcWords.slice(-2).join('') : '';
  const surnameOk = !!surname && (
    recSurname === surname
    || recSurname === joinedTwo
    || pageWords.includes(recSurname)
    || (recSurname.endsWith(surname) && recSurname.length - surname.length <= 4)
    || (surname.length >= 4 && recSurname.startsWith(surname))
  );
  if (!surnameOk) return { ok: false, score: 0, why: ['surname-mismatch'] };

  // GIVEN NAME IS ALSO A HARD GATE, for the same reason the resolver needs one: a shared surname
  // plus a shared practice address is not identity. SRC's "Gholam Kiani" once resolved to a
  // urologist named "Kayvon Kiani" at the same address on address signals alone.
  const given = norm(b.first_name);
  const first = srcWords[0] || '';
  const givenOk = !!given && (
    given === first || pageWords.includes(given) || srcWords.includes(given)
    || (first.length >= 4 && given.startsWith(first.slice(0, 4)))
    || (given.length >= 4 && first.startsWith(given.slice(0, 4)))
  );
  if (!givenOk) return { ok: false, score: 0, why: ['given-name-mismatch'] };

  let s = 0; const why = ['surname'];
  if (given === first) { s += 3; why.push('given-name'); }
  else if (pageWords.includes(given)) { s += 3; why.push('given-name-from-page'); }
  const mid = norm(b.middle_name);
  if (mid && (srcWords.includes(mid) || pageWords.includes(mid))) { s += 2; why.push('middle-name'); }

  const wantCity = norm(row.src?.city), wantState = STATE_CODE[row.src?.stateName] || row.src?.state || '';
  if (wantCity && addrs.some((a) => norm(a.city) === wantCity)) { s += 4; why.push('city'); }
  if (wantState && addrs.some((a) => a.state === wantState)) { s += 3; why.push('state'); }
  if (CORE_TAX.has(tax.code)) { s += 3; why.push('obgyn-taxonomy'); }
  else if (NEAR_TAX.has(tax.code)) { s += 1; why.push('adjacent-taxonomy'); }
  if (isMdOrDo(b.credential)) { s += 2; why.push('md-do'); }

  return { ok: s >= 9, score: s, why, taxonomy: tax.code, city: (addrs[0] || {}).city, state: (addrs[0] || {}).state };
}

async function main() {
  if (!existsSync(FILE)) { console.error(`[verify-npi] missing ${FILE}`); process.exit(1); }
  const doc = JSON.parse(readFileSync(FILE, 'utf8'));
  const keep = [], promoted = [];

  // A third source of candidate NPIs: the resolver's own `resolved` set. Re-running
  // resolve-src-surgeons.mjs after a gate or lookup fix turns previously-unresolved surgeons into
  // clean matches, and those belong here rather than requiring a hand edit.
  const fromResolver = new Map();
  if (existsSync(NPI_DOC)) {
    for (const r of JSON.parse(readFileSync(NPI_DOC, 'utf8')).resolved || []) {
      fromResolver.set(norm(r.src?.name), r.npi);
    }
  }

  for (const row of doc.needsRuling) {
    const cands = [...new Set([
      ...(row.npi_candidates || []).map((c) => c.npi),
      ...npisIn(row.researcher_npi_note),
      ...npisIn(row.notes),
      fromResolver.get(norm(row.name)) || '',
    ])].filter((n) => /^\d{10}$/.test(n));

    const verdicts = [];
    for (const npi of cands) {
      const rec = await byNpi(npi);
      await sleep(120);
      if (rec) verdicts.push({ npi, ...judge(rec, row) });
    }
    const pass = verdicts.filter((v) => v.ok).sort((a, b) => b.score - a.score);

    if (pass.length === 1 || (pass.length > 1 && pass[0].score - pass[1].score >= 3)) {
      const win = pass[0];
      const { npi_status, npi_candidates, researcher_npi_note, full_name_from_page, ...rest } = row;
      promoted.push({ ...rest, npi: win.npi, npi_ruled_by: 'nppes-verified',
        npi_evidence: `${win.why.join(', ')} (score ${win.score}); was ${npi_status}` });
      console.log(`  ✓ ${row.name} → ${win.npi}  [${win.why.join(',')}]`);
    } else {
      keep.push({ ...row, npi_checked: verdicts.map((v) => `${v.npi}:${v.score}:${v.why.join('/')}`) });
      console.log(`  · ${row.name} — ${verdicts.length} candidate(s) checked, none clear${pass.length > 1 ? ' (tie)' : ''}`);
    }
  }

  doc.providers.push(...promoted);
  doc.needsRuling = keep;
  doc.counts = { ...doc.counts, mergeable: doc.providers.length, needsRuling: keep.length,
    withBioUrl: doc.providers.filter((p) => p.bio_url).length,
    noBioUrl: doc.providers.filter((p) => !p.bio_url).length };

  console.log(`\n[verify-npi] promoted ${promoted.length} · still unruled ${keep.length}`);
  if (DRY) { console.log('[verify-npi] DRY RUN — nothing written.'); return; }
  writeFileSync(FILE, JSON.stringify(doc, null, 2) + '\n');
  console.log(`[verify-npi] wrote ${FILE.replace(ROOT + '/', '')}`);
}
main();
