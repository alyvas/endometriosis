#!/usr/bin/env node
/**
 * fetch-providers.mjs — refresh the endometriosis provider directory.
 *
 * Pulls OB/GYN providers from the free, public-domain NPPES NPI Registry API,
 * normalizes them into the app's provider schema, merges a hand-curated overlay
 * of verified specialists (websites, appointment links, verified flag), and
 * writes providers/runtime/providers.urls.json for the app to consume.
 *
 * CACHING / DIFF (the important part): the previous providers.urls.json IS
 * the cache — a re-run reads it as prior state (keyed by NPI), reuses unchanged
 * records, preserves subagent-enrichment fields (website/fellowship/bioSignals),
 * and detects change, so we don't re-verify what hasn't moved or drop providers
 * on a transient miss. No separate cache file, and no page HTML is ever stored —
 * only derived facts + links.
 *   - unchanged (same address + phone) -> reuse record, keep enrichment
 *   - changed address/phone            -> status 'moved', needsReview: true
 *   - absent from NPPES this run        -> missCount++, drop after DROP_AFTER misses
 *   - new NPI                           -> status 'new', verified: false
 * The curated overlay (matched by NPI/id) always wins for website / verified /
 * insurance / appointmentUrl.
 *
 * USAGE
 *   node providers/pipeline/fetch-providers.mjs --states=OH,NY          # live NPPES fetch
 *   node providers/pipeline/fetch-providers.mjs --mock=path/to.json     # offline pipeline test
 *   node providers/pipeline/fetch-providers.mjs --states=OH --date=2026-07-17
 *
 * NOTE: cron scheduling is intentionally NOT wired up yet (see CLAUDE.md). Run
 * manually for now. Live runs require outbound HTTPS to npiregistry.cms.hhs.gov;
 * in a proxied sandbox use --mock to validate the pipeline.
 *
 * DATA LIMITS (see CLAUDE.md "Feasibility"): NPPES has no "endometriosis
 * specialist" taxonomy (only OB/GYN-level) and no websites. So NPPES gives the
 * broad base (status 'new'/unverified); the curated overlay supplies the
 * vetted "verified specialist" signal and websites.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
// This script lives at providers/pipeline/, so repo ROOT is two levels up.
const ROOT = resolve(__dirname, '../..');

const CURATED_PATH = resolve(ROOT, 'providers/pipeline/data/providers.curated.json');
const OUT_PATH = resolve(ROOT, 'providers/runtime/providers.urls.json');
const CENTROIDS_PATH = resolve(ROOT, 'providers/pipeline/data/zip-centroids.json'); // optional metro coords
const MIGS_SEED_PATH = resolve(ROOT, 'providers/temp/migs/migs-seed.json'); // MIGS-fellowship Tier-B overlay

const MIGS_MIN_CONFIDENCE = 0.6; // gate: only merge MIGS matches at/above this NPPES-match confidence

const DROP_AFTER = 2; // consecutive misses before a provider is dropped

// NPPES taxonomy_description is a "contains" match, so one query on the base
// string returns general OB/GYN AND every subspecialty (their descriptions all
// start with "Obstetrics & Gynecology"). One query per state keeps the pull fast.
const TAXONOMIES = ['Obstetrics & Gynecology'];

// We then filter to endo-relevant SURGICAL-gyn taxonomies by NUCC code. The text
// query also drags in Maternal-Fetal Medicine, Gyn-Onc, Repro-Endo, nurse
// practitioners, and providers whose primary specialty is unrelated but who hold
// a secondary OB/GYN taxonomy. We keep only the pool most likely to contain
// endometriosis surgeons: general OB/GYN (where MIGS/FMIGS-trained endo surgeons
// are coded), Gynecology, and FPMRS/Urogynecology. Dropped: Gyn-Onc (cancer
// focus), Reproductive Endocrinology (fertility/IVF), Complex Family Planning.
// NOTE: no NPPES taxonomy isolates endometriosis-excision surgeons — that signal
// only comes from the enrichment/curated layer (see `fellowship`, `verified`).
export const ENDO_TAXONOMY_CODES = new Set([
  '207V00000X', // Obstetrics & Gynecology (general)
  '207VG0400X', // Gynecology
  '207VF0040X', // Female Pelvic Medicine & Reconstructive Surgery / Urogynecology (FPMRS)
]);

// Normalized specialty enum + display label, keyed by NUCC taxonomy code.
export const SPECIALTY = {
  '207V00000X': { code: 'obgyn', label: 'OB/GYN' },
  '207VG0400X': { code: 'gyn', label: 'Gynecology' },
  '207VF0040X': { code: 'urogyn', label: 'Urogynecology' },
};

// Restrict to physicians (surgeons). NPPES `credential` is free text; keep only
// records whose credential names MD/DO (or is blank — some physicians omit it),
// and drop clearly non-physician credentials (nurse practitioners, PAs, midwives).
const NON_PHYSICIAN_CREDS = new Set([
  'NP', 'CNP', 'DNP', 'APRN', 'PA', 'PAC', 'CNM', 'WHNP', 'WHCNP', 'RN', 'RNC',
  'MSN', 'CRNA', 'FNP', 'AGNP', 'ND', 'DDS', 'DMD', 'PHARMD', 'PHD',
]);
function credentialTokens(cred) {
  return String(cred || '').toUpperCase().replace(/[^A-Z]/g, ' ').split(/\s+/).filter(Boolean);
}
export function isPhysicianOrBlank(cred) {
  const t = credentialTokens(cred);
  if (t.length === 0) return true; // blank -> assume physician (taxonomy already gyn)
  if (t.includes('MD') || t.includes('DO')) return true;
  return !t.some((x) => NON_PHYSICIAN_CREDS.has(x));
}

// Canonicalize the free-text NPPES credential into a standard form: the primary
// physician degree (MD/DO) first, then any additional degrees, comma-separated,
// periods/spaces stripped, deduped. Owner directive 2026-07-22.
//   "M.D."               -> "MD"
//   "M.D., M.P.H."       -> "MD, MPH"
//   "MD FACOG"           -> "MD, FACOG"
//   "D.O., F.A.C.O.O.G." -> "DO, FACOOG"
//   "MD, MD, FACOG"      -> "MD, FACOG"      (deduped)
//   "MEDICAL DOCTOR"     -> "MD"
//   ""                   -> ""               (left blank, never invented)
const PRIMARY_CRED = ['MD', 'DO', 'MBBS', 'MBCHB']; // ordered by precedence
// Conventional mixed-case for degrees that aren't written all-caps.
const CRED_CASE = { PHD: 'PhD', MSC: 'MSc', MBCHB: 'MBChB', SCD: 'ScD', MPHIL: 'MPhil', MSED: 'MSEd' };
// Business-entity / practice suffixes and NPPES junk — not degrees, so dropped.
const NON_DEGREE = new Set(['PC', 'PLLC', 'LLC', 'LTD', 'INC', 'SC', 'LLP', 'PA', 'PLC']);
export function normalizeCredential(cred) {
  const s = String(cred || '').toUpperCase()
    .replace(/\([^)]*\)/g, ' ')                 // drop parentheticals: "(antic. 5/16/14)"
    .replace(/\bMEDICAL\s+DOCTOR\b/g, 'MD');
  const tokens = [];
  for (const seg of s.split(',')) {
    // Real spaces separate distinct degrees ("MD FACOG"); periods are intra-degree
    // dots, so strip them within each space-delimited word ("PH.D." -> "PHD",
    // "M.D." -> "MD"). Then merge any run of leftover single letters ("M. D." ->
    // "M","D" -> "MD"; "F A C O G" -> "FACOG").
    const words = seg.trim().split(/\s+/).map((w) => w.replace(/\./g, '')).filter(Boolean);
    let buf = '';
    const flush = () => { if (buf) { tokens.push(buf); buf = ''; } };
    for (const w of words) {
      if (w.length === 1) buf += w;
      else { flush(); tokens.push(w); }
    }
    flush();
  }
  // "M,D," style (single letters split across commas) -> join into one degree.
  let list = tokens.length && tokens.every((t) => t.length === 1)
    ? [tokens.join('')] : tokens;
  list = [...new Set(list)].filter((t) => !NON_DEGREE.has(t)); // dedup + drop non-degrees
  const primary = PRIMARY_CRED.filter((p) => list.includes(p));
  const rest = list.filter((t) => !primary.includes(t));
  return [...primary, ...rest].map((t) => CRED_CASE[t] || t).join(', ');
}

// STRICT MD/DO gate (owner directive 2026-07-19: accept ONLY MD or DO physicians;
// blanks and nurse/PA credentials are dropped). Period/space/comma-insensitive so
// "M.D.", "M. D.", "M D", "MD, FACOG", "M.D.,M.P.H." and "Medical Doctor" all pass;
// "Doctor of Nursing Practice", ARNP/DNP/CNM/PA-C, MBBS, and blank do not.
export function isMdOrDo(cred) {
  const c = String(cred || '').toUpperCase().replace(/[^A-Z]/g, '');
  if (!c) return false;
  if (c === 'MEDICALDOCTOR') return true;
  if (/^DOCTOROF/.test(c)) return false; // "Doctor of Nursing Practice" etc.
  return /^(MD|DO)/.test(c);
}

// ---------- args ----------
function parseArgs(argv) {
  const args = {};
  for (const a of argv.slice(2)) {
    const m = a.match(/^--([^=]+)=(.*)$/);
    if (m) args[m[1]] = m[2];
    else if (a.startsWith('--')) args[a.slice(2)] = true;
  }
  return args;
}
const args = parseArgs(process.argv);
const DATE = args.date || new Date().toISOString().slice(0, 10);

function readJson(path, fallback) {
  if (!existsSync(path)) return fallback;
  return JSON.parse(readFileSync(path, 'utf8'));
}
function writeJson(path, data) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(data, null, 2) + '\n');
}

// ---------- NPPES ----------
// postalPrefix (optional) narrows a query to a ZIP prefix via NPPES's wildcard
// match (`postal_code=NNN*`) — the core of city/postal SHARDING for dense states
// where one state+taxonomy query would exceed the 1200-record pagination ceiling.
async function fetchNppesPage({ state, taxonomy, skip, postalPrefix }) {
  const params = new URLSearchParams({
    version: '2.1',
    enumeration_type: 'NPI-1',
    taxonomy_description: taxonomy,
    country_code: 'US',
    state,
    limit: '200',
    skip: String(skip),
  });
  if (postalPrefix) params.set('postal_code', `${postalPrefix}*`);
  const url = `https://npiregistry.cms.hhs.gov/api/?${params}`;
  const label = `${state}/${taxonomy}${postalPrefix ? `/${postalPrefix}` : ''}@${skip}`;
  const json = await fetchJsonWithRetry(url, label);
  return json.results || [];
}

// Fetch a single NPPES record by NPI. Used by the MIGS-seed merge to pull the
// authoritative spine for a matched fellow whose state was not part of any
// --states sweep (so it isn't already in the working set).
export async function fetchNppesByNpi(npi) {
  const params = new URLSearchParams({ version: '2.1', number: String(npi) });
  const json = await fetchJsonWithRetry(`https://npiregistry.cms.hhs.gov/api/?${params}`, `npi:${npi}`);
  return (json.results || [])[0] || null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// GET JSON with retry + exponential backoff for transient failures.
// NOTE: Node's built-in fetch (undici) ignores HTTP(S)_PROXY. Behind a proxy,
// set a global dispatcher (undici ProxyAgent) or run where egress is direct.
async function fetchJsonWithRetry(url, label, attempt = 0) {
  try {
    const res = await fetch(url, { headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (err) {
    if (attempt >= 4) throw new Error(`NPPES failed for ${label}: ${err.message}`);
    const wait = 500 * 2 ** attempt;
    console.warn(`  retry ${label} in ${wait}ms (${err.message})`);
    await sleep(wait);
    return fetchJsonWithRetry(url, label, attempt + 1);
  }
}

// 50 states + DC, plus US territories with their own NPPES `state` codes.
// Territories are low-volume — a single un-sharded query stays under the ceiling.
const STATES_50_DC = [
  'AL','AK','AZ','AR','CA','CO','CT','DE','DC','FL','GA','HI','ID','IL','IN','IA',
  'KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM',
  'NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA',
  'WV','WI','WY',
];
const TERRITORIES = ['PR','VI','GU','AS','MP']; // Puerto Rico, USVI, Guam, Am. Samoa, N. Marianas
const ALL_STATES = [...STATES_50_DC, ...TERRITORIES];

// Invert the committed ZIP3→state range map into the set of 3-digit ZIP prefixes
// assigned to each state. These are the deterministic SHARDS: querying NPPES with
// `postal_code=NNN*` per prefix keeps almost every shard well under the 1200-record
// ceiling, and the rare dense metro (100xx NYC, 900xx LA) sub-shards by a 4th digit.
const ZIP_RANGES = readJson(resolve(ROOT, 'providers/runtime/zip-prefix-to-state.json'), { ranges: [] }).ranges || [];
function zip3PrefixesForState(state) {
  const out = [];
  for (const [lo, hi, st] of ZIP_RANGES) {
    if (st !== state) continue;
    for (let n = lo; n <= hi; n++) out.push(String(n).padStart(3, '0'));
  }
  return out;
}

const RAW_CACHE_DIR = resolve(ROOT, 'providers/temp/nppes-cache');

// Page one (state, taxonomy, postalPrefix) shard fully. Returns { records, truncated }
// where truncated=true means the shard hit the 1200 ceiling and must be sub-sharded.
async function fetchShardPages({ state, taxonomy, postalPrefix }) {
  const records = [];
  let truncated = false;
  for (let skip = 0; skip <= 1000; skip += 200) {
    const page = await fetchNppesPage({ state, taxonomy, skip, postalPrefix });
    records.push(...page);
    await sleep(120); // be polite to the free gov API
    if (page.length < 200) break; // last page
    if (skip === 1000) truncated = true; // full page at the ceiling → more remain
  }
  return { records, truncated };
}

// Recursively shard a ZIP prefix until every leaf is under the ceiling. A prefix
// like "100" that truncates splits into "1000".."1009"; NPPES accepts wildcard on
// any prefix length. Depth is bounded (ZIP is 5 digits) so recursion terminates.
async function fetchPrefixRecursive({ state, taxonomy, prefix, byNpi }) {
  const { records, truncated } = await fetchShardPages({ state, taxonomy, postalPrefix: prefix });
  for (const rec of records) byNpi.set(String(rec.number), rec);
  if (truncated && prefix.length < 5) {
    console.warn(`    ↳ ${state} ${prefix}* truncated (${records.length}) — sub-sharding to ${prefix}0–${prefix}9`);
    for (let d = 0; d <= 9; d++) {
      await fetchPrefixRecursive({ state, taxonomy, prefix: prefix + d, byNpi });
    }
  } else if (truncated) {
    console.warn(`    ⚠ ${state} ${prefix}* still truncated at ZIP5 depth — possible undercount.`);
  }
}

// Fetch every NPPES record for one state, de-duplicated by NPI. Fast path: one
// un-sharded state query; if it truncates, fall back to exhaustive ZIP3 sharding
// (the fast-path partial is a harmless subset — same Map). Result is cached to
// providers/temp/nppes-cache/<state>.json so a resumed national sweep skips it.
async function fetchState(state, { refresh } = {}) {
  const cachePath = resolve(RAW_CACHE_DIR, `${state}.json`);
  if (!refresh && existsSync(cachePath)) {
    const cached = readJson(cachePath, []);
    console.log(`  ${state}: ${cached.length} raw records (cached)`);
    return cached;
  }
  const byNpi = new Map();
  const isTerritory = TERRITORIES.includes(state);
  for (const taxonomy of TAXONOMIES) {
    if (isTerritory) {
      const { records } = await fetchShardPages({ state, taxonomy });
      for (const rec of records) byNpi.set(String(rec.number), rec);
      continue;
    }
    const { records, truncated } = await fetchShardPages({ state, taxonomy });
    for (const rec of records) byNpi.set(String(rec.number), rec);
    if (!truncated) continue;
    console.warn(`  ⚠ ${state}/${taxonomy} exceeded 1200 — sharding by ZIP3 prefix`);
    for (const prefix of zip3PrefixesForState(state)) {
      await fetchPrefixRecursive({ state, taxonomy, prefix, byNpi });
    }
  }
  const records = [...byNpi.values()];
  mkdirSync(RAW_CACHE_DIR, { recursive: true });
  writeFileSync(cachePath, JSON.stringify(records, null, 0) + '\n');
  console.log(`  ${state}: ${records.length} raw records → cached`);
  return records;
}

// Pull every NPPES record for the given states, de-duplicated by NPI across states.
async function fetchAllLive(states, opts = {}) {
  const expanded = states.includes('ALL') ? ALL_STATES : states;
  const byNpi = new Map();
  for (const state of expanded) {
    for (const rec of await fetchState(state, opts)) byNpi.set(String(rec.number), rec);
  }
  return [...byNpi.values()];
}

// ---------- normalize ----------
export function toLocation(a) {
  const zip5 = (a.postal_code || '').slice(0, 5);
  if (!zip5 || !a.state) return null;
  return {
    address: [a.address_1, a.city, `${a.state} ${zip5}`.trim()].filter(Boolean).join(', '),
    city: a.city || '',
    state: a.state || '',
    zip: zip5,
    phone: a.telephone_number || '',
  };
}

export function normalizeNppes(rec) {
  const npi = String(rec.number);
  const basic = rec.basic || {};
  const primaryTax =
    (rec.taxonomies || []).find((t) => t.primary) || (rec.taxonomies || [])[0] || {};
  const name = [basic.first_name, basic.last_name].filter(Boolean).join(' ').trim();

  // A provider can practice at multiple sites in different ZIPs/states. Collect
  // every practice (LOCATION) address — the primary plus `practiceLocations` —
  // so they surface in each ZIP and each state. Dedupe by zip+street.
  const rawLocs = [
    ...(rec.addresses || []).filter((a) => a.address_purpose === 'LOCATION'),
    ...(rec.practiceLocations || []),
  ];
  const locations = [];
  const seenLoc = new Set();
  for (const a of rawLocs) {
    const loc = toLocation(a);
    if (!loc) continue;
    const key = `${loc.zip}|${loc.address.toLowerCase()}`;
    if (seenLoc.has(key)) continue;
    seenLoc.add(key);
    locations.push(loc);
  }
  const primary = locations[0] || { address: '', city: '', state: '', zip: '', phone: '' };

  // NPPES-owned fields only. specialty enum, fellowships, website, and the
  // endometriosis flags are assembled in main() so enrichment isn't clobbered.
  return {
    id: npi,
    npi,
    name: basic.credential ? `${name}, ${normalizeCredential(basic.credential)}` : name,
    credential: normalizeCredential(basic.credential),
    practice: rec.organization_name || basic.organization_name || '',
    taxonomyCode: primaryTax.code || '',
    // Primary practice location (used for default display + centroid lookup).
    address: primary.address,
    city: primary.city,
    state: primary.state,
    zip: primary.zip,
    phone: primary.phone,
    // All practice sites, for multi-ZIP / multi-state search.
    locations,
    zips: [...new Set(locations.map((l) => l.zip))],
    states: [...new Set(locations.map((l) => l.state))],
    insurance: [], // NPPES has no insurance; supplied by curated overlay
  };
}

// Identity for change detection: every practice ZIP + primary phone. A change at
// any location (added/removed/moved site) flips this and flags the record.
function locationKey(p) {
  const zips = (p.zips && p.zips.length ? p.zips : [p.zip]).slice().sort().join(',');
  return `${zips}|${(p.phone || '').replace(/\D/g, '')}`;
}

// Route fetch through an HTTP(S) proxy when one is configured (e.g. a sandbox
// egress proxy). Node's built-in fetch ignores HTTP(S)_PROXY, so we wire up an
// undici ProxyAgent. No-op on a normal machine with direct egress.
async function configureProxy() {
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY;
  if (!proxy) return;
  try {
    const { setGlobalDispatcher, ProxyAgent } = await import('undici');
    setGlobalDispatcher(new ProxyAgent(proxy));
    console.log(`[proxy] routing requests through ${proxy}`);
  } catch {
    console.warn('[proxy] HTTPS_PROXY is set but "undici" is not installed; direct fetch may be blocked.');
  }
}

// ---------- main ----------
async function main() {
  await configureProxy();
  const curated = readJson(CURATED_PATH, []);
  const curatedById = new Map(curated.map((c) => [String(c.id), c]));

  // Prior state = the previous generated JSON itself (single source of truth; no
  // separate cache file). This preserves subagent-enrichment fields (website,
  // fellowship, bioSignals, confidence) across refreshes.
  const prevOut = readJson(OUT_PATH, { providers: [] });
  const prev = new Map((prevOut.providers || []).map((p) => [String(p.id), p]));

  // Gather NPPES records (live or mock).
  // sweptStates scopes the age-out below: null = full universe (mock or --states=ALL,
  // so any unseen provider ages out); a Set = only those states were queried this
  // run (age out only providers there); empty Set = MIGS-only run (age out nothing).
  let raw = [];
  let sweptStates = null;
  if (args.mock) {
    const mock = readJson(resolve(ROOT, args.mock), { results: [] });
    raw = mock.results || mock;
    console.log(`[mock] loaded ${raw.length} NPPES records from ${args.mock}`);
  } else {
    const states = (args.states || '')
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    if (states.length === 0 && !args.migs) {
      console.error('Provide --states=OH,NY (or --states=ALL, --mock=path, or --migs). Aborting.');
      process.exit(1);
    }
    if (states.length) {
      console.log(`[live] fetching NPPES for states: ${states.join(', ')}`);
      raw = await fetchAllLive(states, { refresh: !!args.refresh });
      console.log(`[live] fetched ${raw.length} raw records`);
      // --cache-only: populate providers/temp/nppes-cache/<state>.json and STOP
      // (no generated.json rewrite). This stages the national raw pull for the
      // incremental, per-batch merge (add-candidates.mjs) so generated.json grows
      // only with providers we actually bio-process — not tens of thousands at once.
      if (args['cache-only']) {
        console.log(`[cache-only] cached raw pull for ${states.includes('ALL') ? 'ALL states' : states.join(', ')}; skipping generated.json merge.`);
        return;
      }
      // Global age-out only for a full ALL sweep; otherwise scope to swept states.
      sweptStates = states.includes('ALL') ? null : new Set(states);
    } else {
      console.log('[migs] MIGS-seed-only run — no state sweep; providers added via by-NPI fetch.');
      sweptStates = new Set(); // age out nothing
    }
  }

  const centroids = readJson(CENTROIDS_PATH, {});
  const seen = new Set();
  const counts = { unchanged: 0, moved: 0, new: 0, dropped: 0, curatedOnly: 0 };

  // Working set starts from prior state so enrichment survives; NPPES fields refresh.
  const byId = new Map(prev);

  let skippedTaxonomy = 0;
  let skippedNonPhysician = 0;
  for (const rec of raw) {
    const norm = normalizeNppes(rec);
    if (!norm.zip || !norm.state) continue;
    if (!ENDO_TAXONOMY_CODES.has(norm.taxonomyCode)) { skippedTaxonomy++; continue; }
    if (!isMdOrDo(norm.credential)) { skippedNonPhysician++; continue; }
    seen.add(norm.id);
    const before = prev.get(norm.id);
    let status;
    if (!before) { status = 'new'; counts.new++; }
    else if (before.locationKey === locationKey(norm)) { status = 'active'; counts.unchanged++; }
    else { status = 'moved'; counts.moved++; }
    const coords = centroids[norm.zip];
    const spec = SPECIALTY[norm.taxonomyCode] || { code: 'obgyn', label: 'OB/GYN' };
    // fellowships = taxonomy-derived (FPMRS for urogyn) ∪ enrichment-derived (MIGS/FMIGS).
    const taxFellowships = spec.code === 'urogyn' ? ['FPMRS'] : [];
    const enrichFellowships = (before?.fellowships || []).filter((f) => f !== 'FPMRS');
    byId.set(norm.id, {
      ...before, // preserve enrichment (website, endo flags, MIGS fellowship)
      ...norm, // refresh NPPES facts: name, address, phone, taxonomy
      ...(coords ? { lat: coords.lat, lng: coords.lng } : {}),
      specialty: spec.code, // enum: 'obgyn' | 'gyn' | 'urogyn'
      specialtyLabel: spec.label,
      fellowships: [...new Set([...taxFellowships, ...enrichFellowships])],
      // enrichment-owned; preserved from prior run, defaulted for new records:
      website: before?.website || '',
      performs_endometriosis_excision: before?.performs_endometriosis_excision || false,
      endometriosis_center_of_excellence: before?.endometriosis_center_of_excellence || false,
      endometriosis_focus: before?.endometriosis_focus || false,
      verified: before?.verified === true,
      status,
      needsReview: status === 'moved' || status === 'new' || !!before?.needsReview,
      locationKey: locationKey(norm),
      missCount: 0,
      firstSeen: before?.firstSeen || DATE,
      lastSeen: DATE,
    });
  }

  // Age out records not seen this run — but ONLY within the states we actually
  // swept (curated entries never expire; providers in un-swept states are left
  // untouched, so a per-state or MIGS-only run can't expire the rest of the map).
  for (const [npi, entry] of [...byId]) {
    if (seen.has(npi) || curatedById.has(npi)) continue;
    if (sweptStates) {
      if (sweptStates.size === 0) continue; // MIGS-only run: age out nothing
      const entryStates = (entry.states && entry.states.length ? entry.states : [entry.state]).map((s) => (s || '').toUpperCase());
      if (!entryStates.some((s) => sweptStates.has(s))) continue; // not in a swept state
    }
    const miss = (entry.missCount || 0) + 1;
    if (miss >= DROP_AFTER) { byId.delete(npi); counts.dropped++; }
    else byId.set(npi, { ...entry, missCount: miss, status: 'stale' });
  }

  // MIGS-seed overlay (Tier B — signal, not proof). Confidence-gated. Adds the
  // 'MIGS' fellowship tag from the CBGF/FMIGS crawl and, where the NPPES state is
  // stale, lets the roster's stated current-practice state win (flagged so a
  // re-run knows to re-check whether NPPES has caught up). Never sets endo flags
  // or verified — MIGS-trained ≠ confirmed endo.
  const migsSeed = readJson(MIGS_SEED_PATH, []);
  for (const s of migsSeed) {
    const id = String(s.npi);
    if ((s.match_confidence ?? 0) < MIGS_MIN_CONFIDENCE) { counts.migsBelowGate = (counts.migsBelowGate || 0) + 1; continue; }
    let base = byId.get(id);
    // Provider not in the working set (their state wasn't swept) — pull the NPPES
    // spine by NPI so they can be searched nationwide.
    if (!base && !args.mock) {
      try {
        const rec = await fetchNppesByNpi(id);
        if (rec) {
          const norm = normalizeNppes(rec);
          if (norm.zip && norm.state && ENDO_TAXONOMY_CODES.has(norm.taxonomyCode)) {
            const spec = SPECIALTY[norm.taxonomyCode] || { code: 'obgyn', label: 'OB/GYN' };
            base = {
              ...norm, specialty: spec.code, specialtyLabel: spec.label,
              fellowships: spec.code === 'urogyn' ? ['FPMRS'] : [],
              website: '', performs_endometriosis_excision: false,
              endometriosis_center_of_excellence: false, endometriosis_focus: false,
              verified: false, status: 'new', locationKey: locationKey(norm),
              missCount: 0, firstSeen: DATE, lastSeen: DATE,
            };
          }
        }
      } catch (e) { console.warn(`  [migs] NPI ${id} fetch failed: ${e.message}`); }
    }
    if (!base) { counts.migsUnresolved = (counts.migsUnresolved || 0) + 1; continue; }

    // Tag MIGS (preserve any existing fellowships, e.g. FPMRS).
    const fellowships = [...new Set([...(base.fellowships || []), 'MIGS'])];

    // Location override: roster current-practice state wins over a stale NPPES
    // address. Inject a roster-derived primary location + state so the app
    // surfaces the provider where they actually practice now, and flag it.
    let loc = {};
    const conflict = s.location_override && s.location_override.roster_state
      && s.location_override.roster_state !== s.location_override.nppes_state
      ? s.location_override : null;
    if (conflict) {
      const rosterLoc = {
        address: [conflict.roster_city, conflict.roster_state].filter(Boolean).join(', ')
          + ' — per program roster; NPPES lists ' + (conflict.nppes_city || conflict.nppes_state) + ' (not yet updated)',
        city: conflict.roster_city || '', state: conflict.roster_state, zip: '', phone: base.phone || '',
      };
      const others = (base.locations || []).filter((l) => (l.state || '') !== conflict.roster_state);
      const locations = [rosterLoc, ...others];
      loc = {
        address: rosterLoc.address, city: rosterLoc.city, state: rosterLoc.state, zip: '',
        locations,
        zips: [...new Set(locations.map((l) => l.zip).filter(Boolean))],
        states: [...new Set(locations.map((l) => l.state).filter(Boolean))],
        practice_location_source: 'roster',
        location_conflict: { ...conflict, resolved: false, detected_at: conflict.detected_at || DATE },
      };
    } else {
      // No conflict (NPPES agrees or roster silent): NPPES location stands. If a
      // prior run had recorded a conflict that NPPES has since caught up on, mark resolved.
      const prior = base.location_conflict;
      loc = {
        practice_location_source: 'nppes',
        location_conflict: prior && prior.roster_state === base.state
          ? { ...prior, resolved: true, resolved_at: DATE }
          : null,
      };
    }

    const needsReview = !!conflict || (s.verdict && s.verdict !== 'STRONG') || !!base.needsReview;
    byId.set(id, {
      ...base,
      ...loc,
      fellowships,
      roster_name: s.roster_name || base.roster_name,
      migs_source: s.migs_source || base.migs_source,
      match_confidence: s.match_confidence,
      verified: base.verified === true, // never elevated by MIGS
      needsReview,
      status: base.status || 'new',
      lastSeen: DATE,
    });
    counts.migs = (counts.migs || 0) + 1;
  }

  // Curated overlay wins (name, website, verified, insurance, ...).
  for (const c of curated) {
    const id = String(c.id);
    const base = byId.get(id) || {};
    byId.set(id, {
      ...base,
      ...c,
      verified: c.verified !== false,
      status: base.status || c.status || 'active',
      lastUpdated: DATE,
    });
    if (!seen.has(id) && !base.id) counts.curatedOnly++;
  }

  // Location-only ordering — no quality ranking (facts are conveyed by badges).
  const providers = [...byId.values()].sort(
    (a, b) => (a.state || '').localeCompare(b.state || '') || (a.city || '').localeCompare(b.city || '')
  );

  const output = {
    generatedAt: DATE,
    source: args.mock ? 'mock + curated' : 'NPPES + curated',
    count: providers.length,
    providers,
  };

  writeJson(OUT_PATH, output);
  console.log('diff:', counts, '| skipped off-taxonomy:', skippedTaxonomy, '| skipped non-physician:', skippedNonPhysician);
  console.log(`wrote ${providers.length} providers -> ${OUT_PATH}`);
}

// Run only when executed directly (so build-migs-seed.mjs can import the
// normalizer + by-NPI fetch without triggering a full pipeline run).
const INVOKED_DIRECTLY = resolve(process.argv[1] || '') === resolve(fileURLToPath(import.meta.url));
if (INVOKED_DIRECTLY) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
