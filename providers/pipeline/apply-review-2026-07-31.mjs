#!/usr/bin/env node
/**
 * apply-review-2026-07-31.mjs — merge the human's rulings on the `verify2` round back into
 * the runtime files (owner directive 2026-07-31, workbook `endoscreen-review.xlsx`).
 *
 * WHY A SECOND SCRIPT RATHER THAN A FLAG ON apply-review-xlsx.mjs. The 2026-07-30 workbook
 * and this one share a purpose but not a schema, and one column is actively dangerous to
 * share. In the earlier sheet `fellowships` was a column the reviewer EDITED, so that script
 * writes it back. Here the `fellowship` column is a PREFILL of the badge each provider
 * carried BEFORE the verify2 pass ran — for five providers it still reads "MIGS" where
 * verification stripped it. Running the old merge over this sheet would silently restore the
 * exact badges the verification just removed. So this script reads FOUR columns and no others:
 *
 *   npi          the join key (10 digits; rows without one are roster additions, see below)
 *   decision     yes / YES  → display   ·   NO → never display
 *   treats_endo  yes        → tick the endometriosis box (see below)
 *   notes        free text; two phrases are load-bearing (see below)
 *
 * `fellowship`, `url`, `provider_name`, `city_state`, `why_flagged` and `evidence` are
 * IGNORED — they are prefilled context for the human, not rulings, and writing them back
 * would let a stale prefill overwrite verified data.
 *
 * THE THREE THINGS A RULING CAN DO:
 *  1 `decision`  → review_status 'kept' | 'dropped' + review_ruled_by:'human'. A 'kept'
 *    record is displayable ON THAT BASIS ALONE — build-final.mjs admits it even with no MIGS
 *    fellowship and no endometriosis flag, which is the whole point: 72 of the 78 kept
 *    providers have neither, and without that rule the reviewer's "yes" would do nothing.
 *  2 `treats_endo:'yes'` → sets `endometriosis_focus` where the record has NO endo flag at
 *    all, stamped `endo_method:'human-review'` so it is never mistaken for a bio-quoted
 *    confirmation. It only ever ADDS; a bio-quoted flag carries its own provenance and is
 *    never cleared from here. Providers ruled 'yes' with `treats_endo:'no'` do NOT get the
 *    box ticked (owner directive) — they are displayed purely on the human ruling and sort
 *    last.
 *  3 `notes` → two phrases are read, everything else is kept verbatim as `review_note`:
 *      "current fellow"                → current_fellow:true. Fellowship not yet completed,
 *                                        so the record moves to providers.currently-fellows.json
 *                                        to be re-checked after graduation, not discarded.
 *      /minimally invasive/            → minimally_invasive_surgery:true. A display-only
 *                                        service badge; it confers no display eligibility.
 *
 * ROWS WITHOUT AN NPI are the reviewer's ADDITIONS — roster URLs naming providers not yet in
 * the directory. They cannot be merged here (a provider record is built from NPPES, so each
 * name needs an NPI match and a bio fetch first). This script extracts them to
 * data/review-additions-2026-07-31.json as a worklist and reports the count.
 *
 * USAGE  node providers/pipeline/apply-review-2026-07-31.mjs [xlsx] [--sheet=review] [--dry-run]
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const DRY = args.includes('--dry-run');
const SHEET = (args.find((a) => a.startsWith('--sheet=')) || '--sheet=review').split('=')[1];
const XLSX = resolve(ROOT, args.find((a) => !a.startsWith('--')) || 'endoscreen-review.xlsx');
const RULED_AT = '2026-07-31';

const FILES = ['final', 'to-review', 'urls', 'error-urls', 'no-url', 'currently-fellows']
  .map((n) => ({ name: n, path: resolve(ROOT, `providers/runtime/providers.${n}.json`) }));
const ADDITIONS = resolve(ROOT, 'providers/pipeline/data/review-additions-2026-07-31.json');

// Matched on the FIRST word, case-insensitively, so a reviewer who appends context
// ("yes — director of the endo center") is still understood. Anything else is a HARD
// ERROR: a decision is never guessed at.
const DECISION = new Map(Object.entries({
  yes: 'kept', good: 'kept', keep: 'kept', fix: 'kept',
  no: 'dropped', drop: 'dropped',
  skip: 'pending', '': 'pending',
}));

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
    row['_row'] = r
    out.append(row)
json.dump(out, sys.stdout)
`;
  return JSON.parse(execFileSync('python3', ['-c', py], { maxBuffer: 1 << 28 }).toString());
}

const hasEndoFlag = (p) => !!(p.verified || p.endometriosis_focus
  || p.performs_endometriosis_excision || p.endometriosis_center_of_excellence);

function main() {
  if (!existsSync(XLSX)) { console.error(`[apply-review] not found: ${XLSX}`); process.exit(1); }
  const all = readSheet();
  const rows = all.filter((r) => /^\d{10}$/.test(String(r.npi || '').trim()));
  const additions = all.filter((r) => !/^\d{10}$/.test(String(r.npi || '').trim())
    && (String(r.notes || '').trim() || String(r.url || '').trim()));
  console.log(`[apply-review] ${SHEET}: ${all.length} rows · ${rows.length} with an NPI · ${additions.length} roster additions`);

  // ---- validate EVERYTHING before writing anything ----
  const errors = [], byNpi = new Map();
  for (const r of rows) {
    const npi = String(r.npi).trim();
    if (byNpi.has(npi)) { errors.push(`row ${r._row}: duplicate NPI ${npi}`); continue; }
    const word = String(r.decision || '').trim().split(/[\s;,—-]+/)[0].toLowerCase();
    if (!DECISION.has(word)) { errors.push(`row ${r._row} ${npi} ${r.provider_name}: unrecognized decision "${r.decision}"`); continue; }
    const endo = String(r.treats_endo || '').trim().toLowerCase();
    if (!['yes', 'no', ''].includes(endo)) { errors.push(`row ${r._row} ${npi}: unrecognized treats_endo "${r.treats_endo}"`); continue; }
    byNpi.set(npi, { row: r, status: DECISION.get(word), treatsEndo: endo === 'yes' });
  }
  if (errors.length) {
    console.error(`[apply-review] ABORT — ${errors.length} unrecognized value(s); nothing written:`);
    for (const e of errors.slice(0, 20)) console.error('   ' + e);
    process.exit(1);
  }

  const docs = FILES.map((f) => ({ ...f, doc: existsSync(f.path) ? JSON.parse(readFileSync(f.path, 'utf8')) : null }))
    .filter((f) => f.doc);
  const stats = { kept: 0, dropped: 0, pending: 0, notFound: 0, endoTicked: 0, misSet: 0, fellows: 0 };
  const seen = new Set();

  for (const { doc } of docs) {
    for (const p of doc.providers || []) {
      const hit = byNpi.get(String(p.npi));
      if (!hit) continue;
      seen.add(String(p.npi));
      const { row, status, treatsEndo } = hit;
      const notes = String(row.notes || '').trim();

      p.review_status = status;
      if (status === 'pending') continue;                    // untouched, still queued
      p.review_ruled_by = 'human';
      p.review_ruled_at = RULED_AT;
      p.review_round = 'verify2-2026-07-31';
      if (notes) p.review_note = notes;

      // A current fellow has not COMPLETED the fellowship, so the badge is premature — but
      // they are a future specialist, not a rejection. The flag routes them to their own file.
      if (/^current fellow$/i.test(notes)) { p.current_fellow = true; stats.fellows++; }
      // Minimally-invasive surgery is a SERVICE the reviewer observed on the page. Display
      // only — it never confers display eligibility (that comes from the ruling itself).
      if (/minimally invasive/i.test(notes) && !p.minimally_invasive_surgery) {
        p.minimally_invasive_surgery = true;
        stats.misSet++;
      }

      if (status === 'dropped') { stats.dropped++; continue; }
      stats.kept++;

      // ADD-ONLY: tick the endo box where the reviewer says yes and the record has none.
      // Never clears a bio-quoted flag, which carries its own quote + source.
      if (treatsEndo && !hasEndoFlag(p)) {
        p.endometriosis_focus = true;
        p.endo_method = 'human-review';
        p.endo_source = p.endo_source || String(row.url || '') || undefined;
        p.endo_confirmed_at = RULED_AT;
        stats.endoTicked++;
      }
    }
  }
  stats.pending = [...byNpi.values()].filter((v) => v.status === 'pending').length;
  const missing = [...byNpi.keys()].filter((n) => !seen.has(n));
  stats.notFound = missing.length;

  console.log(`[apply-review] kept ${stats.kept} · dropped ${stats.dropped} · left pending ${stats.pending} · NPI not in any file ${stats.notFound}${stats.notFound ? ' (' + missing.slice(0, 5).join(',') + ')' : ''}`);
  console.log(`[apply-review] endo box ticked ${stats.endoTicked} · minimally-invasive service flag set ${stats.misSet} · current fellows marked ${stats.fellows}`);
  console.log('[apply-review] fellowships NOT touched — the sheet\'s `fellowship` column is a pre-verification prefill, not a ruling.');

  if (DRY) { console.log('[apply-review] DRY RUN — no files written.'); return; }
  for (const { path, doc } of docs) writeFileSync(path, JSON.stringify(doc, null, 2) + '\n');
  writeFileSync(ADDITIONS, JSON.stringify({
    generatedAt: RULED_AT,
    source: 'endoscreen-review.xlsx (sheet `review`) — rows the reviewer added, which carry no NPI',
    note: 'Names + roster URLs only. Each needs an NPPES match and a bio fetch before it can become a provider record.',
    rows: additions.map((r) => ({ sheetRow: r._row, url: r.url || '', notes: r.notes || '' })),
  }, null, 2) + '\n');
  console.log(`[apply-review] wrote runtime files + ${additions.length} roster additions → ${ADDITIONS.replace(ROOT + '/', '')}`);
  console.log('[apply-review] Now run build-final.mjs, then data-integrity.mjs.');
}
main();
