#!/usr/bin/env node
/**
 * fetch-cms-facilities.mjs — second CMS employer source: hospital affiliations.
 *
 * CMS "Facility Affiliation" (27ea-46a8, ~2.26M rows) maps NPI -> facility CCN,
 * and "Hospital General Information" (xubh-q36u) maps CCN -> hospital name /
 * address / phone. Together they name an employer for providers the Doctors &
 * Clinicians group-practice field leaves blank (~20% lift in sampling).
 *
 * Streams the bulk CSVs (paging 2.26M rows over the JSON API would take hours)
 * and keeps only rows whose NPI is in our discovery queue.
 *
 * Public domain (CMS), free, no ToS restriction.
 * Writes providers/temp/cms-facility-affiliations.json.
 *
 * USAGE  node providers/pipeline/fetch-cms-facilities.mjs [--refresh]
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const TEMP = resolve(ROOT, 'providers/temp');
const OUT = resolve(TEMP, 'cms-facility-affiliations.json');
const AFFIL_CSV = 'https://data.cms.gov/provider-data/sites/default/files/resources/b7c4080ae144663e43353a9c35cd3f53_1782750576/Facility_Affiliation.csv';
const HOSP_CSV = 'https://data.cms.gov/provider-data/sites/default/files/resources/893c372430d9d71a1c52737d01239d47_1777413958/Hospital_General_Information.csv';

const args = Object.fromEntries(process.argv.slice(2).map((x) => {
  const m = x.match(/^--([^=]+)=(.*)$/); return m ? [m[1], m[2]] : [x.replace(/^--/, ''), true];
}));

// Quote-aware CSV line split (facility names contain commas).
function splitCsv(line) {
  const out = []; let cell = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"' && q && line[i + 1] === '"') { cell += '"'; i++; }
    else if (c === '"') q = !q;
    else if (c === ',' && !q) { out.push(cell); cell = ''; }
    else cell += c;
  }
  out.push(cell);
  return out;
}

async function streamCsv(url, onRow, label) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${label}: HTTP ${res.status}`);
  const rl = createInterface({ input: Readable.fromWeb(res.body), crlfDelay: Infinity });
  let header = null, n = 0;
  for await (const line of rl) {
    if (!line.trim()) continue;
    const cells = splitCsv(line);
    if (!header) { header = cells.map((h) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')); continue; }
    onRow(Object.fromEntries(header.map((h, i) => [h, (cells[i] || '').trim()])));
    if (++n % 250000 === 0) process.stdout.write(`\r  ${label}: ${n} rows`);
  }
  process.stdout.write(`\r  ${label}: ${n} rows\n`);
}

async function main() {
  if (existsSync(OUT) && !args.refresh) { console.log(`[cms-fac] ${OUT} exists — use --refresh.`); return; }
  mkdirSync(TEMP, { recursive: true });

  // Our queue NPIs (the MD/DO discovery queue).
  const man = JSON.parse(readFileSync(resolve(TEMP, 'discovery-chunks/manifest.json'), 'utf8'));
  const want = new Set();
  for (const c of man.chunks) for (const t of JSON.parse(readFileSync(resolve(TEMP, `discovery-chunks/${c}`), 'utf8'))) want.add(String(t.npi));
  console.log(`[cms-fac] queue NPIs: ${want.size}`);

  // 1) CCN -> hospital identity (small file, load first).
  const hosp = new Map();
  await streamCsv(HOSP_CSV, (r) => {
    const ccn = r.facility_id || r.provider_id || '';
    if (ccn) hosp.set(ccn, { name: r.facility_name || '', city: r.citytown || r.city || '', state: r.state || '', phone: r.telephone_number || '', type: r.hospital_type || '' });
  }, 'hospitals');
  console.log(`[cms-fac] hospitals indexed: ${hosp.size}`);

  // 2) NPI -> CCNs, filtered to our queue.
  const byNpi = new Map();
  await streamCsv(AFFIL_CSV, (r) => {
    const npi = String(r.npi || '');
    if (!want.has(npi)) return;
    const ccn = r.facility_affiliations_certification_number || '';
    if (!ccn) return;
    const e = byNpi.get(npi) || { npi, facilities: [] };
    if (!e.facilities.some((f) => f.ccn === ccn)) {
      const h = hosp.get(ccn);
      e.facilities.push({ ccn, facility_type: r.facility_type || '', name: h ? h.name : '', city: h ? h.city : '', state: h ? h.state : '', phone: h ? h.phone : '' });
    }
    byNpi.set(npi, e);
  }, 'affiliations');

  const out = [...byNpi.values()];
  writeFileSync(OUT, JSON.stringify(out, null, 1) + '\n');
  const named = out.filter((e) => e.facilities.some((f) => f.name)).length;
  console.log(`[cms-fac] ${out.length} of our NPIs have a facility affiliation (${named} with a resolved hospital name) → ${OUT}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
