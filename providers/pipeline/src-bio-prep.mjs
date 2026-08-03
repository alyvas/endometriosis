#!/usr/bin/env node
/**
 * src-bio-prep.mjs — stage the SRC surgeons who need a bio page into research batches.
 *
 * WHY BATCH BY EMPLOYER: bio URLs are found one health system at a time. All nine Cabell
 * Huntington surgeons live under one URL pattern, as do the Northwell campuses and the
 * AdventHealth sites. Grouping by (state, affiliation) means one researcher works out a site's
 * layout once and then reuses it, instead of twelve researchers each rediscovering it.
 *
 * WHO IS INCLUDED — every SRC-accredited surgeon we do not currently display:
 *   resolved    NPI confirmed from NPPES; needs only a bio page
 *   ambiguous   NPI is PROVISIONAL — several NPPES candidates, or one that did not clear the
 *               scoring threshold. The bio page is the better disambiguator, so these are
 *               researched too, and the researcher is asked which candidate the page supports.
 *   unresolved  no NPI at all. Included because a bio page usually prints the full legal name,
 *               which is what NPPES resolution was missing.
 *   heldNoBio   already in the directory with an NPI, but no bio page was ever found.
 *
 * USAGE  node providers/pipeline/src-bio-prep.mjs [--size=15]
 */
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const IN = resolve(ROOT, 'providers/pipeline/data/src-surgeon-npi.json');
const DIR = resolve(ROOT, 'providers/temp/src-bio');
const SIZE = Number((process.argv.find((a) => a.startsWith('--size=')) || '--size=15').split('=')[1]);

function main() {
  if (!existsSync(IN)) { console.error(`[src-bio-prep] run resolve-src-surgeons.mjs first — missing ${IN}`); process.exit(1); }
  const doc = JSON.parse(readFileSync(IN, 'utf8'));

  const rows = [
    ...doc.resolved.map((r) => ({
      npi: r.npi, npi_status: 'confirmed', name: r.src.name,
      city: r.src.city, state: r.src.state, affiliation: r.src.affiliation,
      contexts: r.src.contexts, nppes_city: `${r.nppes.city}, ${r.nppes.state}`,
    })),
    ...doc.ambiguous.map((r) => ({
      npi: r.candidates[0]?.npi || '', npi_status: 'provisional', name: r.src.name,
      city: r.src.city, state: r.src.state, affiliation: r.src.affiliation,
      contexts: r.src.contexts,
      npi_candidates: r.candidates.map((c) => ({ npi: c.npi, name: c.name, credential: c.credential, taxonomy: c.taxonomyDesc, city: `${c.city}, ${c.state}` })),
    })),
    ...doc.unresolved.map((r) => ({
      npi: '', npi_status: 'none', name: r.src.name,
      city: r.src.city, state: r.src.state, affiliation: r.src.affiliation, contexts: r.src.contexts,
    })),
    ...doc.heldNoBio.map((r) => ({
      npi: r.npi, npi_status: 'confirmed', name: r.name,
      city: r.city.split(',')[0].trim(), state: r.city.split(',')[1]?.trim() || '',
      affiliation: r.affiliation, contexts: r.contexts, already_in_directory: r.file,
    })),
  ];

  // Sort so one employer's surgeons land in one batch wherever the chunking allows.
  rows.sort((a, b) => (a.state || '').localeCompare(b.state || '')
    || (a.affiliation || '').localeCompare(b.affiliation || '')
    || a.name.localeCompare(b.name));

  rmSync(DIR, { recursive: true, force: true });
  mkdirSync(DIR, { recursive: true });
  const batches = [];
  for (let i = 0; i < rows.length; i += SIZE) batches.push(rows.slice(i, i + SIZE));
  batches.forEach((b, i) => writeFileSync(resolve(DIR, `batch-${i + 1}.json`), JSON.stringify(b, null, 2) + '\n'));

  const byStatus = rows.reduce((m, r) => ({ ...m, [r.npi_status]: (m[r.npi_status] || 0) + 1 }), {});
  console.log(`[src-bio-prep] ${rows.length} surgeons need a bio page — ${JSON.stringify(byStatus)}`);
  console.log(`[src-bio-prep] wrote ${batches.length} batches of up to ${SIZE} to providers/temp/src-bio/`);
  batches.forEach((b, i) => console.log(`   batch-${i + 1}  ${b.length}  ${[...new Set(b.map((r) => r.state))].join(' ')}`));
}
main();
