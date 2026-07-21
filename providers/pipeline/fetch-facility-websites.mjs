#!/usr/bin/env node
/**
 * fetch-facility-websites.mjs — build a free (name -> website) reference table for
 * US healthcare facilities, used to resolve CMS org names to domains.
 *
 * CMS names the employer but has NO website field, so we join against two open
 * datasets that DO carry official websites:
 *   - OpenStreetMap via Overpass  (ODbL) — hospitals, clinics, doctors' offices;
 *     good clinic coverage, queried per state so we know the state.
 *   - Wikidata via SPARQL         (CC0)  — US hospitals with official website (P856);
 *     strong for large/named systems.
 *
 * Writes providers/temp/facility-websites.json: [{name, website, state, source}].
 * Idempotent per state (resumable); --refresh re-pulls everything.
 *
 * USAGE  node providers/pipeline/fetch-facility-websites.mjs [--refresh] [--states=CA,NY]
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const TEMP = resolve(ROOT, 'providers/temp');
const OUT = resolve(TEMP, 'facility-websites.json');

const STATES = ['AL','AK','AZ','AR','CA','CO','CT','DE','DC','FL','GA','HI','ID','IL','IN','IA',
  'KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND',
  'OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA','WV','WI','WY','PR'];

const args = Object.fromEntries(process.argv.slice(2).map((x) => {
  const m = x.match(/^--([^=]+)=(.*)$/); return m ? [m[1], m[2]] : [x.replace(/^--/, ''), true];
}));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rd = (p, fb) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : fb);

async function post(url, body, timeoutMs = 90000) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), timeoutMs);
  try {
    const r = await fetch(url, { method: 'POST', body, signal: c.signal, headers: { 'user-agent': 'endo-provider-directory/1.0 (public-good endometriosis finder)' } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally { clearTimeout(t); }
}

// ---- OpenStreetMap (per state) ----
async function osmState(st, attempt = 0) {
  const q = `[out:json][timeout:90];
area["ISO3166-2"="US-${st}"]->.a;
(node["amenity"~"^(hospital|clinic|doctors)$"]["website"](area.a);
 way["amenity"~"^(hospital|clinic|doctors)$"]["website"](area.a);
 node["healthcare"]["website"](area.a);
 way["healthcare"]["website"](area.a););
out tags;`;
  try {
    const j = await post('https://overpass-api.de/api/interpreter', q);
    return (j.elements || [])
      .filter((e) => e.tags && e.tags.name && e.tags.website)
      .map((e) => ({ name: e.tags.name, website: e.tags.website, state: st, source: 'osm' }));
  } catch (e) {
    if (attempt < 2) { await sleep(20000); return osmState(st, attempt + 1); }
    console.warn(`  ⚠ OSM ${st}: ${e.message}`);
    return [];
  }
}

// ---- Wikidata (one query, US hospitals with official website) ----
async function wikidata() {
  const q = `SELECT ?label ?site ?stLabel WHERE {
  ?h wdt:P31/wdt:P279* wd:Q16917 ; wdt:P17 wd:Q30 ; wdt:P856 ?site ; rdfs:label ?label .
  OPTIONAL { ?h wdt:P131* ?st . ?st wdt:P31 wd:Q35657 . ?st rdfs:label ?stLabel . FILTER(LANG(?stLabel)="en") }
  FILTER(LANG(?label)="en")
}`;
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 120000);
  try {
    const r = await fetch('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q), {
      signal: c.signal, headers: { accept: 'application/sparql-results+json', 'user-agent': 'endo-provider-directory/1.0' } });
    const j = await r.json();
    return (j.results.bindings || []).map((b) => ({
      name: b.label.value, website: b.site.value, state: b.stLabel ? b.stLabel.value : '', source: 'wikidata' }));
  } catch (e) { console.warn(`  ⚠ Wikidata: ${e.message}`); return []; }
  finally { clearTimeout(t); }
}

async function main() {
  mkdirSync(TEMP, { recursive: true });
  const existing = args.refresh ? [] : rd(OUT, []);
  const byKey = new Map(existing.map((e) => [`${e.source}|${e.name}|${e.website}`, e]));
  const doneStates = new Set(existing.filter((e) => e.source === 'osm').map((e) => e.state));

  const states = (args.states ? String(args.states).split(',') : STATES).map((s) => s.trim().toUpperCase());
  console.log(`[facility-websites] OSM: ${states.length} states (${doneStates.size} cached)`);
  for (const st of states) {
    if (doneStates.has(st) && !args.refresh) { continue; }
    const rows = await osmState(st);
    for (const r of rows) byKey.set(`${r.source}|${r.name}|${r.website}`, r);
    console.log(`  ${st}: ${rows.length}`);
    writeFileSync(OUT, JSON.stringify([...byKey.values()], null, 1) + '\n'); // checkpoint
    await sleep(2000); // be polite to the free Overpass instance
  }

  if (!existing.some((e) => e.source === 'wikidata') || args.refresh) {
    console.log('[facility-websites] Wikidata…');
    const wd = await wikidata();
    for (const r of wd) byKey.set(`${r.source}|${r.name}|${r.website}`, r);
    console.log(`  wikidata: ${wd.length}`);
  }

  const out = [...byKey.values()];
  writeFileSync(OUT, JSON.stringify(out, null, 1) + '\n');
  const osm = out.filter((e) => e.source === 'osm').length;
  console.log(`[facility-websites] ${out.length} facility→website pairs (osm ${osm}, wikidata ${out.length - osm}) → ${OUT}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
