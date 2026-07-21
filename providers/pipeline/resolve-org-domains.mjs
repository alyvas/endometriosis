#!/usr/bin/env node
/**
 * resolve-org-domains.mjs — turn CMS employer NAMES into web DOMAINS, free.
 *
 * CMS tells us where a provider works but has no website field. This resolves each
 * org to a domain using only local/open data, cheapest source first:
 *   1. known-host   — the 434 hosts already discovered (proven institutional domains)
 *   2. endpoint     — NPPES HIE endpoint hostnames (kp.org, aurora.org, ssmhc.com…)
 *   3. osm/wikidata — open facility→website tables (name + state match)
 * Anything unresolved is written to org-domains-todo.json for ONE Sonnet agent per
 * ~40 orgs — resolving orgs (~2.6k) instead of providers (~6.1k) is the whole point.
 *
 * Matching is conservative: names are normalized (legal suffixes stripped), and a
 * match requires the org's distinctive tokens to line up with the domain/facility
 * name, with state agreement where known. CMS phone is kept on the record so a
 * later step can confirm a candidate domain deterministically.
 *
 * USAGE  node providers/pipeline/resolve-org-domains.mjs [--limit=N]
 */
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const TEMP = resolve(ROOT, 'providers/temp');
const OUT = resolve(TEMP, 'org-domains.json');
const TODO = resolve(TEMP, 'org-domains-todo.json');
const rd = (p, fb) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : fb);

// ---------- name normalization ----------
const LEGAL = /\b(LLC|L L C|INC|INCORPORATED|PC|P C|PA|LLP|LP|LTD|CORP|CORPORATION|COMPANY|CO|GROUP HOLDING|HOLDINGS?|THE|OF|AND|&|MEDICAL GROUP|PHYSICIANS? ORGANIZATION|PHYSICIAN ORGANIZATION)\b/g;
const STOP = new Set(['HOSPITAL', 'HOSPITALS', 'HEALTH', 'HEALTHCARE', 'MEDICAL', 'CENTER', 'CENTRE', 'SYSTEM',
  'CLINIC', 'REGIONAL', 'COMMUNITY', 'UNIVERSITY', 'MEMORIAL', 'SAINT', 'ST', 'GENERAL', 'CARE', 'WOMENS',
  'WOMEN', 'OBSTETRICS', 'GYNECOLOGY', 'ASSOCIATES', 'ASSOCIATION', 'PARTNERS', 'SERVICES', 'INSTITUTE']);
const norm = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9 ]+/g, ' ').replace(LEGAL, ' ').replace(/\s+/g, ' ').trim();
const tokens = (s) => norm(s).split(' ').filter(Boolean);
// distinctive tokens = the ones that actually identify the org (drop generic healthcare words)
const distinct = (s) => tokens(s).filter((t) => t.length > 2 && !STOP.has(t));
const compact = (s) => tokens(s).join('');

function hostOf(u) { try { return new URL(/^https?:/.test(u) ? u : `https://${u}`).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; } }
// registrable-ish domain (handles co.uk-style rarely needed here)
function registrable(host) {
  const p = host.split('.').filter(Boolean);
  return p.length <= 2 ? host : p.slice(-2).join('.');
}
const hostCore = (host) => registrable(host).split('.')[0].replace(/[^a-z0-9]/g, '');

// Generic healthcare words a real domain may append to the org's identity
// ("stanford" + "healthcare"). Anything else left over means a DIFFERENT entity.
const GENERIC_SUFFIX = /^(health|healthcare|care|hospital|hospitals|med|medical|medicine|medcenter|clinic|clinics|system|group|physicians|physician|doctors|docs|mc|hs|org|now|online)*$/;

// PRECISION-FIRST domain match. A loose "any two tokens appear" rule wrongly tied
// NEW YORK UNIVERSITY to holisticgynecologynewyork.com, so we require the host core
// to BEGIN with the org's identity and leave only generic healthcare words behind.
function domainMatches(org, host) {
  const core = hostCore(host);
  if (!core) return false;
  const all = tokens(org).join('').toLowerCase();      // STANFORDHEALTHCARE
  const key = distinct(org).join('').toLowerCase();    // STANFORD
  if (!key || key.length < 4) return false;
  if (core === all || core === key) return true;
  // core must START with the identity (not merely contain it somewhere), and the
  // remainder must be generic healthcare filler.
  if (core.startsWith(key)) return GENERIC_SUFFIX.test(core.slice(key.length));
  if (core.startsWith(all)) return GENERIC_SUFFIX.test(core.slice(all.length));
  return false;
}

// Never resolve an org to an aggregator/marketplace/social domain — those are barred
// as sources, and a stray OSM `website` tag can point at one (care.com et al.).
const BAD_DOMAIN = /^(care|healthgrades|vitals|doximity|zocdoc|webmd|usnews|sharecare|ratemds|wellness|findatopdoc|md|yelp|facebook|linkedin|instagram|twitter|x|google|wikipedia|icarebetter|nancysnook|nook)\./i;

// Pick the best known/endpoint host: prefer the MOST specific identity match
// (stanfordhealthcare.org over stanford.edu, mayoclinic.org over mayo.edu).
function bestHost(orgName, hosts) {
  const all = tokens(orgName).join('').toLowerCase();
  const key = distinct(orgName).join('').toLowerCase();
  let best = null, bestScore = -1;
  for (const h of hosts) {
    if (BAD_DOMAIN.test(registrable(h))) continue;
    if (!domainMatches(orgName, h)) continue;
    const core = hostCore(h);
    const score = core === all ? 3 : core === key ? 2 : 1;
    // higher score wins; tie-break on the LONGER core (more specific domain)
    if (score > bestScore || (score === bestScore && best && core.length > hostCore(best).length)) {
      best = h; bestScore = score;
    }
  }
  return best;
}

// States agree when both are known and equal (2-letter or full name), else unknown.
function stateOk(orgState, candState) {
  if (!orgState || !candState) return null; // unknown, not a conflict
  const a = orgState.toUpperCase(), b = candState.toUpperCase();
  return a.slice(0, 2) === b.slice(0, 2) || b.startsWith(a) || a.startsWith(b);
}

function main() {
  const orgs = rd(resolve(TEMP, 'org-list.json'), []);
  if (!orgs.length) { console.error('missing org-list.json — run the CMS steps first'); process.exit(1); }

  // ---- source 1: hosts already discovered ----
  const knownHosts = new Set();
  const cd = resolve(TEMP, 'discover-codex');
  if (existsSync(cd)) for (const f of readdirSync(cd)) {
    if (!f.endsWith('.json') || f.endsWith('.last.json') || f.endsWith('.err.json')) continue;
    const r = rd(resolve(cd, f), null); if (r && r.bio_url) knownHosts.add(hostOf(r.bio_url));
  }
  for (const u of rd(resolve(TEMP, 'bio-urls.json'), [])) if (u.bio_url) knownHosts.add(hostOf(u.bio_url));
  for (const p of rd(resolve(ROOT, 'providers/runtime/providers.generated.json'), { providers: [] }).providers)
    if (p.endo_source) knownHosts.add(hostOf(p.endo_source));
  knownHosts.delete('');

  // ---- source 2: NPPES HIE endpoint hostnames (generic middleware excluded) ----
  const GENERIC = /epichosted\.com|officeally\.io|abilitynetwork\.com|surescripts|nextgen|athenahealth|updox|directtrust|medallies|inovalon|availity/i;
  const endpointHosts = new Set();
  const cacheDir = resolve(TEMP, 'nppes-cache');
  if (existsSync(cacheDir)) for (const f of readdirSync(cacheDir).filter((x) => x.endsWith('.json'))) {
    for (const rec of rd(resolve(cacheDir, f), [])) for (const e of (rec.endpoints || [])) {
      const u = e.endpoint || ''; if (!/^https?:/i.test(u)) continue;
      const h = registrable(hostOf(u)); if (h && !GENERIC.test(h)) endpointHosts.add(h);
    }
  }

  // ---- source 3: open facility→website tables ----
  const facilities = rd(resolve(TEMP, 'facility-websites.json'), []);
  const facIndex = new Map(); // compact name -> [{host, state}]
  for (const f of facilities) {
    const h = registrable(hostOf(f.website)); if (!h || BAD_DOMAIN.test(h)) continue;
    const k = compact(f.name); if (!k) continue;
    if (!facIndex.has(k)) facIndex.set(k, []);
    facIndex.get(k).push({ host: h, state: f.state, name: f.name, source: f.source });
  }

  const resolved = [], todo = [];
  for (const org of orgs) {
    let hit = null;
    // 1 known hosts (best match, not first)
    const kh = bestHost(org.name, knownHosts);
    if (kh) hit = { domain: registrable(kh), via: 'known-host' };
    // 2 endpoint domains
    if (!hit) { const eh = bestHost(org.name, endpointHosts); if (eh) hit = { domain: eh, via: 'nppes-endpoint' }; }
    // 3 osm/wikidata EXACT normalized-name match (state must not conflict)
    if (!hit) {
      const cands = facIndex.get(compact(org.name)) || [];
      const pick = cands.find((c) => stateOk(org.state, c.state) !== false);
      if (pick) hit = { domain: pick.host, via: pick.source };
    }
    // 3b osm/wikidata distinctive-token match — REQUIRES an affirmative state match,
    // since names like "ST LUKES HOSPITAL" collide across many states.
    if (!hit) {
      const d = distinct(org.name);
      if (d.length) {
        const matches = [];
        for (const [k, cands] of facIndex) {
          if (!d.every((t) => k.includes(t.toLowerCase()) || k.includes(t))) continue;
          for (const c of cands) if (stateOk(org.state, c.state) === true) matches.push(c);
        }
        // only accept when it is unambiguous (one distinct domain survives)
        const uniq = [...new Set(matches.map((m) => m.host))];
        if (uniq.length === 1) hit = { domain: uniq[0], via: `${matches[0].source}-token` };
      }
    }
    const rec = { name: org.name, count: org.count, city: org.city, state: org.state, phone: org.phone, kind: org.kind };
    if (hit) resolved.push({ ...rec, ...hit }); else todo.push(rec);
  }

  resolved.sort((a, b) => b.count - a.count);
  todo.sort((a, b) => b.count - a.count);
  writeFileSync(OUT, JSON.stringify(resolved, null, 1) + '\n');
  writeFileSync(TODO, JSON.stringify(todo, null, 1) + '\n');

  const cov = (arr) => arr.reduce((a, o) => a + o.count, 0);
  const via = {};
  resolved.forEach((r) => (via[r.via] = (via[r.via] || 0) + 1));
  console.log(`[resolve-org-domains] orgs ${orgs.length} → resolved ${resolved.length} (${Math.round(resolved.length / orgs.length * 100)}%), todo ${todo.length}`);
  console.log(`  provider-links covered: resolved ${cov(resolved)} / todo ${cov(todo)}`);
  console.log('  by source:', via);
  console.log(`  → ${OUT}\n  → ${TODO} (for the Sonnet agent, largest orgs first)`);
}
main();
