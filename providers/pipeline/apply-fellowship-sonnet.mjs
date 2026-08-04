#!/usr/bin/env node
/**
 * apply-fellowship-sonnet.mjs — merge the Sonnet credential-section fellowship judgments
 * (providers/temp/bio/fsonnet/out-*.json, one per batch: [{npi, migs, fpmrs, evidence}])
 * into the runtime files. Sonnet read each provider's CREDENTIALS SECTION and decided MIGS /
 * FPMRS from board certifications + fellowship/education statements — far more reliable than
 * deterministic phrase-matching, so its verdict REPLACES the fellowships for the providers it
 * covered. Records it touched are stamped `fellowship_source:'sonnet-credentials'` so
 * sanitize-fellowships.mjs won't re-derive (and clobber) them.
 *
 * USAGE  node providers/pipeline/apply-fellowship-sonnet.mjs
 */
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = resolve(ROOT, 'providers/temp/bio/fsonnet');
const BIO = resolve(ROOT, 'providers/temp/bio/bio-text');
const FILES = ['final', 'urls', 'error-urls', 'no-url'].map((k) =>
  resolve(ROOT, `providers/runtime/providers.${k}.json`));

// Deterministic SAFETY NET — UNAMBIGUOUS credential phrases the model occasionally misses
// (LLM extraction isn't perfectly consistent). These require explicit "focused practice" /
// "fellowship in" / the full board-certification name, so they can't fire on a plain
// "minimally invasive gynecologic surgeon" job title or an A–Z specialty menu. They only ever
// ADD a fellowship on top of Sonnet's verdict, never remove one.
const MIGS_SAFE = [
  /focused practice[^.]{0,55}minimally invasive gyn/i,      // ABOG Focused Practice in MIGS (Drolet)
  /minimally invasive gyn\w*[^.]{0,30}focused practice/i,   // "…Minimally Invasive Gyn Surgery Focused Practice" (Kahn)
  /fellowship in minimally invasive gyn/i,                  // explicit "fellowship in MIGS" (Ferrigni)
  /fellowship,?\s*minimally invasive/i,                     // "Fellowship, Minimally Invasive Gyn Surgery"
  /fellowship (at|from)[^.]{0,55}\bin\s+minimally invasive gyn/i, // "fellowship at X in MIGS" (McKee)
  /completed[^.]{0,90}fellowship[^.]{0,55}minimally invasive gyn/i,
  /\bfmigs\b/i,
];
const FPMRS_SAFE = [
  /female pelvic medicine and reconstructive surgery/i,     // the full board/fellowship name is unambiguous
  /urogynecolog\w*[^.]{0,20}(and |& )?rec(onstructive)?\b/i, // "Urogynecology & Rec(onstructive) Surgery" (Drolet, Kahn)
  /fellowship[^.]{0,40}(female pelvic medicine|urogynecolog)/i,
  /\bfpmrs\b/i,
];
const anyMatch = (res, t) => res.some((re) => re.test(t));
const UNRELATED = ['Neurosurger', 'Dermatolog', 'Cardiolog', 'Nephrolog', 'Ophthalmolog', 'Psychiatr', 'Orthopaed', 'Otolaryngolog', 'Pulmonolog', 'Rheumatolog'];
const isMenu = (t) => UNRELATED.filter((k) => t.includes(k)).length >= 3;

// Load every batch output into npi → {migs, fpmrs, evidence}.
const verdict = new Map();
let files = 0;
if (existsSync(OUT)) for (const f of readdirSync(OUT).filter((x) => /^out-\d+\.json$/.test(x))) {
  files++;
  for (const r of JSON.parse(readFileSync(resolve(OUT, f), 'utf8'))) {
    if (r && r.npi) verdict.set(String(r.npi), r);
  }
}
if (!verdict.size) { console.error('[apply-fellowship-sonnet] no out-*.json found — spawn the agents first.'); process.exit(1); }

let updated = 0, netAddedMigs = 0, netAddedFpmrs = 0;
for (const path of FILES) {
  if (!existsSync(path)) continue;
  const doc = JSON.parse(readFileSync(path, 'utf8'));
  for (const p of doc.providers) {
    const v = verdict.get(String(p.npi));
    if (!v) continue;
    let migs = !!v.migs, fpmrs = !!v.fpmrs;
    // Safety net: OR-in unambiguous credential phrases from the page prose the model may have missed.
    const txt = resolve(BIO, `${p.npi}.txt`);
    if (existsSync(txt)) {
      const t = readFileSync(txt, 'utf8').replace(/^# signals:.*$/gm, '');
      if (!isMenu(t)) {
        if (!migs && anyMatch(MIGS_SAFE, t)) { migs = true; netAddedMigs++; }
        if (!fpmrs && anyMatch(FPMRS_SAFE, t)) { fpmrs = true; netAddedFpmrs++; }
      }
    }
    const fels = [];
    if (migs) fels.push('MIGS');
    if (fpmrs) fels.push('FPMRS');
    p.fellowships = fels;
    p.fellowship_source = 'sonnet-credentials';
    if (v.evidence) p.fellowship_evidence = String(v.evidence).slice(0, 200);
    updated++;
  }
  writeFileSync(path, JSON.stringify({ generatedAt: '2026-07-24', providers: doc.providers }, null, 2) + '\n');
}
console.log(`[apply-fellowship-sonnet] merged ${verdict.size} Sonnet verdicts from ${files} batch files; updated ${updated} records; safety-net added MIGS ${netAddedMigs}, FPMRS ${netAddedFpmrs}. Run build-final.mjs then data-integrity.mjs.`);
