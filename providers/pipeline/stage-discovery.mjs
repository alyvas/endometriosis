#!/usr/bin/env node
/**
 * stage-discovery.mjs — PHASE 1 setup for the phased national sweep.
 *
 * Emits the complete remaining discovery queue straight from the gitignored raw
 * cache (providers/temp/nppes-cache/), split into fixed-size chunk files so many
 * discovery agents can fan out in parallel — WITHOUT injecting anything into
 * providers.generated.json (candidates are only folded in at apply time, keeping
 * the committed directory proportional to what we've actually bio-processed).
 *
 * A candidate is queued unless it's already been through discovery (its NPI is in
 * bio-urls.json) or is already endo-confirmed in the directory. Same taxonomy +
 * physician filters as the main pipeline. Dense states first (more specialists /
 * more searchers) so early parallel waves have the highest yield.
 *
 *   Phase 1  node stage-discovery.mjs [--chunk=40] [--limit=N]   → discovery-chunks/chunkNNN.json (+ manifest)
 *            → fan out one Sonnet discovery agent per chunk → bio-urls-chunkNNN.json
 *            → node merge-batch.mjs bio-urls.json bio-urls-chunkNNN.json   (each)
 *   Phase 2  node fetch-bios.mjs                                 (one whole-file idempotent render)
 *   Phase 3  fan out Sonnet extract agents over new bio-text/ → bio-extract-chunkNNN.json → merge
 *            → node add-candidates.mjs (fold processed NPIs) → apply-bio-extract.mjs → build-registries.mjs
 *
 * USAGE  node providers/pipeline/stage-discovery.mjs --chunk=40
 */
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeNppes, ENDO_TAXONOMY_CODES, SPECIALTY, isPhysicianOrBlank } from './fetch-providers.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '../..');
const CACHE_DIR = resolve(ROOT, 'providers/temp/nppes-cache');
const GEN = resolve(ROOT, 'providers/runtime/providers.generated.json');
const URLS = resolve(ROOT, 'providers/temp/bio-urls.json');
const OUT_DIR = resolve(ROOT, 'providers/temp/discovery-chunks');

const args = Object.fromEntries(process.argv.slice(2).map((x) => {
  const m = x.match(/^--([^=]+)=(.*)$/); return m ? [m[1], m[2]] : [x.replace(/^--/, ''), true];
}));
const CHUNK = parseInt(args.chunk || '40', 10);
const LIMIT = args.limit ? parseInt(args.limit, 10) : Infinity;
const rd = (p, fb) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : fb);

if (!existsSync(CACHE_DIR)) { console.error(`no cache at ${CACHE_DIR} — run fetch-providers.mjs --states=ALL --cache-only`); process.exit(1); }

// Already handled: discovered (any bio-urls entry, incl. null) OR endo-confirmed.
const discovered = new Set(rd(URLS, []).map((u) => String(u.npi)));
const gen = rd(GEN, { providers: [] });
const isEndo = (p) => !!(p.verified || p.endometriosis_focus || p.performs_endometriosis_excision || p.endometriosis_center_of_excellence);
const confirmed = new Set(gen.providers.filter(isEndo).map((p) => String(p.npi)));

// Dense states first so early parallel waves hit the most specialists.
const PRIORITY = ['CA','NY','TX','FL','IL','PA','MA','OH','NC','GA','MI','WA','NJ','MD','VA','CO','MN','AZ','TN','MO'];
const stateRank = (s) => { const i = PRIORITY.indexOf(s); return i === -1 ? PRIORITY.length : i; };

const byNpi = new Map();
for (const f of readdirSync(CACHE_DIR).filter((f) => f.endsWith('.json'))) {
  for (const rec of rd(resolve(CACHE_DIR, f), [])) {
    const norm = normalizeNppes(rec);
    if (!norm.zip || !norm.state) continue;
    if (!ENDO_TAXONOMY_CODES.has(norm.taxonomyCode)) continue;
    if (!isPhysicianOrBlank(norm.credential)) continue;
    const npi = norm.id;
    if (discovered.has(npi) || confirmed.has(npi) || byNpi.has(npi)) continue;
    byNpi.set(npi, norm);
  }
}
let pool = [...byNpi.values()];
pool.sort((a, b) => stateRank(a.state) - stateRank(b.state) || (a.state || '').localeCompare(b.state || '') || (a.name || '').localeCompare(b.name || ''));
if (LIMIT < pool.length) pool = pool.slice(0, LIMIT);

// Reset the chunk dir so re-staging is clean.
rmSync(OUT_DIR, { recursive: true, force: true });
mkdirSync(OUT_DIR, { recursive: true });

const targets = pool.map((norm) => {
  const spec = SPECIALTY[norm.taxonomyCode] || { code: 'obgyn', label: 'OB/GYN' };
  return { npi: norm.id, name: norm.name.replace(/,.*$/, '').trim(), credential: norm.credential || '',
    specialty: spec.label, practice: norm.practice || '', city: norm.city || '', state: norm.state || '', program: '', fellowships: [] };
});

const manifest = [];
for (let i = 0, n = 0; i < targets.length; i += CHUNK, n++) {
  const name = `chunk${String(n).padStart(3, '0')}.json`;
  writeFileSync(resolve(OUT_DIR, name), JSON.stringify(targets.slice(i, i + CHUNK), null, 1) + '\n');
  manifest.push(name);
}
writeFileSync(resolve(OUT_DIR, 'manifest.json'), JSON.stringify({ total: targets.length, chunk: CHUNK, chunks: manifest }, null, 1) + '\n');
const byState = {};
targets.forEach((t) => (byState[t.state] = (byState[t.state] || 0) + 1));
console.log(`[stage-discovery] ${targets.length} candidates queued → ${manifest.length} chunks of ${CHUNK} in providers/temp/discovery-chunks/`);
console.log('[stage-discovery] top states:', Object.entries(byState).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([s, n]) => `${s}:${n}`).join(' '));
