#!/usr/bin/env node
/**
 * build-registries.mjs — project the merged directory into two flat registries
 * used to skip redundant work on future runs:
 *
 *   providers/providers-included.json   (committed)  — { npi, bio_url } for every
 *       provider confirmed to treat endometriosis (the app-visible set).
 *   providers/temp/providers-excluded.json (gitignored cache) — { npi, name,
 *       reason } for everyone else, with a lean reason enum so a later sweep can
 *       skip them.
 *
 * Both are regenerable from providers.generated.json + the temp cache, so only
 * the included registry is committed; the excluded one is a cache.
 *
 * USAGE  node providers/pipeline/build-registries.mjs
 */
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '../..');
const GEN = resolve(ROOT, 'providers/runtime/providers.generated.json');
const TEMP = resolve(ROOT, 'providers/temp');
const INCLUDED = resolve(ROOT, 'providers/providers-included.json');
const EXCLUDED = resolve(TEMP, 'providers-excluded.json');

const readJson = (p, fb) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : fb);

const isEndo = (p) => !!(p.verified || p.endometriosis_focus || p.performs_endometriosis_excision || p.endometriosis_center_of_excellence);

function main() {
  const gen = readJson(GEN, { providers: [] });
  // bio evidence caches (for the exclusion reason)
  const urls = new Map((readJson(resolve(TEMP, 'bio-urls.json'), [])).map((u) => [String(u.npi), u]));
  const extract = new Map((readJson(resolve(TEMP, 'bio-extract.json'), [])).map((e) => [String(e.npi), e]));
  const bcDir = resolve(TEMP, 'bio-confirm');
  const bc = new Map();
  if (existsSync(bcDir)) for (const f of readdirSync(bcDir)) {
    if (!f.endsWith('.json') || f.endsWith('.last.json')) continue;
    const r = JSON.parse(readFileSync(resolve(bcDir, f), 'utf8'));
    bc.set(String(r.npi), r.extract);
  }

  // Exclusion reason is evidence-driven (works for the MIGS seed AND the national
  // OB/GYN sweep alike): what the bio pipeline actually recorded for this NPI wins,
  // and only providers that never entered the pipeline fall back to no_endo_signal.
  const included = [], excluded = [];
  for (const p of gen.providers) {
    const npi = String(p.npi);
    if (isEndo(p)) { included.push({ npi, bio_url: p.endo_source || p.website || null }); continue; }
    const u = urls.get(npi), ex = extract.get(npi), b = bc.get(npi);
    const hasText = existsSync(resolve(TEMP, 'bio-text', `${npi}.txt`));
    let reason;
    if ((ex && ex.treats_endometriosis === false) || (b && b.treats_endometriosis === false)) reason = 'bio_no_endo'; // bio read, no endo
    else if (u && !u.bio_url) reason = 'no_bio_found';                 // discovery found no institutional bio
    else if (u && u.bio_url && !hasText && !ex) reason = 'render_blocked'; // had a URL, render failed
    else if (u && u.bio_url && hasText && !ex) reason = 'migs_unchecked';  // fetched, extraction pending
    else reason = 'no_endo_signal';                                    // never entered the pipeline
    excluded.push({ npi, name: (p.name || '').replace(/,.*$/, '').trim(), reason });
  }

  writeFileSync(INCLUDED, JSON.stringify(included, null, 1) + '\n');
  writeFileSync(EXCLUDED, JSON.stringify(excluded, null, 1) + '\n');
  const rc = {};
  excluded.forEach((e) => (rc[e.reason] = (rc[e.reason] || 0) + 1));
  console.log(`[registries] included ${included.length} → providers/providers-included.json`);
  console.log(`[registries] excluded ${excluded.length} → providers/temp/providers-excluded.json`, rc);
}
main();
