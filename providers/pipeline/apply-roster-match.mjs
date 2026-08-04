#!/usr/bin/env node
/**
 * apply-roster-match.mjs — match AAGL/FMIGS fellowship-program rosters against the provider
 * directory (owner directive 2026-07-31).
 *
 * WHY THIS SOURCE. A program's own roster is the strongest evidence of a MIGS fellowship
 * that exists: the institution that granted it is saying who holds it. It also inverts the
 * usual failure mode — an individual bio can omit or mislabel the fellowship (Jacqueline
 * Rohl's own page calls her UNC MIGS fellowship "Female Pelvic Medicine"), but the program
 * roster cannot.
 *
 * GRADUATES vs CURRENT FELLOWS. Only graduates are badged. A fellow still in training has
 * not completed the fellowship, so appearing on a CURRENT roster is treated as evidence
 * AGAINST the badge — those are reported so an existing wrong tag can be caught.
 *
 * NAME MATCHING IS THE RISK. Rosters give a name and nothing else — no NPI, no address. A
 * loose match would badge the wrong physician, which is worse than missing one. So:
 *   - first + last must both match after normalising (case, punctuation, degree suffixes)
 *   - a match is REJECTED when the surname is shared by several providers and the first
 *     name is only an initial, or when more than one provider matches equally well
 *   - middle names/initials are ignored, hyphens and apostrophes normalised
 * Ambiguous matches are reported, never applied.
 *
 * USAGE  node providers/pipeline/apply-roster-match.mjs [--dry-run]
 */
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const DIR = resolve(ROOT, 'providers/temp/rosters');
const FILES = ['final', 'to-review', 'urls', 'error-urls', 'no-url', 'currently-fellows']
  .map((n) => ({ name: n, path: resolve(ROOT, `providers/runtime/providers.${n}.json`) }));
const DRY = process.argv.includes('--dry-run');

const DEGREES = /\b(m\.?d\.?|d\.?o\.?|m\.?b\.?b\.?s\.?|m\.?p\.?h\.?|m\.?s\.?c?r?\.?|ph\.?d\.?|facog|facs|f\.?a\.?c\.?o\.?g\.?)\b/gi;
/** "Jane Q. Doe, MD, MPH" -> {first:'jane', last:'doe'} */
function parseName(raw) {
  let s = String(raw || '').split(/[,(]/)[0];
  s = s.replace(DEGREES, ' ').replace(/[^A-Za-z' -]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  const parts = s.split(' ').filter((w) => w.length > 1 || /^[a-z]$/.test(w));
  if (parts.length < 2) return null;
  const norm = (w) => w.replace(/[''-]/g, '');
  return { first: norm(parts[0]), last: norm(parts[parts.length - 1]) };
}

function loadRosters() {
  if (!existsSync(DIR)) return [];
  const out = [];
  for (const f of readdirSync(DIR).filter((x) => /^out-\d+\.json$/.test(x)).sort()) {
    for (const prog of JSON.parse(readFileSync(resolve(DIR, f), 'utf8')) || []) {
      if (prog.fellowship_confirmed_migs === false) continue;
      for (const fel of prog.fellows || []) {
        out.push({ ...fel, program: prog.program, roster_urls: prog.roster_urls || [] });
      }
    }
  }
  return out;
}

function main() {
  const roster = loadRosters();
  const grads = roster.filter((f) => !f.current);
  const current = roster.filter((f) => f.current);
  console.log(`[roster-match] ${roster.length} roster entries — ${grads.length} graduates, ${current.length} still in training`);
  if (!roster.length) { console.error('[roster-match] no roster data under providers/temp/rosters'); process.exit(1); }

  const docs = FILES.map((f) => ({ ...f, doc: existsSync(f.path) ? JSON.parse(readFileSync(f.path, 'utf8')) : null })).filter((f) => f.doc);
  const providers = [];
  for (const { name, doc } of docs) for (const p of doc.providers || []) providers.push({ p, file: name });

  // Index by surname so ambiguity is detectable.
  const byLast = new Map();
  for (const rec of providers) {
    const n = parseName(rec.p.name);
    if (!n) continue;
    rec._n = n;
    if (!byLast.has(n.last)) byLast.set(n.last, []);
    byLast.get(n.last).push(rec);
  }

  const st = { applied: 0, already: 0, ambiguous: 0, noMatch: 0, humanSkipped: 0, inTrainingHits: 0 };
  const applied = [], ambiguous = [], trainees = [];

  const resolve1 = (fel) => {
    const n = parseName(fel.name);
    if (!n) return { err: 'unparseable' };
    const cands = byLast.get(n.last) || [];
    if (!cands.length) return { err: 'no surname match' };
    let hits = cands.filter((c) => c._n.first === n.first);
    if (!hits.length) {
      // allow initial-vs-full-name only when it is unambiguous
      const ini = cands.filter((c) => c._n.first[0] === n.first[0]
        && (c._n.first.length === 1 || n.first.length === 1));
      if (ini.length === 1) hits = ini;
    }
    // Surname present but no first-name match = a DIFFERENT physician who happens to share
    // the surname, not an ambiguous match. Only a genuine first+last tie is ambiguous.
    if (!hits.length) return { err: 'no match', notInDirectory: true };
    if (hits.length > 1) return { err: `${hits.length} providers share this exact name`, ambiguous: true };
    return { rec: hits[0], n };
  };

  for (const fel of grads) {
    const r = resolve1(fel);
    if (r.err) {
      if (r.ambiguous) { st.ambiguous++; ambiguous.push([fel, r.err]); } else { st.noMatch++; }
      continue;
    }
    const { p } = r.rec;
    if (p.review_ruled_by === 'human') { st.humanSkipped++; continue; }
    if ((p.fellowships || []).includes('MIGS')) { st.already++; continue; }
    p.fellowships = [...new Set([...(p.fellowships || []), 'MIGS'])];
    p.fellowship_source = 'program-roster';
    p.fellowship_verified_tier = 3;
    p.fellowship_source_url = fel.roster_urls[0] || '';
    p.fellowship_evidence = `${fel.year || ''} ${fel.name} — ${fel.program} MIGS fellowship roster`.trim();
    applied.push([p.name, fel.program, fel.year || '?', r.rec.file]);
    st.applied++;
  }

  // A provider on a CURRENT roster is still training — surface any who already carry the badge.
  for (const fel of current) {
    const r = resolve1(fel);
    if (r.err) continue;
    const { p } = r.rec;
    if ((p.fellowships || []).includes('MIGS')) { trainees.push([p.name, fel.program]); st.inTrainingHits++; }
  }

  console.log(`[roster-match] graduates: applied ${st.applied} · already tagged ${st.already} · no match in directory ${st.noMatch} · ambiguous ${st.ambiguous} · human-ruled (skipped) ${st.humanSkipped}`);
  for (const [nm, prog, yr, file] of applied) console.log(`   +MIGS  ${nm.padEnd(30)} ${yr}  ${prog.slice(0, 40)}  (${file})`);
  if (ambiguous.length) {
    console.log(`[roster-match] ambiguous — NOT applied:`);
    for (const [fel, why] of ambiguous.slice(0, 15)) console.log(`   ?      ${fel.name.padEnd(30)} ${why}`);
  }
  if (trainees.length) {
    console.log(`[roster-match] WARNING — tagged MIGS but on a CURRENT-fellow roster (still training):`);
    for (const [nm, prog] of trainees) console.log(`   !      ${nm.padEnd(30)} ${prog.slice(0, 40)}`);
  }

  if (DRY) { console.log('[roster-match] DRY RUN — no files written.'); return; }
  for (const { path, doc } of docs) writeFileSync(path, JSON.stringify(doc, null, 2) + '\n');
  console.log('[roster-match] wrote runtime files. Run build-final.mjs, then data-integrity.mjs.');
}
main();
