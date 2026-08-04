#!/usr/bin/env node
/**
 * resolve-src-surgeons.mjs — put an NPI against every SRC-accredited surgeon we do not display.
 *
 * WHY THIS IS A SCRIPT AND NOT A RESEARCH TASK: a provider record is keyed by NPI, so a wrong NPI
 * silently welds one doctor's registry address, phone and taxonomy onto a different doctor. That
 * is a patient-facing error of the worst kind, and it is exactly the sort of thing a language
 * model will produce confidently. NPPES is free, public-domain and authoritative, so resolution
 * is done deterministically here and only the genuinely open-web part — finding a bio page — is
 * left to a research pass.
 *
 * WHY THE LOCAL CACHE IS NOT ENOUGH: providers/temp/nppes-cache holds the OB/GYN-taxonomy pull,
 * and everyone in it who passed the MD/DO + OB/GYN gate is ALREADY in a runtime file. So by
 * construction almost every surgeon still "missing" either sits under a taxonomy the pipeline
 * drops (Gyn-Onc is the big one — SRC accredits them for minimally invasive gynecology even
 * though NPPES codes them oncology) or is not in that pull at all. Measured against the cache:
 * 29 exact name hits out of 176, of which 28 were Gyn-Onc. Hence the live API.
 *
 * SCORING, and why it refuses rather than guesses: candidates are scored on city, state,
 * taxonomy family and credential. A name is RESOLVED only when the best candidate clears a
 * threshold AND beats the runner-up by a clear margin; anything else is reported as `ambiguous`
 * for a human. Two same-named OB/GYNs in one metro is a real occurrence, not a hypothetical.
 *
 * OUTPUT  providers/pipeline/data/src-surgeon-npi.json
 *   resolved    { npi, nppes{...}, src{...}, score, why }   ready for a bio-URL search
 *   ambiguous   several plausible candidates — needs a human
 *   unresolved  NPPES returned nothing usable
 * Nothing is merged into the runtime files here; apply-src-surgeons.mjs does that.
 *
 * USAGE  node providers/pipeline/resolve-src-surgeons.mjs [--limit=N] [--delay=MS]
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSrc, nameKey, nameWords, STATE_CODE } from './src-provider-lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const TXT = resolve(ROOT, 'providers/pipeline/data/src-providers.txt');
const OUT = resolve(ROOT, 'providers/pipeline/data/src-surgeon-npi.json');
const arg = (k, d) => Number((process.argv.find((a) => a.startsWith(`--${k}=`)) || '').split('=')[1] || d);
const LIMIT = arg('limit', Infinity);
const DELAY = arg('delay', 120);

const API = 'https://npiregistry.cms.hhs.gov/api/';
// The three taxonomies the directory accepts, plus the near-misses SRC surgeons actually carry.
// Gyn-Onc is scored as a WEAKER match, not excluded: the pipeline drops it, but an SRC
// minimally-invasive-gynecology accreditation is real evidence the coding is stale or partial.
const CORE_TAX = new Set(['207V00000X', '207VG0400X', '207VF0040X']);
// 2088F0040X is the UROLOGY-side FPMRS code, the twin of OB/GYN's 207VF0040X. Real
// urogynecologists register under it (Susan Capelle carries both), so omitting it would gate out
// exactly the dual-boarded surgeons SRC accredits.
const NEAR_TAX = new Set(['207VX0201X', '207VE0102X', '207VM0101X', '207VB0002X', '207VX0000X', '2088F0040X']);
// Uninformative rather than contradictory: "Specialist" is a catch-all, and "Student" is usually a
// stale registration from residency that was never updated. These say nothing about whether the
// candidate is the right person, so the taxonomy gate must not reject them — it exists to catch a
// candidate who is demonstrably a DIFFERENT specialty (the urologist named Kiani), not to demand
// that every real surgeon keeps their NPPES coding current.
const VAGUE_TAX = new Set(['174400000X', '390200000X', '']);
const isMdOrDo = (c) => /^(m\.?\s?d|d\.?\s?o)\b/i.test(String(c || '').trim())
  || /\b(m\.?\s?d|d\.?\s?o)\.?\b/i.test(String(c || '').replace(/\s+/g, ''));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function nppes(params) {
  const qs = new URLSearchParams({ version: '2.1', enumeration_type: 'NPI-1', country_code: 'US', limit: '50', ...params });
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(`${API}?${qs}`, { signal: AbortSignal.timeout(20000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = await res.json();
      // NPPES reports argument errors in-band with HTTP 200.
      if (j.Errors) return [];
      return j.results || [];
    } catch (e) {
      if (attempt === 2) { console.warn(`   ! ${e.message} for ${qs}`); return []; }
      await sleep(500 * (attempt + 1));
    }
  }
  return [];
}

const primaryTax = (r) => (r.taxonomies || []).find((t) => t.primary) || (r.taxonomies || [])[0] || {};
const addrsOf = (r) => (r.addresses || []).concat(r.practiceLocations || []);
const norm = (s) => String(s || '').toUpperCase().replace(/[^A-Z]/g, '');

/**
 * TWO HARD GATES, applied before any scoring.
 *
 * Both exist because of a real wrong-person match this scorer produced: SRC's "Gholam Kiani, MD"
 * (Edinburg TX) resolved to NPPES "KAYVON KIANI", a UROLOGIST at the same address, scoring 13 on
 * city + state + zip + credential alone. The given name never matched and never had to — it only
 * ever ADDED points. Two people sharing a surname and a practice address is ordinary, not exotic.
 *
 *   1. GIVEN NAME must agree. Exact, contained in the full NPPES name, or a 4-character prefix
 *      either way (Cathy/Catherine). A genuine nickname that fails this drops to `ambiguous` for
 *      a human, which is the right outcome — far better than a confident wrong answer.
 *   2. TAXONOMY must be in the OB/GYN family. SRC accredits these people in minimally invasive
 *      GYNECOLOGY; a candidate coded Urology or Dermatology is the wrong person or needs review.
 */
function gatesPass(rec, src) {
  const srcWords = nameWords(src.name).map(norm);
  const first = srcWords[0] || '';
  const b = rec.basic || {};
  const given = norm(b.first_name);
  const all = [given, norm(b.middle_name), norm(b.last_name)].filter(Boolean);
  const givenOk = !!first && !!given && (
    given === first || all.includes(first) || srcWords.includes(given)
    || (first.length >= 4 && given.startsWith(first.slice(0, 4)))
    || (given.length >= 4 && first.startsWith(given.slice(0, 4)))
  );
  const tax = ((rec.taxonomies || []).find((t) => t.primary) || (rec.taxonomies || [])[0] || {}).code || '';
  const allTax = (rec.taxonomies || []).map((t) => t.code);
  // Any OB/GYN-family taxonomy counts, primary or not — a urogynecologist's primary code is often
  // the urology-side one while the OB/GYN code sits secondary.
  const taxOk = allTax.some((c) => CORE_TAX.has(c) || NEAR_TAX.has(c)) || VAGUE_TAX.has(tax);
  return { givenOk, taxOk };
}

/**
 * Score one NPPES candidate against the SRC listing. City is the strongest signal because SRC
 * publishes the address of the accredited practice, which is where the surgeon actually operates.
 */
function score(rec, src) {
  const loc = src.location || {};
  const wantCity = norm(loc.city);
  const wantState = STATE_CODE[loc.stateName] || '';
  const tax = primaryTax(rec);
  const cities = addrsOf(rec).map((a) => norm(a.city));
  const states = addrsOf(rec).map((a) => a.state);
  const zips = addrsOf(rec).map((a) => String(a.postal_code || '').slice(0, 5));

  let s = 0;
  const why = [];
  if (wantCity && cities.includes(wantCity)) { s += 5; why.push('city'); }
  if (wantState && states.includes(wantState)) { s += 3; why.push('state'); }
  if (loc.zip && zips.includes(loc.zip)) { s += 3; why.push('zip'); }
  if (CORE_TAX.has(tax.code)) { s += 3; why.push('obgyn-taxonomy'); }
  else if (NEAR_TAX.has(tax.code)) { s += 1; why.push('adjacent-taxonomy'); }
  if (isMdOrDo(rec.basic?.credential)) { s += 2; why.push('md-do'); }

  // Middle name agreement — "David Jamison Patton" vs NPPES middle "JAMISON" is a strong tell.
  const srcWords = nameWords(src.name).map(norm);
  const mid = norm(rec.basic?.middle_name);
  if (mid && srcWords.includes(mid)) { s += 2; why.push('middle-name'); }
  if (norm(rec.basic?.first_name) === srcWords[0]) { s += 1; why.push('first-name-exact'); }
  return { s, why };
}

/**
 * Query NPPES progressively less specifically until a candidate that could actually BE this person
 * comes back.
 *
 * The stopping rule matters more than the queries. Stopping at the first NON-EMPTY response looks
 * right and is wrong: SRC's "M. Susan Scanlon" queries as first=Susan, and an unrelated Susan
 * Scanlon somewhere in the US ends the search before the in-state query ever runs — so the real
 * MARY SUSAN SCANLON in Hoffman Estates is never seen. Stop only once something SURVIVES THE
 * GATES, and accumulate everything seen so `ambiguous` can still report the near misses.
 */
async function lookup(src) {
  const words = nameWords(src.name);
  if (words.length < 2) return [];
  const first = words[0], last = words[words.length - 1];
  const st = STATE_CODE[(src.location || {}).stateName] || '';
  const tries = [
    { first_name: first, last_name: last },
    // Hyphenated surnames are stored inconsistently, and NPPES most often CONCATENATES rather
    // than keeping the hyphen or a space: "Al-Kunani" is registered as ALKUNANI. Try both.
    ...(last.includes('-') ? [
      { first_name: first, last_name: last.replace(/-/g, '') },
      { first_name: first, last_name: last.replace(/-/g, ' ') },
    ] : []),
    // A middle name printed as the surname in SRC's export ("Nadim Bou Zgheib").
    ...(words.length > 2 ? [{ first_name: first, last_name: `${words[words.length - 2]} ${last}` }] : []),
    // The reverse: SRC printed only the FIRST half of a compound surname. "Gholam Kiani" is
    // registered as "GHOLAM KIANI KHOZANI", which an exact surname query misses entirely — and
    // falling through to the in-state surname search then offered up an unrelated urologist
    // named Kiani at the same address. Try the wildcard before any looser query.
    { first_name: first, last_name: `${last}*` },
    // Nicknames and initials: match the surname in-state and let scoring pick.
    ...(st ? [{ last_name: last, state: st }] : []),
    { last_name: last, first_name: `${first.slice(0, 2)}*` },
  ];
  const seen = new Map();
  for (const t of tries) {
    const r = await nppes(t);
    await sleep(DELAY);
    for (const rec of r) seen.set(String(rec.number), rec);
    if (r.some((rec) => { const g = gatesPass(rec, src); return g.givenOk && g.taxOk; })) break;
  }
  return [...seen.values()];
}

function slim(rec) {
  const tax = primaryTax(rec);
  const loc = addrsOf(rec).find((a) => a.address_purpose === 'LOCATION') || addrsOf(rec)[0] || {};
  const b = rec.basic || {};
  return {
    npi: rec.number,
    name: [b.first_name, b.middle_name, b.last_name].filter(Boolean).join(' '),
    credential: b.credential || '',
    taxonomyCode: tax.code || '',
    taxonomyDesc: tax.desc || '',
    city: loc.city || '', state: loc.state || '', zip: String(loc.postal_code || '').slice(0, 5),
    address: loc.address_1 || '', phone: loc.telephone_number || '',
  };
}

async function main() {
  if (!existsSync(TXT)) { console.error(`[src-npi] not found: ${TXT}`); process.exit(1); }
  const people = parseSrc(readFileSync(TXT, 'utf8'));

  // Anyone already in a runtime file keeps that NPI — never re-resolve a record we hold.
  const known = new Map();
  for (const f of ['final', 'to-review', 'urls', 'error-urls', 'no-url', 'currently-fellows']) {
    const p = resolve(ROOT, `providers/runtime/providers.${f}.json`);
    if (!existsSync(p)) continue;
    for (const rec of JSON.parse(readFileSync(p, 'utf8')).providers) {
      const k = nameKey(rec.name);
      if (k && !known.has(k)) known.set(k, { ...rec, _file: f });
    }
  }

  const todo = people.filter((p) => !known.has(p.key)).slice(0, LIMIT);
  console.log(`[src-npi] ${people.length} SRC surgeons · ${people.length - todo.length} already in the directory · resolving ${todo.length}`);

  const resolved = [], ambiguous = [], unresolved = [];
  let n = 0;
  for (const src of todo) {
    n++;
    const cands = await lookup(src);
    // Candidates failing a hard gate are not scored at all — they are a different person, or a
    // specialty SRC did not accredit. Kept aside so `ambiguous` can still show what was seen.
    const gated = cands.map((c) => ({ rec: c, gate: gatesPass(c, src) }));
    const eligible = gated.filter((g) => g.gate.givenOk && g.gate.taxOk);
    const scored = eligible.map(({ rec: c }) => ({ rec: c, ...score(c, src) })).sort((a, b) => b.s - a.s);
    const srcOut = {
      name: src.name, contexts: src.contexts, affiliation: src.affiliation,
      city: (src.location || {}).city || '', state: STATE_CODE[(src.location || {}).stateName] || '',
      stateName: (src.location || {}).stateName || '', zip: (src.location || {}).zip || '',
      address: (src.location || {}).street || '', phone: (src.location || {}).phone || '',
    };
    const best = scored[0], next = scored[1];
    // Clear winner: enough corroboration on its own, and no near-twin behind it.
    if (best && best.s >= 8 && (!next || best.s - next.s >= 3)) {
      resolved.push({ npi: best.rec.number, score: best.s, why: best.why, src: srcOut, nppes: slim(best.rec) });
      process.stdout.write(`  ${String(n).padStart(3)}/${todo.length} ✓ ${src.name} → ${best.rec.number} (${best.why.join(',')})\n`);
    } else if (best && best.s >= 5) {
      ambiguous.push({ src: srcOut, candidates: scored.slice(0, 5).map((c) => ({ score: c.s, why: c.why, ...slim(c.rec) })) });
      process.stdout.write(`  ${String(n).padStart(3)}/${todo.length} ? ${src.name} — ${scored.length} candidates, best ${best.s}\n`);
    } else {
      const blocked = gated.filter((g) => !g.gate.givenOk || !g.gate.taxOk)
        .map((g) => `${g.rec.number} ${g.rec.basic?.first_name} ${g.rec.basic?.last_name}` +
          `${!g.gate.givenOk ? ' [given-name]' : ''}${!g.gate.taxOk ? ' [taxonomy]' : ''}`);
      unresolved.push({ src: srcOut, candidatesSeen: cands.length, blockedByGate: blocked });
      process.stdout.write(`  ${String(n).padStart(3)}/${todo.length} ✗ ${src.name} — no usable NPPES match${blocked.length ? ` (${blocked.length} gated out)` : ''}\n`);
    }
  }

  // Surgeons we already hold but do not display: they have an NPI, they need a bio page.
  const heldNoBio = people.filter((p) => known.has(p.key))
    .map((p) => ({ src: p, rec: known.get(p.key) }))
    .filter(({ rec }) => rec._file !== 'final' && !rec.bio_url)
    .map(({ src, rec }) => ({
      npi: rec.npi, file: rec._file, name: rec.name,
      city: `${rec.city}, ${rec.state}`, contexts: src.contexts, affiliation: src.affiliation,
    }));

  writeFileSync(OUT, JSON.stringify({
    generatedAt: new Date().toISOString().slice(0, 10),
    source: 'https://www.surgicalreview.org/find-a-provider/ (US + Minimally Invasive Gynecology)',
    note: 'NPIs resolved from the live NPPES registry. NOTHING IS MERGED — apply-src-surgeons.mjs does that, and only after a bio-URL pass.',
    counts: { todo: todo.length, resolved: resolved.length, ambiguous: ambiguous.length, unresolved: unresolved.length, heldNoBio: heldNoBio.length },
    resolved, ambiguous, unresolved, heldNoBio,
  }, null, 2) + '\n');

  console.log(`\n[src-npi] resolved ${resolved.length} · ambiguous ${ambiguous.length} · unresolved ${unresolved.length} · held-without-bio ${heldNoBio.length}`);
  console.log(`[src-npi] wrote ${OUT.replace(ROOT + '/', '')}`);
}
main();
