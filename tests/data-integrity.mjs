#!/usr/bin/env node
/**
 * data-integrity.mjs — assert the provider registries are clean and reliable.
 *
 * Checks providers/providers-included.json (committed) and, if present,
 * providers/temp/providers-excluded.json (cache):
 *   - every NPI is a valid 10-digit string;
 *   - NPIs are UNIQUE within each file;
 *   - no NPI appears in BOTH included and excluded;
 *   - every INCLUDED provider has a non-empty https bio_url;
 *   - every EXCLUDED provider has a name and a reason from the allowed enum;
 *   - (cross-check) every included/excluded NPI exists in providers.generated.json.
 *
 * USAGE  node tests/data-integrity.mjs   (exit 1 on any failure)
 */
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const rd = (p) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null);

const included = rd(resolve(ROOT, 'providers/providers-included.json')) || [];
const excluded = rd(resolve(ROOT, 'providers/temp/providers-excluded.json'));
const gen = rd(resolve(ROOT, 'providers/runtime/providers.generated.json'));
const genNpis = new Set((gen?.providers || []).map((p) => String(p.npi)));

const REASONS = new Set(['no_endo_signal', 'bio_no_endo', 'no_bio_found', 'render_blocked', 'migs_unchecked',
  'rei_specialist', 'gyn_onc', 'non_physician', 'not_obgyn']); // enum (extensible for the national sweep)
const isNpi = (v) => typeof v === 'string' && /^\d{10}$/.test(v);
const isHttps = (v) => typeof v === 'string' && /^https?:\/\//.test(v);

let pass = 0; const fails = [];
const check = (cond, msg) => { if (cond) pass++; else { fails.push(msg); console.log('  ✗', msg); } };
const dupes = (arr) => { const seen = new Set(), d = new Set(); for (const x of arr) { if (seen.has(x)) d.add(x); seen.add(x); } return [...d]; };

// ---- included ----
check(Array.isArray(included) && included.length > 0, 'included: non-empty array');
const incNpis = included.map((r) => String(r.npi));
check(included.every((r) => isNpi(String(r.npi))), 'included: every NPI is a valid 10-digit string');
const incDupes = dupes(incNpis);
check(incDupes.length === 0, `included: NPIs unique (dupes: ${incDupes.slice(0, 5).join(',') || 'none'})`);
const noBio = included.filter((r) => !isHttps(r.bio_url));
check(noBio.length === 0, `included: every provider has an https bio_url (missing: ${noBio.length})`);
if (genNpis.size) check(incNpis.every((n) => genNpis.has(n)), 'included: every NPI exists in providers.generated.json');

// ---- excluded (cache — only checked if present) ----
if (excluded) {
  const exNpis = excluded.map((r) => String(r.npi));
  check(excluded.every((r) => isNpi(String(r.npi))), 'excluded: every NPI is a valid 10-digit string');
  const exDupes = dupes(exNpis);
  check(exDupes.length === 0, `excluded: NPIs unique (dupes: ${exDupes.slice(0, 5).join(',') || 'none'})`);
  check(excluded.every((r) => r.name && typeof r.name === 'string'), 'excluded: every provider has a name');
  const badReason = excluded.filter((r) => !REASONS.has(r.reason));
  check(badReason.length === 0, `excluded: every reason is in the enum (bad: ${[...new Set(badReason.map((r) => r.reason))].slice(0, 5).join(',') || 'none'})`);
  // cross-file uniqueness
  const both = incNpis.filter((n) => new Set(exNpis).has(n));
  check(both.length === 0, `no NPI in BOTH included and excluded (overlap: ${both.slice(0, 5).join(',') || 'none'})`);
  if (genNpis.size) check(exNpis.every((n) => genNpis.has(n)), 'excluded: every NPI exists in providers.generated.json');
  console.log(`  (included ${included.length}, excluded ${excluded.length}, generated ${genNpis.size})`);
} else {
  console.log('  (providers-excluded.json not present — cache; skipped its checks)');
}

console.log(`\n[data-integrity] ${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
