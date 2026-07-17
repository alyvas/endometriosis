#!/usr/bin/env node
/**
 * fetch-providers.mjs — refresh the endometriosis provider directory.
 *
 * Pulls OB/GYN providers from the free, public-domain NPPES NPI Registry API,
 * normalizes them into the app's provider schema, merges a hand-curated overlay
 * of verified specialists (websites, appointment links, verified flag), and
 * writes src/data/providers.generated.json for the app to consume.
 *
 * CACHING / DIFF (the important part): a persisted cache keyed by NPI lets a
 * re-run reuse unchanged records and detect change, so we don't re-verify what
 * hasn't moved and don't drop providers on a transient miss:
 *   - unchanged (same address + phone) -> reuse cached record verbatim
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
const CACHE_PATH = resolve(ROOT, 'scripts/data/providers.cache.json');
const OUT_PATH = resolve(ROOT, 'src/data/providers.generated.json');
const CENTROIDS_PATH = resolve(ROOT, 'scripts/data/zip-centroids.json'); // optional metro coords

const DROP_AFTER = 2; // consecutive misses before a provider is dropped

// OB/GYN taxonomy descriptions the NPPES read API accepts (text match).
const TAXONOMIES = [
  'Obstetrics & Gynecology',
  'Obstetrics & Gynecology, Female Pelvic Medicine and Reconstructive Surgery',
  'Obstetrics & Gynecology, Gynecology',
  'Obstetrics & Gynecology, Reproductive Endocrinology',
];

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

const ALL_STATES = [
  'AL','AK','AZ','AR','CA','CO','CT','DE','DC','FL','GA','HI','ID','IL','IN','IA',
  'KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM',
  'NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA',
  'WV','WI','WY',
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
function normalizeNppes(rec) {
  const npi = String(rec.number);
  const basic = rec.basic || {};
  const addr =
    (rec.addresses || []).find((a) => a.address_purpose === 'LOCATION') ||
    (rec.addresses || [])[0] ||
    {};
  const primaryTax =
    (rec.taxonomies || []).find((t) => t.primary) || (rec.taxonomies || [])[0] || {};
  const name = [basic.first_name, basic.last_name].filter(Boolean).join(' ').trim();
  const zip5 = (addr.postal_code || '').slice(0, 5);
  return {
    id: npi,
    npi,
    name: basic.credential ? `${name}, ${basic.credential}` : name,
    practice: rec.organization_name || basic.organization_name || '',
    specialty: primaryTax.desc || 'Obstetrics & Gynecology',
    address: [addr.address_1, addr.city, `${addr.state} ${zip5}`.trim()]
      .filter(Boolean)
      .join(', '),
    city: addr.city || '',
    state: addr.state || '',
    zip: zip5,
    phone: addr.telephone_number || '',
    insurance: [], // NPPES has no insurance; supplied by curated overlay
    website: '', // NPPES has no website; supplied by curated overlay
  };
}

// Identity for change detection: location + phone.
function locationKey(p) {
  return `${(p.address || '').toLowerCase()}|${(p.phone || '').replace(/\D/g, '')}`;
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
  const cache = readJson(CACHE_PATH, { providers: {} });
  cache.providers = cache.providers || {};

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
      console.error('Provide --states=OH,NY (or --mock=path). Aborting.');
      process.exit(1);
    }
    console.log(`[live] fetching NPPES for states: ${states.join(', ')}`);
    raw = await fetchAllLive(states);
    console.log(`[live] fetched ${raw.length} raw records`);
  }

  const centroids = readJson(CENTROIDS_PATH, {});
  const seen = new Set();
  const counts = { unchanged: 0, moved: 0, new: 0, dropped: 0, curatedOnly: 0 };

  // Process NPPES records through the cache.
  for (const rec of raw) {
    const norm = normalizeNppes(rec);
    if (!norm.zip || !norm.state) continue;
    seen.add(norm.id);
    const prev = cache.providers[norm.id];
    let status;
    if (!prev) {
      status = 'new';
      counts.new++;
    } else if (prev.locationKey === locationKey(norm)) {
      status = 'active';
      counts.unchanged++;
    } else {
      status = 'moved';
      counts.moved++;
    }
    cache.providers[norm.id] = {
      ...norm,
      status,
      needsReview: status === 'moved' || status === 'new',
      locationKey: locationKey(norm),
      missCount: 0,
      firstSeen: prev?.firstSeen || DATE,
      lastSeen: DATE,
    };
  }

  // Age out records not seen this run (unless they're curated-only, which never expire).
  for (const [npi, entry] of Object.entries(cache.providers)) {
    if (seen.has(npi)) continue;
    if (curatedById.has(npi)) continue; // curated overlay keeps it alive
    entry.missCount = (entry.missCount || 0) + 1;
    if (entry.missCount >= DROP_AFTER) {
      delete cache.providers[npi];
      counts.dropped++;
    } else {
      entry.status = 'stale';
    }
  }

  // Build the app output: cache ∪ curated, with curated overlay winning.
  const byId = new Map();
  for (const [npi, entry] of Object.entries(cache.providers)) {
    const coords = centroids[entry.zip];
    byId.set(npi, {
      ...entry,
      ...(coords ? { lat: coords.lat, lng: coords.lng } : {}),
      verified: false,
    });
  }
  for (const c of curated) {
    const id = String(c.id);
    const base = byId.get(id) || {};
    byId.set(id, {
      ...base,
      ...c, // curated fields win: name, website, insurance, verified, lat/lng, etc.
      verified: c.verified !== false,
      status: base.status || c.status || 'active',
      lastUpdated: DATE,
    });
    if (!seen.has(id) && !base.id) counts.curatedOnly++;
  }

  const providers = [...byId.values()].sort((a, b) => {
    if (!!b.verified !== !!a.verified) return a.verified ? -1 : 1;
    return (a.state || '').localeCompare(b.state || '') || (a.city || '').localeCompare(b.city || '');
  });

  const output = {
    generatedAt: DATE,
    source: args.mock ? 'mock + curated' : 'NPPES + curated',
    count: providers.length,
    providers,
  };

  writeJson(OUT_PATH, output);
  writeJson(CACHE_PATH, cache);
  console.log('diff:', counts);
  console.log(`wrote ${providers.length} providers -> ${OUT_PATH}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
