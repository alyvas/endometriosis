#!/usr/bin/env node
/**
 * build-directory-index.mjs — harvest each resolved org domain's PROVIDER URL LIST.
 *
 * The point of the org-index approach: never crawl a health system's site. We only
 * read its published URL lists (robots.txt -> sitemap index -> child sitemaps),
 * keep the URLs whose path looks like a provider profile, and throw the rest away.
 * A sitemap is plain text, so this costs kilobytes per system instead of megabytes
 * — and it is what sitemaps are published for (robots-respecting, no ToS issue).
 *
 * Provider bio pages themselves are NOT fetched here; that stays in fetch-bios.mjs
 * and only runs for providers we actually match.
 *
 * Output (ALL under providers/temp/, gitignored):
 *   providers/temp/directory-index/<domain>.json   { domain, source, urls:[{url,slug}] }
 *   providers/temp/directory-index/_summary.json   per-domain counts + failure reasons
 * Resumable: a domain with an existing file is skipped unless --refresh.
 * Domains yielding no provider URLs are recorded with a reason so the Playwright
 * directory fallback can target exactly those.
 *
 * USAGE
 *   node providers/pipeline/build-directory-index.mjs                 # all resolved domains
 *   node providers/pipeline/build-directory-index.mjs --limit=50 --concurrency=6
 *   node providers/pipeline/build-directory-index.mjs --domain=nyulangone.org
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const TEMP = resolve(ROOT, 'providers/temp');
const OUT_DIR = resolve(TEMP, 'directory-index');
const rd = (p, fb) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : fb);

const args = Object.fromEntries(process.argv.slice(2).map((x) => {
  const m = x.match(/^--([^=]+)=(.*)$/); return m ? [m[1], m[2]] : [x.replace(/^--/, ''), true];
}));
const CONCURRENCY = parseInt(args.concurrency || '6', 10);
const MAX_CHILD_SITEMAPS = 60;   // don't page through a 500-sitemap index
const MAX_URLS_SCANNED = 400000; // hard ceiling per domain
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A provider profile URL. Deliberately broad on path, since systems differ
// (/providers/, /find-a-doctor/, /care-team/, /ourdoctors/<npi>-<name>).
const PROVIDER_PATH = /\/(providers?|doctors?|physicians?|profiles?|find[-a]*doctor[s]?|find-a-physician|care-team|meet-the-team|our-doctors|ourdoctors|clinicians?|specialists?|staff|team|bio(graphy|graphies)?)\//i;
// Obvious non-profile pages that still live under those paths.
const NOT_PROFILE = /\/(search|results?|locations?|specialties|conditions|services|departments?|page\/\d+|filter|index)(\/|$|\?)/i;

async function get(url, { timeout = 20000, binary = false } = {}) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), timeout);
  try {
    const r = await fetch(url, { signal: c.signal, redirect: 'follow',
      headers: { 'user-agent': 'endo-provider-directory/1.0 (public-good endometriosis specialist finder)', accept: '*/*' } });
    if (!r.ok) return { ok: false, status: r.status };
    if (binary) return { ok: true, buf: Buffer.from(await r.arrayBuffer()) };
    return { ok: true, text: await r.text() };
  } catch (e) { return { ok: false, status: e.name === 'AbortError' ? 'timeout' : e.message.slice(0, 40) }; }
  finally { clearTimeout(t); }
}

async function fetchSitemapText(url) {
  if (/\.gz($|\?)/i.test(url)) {
    const r = await get(url, { binary: true });
    if (!r.ok) return null;
    try { return gunzipSync(r.buf).toString('utf8'); } catch { return null; }
  }
  const r = await get(url);
  return r.ok ? r.text : null;
}

const locsOf = (xml) => [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1]);
const isIndex = (xml) => /<sitemapindex/i.test(xml);

// Discover sitemap URLs: robots.txt declarations first (the conventional
// /sitemap.xml 404s on most health systems), then common fallbacks.
async function discoverSitemaps(domain) {
  const bases = [`https://${domain}`, `https://www.${domain}`];
  const found = [];
  for (const base of bases) {
    const r = await get(`${base}/robots.txt`, { timeout: 15000 });
    if (r.ok && r.text) {
      for (const m of r.text.matchAll(/^\s*sitemap:\s*(\S+)/gim)) found.push(m[1].trim());
      if (found.length) break;
    }
  }
  if (!found.length) {
    for (const base of bases) {
      for (const p of ['/sitemap.xml', '/sitemap_index.xml', '/sitemap-index.xml']) {
        const r = await get(base + p, { timeout: 15000 });
        if (r.ok && r.text && /<(urlset|sitemapindex)/i.test(r.text)) { found.push(base + p); break; }
      }
      if (found.length) break;
    }
  }
  return [...new Set(found)];
}

async function indexDomain(domain) {
  const out = { domain, source: null, urls: [], reason: null, scanned: 0 };
  const roots = await discoverSitemaps(domain);
  if (!roots.length) { out.reason = 'no-sitemap'; return out; }
  out.source = 'sitemap';

  // Walk sitemap indexes one level deep (two if the child is also an index),
  // preferring children whose own URL hints at providers.
  let queue = [...roots];
  const seen = new Set();
  const urls = new Set();
  let childBudget = MAX_CHILD_SITEMAPS;

  while (queue.length && out.scanned < MAX_URLS_SCANNED && childBudget > 0) {
    const sm = queue.shift();
    if (seen.has(sm)) continue;
    seen.add(sm); childBudget--;
    const xml = await fetchSitemapText(sm);
    if (!xml) continue;
    const locs = locsOf(xml);
    if (isIndex(xml)) {
      // prioritise provider-ish child sitemaps
      const ranked = locs.sort((a, b) => (PROVIDER_PATH.test(b) || /doctor|provider|physician/i.test(b) ? 1 : 0) - (PROVIDER_PATH.test(a) || /doctor|provider|physician/i.test(a) ? 1 : 0));
      queue.push(...ranked);
    } else {
      out.scanned += locs.length;
      for (const u of locs) {
        if (!PROVIDER_PATH.test(u) || NOT_PROFILE.test(u)) continue;
        urls.add(u.split('#')[0]);
      }
    }
    await sleep(120);
  }

  out.urls = [...urls].map((u) => {
    let slug = '';
    try { const p = new URL(u).pathname.replace(/\/+$/, ''); slug = p.slice(p.lastIndexOf('/') + 1); } catch { /* ignore */ }
    return { url: u, slug };
  });
  if (!out.urls.length) out.reason = out.scanned ? 'no-provider-urls' : 'empty-sitemap';
  return out;
}

async function pool(items, worker, n) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const idx = i++; await worker(items[idx]); }
  }));
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const orgs = rd(resolve(TEMP, 'org-domains.json'), []);
  if (!orgs.length) { console.error('missing providers/temp/org-domains.json — run resolve-org-domains.mjs'); process.exit(1); }

  // Many orgs share a domain; index each domain once, weighted by provider count.
  const byDomain = new Map();
  for (const o of orgs) {
    const e = byDomain.get(o.domain) || { domain: o.domain, count: 0, orgs: [] };
    e.count += o.count || 0; e.orgs.push(o.name);
    byDomain.set(o.domain, e);
  }
  let domains = [...byDomain.values()].sort((a, b) => b.count - a.count);
  if (args.domain) domains = domains.filter((d) => d.domain === args.domain);
  if (!args.refresh) domains = domains.filter((d) => !existsSync(resolve(OUT_DIR, `${d.domain}.json`)));
  if (args.limit) domains = domains.slice(0, parseInt(args.limit, 10));

  console.log(`[dir-index] ${byDomain.size} distinct domains; ${domains.length} to index (concurrency ${CONCURRENCY})`);
  let done = 0, withUrls = 0, totalUrls = 0;
  await pool(domains, async (d) => {
    const res = await indexDomain(d.domain);
    res.providerCount = d.count;
    writeFileSync(resolve(OUT_DIR, `${d.domain}.json`), JSON.stringify(res, null, 1) + '\n');
    done++;
    if (res.urls.length) { withUrls++; totalUrls += res.urls.length; }
    console.log(`  ${d.domain}: ${res.urls.length} provider URLs${res.reason ? ` (${res.reason})` : ''}`);
  }, CONCURRENCY);

  // summary across everything indexed so far
  const all = readdirSync(OUT_DIR).filter((f) => f.endsWith('.json') && f !== '_summary.json')
    .map((f) => rd(resolve(OUT_DIR, f), null)).filter(Boolean);
  const reasons = {};
  all.forEach((r) => { if (r.reason) reasons[r.reason] = (reasons[r.reason] || 0) + 1; });
  const summary = { indexed: all.length, withUrls: all.filter((r) => r.urls.length).length,
    totalProviderUrls: all.reduce((a, r) => a + r.urls.length, 0), reasons };
  writeFileSync(resolve(OUT_DIR, '_summary.json'), JSON.stringify(summary, null, 1) + '\n');
  console.log(`[dir-index] this run: ${done} domains, ${withUrls} yielded URLs (${totalUrls})`);
  console.log('[dir-index] overall:', summary);
}
main().catch((e) => { console.error(e); process.exit(1); });
