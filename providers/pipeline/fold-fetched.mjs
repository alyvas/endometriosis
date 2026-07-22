#!/usr/bin/env node
/**
 * fold-fetched.mjs — ensure every provider we've fetched a bio for exists in
 * providers.generated.json, so the fellowship/endo passes have a record to update.
 *
 * Grows the directory only by providers we've actually processed (a saved
 * bio-text/<npi>.txt), pulling the authoritative NPPES spine from the national
 * cache and attaching the discovered bio URL as `website`. Existing records are
 * left untouched (dedupe by NPI). This keeps generated.json proportional to work
 * done rather than dumping the whole candidate pool.
 *
 * USAGE  node providers/pipeline/fold-fetched.mjs
 */
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeNppes, ENDO_TAXONOMY_CODES, SPECIALTY, isMdOrDo } from './fetch-providers.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const TEMP = resolve(ROOT, 'providers/temp');
const GEN = resolve(ROOT, 'providers/runtime/providers.generated.json');
const TEXT_DIR = resolve(TEMP, 'bio-text');
const rd = (p, fb) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : fb);
const DATE = new Date().toISOString().slice(0, 10);

const gen = rd(GEN, { providers: [] });
const have = new Set(gen.providers.map((p) => String(p.npi)));

// bio URL per NPI (best available: matched index, then discovery)
const urlByNpi = new Map(rd(resolve(TEMP, 'bio-urls.json'), []).filter((u) => u.bio_url).map((u) => [String(u.npi), u.bio_url]));

// NPIs we have text for and are NOT yet in the directory
const need = new Set();
if (existsSync(TEXT_DIR)) for (const f of readdirSync(TEXT_DIR)) {
  if (!f.endsWith('.txt')) continue;
  const npi = f.replace(/\.txt$/, '');
  if (!have.has(npi)) need.add(npi);
}
if (!need.size) { console.log('[fold-fetched] nothing to fold — all fetched providers already in directory.'); process.exit(0); }

// pull their normalized NPPES records from the national cache
const norms = new Map();
for (const f of readdirSync(resolve(TEMP, 'nppes-cache')).filter((x) => x.endsWith('.json'))) {
  for (const rec of rd(resolve(TEMP, `nppes-cache/${f}`), [])) {
    const n = normalizeNppes(rec);
    if (!need.has(n.id) || norms.has(n.id)) continue;
    if (!n.zip || !n.state || !ENDO_TAXONOMY_CODES.has(n.taxonomyCode) || !isMdOrDo(n.credential)) continue;
    norms.set(n.id, n);
  }
}

let added = 0, missing = 0;
for (const npi of need) {
  const n = norms.get(npi);
  if (!n) { missing++; continue; } // fetched but not an MD/DO OB-GYN in cache (e.g. from the original curated set); skip
  const spec = SPECIALTY[n.taxonomyCode] || { code: 'obgyn', label: 'OB/GYN' };
  gen.providers.push({
    ...n,
    specialty: spec.code, specialtyLabel: spec.label,
    fellowships: spec.code === 'urogyn' ? ['FPMRS'] : [],
    website: urlByNpi.get(npi) || '',
    performs_endometriosis_excision: false, endometriosis_center_of_excellence: false, endometriosis_focus: false,
    verified: false, status: 'new', needsReview: true,
    candidate_source: 'directory-match', firstSeen: DATE, lastSeen: DATE,
  });
  added++;
}
gen.providers.sort((a, b) => (a.state || '').localeCompare(b.state || '') || (a.city || '').localeCompare(b.city || ''));
gen.count = gen.providers.length;
gen.generatedAt = DATE;
writeFileSync(GEN, JSON.stringify(gen, null, 2) + '\n');
console.log(`[fold-fetched] folded ${added} providers → directory now ${gen.providers.length}${missing ? ` (${missing} fetched NPIs not MD/DO OB-GYN in cache, skipped)` : ''}`);
