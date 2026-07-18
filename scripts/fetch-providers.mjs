#!/usr/bin/env node
/**
 * fetch-providers.mjs — refresh the endometriosis provider directory.
 *
 * Pulls OB/GYN providers from the free, public-domain NPPES NPI Registry API,
 * normalizes them into the app's provider schema, merges a hand-curated overlay
 * of verified specialists (websites, appointment links, verified flag), and
 * writes src/data/providers.generated.json for the app to consume.
 *
 * CACHING / DIFF (the important part): the previous providers.generated.json IS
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
 *   node scripts/fetch-providers.mjs --states=OH,NY          # live NPPES fetch
 *   node scripts/fetch-providers.mjs --mock=path/to.json     # offline pipeline test
 *   node scripts/fetch-providers.mjs --states=OH --date=2026-07-17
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
const ROOT = resolve(__dirname, '..');

const CURATED_PATH = resolve(ROOT, 'scripts/data/providers.curated.json');
const OUT_PATH = resolve(ROOT, 'src/data/providers.generated.json');
const CENTROIDS_PATH = resolve(ROOT, 'scripts/data/zip-centroids.json'); // optional metro coords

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
const ENDO_TAXONOMY_CODES = new Set([
  '207V00000X', // Obstetrics & Gynecology (general)
  '207VG0400X', // Gynecology
  '207VF0040X', // Female Pelvic Medicine & Reconstructive Surgery / Urogynecology (FPMRS)
]);

// Normalized specialty enum + display label, keyed by NUCC taxonomy code.
const SPECIALTY = {
  '207V00000X': { code: 'obgyn', label: 'OB/GYN' },
  '207VG0400X': { code: 'gyn', label: 'Gynecology' },
  '207VF0040X': { code: 'urogyn', label: 'Urogynecology (FPMRS)' },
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
function isPhysicianOrBlank(cred) {
  const t = credentialTokens(cred);
  if (t.length === 0) return true; // blank -> assume physician (taxonomy already gyn)
  if (t.includes('MD') || t.includes('DO')) return true;
  return !t.some((x) => NON_PHYSICIAN_CREDS.has(x));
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
async function fetchNppesPage({ state, taxonomy, skip }) {
  const params = new URLSearchParams({
    version: '2.1',
    enumeration_type: 'NPI-1',
    taxonomy_description: taxonomy,
    country_code: 'US',
    state,
    limit: '200',
    skip: String(skip),
  });
  const url = `https://npiregistry.cms.hhs.gov/api/?${params}`;
  const json = await fetchJsonWithRetry(url, `${state}/${taxonomy}@${skip}`);
  return json.results || [];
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

// 50 states + DC + Puerto Rico (US territory; providers are in NPPES, care is scarce).
const ALL_STATES = [
  'AL','AK','AZ','AR','CA','CO','CT','DE','DC','FL','GA','HI','ID','IL','IN','IA',
  'KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM',
  'NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA',
  'WV','WI','WY','PR',
];

// Pull every NPPES record for the given states (paged, sharded by taxonomy),
// rate-limited and de-duplicated by NPI. NPPES caps skip at 1000 (max 1200
// records per state+taxonomy); if a shard hits that ceiling we warn — dense
// states would need finer sharding by city/postal code (see CLAUDE.md).
async function fetchAllLive(states) {
  const expanded = states.includes('ALL') ? ALL_STATES : states;
  const byNpi = new Map();
  for (const state of expanded) {
    let stateCount = 0;
    for (const taxonomy of TAXONOMIES) {
      let got = 0;
      for (let skip = 0; skip <= 1000; skip += 200) {
        const page = await fetchNppesPage({ state, taxonomy, skip });
        for (const rec of page) byNpi.set(String(rec.number), rec);
        got += page.length;
        await sleep(150); // be polite to the free gov API
        if (page.length < 200) break; // last page
        if (skip === 1000) {
          console.warn(`  ⚠ ${state}/${taxonomy} hit the 1200-record ceiling — results truncated; shard by city.`);
        }
      }
      stateCount += got;
    }
    console.log(`  ${state}: ${stateCount} raw records`);
  }
  return [...byNpi.values()];
}

// ---------- normalize ----------
function toLocation(a) {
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

function normalizeNppes(rec) {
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
    name: basic.credential ? `${name}, ${basic.credential}` : name,
    credential: basic.credential || '',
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
  let raw = [];
  if (args.mock) {
    const mock = readJson(resolve(ROOT, args.mock), { results: [] });
    raw = mock.results || mock;
    console.log(`[mock] loaded ${raw.length} NPPES records from ${args.mock}`);
  } else {
    const states = (args.states || '')
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    if (states.length === 0) {
      console.error('Provide --states=OH,NY (or --states=ALL, or --mock=path). Aborting.');
      process.exit(1);
    }
    console.log(`[live] fetching NPPES for states: ${states.join(', ')}`);
    raw = await fetchAllLive(states);
    console.log(`[live] fetched ${raw.length} raw records`);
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
    if (!isPhysicianOrBlank(norm.credential)) { skippedNonPhysician++; continue; }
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

  // Age out records not seen this run (curated entries never expire).
  for (const [npi, entry] of [...byId]) {
    if (seen.has(npi) || curatedById.has(npi)) continue;
    const miss = (entry.missCount || 0) + 1;
    if (miss >= DROP_AFTER) { byId.delete(npi); counts.dropped++; }
    else byId.set(npi, { ...entry, missCount: miss, status: 'stale' });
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

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
