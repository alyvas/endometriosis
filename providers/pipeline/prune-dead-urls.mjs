#!/usr/bin/env node
/**
 * prune-dead-urls.mjs — move providers whose bio_url is DEFINITIVELY dead out of
 * providers.urls.json and into providers.no-url.json (deterministic, no LLM).
 *
 * A provider only qualifies if a FRESH re-verification (real Chrome, same engine
 * as fetch-bios) reproduces one of these "very certain hopeless" signals:
 *   - HTTP 404                → page gone / wrong URL
 *   - HTTP 410                → Gone (permanent)
 *   - DNS does not resolve    → dead domain
 *   - soft-404 (200 + a "page/profile not found" title or body)
 *   - HTTP 401                → login-walled (bio not publicly reachable)
 *   - PDF / file download     → the URL is a document, not a bio page
 *
 * Deliberately EXCLUDED (left in urls.json for a later retry):
 *   - 403 / "Access Denied"   → bot-block; the URL is fine, the site refuses bots
 *   - TLS/cert errors         → a cert can be renewed; not hopeless
 *   - timeouts / 5xx / resets → transient
 * A URL that re-verifies to real content is RECOVERED and left in place (the next
 * fetch-bios run will render it).
 *
 * For every moved record: bio_url is DELETED (no history kept) and
 * bio_url_not_found:true is set, preserving the one-provider-one-file invariant
 * that data-integrity.mjs enforces. A full report is written to
 * providers/temp/bio/dead-url-prune.json.
 *
 * USAGE
 *   node providers/pipeline/prune-dead-urls.mjs            # verify + apply the move
 *   node providers/pipeline/prune-dead-urls.mjs --dry-run  # verify + report only, no writes
 *   node providers/pipeline/prune-dead-urls.mjs --concurrency=8
 */
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const URLS_FILE = resolve(ROOT, 'providers/runtime/providers.urls.json');
const ERROR_FILE = resolve(ROOT, 'providers/runtime/providers.error-urls.json');
const NOURL_FILE = resolve(ROOT, 'providers/runtime/providers.no-url.json');
const STATUS_PATH = resolve(ROOT, 'providers/temp/bio/bio-fetch-status.json');
const TEXT_DIR = resolve(ROOT, 'providers/temp/bio/bio-text');
const REPORT_PATH = resolve(ROOT, 'providers/temp/bio/dead-url-prune.json');

const args = Object.fromEntries(process.argv.slice(2).map((x) => {
  const m = x.match(/^--([^=]+)=(.*)$/); return m ? [m[1], m[2]] : [x.replace(/^--/, ''), true];
}));
const DRY = !!args['dry-run'];
const CONCURRENCY = parseInt(args.concurrency || '8', 10);
const NAV_TIMEOUT = 25000;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const rd = (p, fb) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : fb);
const straighten = (s) => String(s || '').replace(/[‘’ʼ]/g, "'").replace(/[“”]/g, '"');
const NOT_FOUND_RE = /(page not found|provider (profile|not) found|we can'?t find the page|the page you'?re looking for (?:can'?t|cannot|could not) be found|page (?:does not|doesn'?t|no longer) exists?|this page (?:isn'?t|is not) available|error[- ]?404|\b404\b[^0-9]{0,4}(error|not found|page))/i;
const DNS_RE = /ERR_NAME_NOT_RESOLVED|ENOTFOUND|getaddrinfo|ERR_NAME_RESOLUTION_FAILED/i;
const DOWNLOAD_RE = /Download is starting|net::ERR_ABORTED/i;

// Which prior failures are even worth re-checking as "possibly dead"?
function isDeadCandidate(reason, status) {
  const w = `${reason || ''} ${status || ''}`;
  if (/403|access denied|forbidden|reference #/i.test(w)) return false; // bot-block, not dead
  if (/ERR_CERT|certificate|SSL|http 526/i.test(w)) return false;       // cert issue, recoverable
  return /http 404|http 410|http 401|Download is starting/i.test(w)
    || DNS_RE.test(w)
    || /blocked title:\s*(404|.*not found|provider profile not found)/i.test(w);
}

/** Re-verify one URL. Returns { verdict: 'dead'|'recovered'|'inconclusive', reason }. */
async function verify(context, url) {
  const page = await context.newPage();
  // A PDF/binary triggers a download rather than a navigation → catch it.
  let downloadSeen = false;
  page.on('download', () => { downloadSeen = true; });
  try {
    let resp;
    try {
      resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT });
    } catch (e) {
      if (DNS_RE.test(e.message)) return { verdict: 'dead', reason: 'dns-does-not-resolve' };
      if (DOWNLOAD_RE.test(e.message) || downloadSeen) return { verdict: 'dead', reason: 'pdf-or-download' };
      return { verdict: 'inconclusive', reason: e.message.split('\n')[0].slice(0, 80) };
    }
    const status = resp ? resp.status() : 0;
    const ctype = (resp && resp.headers()['content-type']) || '';
    if (/application\/pdf|application\/octet-stream/i.test(ctype) || downloadSeen) return { verdict: 'dead', reason: 'pdf-or-download' };
    if (status === 410) return { verdict: 'dead', reason: 'http-410-gone' };
    if (status === 404) return { verdict: 'dead', reason: 'http-404' };
    if (status === 401) return { verdict: 'dead', reason: 'http-401-login-walled' };
    if (status === 403) return { verdict: 'inconclusive', reason: 'http-403-botblock' };
    if (status >= 500 || status === 0) return { verdict: 'inconclusive', reason: `http-${status}` };
    // 2xx/3xx: distinguish a soft-404 from real content.
    await page.waitForTimeout(1200);
    const title = await page.title().catch(() => '');
    const body = await page.evaluate(() => (document.body ? document.body.innerText : '')).catch(() => '');
    const head = straighten(`${title}\n${body}`).slice(0, 1500);
    if (NOT_FOUND_RE.test(head)) return { verdict: 'dead', reason: 'soft-404' };
    return { verdict: 'recovered', reason: `renders ${body.length} chars` };
  } finally {
    await page.close().catch(() => {});
  }
}

async function pool(items, worker, n) {
  const out = []; let i = 0; let done = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++; out[idx] = await worker(items[idx]);
      if (++done % 50 === 0) console.log(`[prune]   ...re-verified ${done}/${items.length}`);
    }
  }));
  return out;
}

async function launch() {
  try { return await chromium.launch({ headless: true, channel: 'chrome' }); }
  catch { return await chromium.launch({ headless: true }); }
}

async function main() {
  const status = rd(STATUS_PATH, null);
  if (!status) throw new Error('missing bio-fetch-status.json — run fetch-bios.mjs first');
  const urlsDoc = rd(URLS_FILE, { providers: [] });
  const errorDoc = rd(ERROR_FILE, { providers: [] });
  // A dead URL can be in either the working set or the errored set.
  const byNpi = new Map([...urlsDoc.providers, ...errorDoc.providers].map((p) => [String(p.npi), p]));
  // Endo-confirmed / verified providers are curated app-visible assets — a
  // transient dead URL must NEVER demote them out of urls.json (data-integrity
  // forbids a confirmed provider in no-url.json). Protect them from the prune.
  const isConfirmed = (p) => !!(p && (p.verified || p.endometriosis_focus || p.performs_endometriosis_excision || p.endometriosis_center_of_excellence));

  // Candidates: prior failures in a dead category that are STILL in urls.json
  // (i.e. not already recovered/cached by a later run).
  const seen = new Set();
  const candidates = [];
  let protectedConfirmed = 0;
  for (const r of status.results || []) {
    const npi = String(r.npi);
    if (r.ok || seen.has(npi) || !byNpi.has(npi)) continue;
    if (existsSync(resolve(TEXT_DIR, `${npi}.txt`))) continue;          // got fetched since
    if (!isDeadCandidate(r.reason, r.status)) continue;
    if (isConfirmed(byNpi.get(npi))) { protectedConfirmed++; continue; } // never demote a confirmed provider
    seen.add(npi);
    candidates.push({ npi, name: r.name, url: r.url });
  }
  if (protectedConfirmed) console.log(`[prune] protected ${protectedConfirmed} endo-confirmed/verified provider(s) with a dead URL (kept in urls.json).`);
  console.log(`[prune] ${candidates.length} dead-URL candidate(s) to re-verify (real Chrome), concurrency ${CONCURRENCY}${DRY ? ' [DRY RUN]' : ''}`);
  if (!candidates.length) { console.log('[prune] nothing to do.'); return; }

  const browser = await launch();
  const context = await browser.newContext({ userAgent: UA, locale: 'en-US', viewport: { width: 1366, height: 900 }, extraHTTPHeaders: { 'Accept-Language': 'en-US,en;q=0.9' } });
  await context.addInitScript(() => { Object.defineProperty(navigator, 'webdriver', { get: () => undefined }); });
  const verdicts = await pool(candidates, (c) => verify(context, c.url), CONCURRENCY);
  await browser.close();

  const dead = [], recovered = [], inconclusive = [];
  candidates.forEach((c, i) => {
    const v = verdicts[i] || { verdict: 'inconclusive', reason: 'no result' };
    ({ dead, recovered, inconclusive })[v.verdict].push({ ...c, reason: v.reason });
  });

  // Tally reasons for the report.
  const byReason = {};
  dead.forEach((d) => { byReason[d.reason] = (byReason[d.reason] || 0) + 1; });

  console.log(`\n[prune] verdicts: ${dead.length} DEAD · ${recovered.length} recovered (left in urls) · ${inconclusive.length} inconclusive (left in urls)`);
  console.log('  dead by reason:', JSON.stringify(byReason));
  if (recovered.length) { console.log('  sample recovered (kept):'); recovered.slice(0, 6).forEach((r) => console.log(`    ${r.npi} ${r.name} — ${r.reason}`)); }

  const report = {
    generatedAt: new Date().toISOString().slice(0, 10),
    verifiedWith: 'real-chrome',
    candidates: candidates.length,
    moved: dead.length, recovered: recovered.length, inconclusive: inconclusive.length,
    byReason,
    movedList: dead.map((d) => ({ npi: d.npi, name: d.name, url: d.url, reason: d.reason })),
    recoveredList: recovered.map((r) => ({ npi: r.npi, name: r.name, url: r.url })),
  };
  writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2) + '\n');
  console.log(`[prune] report → ${REPORT_PATH.replace(ROOT + '/', '')}`);

  if (DRY) { console.log('[prune] DRY RUN — no files changed.'); return; }
  if (!dead.length) { console.log('[prune] no confirmed-dead URLs — nothing moved.'); return; }

  // Apply the move: urls/error-urls → no-url.json, delete bio_url, set bio_url_not_found.
  const noUrlDoc = rd(NOURL_FILE, { providers: [] });
  const deadNpis = new Set(dead.map((d) => d.npi));
  const isDead = (p) => deadNpis.has(String(p.npi));
  const moved = [...urlsDoc.providers, ...errorDoc.providers].filter(isDead);
  urlsDoc.providers = urlsDoc.providers.filter((p) => !isDead(p));
  errorDoc.providers = errorDoc.providers.filter((p) => !isDead(p));
  for (const p of moved) {
    delete p.bio_url;                 // no history kept, per owner directive
    delete p.bio_error;
    p.bio_url_not_found = true;
    noUrlDoc.providers.push(p);
    const txt = resolve(TEXT_DIR, `${p.npi}.txt`);
    if (existsSync(txt)) unlinkSync(txt);
  }
  writeFileSync(URLS_FILE, JSON.stringify(urlsDoc, null, 2) + '\n');
  writeFileSync(ERROR_FILE, JSON.stringify(errorDoc, null, 2) + '\n');
  writeFileSync(NOURL_FILE, JSON.stringify(noUrlDoc, null, 2) + '\n');
  console.log(`[prune] moved ${moved.length} provider(s) → no-url.json (bio_url deleted). urls ${urlsDoc.providers.length}, error-urls ${errorDoc.providers.length}, no-url ${noUrlDoc.providers.length}.`);
  console.log('[prune] next: run `node tests/data-integrity.mjs`.');
}
main().catch((e) => { console.error(e); process.exit(1); });
