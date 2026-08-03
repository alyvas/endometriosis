#!/usr/bin/env node
/**
 * apply-review-xlsx.mjs — merge a human's rulings from the review workbook back into the
 * runtime files (owner directive 2026-07-30).
 *
 * THE HUMAN IS THE TOP OF THE TRUST HIERARCHY. Every other pass in this pipeline is a
 * machine read that can be re-derived; a ruling typed into the workbook cannot. So this
 * script stamps `review_status` to 'kept' or 'dropped' and `review_ruled_by:'human'`, and
 * apply-audit-split.mjs is required to leave those records alone forever after.
 *
 * READS ONLY the `npi` column plus the editable columns. Anything else the reviewer typed
 * (or accidentally reordered/sorted) is ignored, so the merge cannot be corrupted by
 * incidental spreadsheet edits.
 *
 * DECISION VOCABULARY — matched case-insensitively on the FIRST word, so a reviewer who
 * appends context ("GOOD; Director of MIGS Fellowship") is still understood:
 *   GOOD / KEEP  → display: review_status 'kept', corrected fields applied
 *   NO / DROP    → never display: review_status 'dropped'
 *   FIX          → same as GOOD (the corrections are in the row either way)
 *   SKIP / blank → left 'pending'
 * An unrecognized decision is a HARD ERROR — it is never guessed at.
 *
 * `hospital` is written to `practice` only when it looks like an institution name. The
 * column was pre-filled with a heuristic guess, and ~30% of those are bare domains
 * ("apogeewomenshealth.com"); printing one on a patient-facing card is worse than blank.
 *
 * USAGE  node providers/pipeline/apply-review-xlsx.mjs [xlsx] [--sheet=1-disputed] [--dry-run]
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const DRY = args.includes('--dry-run');
const SHEET = (args.find((a) => a.startsWith('--sheet=')) || '--sheet=1-disputed').split('=')[1];
const XLSX = resolve(ROOT, args.find((a) => !a.startsWith('--')) || 'endoscreen-provider-review.xlsx');

const FILES = ['final', 'to-review', 'urls', 'error-urls', 'no-url', 'currently-fellows']
  .map((n) => ({ name: n, path: resolve(ROOT, `providers/runtime/providers.${n}.json`) }));

// The finder surfaces four fellowships (2026-07-30). Everything else stays out of the data.
const FELLOWSHIP_MAP = new Map(Object.entries({
  'migs': ['MIGS'],
  'fpmrs': ['FPMRS'],
  'rei': ['REI'],
  'migs + fpmrs': ['MIGS', 'FPMRS'],
  'fpmrs + migs': ['MIGS', 'FPMRS'],
  'migs + rei': ['MIGS', 'REI'],
  'rei + migs': ['MIGS', 'REI'],
  'pediatric and adolescent gynecology': ['PAG'],
  'pediatric/adolescent gynecologist': ['PAG'],
  'pediatric / adolescent gynecology': ['PAG'],
  'pag': ['PAG'],
  'none': [],
  '': null,   // blank = leave the record's existing fellowships untouched
}));
const DECISION = new Map(Object.entries({
  good: 'kept', keep: 'kept', fix: 'kept',
  no: 'dropped', drop: 'dropped',
  skip: 'pending', '': 'pending',
}));
// An institution name, not a bare domain the prefill guessed.
const looksLikeDomain = (s) => /^[a-z0-9.-]+\.(com|org|net|edu|gov|health|care|us|io)$/i.test(s.trim());

/** Read the sheet via python/openpyxl — no JS xlsx dependency in this repo. */
function readSheet() {
  const py = `
import json, sys
from openpyxl import load_workbook
wb = load_workbook(${JSON.stringify(XLSX)}, data_only=True)
ws = wb[${JSON.stringify(SHEET)}]
hdr = [c.value for c in ws[1]]
out = []
for r in range(2, ws.max_row + 1):
    row = {}
    for i, h in enumerate(hdr):
        if not h: continue
        v = ws.cell(r, i + 1).value
        row[h] = '' if v is None else str(v).strip()
    out.append(row)
json.dump(out, sys.stdout)
`;
  return JSON.parse(execFileSync('python3', ['-c', py], { maxBuffer: 1 << 28 }).toString());
}

function main() {
  if (!existsSync(XLSX)) { console.error(`[apply-review] not found: ${XLSX}`); process.exit(1); }
  const rows = readSheet().filter((r) => /^\d{10}$/.test(String(r.npi || '').trim()));
  console.log(`[apply-review] ${SHEET}: ${rows.length} rows with a valid NPI`);

  // Validate everything BEFORE writing anything.
  const errors = [], byNpi = new Map();
  for (const r of rows) {
    const npi = String(r.npi).trim();
    if (byNpi.has(npi)) { errors.push(`duplicate NPI in sheet: ${npi}`); continue; }
    const word = String(r.decision || '').trim().split(/[\s;,]+/)[0].toLowerCase();
    if (!DECISION.has(word)) { errors.push(`${npi} ${r.name}: unrecognized decision "${r.decision}"`); continue; }
    const fkey = String(r.fellowships || '').trim().toLowerCase();
    if (!FELLOWSHIP_MAP.has(fkey)) { errors.push(`${npi} ${r.name}: unrecognized fellowship "${r.fellowships}"`); continue; }
    byNpi.set(npi, { row: r, status: DECISION.get(word), fellowships: FELLOWSHIP_MAP.get(fkey) });
  }
  if (errors.length) {
    console.error(`[apply-review] ABORT — ${errors.length} unrecognized value(s); nothing written:`);
    for (const e of errors.slice(0, 20)) console.error('   ' + e);
    process.exit(1);
  }

  const docs = FILES.map((f) => ({ ...f, doc: existsSync(f.path) ? JSON.parse(readFileSync(f.path, 'utf8')) : null }))
    .filter((f) => f.doc);
  const stats = { kept: 0, dropped: 0, pending: 0, notFound: 0,
                  fellowshipChanged: 0, practiceSet: 0, practiceSkipped: 0, contactChanged: 0 };
  const seen = new Set();

  for (const { doc } of docs) {
    for (const p of doc.providers || []) {
      const hit = byNpi.get(String(p.npi));
      if (!hit) continue;
      seen.add(String(p.npi));
      const { row, status, fellowships } = hit;

      p.review_status = status;
      if (status === 'pending') continue;          // untouched, still queued
      p.review_ruled_by = 'human';
      p.review_ruled_at = '2026-07-30';
      if (row.note) p.review_note = row.note;
      if (status === 'dropped') { stats.dropped++; continue; }
      stats.kept++;

      if (fellowships) {
        const before = JSON.stringify(p.fellowships || []);
        p.fellowships = fellowships;
        p.fellowship_source = 'human-review';
        if (JSON.stringify(fellowships) !== before) stats.fellowshipChanged++;
      }
      // treats_endo: only ever ADDS a human confirmation; never silently clears a
      // bio-quoted flag, which carries its own provenance.
      if (row.treats_endo === 'yes' && !p.endometriosis_focus
          && !p.performs_endometriosis_excision && !p.endometriosis_center_of_excellence) {
        p.endometriosis_focus = true;
        p.endo_method = 'human-review';
      }
      for (const [col, field] of [['city', 'city'], ['state', 'state'], ['phone', 'phone'], ['bio_url', 'bio_url']]) {
        const v = String(row[col] || '').trim();
        if (v && v !== String(p[field] || '')) { p[field] = v; stats.contactChanged++; }
      }
      if (row.bio_url && row.bio_url !== p.endo_source && p.endo_source) p.endo_source = row.bio_url;
      const hosp = String(row.hospital || '').trim();
      if (hosp && !looksLikeDomain(hosp)) { p.practice = hosp; stats.practiceSet++; }
      else if (hosp) stats.practiceSkipped++;
      // Keep the flat primary location and locations[0] in agreement.
      if (Array.isArray(p.locations) && p.locations.length) {
        Object.assign(p.locations[0], { city: p.city, state: p.state, phone: p.phone });
        p.states = [...new Set(p.locations.map((l) => l.state).filter(Boolean))];
      }
    }
  }
  stats.pending = [...byNpi.values()].filter((v) => v.status === 'pending').length;
  stats.notFound = [...byNpi.keys()].filter((n) => !seen.has(n)).length;

  console.log(`[apply-review] kept ${stats.kept} · dropped ${stats.dropped} · left pending ${stats.pending} · NPI not in any file ${stats.notFound}`);
  console.log(`[apply-review] fellowships changed ${stats.fellowshipChanged} · practice set ${stats.practiceSet} (skipped ${stats.practiceSkipped} bare domains) · contact fields changed ${stats.contactChanged}`);

  if (DRY) { console.log('[apply-review] DRY RUN — no files written.'); return; }
  for (const { path, doc } of docs) writeFileSync(path, JSON.stringify(doc, null, 2) + '\n');
  console.log('[apply-review] wrote runtime files. Now run build-final.mjs, then data-integrity.mjs.');
}
main();
