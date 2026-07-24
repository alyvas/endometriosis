#!/usr/bin/env node
/**
 * sanitize-fellowships.mjs — re-derive each provider's fellowships from their saved
 * bio text (the deterministic source of truth) and drop only the *false* tags, keeping
 * legitimate ones — including a genuine dual fellowship (owner directive 2026-07-24:
 * "if a provider legitimately has both fellowships then both should be listed").
 *
 * The bug this guards against: `detectFellowships` scans the WHOLE cached page, and many
 * hospital bios embed an A–Z specialty directory in their nav — so one physician got
 * tagged with every fellowship the institution offers (one NM page →
 * MIGS+REI+FPMRS+GYN_ONC+MFM+PAG on a single doctor). No one holds 3+ fellowships.
 *
 * For every provider, across all four runtime files:
 *   1. Re-detect fellowships from bio-text/<npi>.txt (replaces the stored list; if there's
 *      no cached text, the stored list is kept — nothing to re-derive from).
 *   2. If the page is a hospital-wide directory menu (an OB/GYN bio naming ≥3 clearly-
 *      unrelated specialties — Neurosurgery/Cardiology/Dermatology…), EVERY tag it produced
 *      is unreliable → drop them all ([]).
 *   3. Otherwise SURFACE only the fellowships the finder recognizes: {MIGS, FPMRS}. MIGS is
 *      the endometriosis fellowship; FPMRS legitimately co-occurs with it (some surgeons are
 *      dual-trained in minimally-invasive gyn AND urogynecology) — so a real dual shows BOTH.
 *      The other harvested OB/GYN subspecialties (GYN-ONC / MFM / REI / PAG / CFP) are not
 *      endometriosis signals and, paired with MIGS, are scatter-detection artifacts, so they
 *      are dropped. This caps a provider at a plausible one-or-two fellowships.
 *
 * Endo flags are never touched. Run BEFORE build-final.mjs. A provider left with no
 * fellowship and no endo flag simply won't qualify for the displayable set.
 *
 * USAGE  node providers/pipeline/sanitize-fellowships.mjs [--dry-run]
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectFellowships, performsMinimallyInvasive } from './fellowship-lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const BIO = resolve(ROOT, 'providers/temp/bio/bio-text');
const FILES = ['final', 'urls', 'error-urls', 'no-url'].map((k) => ({
  k, path: resolve(ROOT, `providers/runtime/providers.${k}.json`),
}));
const DRY = process.argv.includes('--dry-run');

// ≥3 of these unrelated specialties in an OB/GYN's bio ⇒ a hospital-wide site-nav
// directory leaked into the cached text; any fellowship harvested from it is noise.
const UNRELATED = ['Neurosurger', 'Dermatolog', 'Cardiolog', 'Nephrolog', 'Ophthalmolog',
  'Psychiatr', 'Orthopaed', 'Otolaryngolog', 'Pulmonolog', 'Rheumatolog'];
const isMenu = (t) => UNRELATED.filter((k) => t.includes(k)).length >= 3;
// The only fellowships the endometriosis finder surfaces (in this display order).
const SURFACED = ['MIGS', 'FPMRS'];

let reDetected = 0, droppedMenu = 0, keptDual = 0, misTagged = 0;
for (const { path } of FILES) {
  if (!existsSync(path)) continue;
  const doc = JSON.parse(readFileSync(path, 'utf8'));
  for (const p of doc.providers) {
    const txtPath = resolve(BIO, `${p.npi}.txt`);
    // Sonnet already read this provider's credentials section — trust that verdict, only
    // (re)compute the minimally-invasive SERVICE sub-field below; never re-derive fellowships.
    const sonnet = p.fellowship_source === 'sonnet-credentials';
    let fels = [...new Set(p.fellowships || [])]; // for a sonnet provider this IS the verdict
    let menu = false;
    let mis = false;
    if (existsSync(txtPath)) {
      // Strip the pre-computed "# signals:" header line — it was written by an EARLIER
      // (looser) detection pass, so reading it back would re-introduce the very false
      // positives we're removing. Detection must stand on the actual page prose.
      const text = readFileSync(txtPath, 'utf8').replace(/^# signals:.*$/gm, '');
      menu = isMenu(text);
      mis = !menu && performsMinimallyInvasive(text);
      // Re-derive fellowships deterministically ONLY for non-Sonnet providers — a Sonnet
      // provider's fellowships were read from its credentials section and must not be clobbered.
      if (!sonnet) { fels = [...new Set(detectFellowships(text).map((t) => t.label))]; reDetected++; }
    }
    if (sonnet) fels = SURFACED.filter((f) => fels.includes(f)); // keep Sonnet's verdict as-is
    else if (menu) { if (fels.length) droppedMenu++; fels = []; }
    else fels = SURFACED.filter((f) => fels.includes(f)); // {MIGS, FPMRS}, in display order
    if (fels.length === 2) keptDual++;
    p.fellowships = fels;
    // Minimally-invasive-surgery-as-a-service sub-field (shown next to the endo signals
    // when the provider is NOT a MIGS fellow — the fellowship badge would otherwise cover it).
    if (mis) { p.minimally_invasive_surgery = true; misTagged++; } else delete p.minimally_invasive_surgery;
  }
  if (!DRY) writeFileSync(path, JSON.stringify({ generatedAt: '2026-07-24', providers: doc.providers }, null, 2) + '\n');
}

console.log(`[sanitize-fellowships] re-detected from bio-text: ${reDetected} · dropped menu-harvested: ${droppedMenu} · legit MIGS+FPMRS duals kept: ${keptDual} · minimally-invasive-service flags: ${misTagged}${DRY ? ' [DRY RUN]' : ''}`);
if (!DRY) console.log('[sanitize-fellowships] wrote all files. Run build-final.mjs then data-integrity.mjs.');
