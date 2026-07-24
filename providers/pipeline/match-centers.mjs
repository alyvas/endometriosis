#!/usr/bin/env node
/**
 * match-centers.mjs — link providers to accredited Centers of Excellence.
 *
 * Deterministic + free: a provider is affiliated with a center when the center's
 * distinctive name appears in that provider's saved bio text AND they share a
 * state (guards against a generic name colliding across states). Sets on the
 * provider: `center_id`, `center_name`, and `endometriosis_center_of_excellence`
 * (now DERIVED from an accredited match, not a bio self-claim). Fills each
 * center's `provider_npis[]`. Report → providers/temp/bio/center-matches.json.
 *
 * Precision-first: the center's trailing generic descriptor (Hospital / Medical
 * Center / Health / …) is optional, but the distinctive lead (e.g. "Lenox Hill",
 * "Tampa General", "Maimonides") must appear verbatim. Review the report before
 * trusting — "trained at X" reads the same as "practices at X" in text.
 *
 * USAGE  node providers/pipeline/match-centers.mjs [--dry-run]
 */
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const CENTERS_PATH = resolve(ROOT, 'providers/runtime/centers.json');
const URLS_FILE = resolve(ROOT, 'providers/runtime/providers.urls.json');
const TEXT_DIR = resolve(ROOT, 'providers/temp/bio/bio-text');
const REPORT = resolve(ROOT, 'providers/temp/bio/center-matches.json');
const DRY = process.argv.includes('--dry-run');

const norm = (s) => String(s || '')
  .replace(/&amp;/g, '&').toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();

// Trailing descriptor words that don't add identity — strip them off the END of a
// center name to get its distinctive lead (keep 'general', 'university', 'memorial',
// city names, etc., which ARE distinctive).
const TRAIL = new Set(['hospital', 'medical', 'center', 'centre', 'health', 'healthcare', 'system', 'campus', 'clinic', 'pavilion', 'department', 'surgery', 'inc']);
function needleOf(name) {
  let toks = norm(name).split(' ').filter(Boolean);
  while (toks.length > 1 && TRAIL.has(toks[toks.length - 1])) toks = toks.slice(0, -1);
  return toks.join(' ');
}

function main() {
  const centersDoc = JSON.parse(readFileSync(CENTERS_PATH, 'utf8'));
  const centers = centersDoc.centers.map((c) => ({ ...c, needle: needleOf(c.name), state: (c.state || '').toUpperCase() }));
  // Skip any needle too short/generic to be safe.
  centers.forEach((c) => { if (c.needle.replace(/[^a-z0-9]/g, '').length < 6) c.needle = null; });

  const urlsDoc = JSON.parse(readFileSync(URLS_FILE, 'utf8'));
  const providers = urlsDoc.providers;

  // Cache normalized bio text per provider that has one.
  const bioNorm = new Map();
  for (const p of providers) {
    const fp = resolve(TEXT_DIR, `${p.npi}.txt`);
    if (existsSync(fp)) bioNorm.set(String(p.npi), norm(readFileSync(fp, 'utf8')));
  }

  const npiToCenter = new Map();
  const centerNpis = new Map(centers.map((c) => [c.id, new Set()]));
  const matches = [];
  for (const p of providers) {
    const text = bioNorm.get(String(p.npi));
    if (!text) continue;
    // Geographic co-location: a provider who PRACTICES at a center is in the
    // center's metro (same city or shared ZIP3), not merely its state — this
    // drops "trained at University X" / faculty-of-a-system false positives.
    const pZip3 = new Set([p.zip, ...(p.zips || [])].filter(Boolean).map((z) => String(z).slice(0, 3)));
    const pCities = new Set([norm(p.city), ...((p.locations || []).map((l) => norm(l && l.city)))].filter(Boolean));
    for (const c of centers) {
      if (!c.needle) continue;
      const coLocated = pZip3.has(String(c.zip).slice(0, 3)) || pCities.has(norm(c.city));
      if (!coLocated) continue;
      if (text.includes(c.needle)) {
        npiToCenter.set(String(p.npi), c);
        centerNpis.get(c.id).add(String(p.npi));
        matches.push({ npi: String(p.npi), name: p.name, center_id: c.id, center: c.name, needle: c.needle, city: `${p.city}, ${p.state}` });
        break; // one center per provider (first/closest match)
      }
    }
  }

  console.log(`[match-centers] ${matches.length} provider→center match(es) across ${new Set(matches.map((m) => m.center_id)).size} center(s)${DRY ? ' [DRY RUN]' : ''}`);
  const byCenter = {};
  matches.forEach((m) => { byCenter[m.center] = (byCenter[m.center] || 0) + 1; });
  Object.entries(byCenter).sort((a, b) => b[1] - a[1]).slice(0, 15).forEach(([c, n]) => console.log(`   ${String(n).padStart(3)}  ${c}`));

  writeFileSync(REPORT, JSON.stringify({ generatedAt: '2026-07-24', matches: matches.length, byCenter, matchList: matches }, null, 2) + '\n');
  console.log(`[match-centers] report → ${REPORT.replace(ROOT + '/', '')}`);
  if (DRY) { console.log('[match-centers] DRY RUN — no files written.'); return; }

  // Apply: stamp the center AFFILIATION only (center_id/center_name) and fill each
  // center's roster. We deliberately do NOT set endometriosis_center_of_excellence
  // here — COEMIG accredits MINIMALLY-INVASIVE GYN, not endometriosis specifically,
  // so a center affiliation must not flip a provider into the endo-visible set.
  // Endo visibility stays governed by the bio-confirmed endo flags.
  let flagged = 0;
  for (const p of providers) {
    const c = npiToCenter.get(String(p.npi));
    if (c) { p.center_id = c.id; p.center_name = c.name; flagged++; }
    else if (p.center_id) { delete p.center_id; delete p.center_name; }  // clear a stale affiliation
  }
  for (const c of centersDoc.centers) c.provider_npis = [...(centerNpis.get(c.id) || [])];
  writeFileSync(URLS_FILE, JSON.stringify(urlsDoc, null, 2) + '\n');
  writeFileSync(CENTERS_PATH, JSON.stringify(centersDoc, null, 2) + '\n');
  console.log(`[match-centers] stamped ${flagged} providers with a center affiliation (endo flags untouched); wrote center rosters.`);
  console.log('[match-centers] next: node tests/data-integrity.mjs');
}
main();
