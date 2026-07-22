#!/usr/bin/env node
/**
 * apply-fellowships.mjs — deterministic fellowship tagging over saved bio text.
 *
 * Standalone (no model tokens, no endo/Sonnet flow): scans every provider's saved
 * bio-text/<npi>.txt for fellowship language via fellowship-lib and unions the
 * detected tags into that provider's record in providers.generated.json. Fellowship
 * is orthogonal to endometriosis confirmation (MIGS-trained ≠ treats-endo), so this
 * runs independently and idempotently.
 *
 * USAGE  node providers/pipeline/apply-fellowships.mjs [--dry]
 */
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectFellowships } from './fellowship-lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const GEN = resolve(ROOT, 'providers/runtime/providers.generated.json');
const TEXT_DIR = resolve(ROOT, 'providers/temp/bio-text');
const DRY = process.argv.includes('--dry');
const DATE = new Date().toISOString().slice(0, 10);

const gen = JSON.parse(readFileSync(GEN, 'utf8'));
const byNpi = new Map(gen.providers.map((p) => [String(p.npi), p]));

let scanned = 0, tagged = 0, newTags = 0;
const tally = {};
if (existsSync(TEXT_DIR)) for (const f of readdirSync(TEXT_DIR)) {
  if (!f.endsWith('.txt')) continue;
  const p = byNpi.get(f.replace(/\.txt$/, ''));
  if (!p) continue;
  scanned++;
  const tags = detectFellowships(readFileSync(resolve(TEXT_DIR, f), 'utf8'));
  if (!tags.length) continue;
  const set = new Set(p.fellowships || []);
  const before = set.size;
  for (const t of tags) { set.add(t.label); tally[t.label] = (tally[t.label] || 0) + 1; }
  if (set.size === before) continue;
  newTags += set.size - before;
  tagged++;
  if (!DRY) {
    p.fellowships = [...set];
    p.fellowship_source = 'bio-text';
    p.fellowship_evidence = tags.map((t) => `${t.label}: ${t.evidence}`).join('; ');
  }
}
if (!DRY) { gen.generatedAt = DATE; writeFileSync(GEN, JSON.stringify(gen, null, 2) + '\n'); }
const totals = {};
for (const p of gen.providers) for (const t of (p.fellowships || [])) totals[t] = (totals[t] || 0) + 1;
console.log(`[apply-fellowships] scanned ${scanned} bios in directory; ${tagged} providers gained tags (+${newTags})${DRY ? ' [DRY]' : ''}`);
console.log('[apply-fellowships] detections this run:', tally);
console.log('[apply-fellowships] directory fellowship totals:', totals);
