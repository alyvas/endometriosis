#!/usr/bin/env node
/**
 * nppes-match.mjs — cross-match extracted MIGS fellow names to the NPPES NPI
 * registry, producing the authoritative NPI / address / phone / practice-state
 * spine for each confirmed person.
 *
 * SCORING (precision-first):
 *   - OB/GYN taxonomy HARD GATE: a candidate whose NPPES primary taxonomy is not
 *     OB/GYN-family can NEVER auto-accept, no matter how well name/city line up.
 *     (Blocks matching a fellow to a same-named dentist/dermatologist.)
 *   - rare-surname bonus: if the nationwide OB/GYN name search returns exactly
 *     ONE person, uniqueness substitutes for a city match — so a fellow who moved
 *     (NPPES address stale) still clears without a city corroboration.
 *   - state / city corroboration add confidence when present.
 *   - maiden / former-name fallback for "Sarah (Cohen) Rassier".
 *
 * LOCATION CONFLICT: when the roster's stated current practice state differs from
 * the NPPES practice state (recent grad, NPPES not yet updated), we record a
 * location_conflict so the merge can let the roster location win while flagging
 * it for re-check on the next run (see build-migs-seed.mjs / fetch-providers.mjs).
 *
 * Reads verified crawl outputs from data/migs-crawl/*.json (skips programs that
 * failed verification if _verdicts.json is present) and writes matched people to
 * data/migs-matches.json.
 *
 * USAGE  node providers/pipeline/nppes-match.mjs [--slugs=a,b] [--date=YYYY-MM-DD]
 */
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseName, isObgynTaxonomy, normalizeState } from './migs-lib.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '../..');
const CRAWL_DIR = resolve(ROOT, 'providers/pipeline/data/migs-crawl');
const OUT_PATH = resolve(ROOT, 'providers/pipeline/data/migs-matches.json');

const args = Object.fromEntries(process.argv.slice(2).map((x) => {
  const m = x.match(/^--([^=]+)=(.*)$/); return m ? [m[1], m[2]] : [x.replace(/^--/, ''), true];
}));
const DATE = args.date || new Date().toISOString().slice(0, 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function nppes({ first, last }) {
  const p = new URLSearchParams({
    version: '2.1', enumeration_type: 'NPI-1',
    first_name: first, last_name: last, country_code: 'US', limit: '200',
  });
  const url = `https://npiregistry.cms.hhs.gov/api/?${p}`;
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { accept: 'application/json' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()).results || [];
    } catch (e) {
      if (attempt >= 3) throw e;
      await sleep(500 * 2 ** attempt);
    }
  }
}

function summarize(rec) {
  const b = rec.basic || {};
  const tax = (rec.taxonomies || []).find((t) => t.primary) || (rec.taxonomies || [])[0] || {};
  const locs = (rec.addresses || []).filter((a) => a.address_purpose === 'LOCATION');
  const loc = locs[0] || (rec.addresses || [])[0] || {};
  return {
    npi: String(rec.number),
    name: [b.first_name, b.last_name].filter(Boolean).join(' '),
    firstName: b.first_name || '', lastName: b.last_name || '',
    credential: b.credential || '',
    taxCode: tax.code || '', taxDesc: tax.desc || '',
    isObgyn: isObgynTaxonomy(tax.code, tax.desc),
    city: loc.city || '', state: loc.state || '',
    postal: (loc.postal_code || '').slice(0, 5),
    address1: loc.address_1 || '', phone: loc.telephone_number || '',
    otherNames: (rec.other_names || []).map((o) => `${o.first_name || ''} ${o.last_name || ''}`.trim()).filter(Boolean),
  };
}

function scoreCandidate(person, c, { rare }) {
  const reasons = [];
  let score = 0;
  // HARD GATE — non-OB/GYN can never accumulate toward auto-accept.
  if (!c.isObgyn) return { score: 0, reasons: ['NON-OB/GYN taxonomy (hard gate)'], eligible: false };
  score += 0.4; reasons.push('OB/GYN taxonomy');
  const rosterState = normalizeState(person.state); // "California" -> "CA"
  if (rosterState && c.state) {
    if (c.state === rosterState) { score += 0.3; reasons.push(`state=${c.state}`); }
    else reasons.push(`state mismatch (nppes ${c.state} ≠ roster ${rosterState})`);
  }
  if (person.city && c.city && c.city.toUpperCase() === person.city.toUpperCase()) { score += 0.2; reasons.push(`city=${c.city}`); }
  if (rare) { score += 0.3; reasons.push('rare surname (unique OB/GYN nationwide)'); }
  return { score: Math.min(1, score), reasons, eligible: true };
}

async function matchPerson(person) {
  const nm = parseName(person.name);
  const tries = [{ first: nm.first, last: nm.last }];
  if (nm.maiden) tries.push({ first: nm.first, last: nm.maiden });

  let raw = [];
  let usedQuery = null;
  for (const q of tries) {
    raw = (await nppes(q)).map(summarize);
    usedQuery = q;
    if (raw.length) break;
  }
  const obgyn = raw.filter((c) => c.isObgyn);
  const rare = obgyn.length === 1; // unique OB/GYN nationwide for this name
  const scored = raw.map((c) => ({ ...c, ...scoreCandidate(person, c, { rare }) }))
    .sort((a, b) => b.score - a.score);
  const best = scored[0] && scored[0].eligible ? scored[0] : null;
  const runnerUp = scored.find((c, i) => i > 0 && c.eligible) || null;

  let verdict = 'NO_MATCH';
  if (raw.length && !obgyn.length) verdict = 'REJECT_TAXONOMY'; // found people, none OB/GYN
  else if (best) {
    const clear = !runnerUp || best.score - runnerUp.score >= 0.3;
    if (best.score >= 0.8 && clear) verdict = 'STRONG';
    else if (best.score >= 0.6) verdict = clear ? 'LIKELY' : 'AMBIGUOUS';
    else verdict = 'WEAK';
  }

  // Location conflict: roster current-practice state vs NPPES state — compared on
  // NORMALIZED codes so "California" vs "CA" isn't a false conflict. Only a true
  // cross-state difference (e.g. roster AK vs NPPES MA for a recent grad NPPES
  // hasn't caught up on) is flagged.
  let locationConflict = null;
  const rosterState = normalizeState(person.state);
  if (best && rosterState && best.state && rosterState !== best.state) {
    locationConflict = {
      nppes_state: best.state, nppes_city: best.city,
      roster_state: rosterState, roster_city: person.city || null,
      detected_at: DATE, resolved: false,
    };
  }

  return {
    roster: person, parsed: nm, usedQuery,
    candidateCount: raw.length, obgynCount: obgyn.length, rare,
    verdict, confidence: best ? +best.score.toFixed(2) : 0,
    best, runnerUp: runnerUp ? { npi: runnerUp.npi, name: runnerUp.name, taxDesc: runnerUp.taxDesc, state: runnerUp.state, score: +runnerUp.score.toFixed(2) } : null,
    locationConflict,
  };
}

function loadVerifiedPeople(slugFilter) {
  const verdictsPath = resolve(CRAWL_DIR, '_verdicts.json');
  // Verification gates PER PERSON, not per program: a program is usable if the
  // crawl was model+schema+sources verified; only the specific names the on-page
  // check CONTRADICTED (readable source, name absent) are dropped. Names on
  // unreadable (PDF/JS) sources pass through — the NPPES match corroborates them.
  const verdicts = existsSync(verdictsPath) ? JSON.parse(readFileSync(verdictsPath, 'utf8')) : [];
  const bySlug = new Map(verdicts.map((v) => [v.slug, v]));
  const files = readdirSync(CRAWL_DIR).filter((f) => f.endsWith('.json') && !f.startsWith('_') && !f.endsWith('.last.json'));
  const people = [];
  let droppedContradicted = 0, skippedUnverified = 0;
  for (const f of files) {
    const slug = f.replace(/\.json$/, '');
    if (slugFilter && !slugFilter.has(slug)) continue;
    const v = bySlug.get(slug);
    // Require the crawl's model+schema+sources to have verified. (All 53 did; this
    // guards against an un-verified or wrong-model crawl slipping into the seed.)
    if (v && !(v.checks?.model && v.checks?.schema && v.checks?.sources)) { skippedUnverified++; console.log(`  skip ${slug} (model/schema/sources not verified)`); continue; }
    const contradicted = new Set((v?.contradictedNames || []).map((n) => n.toLowerCase()));
    const rec = JSON.parse(readFileSync(resolve(CRAWL_DIR, f), 'utf8'));
    for (const p of rec.extract?.people || []) {
      if (contradicted.has(p.name.toLowerCase())) { droppedContradicted++; continue; } // on-page contradicted → drop this name
      people.push({
        program: rec.program,
        name: p.name, role: p.role, gradYear: p.grad_year,
        city: p.stated_city, state: p.stated_state,
        practice: p.stated_practice, sourceUrl: p.source_url,
      });
    }
  }
  if (droppedContradicted) console.log(`  (dropped ${droppedContradicted} on-page-contradicted name(s); skipped ${skippedUnverified} unverified program(s))`);
  return people;
}

async function main() {
  const slugFilter = args.slugs ? new Set(String(args.slugs).split(',')) : null;
  const people = loadVerifiedPeople(slugFilter);
  console.log(`[nppes-match] matching ${people.length} verified people...`);
  const results = [];
  for (const person of people) {
    const r = await matchPerson(person);
    results.push(r);
    const b = r.best;
    const conf = r.locationConflict ? ` ⚠location(roster ${r.locationConflict.roster_state}≠nppes ${r.locationConflict.nppes_state})` : '';
    console.log(`  ${r.verdict.padEnd(15)} ${person.name} (${person.role}) → ${b ? `NPI ${b.npi} ${b.name} [${b.taxDesc}] ${b.city},${b.state} conf=${r.confidence}` : 'none'}${r.rare ? ' [rare]' : ''}${conf}`);
  }
  writeFileSync(OUT_PATH, JSON.stringify({ generatedAt: DATE, count: results.length, matches: results }, null, 2) + '\n');
  const tally = results.reduce((m, r) => (m[r.verdict] = (m[r.verdict] || 0) + 1, m), {});
  console.log(`\n[nppes-match] wrote ${results.length} → ${OUT_PATH}\n  tally:`, tally);
}
main().catch((e) => { console.error(e); process.exit(1); });
