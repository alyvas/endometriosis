#!/usr/bin/env node
/**
 * build-migs-seed.mjs — turn NPPES matches (nppes-match.mjs) into the Tier-B
 * MIGS-seed overlay that fetch-providers.mjs ingests.
 *
 * Gate: only matches with confidence >= MIN_CONFIDENCE (0.6) and an accepting
 * verdict become seed entries. Everything else (WEAK / REJECT_TAXONOMY /
 * NO_MATCH) is written to migs-review.json for human follow-up — NEVER silently
 * dropped (see CLAUDE.md: honest empty/limits over false coverage).
 *
 * Seed entries are intentionally LIGHT — just the NPI + MIGS provenance + any
 * location override. fetch-providers.mjs pulls the authoritative NPPES spine by
 * NPI at merge time (single normalization path) and tags fellowships:['MIGS'],
 * verified:false, honest-empty endo flags.
 *
 * USAGE  node providers/pipeline/build-migs-seed.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '../..');
const MATCHES_PATH = resolve(ROOT, 'providers/pipeline/data/migs-matches.json');
const SEED_PATH = resolve(ROOT, 'providers/pipeline/data/migs-seed.json');
const REVIEW_PATH = resolve(ROOT, 'providers/pipeline/data/migs-review.json');

const MIN_CONFIDENCE = 0.6;
const ACCEPT_VERDICTS = new Set(['STRONG', 'LIKELY', 'AMBIGUOUS']);

function main() {
  const { matches, generatedAt } = JSON.parse(readFileSync(MATCHES_PATH, 'utf8'));
  const seed = [];
  const review = [];

  for (const m of matches) {
    const accepted = ACCEPT_VERDICTS.has(m.verdict) && m.confidence >= MIN_CONFIDENCE && m.best;
    if (!accepted) {
      review.push({
        roster_name: m.roster.name, program: m.roster.program, role: m.roster.role,
        verdict: m.verdict, confidence: m.confidence,
        reason: m.verdict === 'REJECT_TAXONOMY' ? 'candidates found but none OB/GYN'
          : m.verdict === 'NO_MATCH' ? 'no NPPES candidate'
          : `below gate (${m.confidence} < ${MIN_CONFIDENCE}) or ambiguous`,
        best: m.best ? { npi: m.best.npi, name: m.best.name, taxDesc: m.best.taxDesc, state: m.best.state } : null,
        runnerUp: m.runnerUp,
      });
      continue;
    }
    seed.push({
      npi: m.best.npi,
      roster_name: m.roster.name,
      nppes_name: m.best.name,
      match_confidence: m.confidence,
      verdict: m.verdict,
      rare_surname: m.rare,
      migs_source: {
        program: m.roster.program,
        role: m.roster.role,
        grad_year: m.roster.gradYear || null,
        source_url: m.roster.sourceUrl || null,
      },
      // fetch-providers reads location_override.{roster_state,roster_city,nppes_state,nppes_city,detected_at}
      location_override: m.locationConflict || null,
    });
  }

  writeFileSync(SEED_PATH, JSON.stringify(seed, null, 2) + '\n');
  writeFileSync(REVIEW_PATH, JSON.stringify({ generatedAt, count: review.length, review }, null, 2) + '\n');
  console.log(`[build-migs-seed] ${seed.length} seed entries (conf ≥ ${MIN_CONFIDENCE}) → ${SEED_PATH}`);
  console.log(`[build-migs-seed] ${review.length} routed to review → ${REVIEW_PATH}`);
  const conflicts = seed.filter((s) => s.location_override).length;
  if (conflicts) console.log(`[build-migs-seed] ${conflicts} location override(s) (roster current-practice wins, flagged for re-check).`);
}
main();
