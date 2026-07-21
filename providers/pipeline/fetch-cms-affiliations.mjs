#!/usr/bin/env node
/**
 * fetch-cms-affiliations.mjs — pull the employer/facility for each OB/GYN clinician
 * from CMS "Doctors and Clinicians" (Provider Data Catalog, dataset mj5m-pzi6).
 *
 * WHY: NPPES NPI-1 records carry NO organization name (verified: 0 of 21,151), so
 * we can't tell where a provider works. CMS DAC does — keyed by NPI it gives
 * facility_name + org_pac_id + address + phone. That employer is what lets us
 * resolve a provider to their health system's provider directory, instead of
 * running a per-provider web search.
 *
 * Public domain (CMS), free, no ToS restriction. Paginated JSON API filtered to
 * OB/GYN primary specialty (~66k rows) rather than the ~2.9M-row national CSV.
 * Idempotent: writes providers/temp/cms-affiliations.json; --refresh re-pulls.
 *
 * USAGE  node providers/pipeline/fetch-cms-affiliations.mjs [--refresh] [--page=500]
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = resolve(ROOT, 'providers/temp/cms-affiliations.json');
const BASE = 'https://data.cms.gov/provider-data/api/1/datastore/query/mj5m-pzi6/0';
const SPECIALTIES = ['OBSTETRICS/GYNECOLOGY', 'GYNECOLOGICAL ONCOLOGY'];

const args = Object.fromEntries(process.argv.slice(2).map((x) => {
  const m = x.match(/^--([^=]+)=(.*)$/); return m ? [m[1], m[2]] : [x.replace(/^--/, ''), true];
}));
const PAGE = parseInt(args.page || '500', 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url, attempt = 0) {
  const c = new AbortController();
  const timer = setTimeout(() => c.abort(), 30000);
  try {
    const r = await fetch(url, { signal: c.signal, headers: { accept: 'application/json' } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } catch (e) {
    if (attempt >= 4) throw e;
    await sleep(800 * 2 ** attempt);
    return getJson(url, attempt + 1);
  } finally { clearTimeout(timer); }
}

async function fetchSpecialty(spec) {
  const cond = `&conditions[0][property]=pri_spec&conditions[0][operator]==&conditions[0][value]=${encodeURIComponent(spec)}`;
  const first = await getJson(`${BASE}?limit=1&count=true${cond}`);
  const total = first.count || 0;
  console.log(`  ${spec}: ${total} rows`);
  const rows = [];
  for (let offset = 0; offset < total; offset += PAGE) {
    const j = await getJson(`${BASE}?limit=${PAGE}&offset=${offset}${cond}`);
    rows.push(...(j.results || []));
    if (offset % (PAGE * 20) === 0) process.stdout.write(`\r    ${rows.length}/${total}`);
    await sleep(120); // be polite to the free gov API
  }
  process.stdout.write(`\r    ${rows.length}/${total}\n`);
  return rows;
}

async function main() {
  if (existsSync(OUT) && !args.refresh) { console.log(`[cms] ${OUT} exists — use --refresh to re-pull.`); return; }
  mkdirSync(dirname(OUT), { recursive: true });
  console.log('[cms] fetching Doctors & Clinicians (OB/GYN slice)…');
  const all = [];
  for (const spec of SPECIALTIES) all.push(...await fetchSpecialty(spec));

  // One provider has a row per practice location. Collapse to NPI -> the distinct
  // employers we saw, preferring rows that actually name a facility.
  const byNpi = new Map();
  for (const r of all) {
    const npi = String(r.npi || '');
    if (!/^\d{10}$/.test(npi)) continue;
    const e = byNpi.get(npi) || { npi, name: [r.provider_first_name, r.provider_last_name].filter(Boolean).join(' '), cred: r.cred || '', pri_spec: r.pri_spec || '', orgs: [] };
    if (r.facility_name) {
      const key = `${r.org_pac_id || ''}|${r.facility_name}`;
      if (!e.orgs.some((o) => o.key === key)) {
        e.orgs.push({ key, org_pac_id: r.org_pac_id || '', facility_name: r.facility_name,
          city: r.citytown || '', state: r.state || '', phone: r.telephone_number || '', members: Number(r.num_org_mem) || 0 });
      }
    }
    byNpi.set(npi, e);
  }
  const out = [...byNpi.values()];
  writeFileSync(OUT, JSON.stringify(out, null, 1) + '\n');
  const withOrg = out.filter((e) => e.orgs.length).length;
  console.log(`[cms] ${all.length} rows → ${out.length} clinicians (${withOrg} with a named facility) → ${OUT}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
