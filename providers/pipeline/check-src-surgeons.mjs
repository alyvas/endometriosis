#!/usr/bin/env node
/**
 * check-src-surgeons.mjs — audit every SRC-accredited surgeon against our provider directory.
 *
 * WHY: SRC accredits both FACILITIES ("Center of Excellence") and INDIVIDUAL SURGEONS
 * ("Master Surgeon" / "Surgeon of Excellence"). An endometriosis finder that lists the
 * facility but not the accredited surgeon working inside it is missing the person a patient
 * actually needs to book. Two kinds of surgeon name appear in the SRC export and BOTH count:
 *   1. an entry whose own title is a person   — "Muhammad Siddique Tariq Qureshi, MD"
 *   2. names under a facility's "Surgeon of Excellence:" block
 *
 * INPUT: text extracted from SRC's Find-a-Provider export, filtered to
 * United States + Minimally Invasive Gynecology:
 *     pdftotext -layout "SRC Find a Provider ....pdf" providers/pipeline/data/src-providers.txt
 *
 * OUTPUT: a three-way split written to data/src-surgeon-audit.json —
 *   displayed  already in providers.final.json (nothing to do)
 *   held       in the directory but NOT displayed (says which file and why)
 *   missing    not in any runtime file at all
 * Nothing is merged. Per owner directive 2026-08-01 the missing/held names are REPORTED for
 * review first, because admission still requires an NPI and a confirmed bio page.
 *
 * USAGE  node providers/pipeline/check-src-surgeons.mjs [--txt=path]
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSrc, nameKey } from './src-provider-lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const TXT = resolve(ROOT, (process.argv.find((a) => a.startsWith('--txt=')) || '--txt=providers/pipeline/data/src-providers.txt').split('=')[1]);
const OUT = resolve(ROOT, 'providers/pipeline/data/src-surgeon-audit.json');

/*
 * The SRC text parser (parseSrc / nameKey / looksLikePerson) lives in src-provider-lib.mjs so
 * that resolve-src-surgeons.mjs reads the export exactly the same way. See that file for the
 * format and its two page-break gotchas.
 */

function main() {
  if (!existsSync(TXT)) {
    console.error(`[src-surgeons] not found: ${TXT}\n  Generate it with:\n    pdftotext -layout "<SRC export>.pdf" ${TXT.replace(ROOT + '/', '')}`);
    process.exit(1);
  }
  const srcPeople = parseSrc(readFileSync(TXT, 'utf8'));

  const FILES = ['final', 'to-review', 'urls', 'error-urls', 'no-url', 'currently-fellows'];
  const dir = new Map();
  for (const f of FILES) {
    const p = resolve(ROOT, `providers/runtime/providers.${f}.json`);
    if (!existsSync(p)) continue;
    for (const rec of JSON.parse(readFileSync(p, 'utf8')).providers) {
      const k = nameKey(rec.name);
      if (k && !dir.has(k)) dir.set(k, { ...rec, _file: f });
    }
  }

  const displayed = [], held = [], missing = [];
  for (const s of srcPeople) {
    const hit = dir.get(s.key);
    const state = (s.addr.match(/,\s*([A-Za-z ]+),\s*\d{5}/) || [])[1] || '';
    const row = { name: s.name, state: state.trim(), contexts: s.contexts };
    if (!hit) { missing.push(row); continue; }
    row.npi = hit.npi; row.file = hit._file; row.city = `${hit.city}, ${hit.state}`;
    row.bio_url = hit.bio_url || '';
    row.fellowships = hit.fellowships || [];
    if (hit._file === 'final') displayed.push(row);
    else {
      row.why = !hit.bio_url ? 'NO BIO PAGE'
        : hit.bio_error ? `bio URL errored (${(hit.bio_error || {}).reason || 'error'})`
        : hit.review_status === 'dropped' ? 'human-ruled dropped'
        : hit.review_status === 'pending' ? 'awaiting adjudication'
        : hit.current_fellow ? 'still in fellowship'
        : 'has a working bio URL but no MIGS/endo signal was confirmed from it';
      held.push(row);
    }
  }

  const noBio = held.filter((h) => h.why === 'NO BIO PAGE');
  console.log(`[src-surgeons] ${srcPeople.length} SRC-accredited surgeons parsed`);
  console.log(`   ✓ already displayed in final.json : ${displayed.length}`);
  console.log(`   ~ in the directory, NOT displayed : ${held.length}   (of which NO BIO PAGE: ${noBio.length})`);
  console.log(`   ✗ not in any runtime file         : ${missing.length}`);

  const byWhy = {};
  for (const h of held) byWhy[h.why] = (byWhy[h.why] || 0) + 1;
  console.log('\n   held, by reason:');
  for (const [k, v] of Object.entries(byWhy).sort((a, b) => b[1] - a[1])) console.log(`     ${String(v).padStart(3)}  ${k}`);

  const byState = {};
  for (const m of missing) byState[m.state || '?'] = (byState[m.state || '?'] || 0) + 1;
  console.log('\n   missing, by state:');
  for (const [k, v] of Object.entries(byState).sort((a, b) => b[1] - a[1])) console.log(`     ${String(v).padStart(3)}  ${k}`);

  writeFileSync(OUT, JSON.stringify({
    generatedAt: '2026-08-01',
    source: 'https://www.surgicalreview.org/find-a-provider/ (US + Minimally Invasive Gynecology)',
    note: 'NOTHING IS MERGED FROM THIS FILE. Admission still needs an NPI and a confirmed bio page.',
    counts: { parsed: srcPeople.length, displayed: displayed.length, held: held.length, missing: missing.length, heldWithNoBioPage: noBio.length },
    displayed, held, missing,
  }, null, 2) + '\n');
  console.log(`\n[src-surgeons] wrote ${OUT.replace(ROOT + '/', '')}`);
}
main();
