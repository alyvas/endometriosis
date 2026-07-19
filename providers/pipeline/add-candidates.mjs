#!/usr/bin/env node
/**
 * add-candidates.mjs — incrementally fold the national NPPES cache into the
 * directory, N providers at a time, so providers.generated.json grows only with
 * providers we are about to bio-process (not all ~17k at once).
 *
 * Reads the raw per-state cache in providers/temp/nppes-cache/ (populated by
 * `fetch-providers.mjs --states=ALL --cache-only`), normalizes each record with
 * the SAME taxonomy + physician filters as the main pipeline, skips NPIs already
 * in generated.json, and appends the next N as unconfirmed 'candidate' records
 * (all endo flags false). prep-batch then queues them like any other unprocessed
 * provider. Deterministic ordering (state, then name) → resumable, reviewable.
 *
 * USAGE
 *   node providers/pipeline/add-candidates.mjs --limit=80              # next 80 nationwide
 *   node providers/pipeline/add-candidates.mjs --state=TX --limit=80   # next 80 in TX
 *   node providers/pipeline/add-candidates.mjs --count                 # report remaining, write nothing
 */
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeNppes, ENDO_TAXONOMY_CODES, SPECIALTY, isPhysicianOrBlank } from './fetch-providers.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '../..');
const GEN = resolve(ROOT, 'providers/runtime/providers.generated.json');
const CACHE_DIR = resolve(ROOT, 'providers/temp/nppes-cache');
const DATE = new Date().toISOString().slice(0, 10);

const args = Object.fromEntries(process.argv.slice(2).map((x) => {
  const m = x.match(/^--([^=]+)=(.*)$/); return m ? [m[1], m[2]] : [x.replace(/^--/, ''), true];
}));
const LIMIT = parseInt(args.limit || '80', 10);

if (!existsSync(CACHE_DIR)) { console.error(`no cache at ${CACHE_DIR} — run fetch-providers.mjs --states=ALL --cache-only`); process.exit(1); }
const gen = JSON.parse(readFileSync(GEN, 'utf8'));
const have = new Set(gen.providers.map((p) => String(p.npi)));

// Build the candidate pool from the raw cache, applying the pipeline's filters.
const stateFiles = readdirSync(CACHE_DIR)
  .filter((f) => f.endsWith('.json'))
  .filter((f) => !args.state || f.toUpperCase() === `${String(args.state).toUpperCase()}.JSON`)
  .sort();

const candidates = [];
const seen = new Set();
for (const f of stateFiles) {
  const raw = JSON.parse(readFileSync(resolve(CACHE_DIR, f), 'utf8'));
  for (const rec of raw) {
    const norm = normalizeNppes(rec);
    if (!norm.zip || !norm.state) continue;
    if (!ENDO_TAXONOMY_CODES.has(norm.taxonomyCode)) continue;
    if (!isPhysicianOrBlank(norm.credential)) continue;
    if (have.has(norm.id) || seen.has(norm.id)) continue;
    seen.add(norm.id);
    candidates.push(norm);
  }
}
candidates.sort((a, b) => (a.state || '').localeCompare(b.state || '') || (a.name || '').localeCompare(b.name || ''));

console.log(`[add-candidates] ${candidates.length} unadded national candidates${args.state ? ` in ${args.state}` : ''} (directory has ${gen.providers.length})`);
if (args.count) process.exit(0);

const batch = candidates.slice(0, LIMIT).map((norm) => {
  const spec = SPECIALTY[norm.taxonomyCode] || { code: 'obgyn', label: 'OB/GYN' };
  return {
    ...norm,
    specialty: spec.code,
    specialtyLabel: spec.label,
    fellowships: spec.code === 'urogyn' ? ['FPMRS'] : [],
    website: '',
    performs_endometriosis_excision: false,
    endometriosis_center_of_excellence: false,
    endometriosis_focus: false,
    verified: false,
    status: 'new',
    needsReview: true,
    candidate_source: 'nppes-national',
    firstSeen: DATE,
    lastSeen: DATE,
  };
});
gen.providers.push(...batch);
gen.providers.sort((a, b) => (a.state || '').localeCompare(b.state || '') || (a.city || '').localeCompare(b.city || ''));
gen.count = gen.providers.length;
gen.generatedAt = DATE;
writeFileSync(GEN, JSON.stringify(gen, null, 2) + '\n');
console.log(`[add-candidates] added ${batch.length} → directory now ${gen.providers.length}`);
