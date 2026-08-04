#!/usr/bin/env node
/**
 * cleanup-provider-data.mjs — the standing hygiene pass. Run after EVERY verification wave
 * (owner directive 2026-07-31), because each wave both adds evidence and exposes bad data.
 *
 * Four things, in order of how wrong they are:
 *
 * 1. SCATTER ARTIFACTS. Three or more fellowships on one physician is not a real credential
 *    profile — it is `detectFellowships` having read a hospital's A-Z specialty menu that
 *    leaked into the cached bio. Every observed case is the identical [FPMRS, REI, PAG]
 *    signature with fellowship_source from bio-text. These tags are stripped outright:
 *    they were never evidence, so there is nothing for a human to adjudicate.
 *
 * 2. IN-TRAINING BADGES. A provider who appears on a programme's CURRENT-fellow roster has
 *    not completed the fellowship. If they carry the badge anyway it is wrong today, even
 *    if it becomes right on graduation — so it is queued, not stripped (they may have
 *    finished since the roster page was written).
 *
 * 3. CONTRADICTED BADGES. A badge the verification affirmatively disproved. Queued rather
 *    than removed: taking a badge away is as consequential as granting one.
 *
 * 4. CLOSING OUT NEGATIVES. A "no" verdict is not recorded anywhere on the provider, so the
 *    candidate query re-flags the same people forever — 237 of 479 current candidates had
 *    already been checked and cleared. Stamping `verification_checked_at` (+ what was ruled
 *    out) makes the work cumulative instead of repeating.
 *
 * Human rulings are never touched, at any step.
 *
 * USAGE  node providers/pipeline/cleanup-provider-data.mjs [--dry-run]
 */
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const FILES = ['final', 'to-review', 'urls', 'error-urls', 'no-url', 'currently-fellows']
  .map((n) => ({ name: n, path: resolve(ROOT, `providers/runtime/providers.${n}.json`) }));
const DRY = process.argv.includes('--dry-run');
const TODAY = '2026-07-31';

const DEGREES = /\b(m\.?d\.?|d\.?o\.?|m\.?b\.?b\.?s\.?|m\.?p\.?h\.?|m\.?s\.?c?r?\.?|ph\.?d\.?|facog|facs)\b/gi;
function parseName(raw) {
  let s = String(raw || '').split(/[,(]/)[0];
  s = s.replace(DEGREES, ' ').replace(/[^A-Za-z' -]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  const parts = s.split(' ').filter(Boolean);
  if (parts.length < 2) return null;
  const norm = (w) => w.replace(/[''-]/g, '');
  return { first: norm(parts[0]), last: norm(parts[parts.length - 1]) };
}

/** Current fellows from the programme roster crawl, keyed "first|last". */
function currentFellows() {
  const dir = resolve(ROOT, 'providers/temp/rosters');
  const set = new Map();
  if (!existsSync(dir)) return set;
  for (const f of readdirSync(dir).filter((x) => /^out-\d+\.json$/.test(x))) {
    for (const prog of JSON.parse(readFileSync(resolve(dir, f), 'utf8')) || []) {
      for (const fel of prog.fellows || []) {
        if (!fel.current) continue;
        const n = parseName(fel.name);
        if (n) set.set(`${n.first}|${n.last}`, prog.program);
      }
    }
  }
  return set;
}

/** Every verdict from every verification round, keyed by NPI. */
function allVerdicts() {
  const out = new Map();
  for (const sub of ['verify', 'verify2']) {
    const dir = resolve(ROOT, 'providers/temp', sub);
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir).filter((x) => /^out-\d+\.json$/.test(x))) {
      for (const v of JSON.parse(readFileSync(resolve(dir, f), 'utf8')) || []) out.set(String(v.npi), v);
    }
  }
  return out;
}

function main() {
  const current = currentFellows();
  const verdicts = allVerdicts();
  console.log(`[cleanup] ${current.size} current-fellow names from rosters · ${verdicts.size} verification verdicts on file`);

  const docs = FILES.map((f) => ({ ...f, doc: existsSync(f.path) ? JSON.parse(readFileSync(f.path, 'utf8')) : null })).filter((f) => f.doc);
  const st = { scatter: 0, inTraining: 0, contradicted: 0, closed: 0, humanSkipped: 0 };
  const log = { scatter: [], inTraining: [], contradicted: [] };

  for (const { name: file, doc } of docs) {
    for (const p of doc.providers || []) {
      const human = p.review_ruled_by === 'human';
      const fel = p.fellowships || [];

      // 1 — scatter artifact: 3+ fellowships harvested by the bio-text detector.
      if (fel.length >= 3 && !/human-review|program-roster|tiered-verification/.test(p.fellowship_source || '')) {
        log.scatter.push([p.name, JSON.stringify(fel), file]);
        p.fellowships = [];
        p.fellowship_source = 'cleared-scatter-artifact';
        p.fellowship_cleared_reason = `${fel.join('+')} harvested from a hospital specialty menu, not this physician's credentials`;
        st.scatter++;
        continue;
      }

      const v = verdicts.get(String(p.npi));

      // 2 — badged MIGS but on a CURRENT-fellow roster.
      const n = parseName(p.name);
      if (!human && n && fel.includes('MIGS') && current.has(`${n.first}|${n.last}`) && p.review_status !== 'pending') {
        const prog = current.get(`${n.first}|${n.last}`);
        p.review_status = 'pending';
        p.review_conflict = 'badged_but_still_in_training';
        p.review_evidence = {
          ours: { fellowships: [...fel], note: 'displayed as MIGS fellowship-trained' },
          audit: { verdict: 'still in training', program: prog,
                   reasoning: `Appears on ${prog}'s CURRENT-fellow roster — fellowship not yet completed (may have graduated since the page was written).` },
        };
        log.inTraining.push([p.name, prog, file]);
        st.inTraining++;
        continue;
      }

      // 3 — badge the verification affirmatively disproved.
      if (!human && v && p.review_status !== 'pending') {
        const bad = [];
        if (fel.includes('MIGS') && v.migs_fellowship === false) bad.push('MIGS');
        if (fel.includes('FPMRS') && v.fpmrs === false) bad.push('FPMRS');
        if (bad.length && v.source_url) {
          p.review_status = 'pending';
          p.review_conflict = 'verification_contradicts_tag';
          p.review_evidence = {
            ours: { fellowships: [...fel], note: `currently tagged ${bad.join(' + ')}` },
            audit: { verdict: 'not supported', tier: v.resolved_at_tier, source_url: v.source_url,
                     quote: v.quote || '', reasoning: v.reasoning || '' },
          };
          log.contradicted.push([p.name, bad.join('+'), file]);
          st.contradicted++;
          continue;
        }
      }

      // 4 — record that a negative verdict was reached, so the candidate query stops
      //     re-surfacing people we have already cleared.
      if (v && !p.verification_checked_at) {
        const ruledOut = [];
        if (v.migs_fellowship === false) ruledOut.push('MIGS');
        if (v.fpmrs === false) ruledOut.push('FPMRS');
        if (v.treats_endometriosis === false) ruledOut.push('endometriosis');
        if (ruledOut.length) {
          p.verification_checked_at = TODAY;
          p.verification_ruled_out = ruledOut;
          st.closed++;
        }
      }
      if (human) st.humanSkipped++;
    }
  }

  console.log(`[cleanup] 1. scatter artifacts cleared      : ${st.scatter}`);
  for (const [nm, f, file] of log.scatter) console.log(`      -  ${nm.padEnd(28)} ${f}  (${file})`);
  console.log(`[cleanup] 2. badged but still in training   : ${st.inTraining}  -> queued`);
  for (const [nm, prog, file] of log.inTraining) console.log(`      !  ${nm.padEnd(28)} ${String(prog).slice(0, 38)}  (${file})`);
  console.log(`[cleanup] 3. badge contradicted by evidence : ${st.contradicted}  -> queued`);
  for (const [nm, bad, file] of log.contradicted) console.log(`      !  ${nm.padEnd(28)} ${bad}  (${file})`);
  console.log(`[cleanup] 4. negatives closed out           : ${st.closed}  (won't be re-queued)`);
  console.log(`[cleanup]    human-ruled, untouched         : ${st.humanSkipped}`);

  if (DRY) { console.log('[cleanup] DRY RUN — no files written.'); return; }
  for (const { path, doc } of docs) writeFileSync(path, JSON.stringify(doc, null, 2) + '\n');
  console.log('[cleanup] wrote runtime files. Run build-final.mjs, then data-integrity.mjs.');
}
main();
