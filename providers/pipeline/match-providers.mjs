#!/usr/bin/env node
/**
 * match-providers.mjs — join our providers to the harvested directory index to
 * produce bio URLs WITHOUT any web search.
 *
 * Tiers, highest confidence first:
 *   1. npi-exact  — the provider's 10-digit NPI appears in the profile URL. Many
 *                   systems embed it (NYU, AdventHealth, Advocate). An NPI is
 *                   globally unique, so this is a deterministic join: no name
 *                   ambiguity, no wrong-person risk.
 *   2. name@org   — first+last both appear in the slug, AND the domain is one this
 *                   provider's CMS employer resolved to. Org agreement is what makes
 *                   a name match safe.
 *   3. name+state — first+last in the slug on a domain whose org sits in the
 *                   provider's state. Weakest; emitted only when unambiguous.
 * Multiple competing candidates in a tier => recorded as ambiguous for an agent to
 * adjudicate, never guessed.
 *
 * Also uses NPPES `other_names` (maiden/former names) to catch married-name misses.
 *
 * Output (all under providers/temp/, gitignored):
 *   providers/temp/matched-bio-urls.json  [{npi,name,bio_url,method,domain}]
 *   providers/temp/match-ambiguous.json   candidates needing adjudication
 * Merge into the pipeline with:
 *   node providers/pipeline/merge-batch.mjs providers/temp/bio-urls.json providers/temp/matched-bio-urls.json
 *
 * USAGE  node providers/pipeline/match-providers.mjs [--all]
 *        (--all also considers providers that already have a bio URL)
 */
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeNppes, ENDO_TAXONOMY_CODES, isMdOrDo } from './fetch-providers.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const TEMP = resolve(ROOT, 'providers/temp');
const IDX_DIR = resolve(TEMP, 'directory-index');
const rd = (p, fb) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : fb);
const args = Object.fromEntries(process.argv.slice(2).map((x) => {
  const m = x.match(/^--([^=]+)=(.*)$/); return m ? [m[1], m[2]] : [x.replace(/^--/, ''), true];
}));

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z]/g, '');

function main() {
  if (!existsSync(IDX_DIR)) { console.error('no directory-index/ — run build-directory-index.mjs'); process.exit(1); }

  // ---- load the harvested index ----
  const byNpiUrl = new Map();          // npi -> url (from URLs embedding an NPI)
  const byDomain = new Map();          // domain -> [{url, slugNorm}]
  for (const f of readdirSync(IDX_DIR)) {
    if (!f.endsWith('.json') || f === '_summary.json') continue;
    const j = rd(resolve(IDX_DIR, f), null); if (!j || !j.urls) continue;
    const list = [];
    for (const u of j.urls) {
      const m = u.url.match(/\b(\d{10})\b/);
      if (m && !byNpiUrl.has(m[1])) byNpiUrl.set(m[1], u.url);
      list.push({ url: u.url, slug: norm(u.slug) });
    }
    byDomain.set(j.domain, list);
  }

  // ---- provider universe (MD/DO OB-GYN) + names ----
  const providers = new Map();
  for (const f of readdirSync(resolve(TEMP, 'nppes-cache')).filter((x) => x.endsWith('.json'))) {
    for (const rec of rd(resolve(TEMP, `nppes-cache/${f}`), [])) {
      const n = normalizeNppes(rec);
      if (!n.zip || !n.state || !ENDO_TAXONOMY_CODES.has(n.taxonomyCode) || !isMdOrDo(n.credential)) continue;
      if (providers.has(n.id)) continue;
      const b = rec.basic || {};
      const alts = (rec.other_names || []).map((o) => norm(o.last_name)).filter(Boolean);
      providers.set(n.id, { npi: n.id, name: n.name.replace(/,.*$/, '').trim(),
        first: norm(b.first_name), last: norm(b.last_name), altLast: alts, city: n.city, state: n.state });
    }
  }
  const gen = rd(resolve(ROOT, 'providers/runtime/providers.generated.json'), { providers: [] });
  for (const p of gen.providers) {
    const npi = String(p.npi);
    if (providers.has(npi)) continue;
    const parts = String(p.name || '').replace(/,.*$/, '').trim().split(/\s+/);
    providers.set(npi, { npi, name: (p.name || '').replace(/,.*$/, '').trim(),
      first: norm(parts[0]), last: norm(parts[parts.length - 1]), altLast: [], city: p.city, state: p.state });
  }

  // ---- already-known bio URLs (skip unless --all) ----
  const known = new Set();
  for (const u of rd(resolve(TEMP, 'bio-urls.json'), [])) if (u.bio_url) known.add(String(u.npi));
  const cd = resolve(TEMP, 'discover-codex');
  if (existsSync(cd)) for (const f of readdirSync(cd)) {
    if (!f.endsWith('.json') || f.endsWith('.last.json') || f.endsWith('.err.json')) continue;
    const r = rd(resolve(cd, f), null); if (r && r.bio_url) known.add(String(r.npi));
  }
  for (const p of gen.providers) if (p.endo_source) known.add(String(p.npi));

  // ---- provider -> candidate domains (via CMS employers) ----
  const orgDomain = new Map(rd(resolve(TEMP, 'org-domains.json'), []).map((o) => [o.name.toUpperCase(), o.domain]));
  const orgState = new Map(rd(resolve(TEMP, 'org-domains.json'), []).map((o) => [o.domain, o.state]));
  const npiDomains = new Map();
  const addDom = (npi, name) => {
    const d = orgDomain.get(String(name || '').toUpperCase()); if (!d) return;
    if (!npiDomains.has(npi)) npiDomains.set(npi, new Set());
    npiDomains.get(npi).add(d);
  };
  for (const e of rd(resolve(TEMP, 'cms-affiliations.json'), [])) for (const o of (e.orgs || [])) addDom(String(e.npi), o.facility_name);
  for (const e of rd(resolve(TEMP, 'cms-facility-affiliations.json'), [])) for (const o of (e.facilities || [])) if (o.name) addDom(String(e.npi), o.name);

  // ---- match ----
  const matched = [], ambiguous = [];
  const counts = { 'npi-exact': 0, 'name@org': 0, 'name+state': 0 };
  const nameHits = (list, p) => list.filter((u) => {
    if (!u.slug || !p.first || !p.last) return false;
    const lastOk = u.slug.includes(p.last) || p.altLast.some((a) => a && u.slug.includes(a));
    return lastOk && u.slug.includes(p.first);
  });

  for (const p of providers.values()) {
    if (!args.all && known.has(p.npi)) continue;

    // tier 1: NPI embedded in a profile URL (globally unique -> deterministic)
    const direct = byNpiUrl.get(p.npi);
    if (direct) {
      matched.push({ npi: p.npi, name: p.name, bio_url: direct, method: 'npi-exact', domain: (() => { try { return new URL(direct).hostname.replace(/^www\./, ''); } catch { return ''; } })() });
      counts['npi-exact']++; continue;
    }

    // tier 2: name match restricted to this provider's employer domains
    const doms = [...(npiDomains.get(p.npi) || [])].filter((d) => byDomain.has(d));
    let hits = [];
    for (const d of doms) hits.push(...nameHits(byDomain.get(d), p).map((u) => ({ ...u, domain: d })));
    if (hits.length === 1) {
      matched.push({ npi: p.npi, name: p.name, bio_url: hits[0].url, method: 'name@org', domain: hits[0].domain });
      counts['name@org']++; continue;
    }
    if (hits.length > 1) { ambiguous.push({ npi: p.npi, name: p.name, tier: 'name@org', candidates: hits.slice(0, 6).map((h) => h.url) }); continue; }

    // tier 3: name match on any indexed domain whose org is in the provider's state
    hits = [];
    for (const [d, list] of byDomain) {
      if ((orgState.get(d) || '').toUpperCase().slice(0, 2) !== String(p.state || '').toUpperCase().slice(0, 2)) continue;
      hits.push(...nameHits(list, p).map((u) => ({ ...u, domain: d })));
      if (hits.length > 3) break;
    }
    if (hits.length === 1) {
      matched.push({ npi: p.npi, name: p.name, bio_url: hits[0].url, method: 'name+state', domain: hits[0].domain });
      counts['name+state']++;
    } else if (hits.length > 1) {
      ambiguous.push({ npi: p.npi, name: p.name, tier: 'name+state', candidates: hits.slice(0, 6).map((h) => h.url) });
    }
  }

  writeFileSync(resolve(TEMP, 'matched-bio-urls.json'), JSON.stringify(matched.map((m) => ({ ...m, source_host: m.domain, note: `directory-index ${m.method}` })), null, 1) + '\n');
  writeFileSync(resolve(TEMP, 'match-ambiguous.json'), JSON.stringify(ambiguous, null, 1) + '\n');
  console.log(`[match] indexed domains ${byDomain.size} | NPI-bearing URLs ${byNpiUrl.size}`);
  console.log(`[match] MATCHED ${matched.length}`, counts);
  console.log(`[match] ambiguous ${ambiguous.length} (need adjudication)`);
  console.log('[match] → providers/temp/matched-bio-urls.json, match-ambiguous.json');
}
main();
