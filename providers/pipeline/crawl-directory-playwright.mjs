#!/usr/bin/env node
/**
 * crawl-directory-playwright.mjs — Playwright fallback for domains whose sitemap
 * yielded no provider URLs (no-sitemap / empty-sitemap / no-provider-urls).
 *
 * KEY IDEA: don't scrape HTML, capture the API. Nearly every modern "find a doctor"
 * page is a JS app backed by a JSON endpoint returning provider arrays. We open the
 * directory ONCE in a headless browser purely to observe its network traffic, record
 * the JSON endpoint, and then page that endpoint with plain fetch — no browser, no
 * site crawl. If no API is visible we fall back to harvesting anchor hrefs while
 * clicking "next"/"load more" and scrolling.
 *
 * We still only collect provider PROFILE URLs (kilobytes), never page contents;
 * bios are fetched later, and only for matched providers, by fetch-bios.mjs.
 *
 * Writes the SAME shape as build-directory-index.mjs so match-providers.mjs just
 * works: providers/temp/directory-index/<domain>.json  (all gitignored)
 * Resumable: domains already carrying URLs are skipped unless --refresh.
 *
 * USAGE
 *   node providers/pipeline/crawl-directory-playwright.mjs --limit=25 [--concurrency=3]
 *   node providers/pipeline/crawl-directory-playwright.mjs --domain=pennmedicine.org
 */
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const TEMP = resolve(ROOT, 'providers/temp');
const IDX_DIR = resolve(TEMP, 'directory-index');
const rd = (p, fb) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : fb);
const args = Object.fromEntries(process.argv.slice(2).map((x) => {
  const m = x.match(/^--([^=]+)=(.*)$/); return m ? [m[1], m[2]] : [x.replace(/^--/, ''), true];
}));
const CONCURRENCY = parseInt(args.concurrency || '3', 10);
const MAX_PAGES = parseInt(args.pages || '40', 10); // API pages / click-throughs per domain
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PROVIDER_PATH = /\/(providers?|doctors?|physicians?|profiles?|find[-a]*doctor[s]?|find-a-physician|care-team|meet-the-team|our-doctors|ourdoctors|clinicians?|specialists?|bio(graphy)?)\//i;
const NOT_PROFILE = /\/(search|results?|locations?|specialties|conditions|services|departments?|page\/\d+|filter|index)(\/|$|\?)/i;
const CANDIDATE_PATHS = ['/find-a-doctor', '/findadoctor', '/doctors', '/providers', '/physicians',
  '/our-providers', '/our-doctors', '/find-a-provider', '/find-a-physician', '/care-team', '/search/providers', '/doctor-search'];

// Does a JSON payload look like a list of providers?
function providerish(json) {
  const arrays = [];
  const walk = (v, depth = 0) => {
    if (depth > 4 || !v || typeof v !== 'object') return;
    if (Array.isArray(v)) { if (v.length && typeof v[0] === 'object') arrays.push(v); return; }
    for (const k of Object.keys(v)) walk(v[k], depth + 1);
  };
  walk(json);
  for (const arr of arrays) {
    const keys = Object.keys(arr[0] || {}).map((k) => k.toLowerCase()).join(' ');
    if (/(^|\W)(name|firstname|first_name|lastname|last_name|displayname|fullname)(\W|$)/.test(keys)
      && /(url|slug|path|profile|link|id)/.test(keys)) return arr.length;
  }
  return 0;
}

function urlsFromJson(json, origin) {
  const out = new Set();
  const walk = (v, depth = 0) => {
    if (depth > 6 || !v) return;
    if (typeof v === 'string') {
      if (/^https?:\/\//.test(v) && PROVIDER_PATH.test(v) && !NOT_PROFILE.test(v)) out.add(v.split('#')[0]);
      else if (/^\/[a-z0-9\-_/]+$/i.test(v) && PROVIDER_PATH.test(v) && !NOT_PROFILE.test(v)) out.add(origin + v.split('#')[0]);
      return;
    }
    if (typeof v !== 'object') return;
    if (Array.isArray(v)) { v.forEach((x) => walk(x, depth + 1)); return; }
    for (const k of Object.keys(v)) walk(v[k], depth + 1);
  };
  walk(json);
  return [...out];
}

async function crawlDomain(context, domain) {
  const out = { domain, source: 'playwright', urls: [], reason: null, api: null };
  const origin = `https://${domain}`;
  const found = new Set();
  const apiHits = new Map(); // url -> count of providerish rows

  const page = await context.newPage();
  page.on('response', async (res) => {
    try {
      const ct = res.headers()['content-type'] || '';
      if (!/json/i.test(ct)) return;
      const u = res.url();
      if (/\.(png|jpg|svg|css|js)(\?|$)/i.test(u)) return;
      const j = await res.json().catch(() => null);
      if (!j) return;
      const n = providerish(j);
      if (n) apiHits.set(u, Math.max(apiHits.get(u) || 0, n));
      for (const x of urlsFromJson(j, origin)) found.add(x);
    } catch { /* ignore */ }
  });

  try {
    let landed = false;
    for (const p of CANDIDATE_PATHS) {
      try {
        const resp = await page.goto(origin + p, { waitUntil: 'domcontentloaded', timeout: 20000 });
        if (resp && resp.status() < 400) {
          await page.waitForTimeout(1500);
          try { await page.waitForLoadState('networkidle', { timeout: 6000 }); } catch { /* fine */ }
          // harvest anchors
          const hrefs = await page.$$eval('a[href]', (as) => as.map((a) => a.href)).catch(() => []);
          const before = found.size;
          hrefs.filter((h) => PROVIDER_PATH.test(h) && !NOT_PROFILE.test(h)).forEach((h) => found.add(h.split('#')[0]));
          if (found.size > before || apiHits.size) { landed = true; break; }
          if (!landed) landed = true; // page existed; keep it as our base
          break;
        }
      } catch { /* try next path */ }
    }
    if (!landed && !found.size && !apiHits.size) { out.reason = 'no-directory-page'; return out; }

    const harvest = async () => {
      const hrefs = await page.$$eval('a[href]', (as) => as.map((a) => a.href)).catch(() => []);
      hrefs.filter((h) => PROVIDER_PATH.test(h) && !NOT_PROFILE.test(h)).forEach((h) => found.add(h.split('#')[0]));
    };

    // Pagination by clicking "next"/"load more" (cheap; also triggers more API calls)
    for (let i = 0; i < Math.min(MAX_PAGES, 12); i++) {
      const btn = await page.$('a[rel=next], button:has-text("Load more"), button:has-text("Show more"), button:has-text("Next"), a:has-text("Next")');
      if (!btn) break;
      try { await btn.click({ timeout: 4000 }); } catch { break; }
      await page.waitForTimeout(1200);
      await harvest();
    }

    // Many directories render results lazily on scroll rather than via a button,
    // and client-side routing means the anchors only exist after hydration — so
    // scroll to the bottom a few times and re-harvest before giving up.
    for (let i = 0; i < 6; i++) {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)).catch(() => {});
      await page.waitForTimeout(900);
    }
    await harvest();
  } finally {
    await page.close().catch(() => {});
  }

  // If we saw a provider-list API, page it with plain fetch (no browser).
  const best = [...apiHits.entries()].sort((a, b) => b[1] - a[1])[0];
  if (best) {
    out.api = best[0];
    const base = best[0];
    for (let p = 1; p <= MAX_PAGES; p++) {
      const sep = base.includes('?') ? '&' : '?';
      const tryUrls = [base.replace(/([?&](page|pageNumber|p)=)\d+/i, `$1${p}`)];
      if (!/[?&](page|pageNumber|p)=\d+/i.test(base)) tryUrls.push(`${base}${sep}page=${p}`);
      let got = 0;
      for (const u of tryUrls) {
        try {
          const r = await fetch(u, { headers: { accept: 'application/json', 'user-agent': 'endo-provider-directory/1.0' } });
          if (!r.ok) continue;
          const j = await r.json();
          const urls = urlsFromJson(j, origin);
          urls.forEach((x) => found.add(x));
          got = urls.length;
          break;
        } catch { /* next */ }
      }
      if (!got) break;
      await sleep(200);
    }
  }

  out.urls = [...found].map((u) => {
    let slug = '';
    try { const pth = new URL(u).pathname.replace(/\/+$/, ''); slug = pth.slice(pth.lastIndexOf('/') + 1); } catch { /* ignore */ }
    return { url: u, slug };
  });
  if (!out.urls.length) out.reason = out.reason || 'no-provider-urls';
  return out;
}

async function pool(items, worker, n) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const idx = i++; await worker(items[idx]); }
  }));
}

async function main() {
  mkdirSync(IDX_DIR, { recursive: true });
  // target: indexed domains that produced nothing
  let targets = [];
  for (const f of readdirSync(IDX_DIR)) {
    if (!f.endsWith('.json') || f === '_summary.json') continue;
    const j = rd(resolve(IDX_DIR, f), null); if (!j) continue;
    if (j.urls && j.urls.length) continue;                 // already has URLs
    if (j.source === 'playwright' && !args.refresh) continue; // already tried
    targets.push({ domain: j.domain, count: j.providerCount || 0 });
  }
  if (args.domain) targets = targets.filter((t) => t.domain === args.domain);
  targets.sort((a, b) => b.count - a.count);
  if (args.limit) targets = targets.slice(0, parseInt(args.limit, 10));
  console.log(`[pw-crawl] ${targets.length} empty domains to retry (concurrency ${CONCURRENCY})`);
  if (!targets.length) return;

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
    viewport: { width: 1400, height: 1000 },
  });
  let ok = 0, urls = 0;
  await pool(targets, async (t) => {
    let res;
    try { res = await crawlDomain(context, t.domain); }
    catch (e) { res = { domain: t.domain, source: 'playwright', urls: [], reason: `error:${e.message.slice(0, 40)}` }; }
    res.providerCount = t.count;
    writeFileSync(resolve(IDX_DIR, `${t.domain}.json`), JSON.stringify(res, null, 1) + '\n');
    if (res.urls.length) { ok++; urls += res.urls.length; }
    console.log(`  ${t.domain}: ${res.urls.length} URLs${res.api ? ' [api]' : ''}${res.reason ? ` (${res.reason})` : ''}`);
  }, CONCURRENCY);
  await browser.close();
  console.log(`[pw-crawl] ${ok}/${targets.length} domains recovered, ${urls} provider URLs`);
}
main().catch((e) => { console.error(e); process.exit(1); });
