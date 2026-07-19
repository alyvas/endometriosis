#!/usr/bin/env node
/**
 * prep-batch.mjs — select the next batch of UNPROCESSED providers and write
 * providers/temp/bio-targets.json for the discovery agent.
 *
 * "Unprocessed" = not yet endo-confirmed AND no saved bio-text/<npi>.txt AND not
 * already recorded in bio-urls.json (so a null-URL result isn't retried forever).
 * The bio-text cache is the resumption key: a provider whose bio was fetched (even
 * if it yielded no endo signal) is done and skipped. Prioritizes MIGS fellows
 * (strongest prior), then the general OB/GYN base, ordered by state then name for
 * deterministic, reviewable batches.
 *
 * USAGE
 *   node providers/pipeline/prep-batch.mjs                 # next 40, MIGS-first
 *   node providers/pipeline/prep-batch.mjs --limit=40
 *   node providers/pipeline/prep-batch.mjs --state=OH      # restrict to one state
 *   node providers/pipeline/prep-batch.mjs --migs-only     # only MIGS fellows
 *   node providers/pipeline/prep-batch.mjs --count         # just print remaining, write nothing
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '../..');
const GEN = resolve(ROOT, 'providers/runtime/providers.generated.json');
const TEXT_DIR = resolve(ROOT, 'providers/temp/bio-text');
const URLS = resolve(ROOT, 'providers/temp/bio-urls.json');
const TARGETS = resolve(ROOT, 'providers/temp/bio-targets.json');

const args = Object.fromEntries(process.argv.slice(2).map((x) => {
  const m = x.match(/^--([^=]+)=(.*)$/); return m ? [m[1], m[2]] : [x.replace(/^--/, ''), true];
}));
const LIMIT = parseInt(args.limit || '40', 10);
const rd = (p, fb) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : fb);

const gen = rd(GEN, { providers: [] });
const urlNpis = new Set(rd(URLS, []).map((u) => String(u.npi)));
const isEndo = (p) => !!(p.verified || p.endometriosis_focus || p.performs_endometriosis_excision || p.endometriosis_center_of_excellence);
const isMigs = (p) => (p.fellowships || []).includes('MIGS');
const hasText = (npi) => existsSync(resolve(TEXT_DIR, `${npi}.txt`));

let pool = gen.providers.filter((p) => {
  const npi = String(p.npi);
  if (isEndo(p)) return false;          // already confirmed
  if (hasText(npi)) return false;       // already fetched (done, cached)
  if (urlNpis.has(npi)) return false;   // already had a discovery pass
  if (args.state && (p.state || '').toUpperCase() !== String(args.state).toUpperCase()) return false;
  if (args['migs-only'] && !isMigs(p)) return false;
  return true;
});

// MIGS-first, then state, then name — deterministic ordering.
pool.sort((a, b) =>
  (isMigs(b) - isMigs(a)) ||
  (a.state || '').localeCompare(b.state || '') ||
  (a.name || '').localeCompare(b.name || ''));

const migsRemaining = pool.filter(isMigs).length;
console.log(`[prep-batch] ${pool.length} unprocessed (${migsRemaining} MIGS, ${pool.length - migsRemaining} base)`);
if (args.count) process.exit(0);

const batch = pool.slice(0, LIMIT).map((p) => ({
  npi: String(p.npi),
  name: (p.name || '').replace(/,.*$/, '').trim(),
  credential: p.credential || '',
  specialty: p.specialtyLabel || 'OB/GYN',
  practice: p.practice || '',
  city: p.city || '',
  state: p.state || '',
  program: p.roster_name || p.migs_source || '',
  fellowships: p.fellowships || [],
}));
writeFileSync(TARGETS, JSON.stringify(batch, null, 1) + '\n');
console.log(`[prep-batch] wrote ${batch.length} targets → providers/temp/bio-targets.json`);
