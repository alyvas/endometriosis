#!/usr/bin/env node
/**
 * crawl-search-directory.mjs — recover "search-required" directories: JS apps whose
 * provider list only renders after you submit a search or pick a specialty (Penn,
 * Banner, Legacy…). The plain sitemap pass and the passive Playwright crawl both see
 * an empty page for these; here we actively DRIVE the directory.
 *
 * Strategy per domain (stop as soon as we collect provider URLs):
 *   1. Load the directory page and try interactions that trigger its result API:
 *        - type a broad query into the search box (a common letter, then "gynecology")
 *        - choose an OB/GYN option in a specialty <select>
 *        - click browse-by-letter (A–Z) links
 *        - click the search/submit button
 *      Every JSON response is inspected; provider-list endpoints are captured.
 *   2. If a provider-list API is captured, page it with plain fetch — and, since the
 *      empty result was often just a missing query, RETRY the endpoint with injected
 *      query params (a=..z browse, q=gynecology, specialty facet) to enumerate fully.
 *
 * Still only collects PROFILE URLs (kilobytes); bios fetched later by fetch-bios.
 * Writes the same shape as build-directory-index.mjs → match-providers.mjs unchanged.
 * Targets only domains whose current index is empty; resumable (skips ones now filled
 * unless --refresh). Ranks targets by how many unmatched providers sit behind them.
 *
 * USAGE
 *   node providers/pipeline/crawl-search-directory.mjs --limit=30 [--concurrency=2]
 *   node providers/pipeline/crawl-search-directory.mjs --domain=pennmedicine.org
 */
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync } from 'node:fs';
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
const CONCURRENCY = parseInt(args.concurrency || '2', 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PROVIDER_PATH = /\/(providers?|doctors?|physicians?|profiles?|find[-a]*doctor[s]?|find-a-physician|care-team|meet-the-team|our-doctors|ourdoctors|clinicians?|specialists?|bio(graphy)?)\//i;
const NOT_PROFILE = /\/(search|results?|locations?|specialties|conditions|services|departments?|page\/\d+|filter|index)(\/|$|\?)/i;
const CANDIDATE_PATHS = ['/find-a-doctor', '/findadoctor', '/doctors', '/providers', '/physicians',
  '/our-providers', '/find-a-provider', '/find-a-physician', '/search/providers', '/doctor-search', '/find-a-doctor/search'];
const QUERIES = ['gynecology', 'obstetrics', 'smith']; // broad terms likely to return many
const LETTERS = 'abcdefghijklmnopqrstuvwxyz'.split('');

function providerish(json) {
  const arrays = [];
  const walk = (v, d = 0) => {
    if (d > 5 || !v || typeof v !== 'object') return;
    if (Array.isArray(v)) { if (v.length && typeof v[0] === 'object') arrays.push(v); return; }
    for (const k of Object.keys(v)) walk(v[k], d + 1);
  };
  walk(json);
  for (const arr of arrays) {
    const keys = Object.keys(arr[0] || {}).map((k) => k.toLowerCase()).join(' ');
    if (/(name|firstname|first_name|lastname|last_name|displayname|fullname)/.test(keys) && /(url|slug|path|profile|link|id)/.test(keys)) return arr.length;
  }
  return 0;
}
function urlsFromJson(json, origin) {
  const out = new Set();
  const walk = (v, d = 0) => {
    if (d > 7 || !v) return;
    if (typeof v === 'string') {
      if (/^https?:\/\//.test(v) && PROVIDER_PATH.test(v) && !NOT_PROFILE.test(v)) out.add(v.split('#')[0]);
      else if (/^\/[a-z0-9\-_/]+$/i.test(v) && PROVIDER_PATH.test(v) && !NOT_PROFILE.test(v)) out.add(origin + v.split('#')[0]);
      return;
    }
    if (typeof v !== 'object') return;
    if (Array.isArray(v)) return v.forEach((x) => walk(x, d + 1));
    for (const k of Object.keys(v)) walk(v[k], d + 1);
  };
  walk(json);
  return [...out];
}

async function crawl(context, domain) {
  const out = { domain, source: 'search-crawl', urls: [], reason: null, api: null };
  const origin = `https://${domain}`;
  const found = new Set();
  const apiHits = new Map();
  const page = await context.newPage();
  page.on('response', async (res) => {
    try {
      if (!/json/i.test(res.headers()['content-type'] || '')) return;
      const j = await res.json().catch(() => null); if (!j) return;
      const n = providerish(j); if (n) apiHits.set(res.url(), Math.max(apiHits.get(res.url()) || 0, n));
      urlsFromJson(j, origin).forEach((u) => found.add(u));
    } catch { /* ignore */ }
  });
  const harvest = async () => {
    const hrefs = await page.$$eval('a[href]', (as) => as.map((a) => a.href)).catch(() => []);
    hrefs.filter((h) => PROVIDER_PATH.test(h) && !NOT_PROFILE.test(h)).forEach((h) => found.add(h.split('#')[0]));
  };

  try {
    // land on a directory page
    let landed = false;
    for (const p of CANDIDATE_PATHS) {
      try {
        const r = await page.goto(origin + p, { waitUntil: 'domcontentloaded', timeout: 22000 });
        if (r && r.status() < 400) { landed = true; await page.waitForTimeout(1500); break; }
      } catch { /* next */ }
    }
    if (!landed) { out.reason = 'no-directory-page'; return out; }
    try { await page.waitForLoadState('networkidle', { timeout: 6000 }); } catch { /* fine */ }
    await harvest();

    // (a) specialty <select>
    for (const sel of await page.$$('select')) {
      const opt = await sel.$('option:has-text("Obstetrics"), option:has-text("Gynecology"), option:has-text("OB/GYN"), option:has-text("OBGYN")').catch(() => null);
      if (!opt) continue;
      const val = await opt.getAttribute('value').catch(() => null);
      if (val != null) { await sel.selectOption(val).catch(() => {}); await page.waitForTimeout(1800); await harvest(); }
    }

    // (b) type into a search box and submit
    if (!found.size && !apiHits.size) {
      const input = await page.$('input[type=search], input[name*=search i], input[placeholder*=search i], input[placeholder*=doctor i], input[placeholder*=name i], input[aria-label*=search i]');
      if (input) {
        for (const q of QUERIES) {
          await input.fill('').catch(() => {}); await input.type(q, { delay: 30 }).catch(() => {});
          await input.press('Enter').catch(() => {});
          await page.waitForTimeout(2200); await harvest();
          if (found.size || apiHits.size) break;
        }
      }
    }

    // (c) browse-by-letter links
    if (!found.size && !apiHits.size) {
      const azLinks = await page.$$('a').catch(() => []);
      for (const a of azLinks.slice(0, 60)) {
        const t = (await a.innerText().catch(() => '')).trim();
        if (/^[A-Z]$/.test(t)) { await a.click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(1000); await harvest(); if (apiHits.size) break; }
      }
    }
  } finally { await page.close().catch(() => {}); }

  // page / enumerate the captured API
  const best = [...apiHits.entries()].sort((a, b) => b[1] - a[1])[0];
  if (best) {
    out.api = best[0];
    const base = best[0];
    const fetchJson = async (u) => { try { const r = await fetch(u, { headers: { accept: 'application/json', 'user-agent': 'endo-provider-directory/1.0' } }); return r.ok ? await r.json() : null; } catch { return null; } };
    // pagination
    for (let p = 1; p <= 40; p++) {
      const u = /[?&](page|pageNumber|p|offset|from)=\d+/i.test(base)
        ? base.replace(/([?&](page|pageNumber|p|offset|from)=)\d+/i, `$1${p}`)
        : `${base}${base.includes('?') ? '&' : '?'}page=${p}`;
      const j = await fetchJson(u); if (!j) break;
      const urls = urlsFromJson(j, origin); urls.forEach((x) => found.add(x));
      if (!urls.length) break; await sleep(150);
    }
    // browse by letter through the same endpoint (fills empty-without-query APIs)
    if (found.size < 20) {
      for (const L of LETTERS) {
        for (const key of ['q', 'query', 'name', 'lastName', 'search', 'term']) {
          const u = `${base}${base.includes('?') ? '&' : '?'}${key}=${L}`;
          const j = await fetchJson(u); if (!j) continue;
          urlsFromJson(j, origin).forEach((x) => found.add(x));
        }
        await sleep(80);
      }
    }
  }

  out.urls = [...found].map((u) => { let slug = ''; try { const p = new URL(u).pathname.replace(/\/+$/, ''); slug = p.slice(p.lastIndexOf('/') + 1); } catch { /* ignore */ } return { url: u, slug }; });
  if (!out.urls.length) out.reason = out.reason || 'no-provider-urls';
  return out;
}

// rank empty domains by how many unmatched providers sit behind them (CMS employer)
function rankTargets() {
  const empty = new Set();
  for (const f of readdirSync(IDX_DIR)) {
    if (!f.endsWith('.json') || f === '_summary.json') continue;
    const j = rd(resolve(IDX_DIR, f), null); if (!j) continue;
    if (j.urls && j.urls.length) continue;
    if (j.source === 'search-crawl' && !args.refresh) continue; // already tried here
    empty.add(j.domain);
  }
  const matched = new Set(rd(resolve(TEMP, 'matched-bio-urls.json'), []).map((m) => String(m.npi)));
  const known = new Set();
  for (const u of rd(resolve(TEMP, 'bio-urls.json'), [])) if (u.bio_url) known.add(String(u.npi));
  const orgDom = new Map(rd(resolve(TEMP, 'org-domains.json'), []).map((o) => [o.name.toUpperCase(), o.domain]));
  const emp = new Map();
  for (const e of rd(resolve(TEMP, 'cms-affiliations.json'), [])) for (const o of (e.orgs || [])) { const a = emp.get(String(e.npi)) || []; a.push(o.facility_name); emp.set(String(e.npi), a); }
  for (const e of rd(resolve(TEMP, 'cms-facility-affiliations.json'), [])) for (const o of (e.facilities || [])) if (o.name) { const a = emp.get(String(e.npi)) || []; a.push(o.name); emp.set(String(e.npi), a); }
  const count = {};
  for (const f of readdirSync(resolve(TEMP, 'nppes-cache')).filter((x) => x.endsWith('.json'))) {
    for (const rec of rd(resolve(TEMP, `nppes-cache/${f}`), [])) {
      const n = normalizeNppes(rec);
      if (!n.zip || !n.state || !ENDO_TAXONOMY_CODES.has(n.taxonomyCode) || !isMdOrDo(n.credential)) continue;
      if (matched.has(n.id) || known.has(n.id)) continue;
      const doms = [...new Set((emp.get(n.id) || []).map((x) => orgDom.get(String(x).toUpperCase())).filter(Boolean))];
      for (const d of doms) if (empty.has(d)) count[d] = (count[d] || 0) + 1;
    }
  }
  return Object.entries(count).sort((a, b) => b[1] - a[1]).map(([domain, n]) => ({ domain, n }));
}

async function main() {
  mkdirSync(IDX_DIR, { recursive: true });
  let targets = args.domain ? [{ domain: args.domain, n: 0 }] : rankTargets();
  if (args.limit) targets = targets.slice(0, parseInt(args.limit, 10));
  console.log(`[search-crawl] ${targets.length} search-required domains to drive (concurrency ${CONCURRENCY})`);
  if (!targets.length) return;
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36', viewport: { width: 1400, height: 1000 } });
  let ok = 0, urls = 0, i = 0;
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, targets.length) }, async () => {
    while (i < targets.length) {
      const t = targets[i++];
      let res; try { res = await crawl(context, t.domain); } catch (e) { res = { domain: t.domain, source: 'search-crawl', urls: [], reason: `error:${e.message.slice(0, 40)}` }; }
      writeFileSync(resolve(IDX_DIR, `${t.domain}.json`), JSON.stringify(res, null, 1) + '\n');
      if (res.urls.length) { ok++; urls += res.urls.length; }
      console.log(`  ${t.domain} (~${t.n} providers): ${res.urls.length} URLs${res.api ? ' [api]' : ''}${res.reason ? ` (${res.reason})` : ''}`);
    }
  }));
  await browser.close();
  console.log(`[search-crawl] ${ok}/${targets.length} recovered, ${urls} provider URLs`);
}
main().catch((e) => { console.error(e); process.exit(1); });
