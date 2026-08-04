#!/usr/bin/env node
/**
 * fetch-bios.mjs — Step 1 of the bio pipeline: DETERMINISTIC, no LLM.
 *
 * Reads every provider that has a bio_url (providers.urls.json), renders each in
 * a headless Chromium (Playwright — so JS-rendered institutional bios render
 * fully), EXPANDS collapsed UI (accordions / <details> / "show more" — this is
 * where "Conditions Treated" usually lives), pulls any embedded schema.org
 * Physician JSON-LD, and writes cleaned page text to bio-text/<npi>.txt. Every
 * file starts with a small structured header so the downstream extract agent
 * sees name / organization / specialty / location / phone even when the visible
 * prose is thin:
 *
 *     # KRISTIN RILEY
 *     # url: https://.../kristin-riley-md
 *     # title: Kristin A. Riley, MD | Penn State Health
 *     # org: Penn State Health
 *     # specialty: Minimally Invasive Gynecologic Surgery, Obstetrics
 *     # location: Hershey, PA
 *     # phone: 717-531-3503
 *     # signals: endometriosis, center_of_excellence, fellowship:MIGS
 *     # fetched: deterministic Playwright render (hidden panels expanded)
 *
 *     <cleaned visible text>
 *
 * Idempotent + resumable: a URL already rendered to a NON-blocked .txt is
 * skipped unless --force, so re-runs cost nothing and the network step never
 * repeats. The cache is SELF-HEALING: on every run the existing .txt files are
 * re-validated against the blocked-page detector, and any that are actually an
 * "Access Denied" / soft-404 / bot-wall page (previously cached in error) are
 * purged so they re-fetch. Blocked renders are NEVER written as if they were a
 * real bio — they would otherwise poison the extract step.
 *
 * No model tokens are spent here.
 *
 * USAGE
 *   node providers/pipeline/fetch-bios.mjs                 # fetch all not-yet-fetched (+ self-heal)
 *   node providers/pipeline/fetch-bios.mjs --force         # re-render everything
 *   node providers/pipeline/fetch-bios.mjs --concurrency=6
 *   node providers/pipeline/fetch-bios.mjs --limit=200     # cap this run (for a smoke test)
 *   node providers/pipeline/fetch-bios.mjs --no-heal       # skip cache re-validation
 *   node providers/pipeline/fetch-bios.mjs --no-chrome     # force bundled Chromium (skip real Chrome)
 *   node providers/pipeline/fetch-bios.mjs --retries=3     # extra tries on TRANSIENT failures (default 2)
 *   node providers/pipeline/fetch-bios.mjs --headed        # visible browser window
 *   node providers/pipeline/fetch-bios.mjs --manual        # headed + pause on a challenge so YOU can
 *                                                          # click past it (concurrency forced to 1)
 *   node providers/pipeline/fetch-bios.mjs --index-only    # rebuild bio-index.{json,csv} only, no fetch
 *
 * By default it drives the REAL Chrome app (channel:'chrome') with a webdriver
 * mask — this clears the Akamai/Cloudflare bot-walls that 403 Playwright's
 * bundled Chromium (AdventHealth/Mayo/Cone/…). Falls back to bundled Chromium
 * automatically when real Chrome isn't installed. Ignores TLS/cert errors,
 * retries transient failures, and can run headed for manual challenge-solving.
 */
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, unlinkSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isInstitutionalUrl, hostOf, classifyCredential } from './migs-lib.mjs';
import { detectFellowships } from './fellowship-lib.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '../..');
// Single source of truth: every provider that HAS a bio URL lives in
// providers.urls.json (those without live in providers.no-url.json).
const URLS_PATH = resolve(ROOT, 'providers/runtime/providers.urls.json');
const ERROR_PATH = resolve(ROOT, 'providers/runtime/providers.error-urls.json');
// The DISPLAYED set and the review queue also carry bio_urls, and they are the records
// that matter most — yet they used to be the only files this fetcher never refreshed, so
// a corrected or migrated link kept serving text scraped from the OLD page indefinitely
// (owner directive 2026-07-30). Cached text is keyed by NPI, so including them costs
// nothing on a normal run: anything already cached is skipped.
const FINAL_PATH = resolve(ROOT, 'providers/runtime/providers.final.json');
const REVIEW_PATH = resolve(ROOT, 'providers/runtime/providers.to-review.json');
const TEXT_DIR = resolve(ROOT, 'providers/temp/bio/bio-text');
const STATUS_PATH = resolve(ROOT, 'providers/temp/bio/bio-fetch-status.json');
const INDEX_JSON = resolve(ROOT, 'providers/temp/bio/bio-index.json');
const INDEX_CSV = resolve(ROOT, 'providers/temp/bio/bio-index.csv');

const args = Object.fromEntries(process.argv.slice(2).map((x) => {
  const m = x.match(/^--([^=]+)=(.*)$/); return m ? [m[1], m[2]] : [x.replace(/^--/, ''), true];
}));
const RETRIES = parseInt(args.retries || '2', 10);           // extra tries on TRANSIENT failures only
const MANUAL = !!args.manual;                                // pause on a challenge so a human can click past
const HEADED = !!args.headed || MANUAL;                      // visible window (manual implies headed)
const MANUAL_WAIT = parseInt(args['manual-wait'] || '90', 10);
const CONCURRENCY = MANUAL ? 1 : parseInt(args.concurrency || '5', 10); // one window at a time in manual mode
const LIMIT = args.limit ? parseInt(args.limit, 10) : Infinity;
const NAV_TIMEOUT = 30000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------
// Blocked / error / soft-404 detection.
// Hospital sites frequently return HTTP 200 with a "we can't find the page"
// body (a SOFT 404), an Akamai "Access Denied", or a Cloudflare/Incapsula
// interstitial. Caching any of those as a bio silently corrupts the directory,
// so we treat them as failures and never write them.
// ---------------------------------------------------------------------------
const BLOCK_TITLE_RE = /(access denied|page not found|not found|forbidden|error 40[0-9]|just a moment|attention required|are you a robot|request unsuccessful|site maintenance|service unavailable)/i;
const BLOCK_BODY_RE = /(access denied|access to \S+ was denied|you don'?t have (?:permission|authorization) to (?:access|view)|http error 403|reference #[0-9a-f.]+|request unsuccessful\. incapsula|pardon the interruption|checking your browser before|enable javascript (?:and cookies )?to continue|please verify you are a human|complete the security check|error[- ]?404|\b404\b[^0-9]{0,3}(error|not found|page)|can'?t find the page|page you'?re looking for (?:can'?t|cannot|could not) be found|page (?:does not|doesn'?t|no longer) exist|this page (?:isn'?t|is not) available)/i;

// Normalise typographic punctuation so a soft-404 rendered with curly quotes
// ("we can’t find the page") still matches the straight-apostrophe patterns.
const straighten = (s) => String(s || '').replace(/[‘’ʼ]/g, "'").replace(/[“”]/g, '"');

/** Given a rendered page's title + leading body text, is it a block/error page? */
function detectBlock(title, body, httpStatus) {
  if (httpStatus && httpStatus >= 400) return `http ${httpStatus}`;
  const head = straighten(body).slice(0, 1200);
  if (BLOCK_TITLE_RE.test(straighten(title))) return `blocked title: ${String(title).slice(0, 60)}`;
  if (BLOCK_BODY_RE.test(head)) return 'blocked/error body';
  return null;
}

// ---------------------------------------------------------------------------
// Text cleaning. innerText already excludes <script>/<style>, so the main job
// is whitespace normalisation + dropping obvious chrome lines and capping.
// ---------------------------------------------------------------------------
const NOISE_LINE_RE = /^(skip to (main )?content|menu|search|home|close|open accessibility menu|main navigation|utility navigation|breadcrumb|we use cookies|by using our site|cookie|toggle |main content)$/i;
function cleanText(raw) {
  return String(raw || '')
    .replace(/ /g, ' ')
    .replace(/[ \t]+/g, ' ')
    .split('\n').map((l) => l.trim())
    .filter((l) => l && !NOISE_LINE_RE.test(l))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .slice(0, 14000); // plenty for a bio; keeps the extract agent lean
}

// ---------------------------------------------------------------------------
// In-page work: expand hidden UI and read innerText + structured metadata.
// Runs inside the browser (document is available). Kept dependency-free.
// ---------------------------------------------------------------------------
/* eslint-disable no-undef */
function pageProbe() {
  // 1) Reveal collapsed content that isn't part of the nav chrome.
  const inChrome = (el) => !!el.closest('nav,header,footer,[role="navigation"],[role="banner"],[role="contentinfo"]');
  try {
    document.querySelectorAll('details:not([open])').forEach((d) => { d.open = true; });
    document.querySelectorAll('[aria-expanded="false"]').forEach((el) => {
      if (inChrome(el)) return;              // don't unfurl mega-menus
      try { el.setAttribute('aria-expanded', 'true'); el.click(); } catch { /* noop */ }
    });
    // "Show more" / "Read more" / "Conditions treated" style buttons (not links).
    document.querySelectorAll('button,[role="button"],summary').forEach((el) => {
      const t = (el.textContent || '').trim();
      if (/^(show|read|view|see|load|expand)\b.*\bmore\b|conditions (i )?treat|full (bio|profile)|areas of (care|expertise)/i.test(t) && !inChrome(el)) {
        try { el.click(); } catch { /* noop */ }
      }
    });
    // Reveal panels hidden only via the [hidden] attribute (CSS-driven menus stay hidden).
    document.querySelectorAll('[hidden]').forEach((el) => { if (!inChrome(el)) el.removeAttribute('hidden'); });
  } catch { /* best-effort */ }

  // 2) Pull schema.org Physician / Person / clinic JSON-LD.
  const flat = [];
  const walk = (o) => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) { o.forEach(walk); return; }
    flat.push(o);
    if (o['@graph']) walk(o['@graph']);
  };
  for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
    try { walk(JSON.parse(s.textContent)); } catch { /* malformed ld+json */ }
  }
  const typeOf = (o) => [].concat(o['@type'] || []).join(',').toLowerCase();
  // schema.org fields are wildly inconsistent: a value can be a string, an array,
  // or a nested object ({name} / {@value}). Coerce anything to a flat string so a
  // specialty like [{'@type':'MedicalSpecialty',name:'OB/GYN'}] never becomes
  // "[object Object]" in the header.
  const asText = (v) => {
    if (v == null) return '';
    if (typeof v === 'string') return v.trim();
    if (Array.isArray(v)) return v.map(asText).filter(Boolean).join(', ');
    if (typeof v === 'object') return asText(v.name || v['@value'] || v.legalName || '');
    return String(v);
  };
  const person = flat.find((o) => /physician|person|medicaldoctor|dds|dentist/.test(typeOf(o)))
    || flat.find((o) => /medicalbusiness|hospital|medicalclinic|medicalorganization/.test(typeOf(o)));
  let meta = {};
  if (person) {
    const addr = [].concat(person.address || [])[0] || {};
    const org = person.affiliation || person.worksFor || person.memberOf || person.parentOrganization;
    meta = {
      ldName: asText(person.name),
      specialty: asText(person.medicalSpecialty),
      phone: asText(person.telephone),
      city: asText(addr.addressLocality),
      region: asText(addr.addressRegion),
      org: asText(org),
      description: asText(person.description).slice(0, 1500),
    };
  }

  return {
    title: document.title || '',
    text: document.body ? document.body.innerText : '',
    meta,
  };
}
/* eslint-enable no-undef */

// ---------------------------------------------------------------------------
// Signal detection (deterministic, cheap) — surfaced in the header + index so a
// human can eyeball "who treats endo / is a Center of Excellence" without the
// LLM step. NOT authoritative: the endo flag is still set later by the gated
// extract, this is only a discoverability hint.
// ---------------------------------------------------------------------------
const CENTER_RE = /\b(endometriosis[\s-]+(center|centre|program|institute|clinic)[\s-]*(of\s+excellence)?|center of excellence (for|in)? endometrios)/i;
function signalsOf(text) {
  const endo = /endometrios/i.test(text);
  const center = CENTER_RE.test(text);
  const fellows = detectFellowships(text).map((f) => f.tag);
  return { endo, center, fellowships: fellows };
}

function buildHeader(entry, probe, sig) {
  const { npi, name, bio_url } = entry;
  const m = probe.meta || {};
  const loc = [m.city, m.region].filter(Boolean).join(', ');
  const sigParts = [];
  if (sig.endo) sigParts.push('endometriosis');
  if (sig.center) sigParts.push('center_of_excellence');
  sig.fellowships.forEach((f) => sigParts.push(`fellowship:${f}`));
  const lines = [
    `# ${name}`,
    `# url: ${bio_url}`,
    `# title: ${probe.title || ''}`.trimEnd(),
  ];
  if (m.org) lines.push(`# org: ${m.org}`);
  if (m.specialty) lines.push(`# specialty: ${m.specialty}`);
  if (loc) lines.push(`# location: ${loc}`);
  if (m.phone) lines.push(`# phone: ${m.phone}`);
  if (sigParts.length) lines.push(`# signals: ${sigParts.join(', ')}`);
  lines.push('# fetched: deterministic Playwright render (hidden panels expanded)');
  return lines.join('\n') + '\n\n';
}

// A failure worth retrying: a momentary network/timeout/5xx, NOT a deterministic
// block/404/non-physician (those give the same answer every time).
function isTransient(out) {
  if ((out.status || 0) >= 500) return true;
  return /Timeout|net::ERR_(TIMED_OUT|CONNECTION|NETWORK|HTTP_RESPONSE|ABORTED|SOCKET)|ECONN|socket hang up|Execution context was destroyed|TOO_MANY_REDIRECTS/i
    .test(out.reason || '');
}

async function attemptFetch(context, entry) {
  const { npi, name, bio_url } = entry;
  const out = { npi, name, url: bio_url, ok: false };
  const page = await context.newPage();
  try {
    const resp = await page.goto(bio_url, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT });
    out.status = resp ? resp.status() : 0;
    await page.waitForTimeout(1400);                                  // let client-render settle
    try { await page.waitForLoadState('networkidle', { timeout: 4500 }); } catch { /* fine */ }
    let probe = await page.evaluate(pageProbe);                       // expand + read + JSON-LD
    await page.waitForTimeout(500);                                   // let expansions paint
    let reProbe = await page.evaluate(() => (document.body ? document.body.innerText : '')).catch(() => '');
    let rawText = reProbe.length > (probe.text || '').length ? reProbe : probe.text; // fuller render wins

    let blocked = detectBlock(probe.title, rawText, out.status);
    // MANUAL mode: only an INTERACTIVE challenge (Cloudflare checkbox, "Press &
    // Hold") can be clicked past — a flat "Access Denied" has nothing to click.
    // Bring the window forward and wait for the human to solve it, then re-read.
    if (blocked && MANUAL) {
      await page.bringToFront().catch(() => {});
      console.log(`\n[fetch-bios] MANUAL — "${name}" blocked (${blocked}).\n  If the window shows a solvable challenge, complete it. Waiting up to ${MANUAL_WAIT}s:\n  ${bio_url}`);
      for (let waited = 0; waited < MANUAL_WAIT && blocked; waited += 3) {
        await page.waitForTimeout(3000);
        const t = await page.evaluate(() => (document.body ? document.body.innerText : '')).catch(() => '');
        const ti = await page.title().catch(() => '');
        if (!detectBlock(ti, t, 200)) blocked = null;
      }
      if (!blocked) {
        probe = await page.evaluate(pageProbe);
        await page.waitForTimeout(500);
        reProbe = await page.evaluate(() => (document.body ? document.body.innerText : '')).catch(() => '');
        rawText = reProbe.length > (probe.text || '').length ? reProbe : probe.text;
        console.log('  → cleared, capturing.');
      } else {
        console.log('  → still blocked, skipping.');
      }
    }
    if (blocked) { out.reason = blocked; out.blocked = true; return out; }

    const text = cleanText(rawText);
    if (text.length <= 120 && !(probe.meta && probe.meta.description)) {
      out.reason = `thin/empty render (${text.length} chars)`;
      return out;
    }
    // MD/DO-only directory: if the rendered page's own headline (title + JSON-LD
    // name + first line) is a non-physician (PA-C / NP / CRNP / …), this URL is a
    // wrong-person match or a mis-record — NOT a valid bio. Reject it rather than
    // cache a PA's page under an MD's NPI. (owner directive 2026-07-24)
    const bioHead = `${probe.title || ''}\n${probe.meta?.ldName || ''}\n${text.slice(0, 90)}`;
    if (classifyCredential({ bioHead }) === 'non_physician') {
      out.reason = 'non-physician bio (PA/NP/…) — wrong-person or mis-record';
      out.nonPhysician = true;
      return out;
    }

    const sig = signalsOf(text + ' ' + (probe.meta?.description || '') + ' ' + (probe.meta?.specialty || ''));
    const header = buildHeader(entry, probe, sig);
    const body = probe.meta?.description && !text.includes(probe.meta.description.slice(0, 80))
      ? `${probe.meta.description}\n\n${text}` : text;
    writeFileSync(resolve(TEXT_DIR, `${npi}.txt`), header + body + '\n');
    out.ok = true;
    out.chars = body.length;
    out.org = probe.meta?.org || '';
    out.signals = sig;
  } catch (e) {
    out.reason = e.message.split('\n')[0].slice(0, 120);
  } finally {
    await page.close().catch(() => {});
  }
  return out;
}

// Retry TRANSIENT failures (timeout/5xx/network) a few times with backoff; a
// deterministic block/404/non-physician is returned on the first try.
async function fetchOne(context, entry) {
  const base = { npi: entry.npi, name: entry.name, url: entry.bio_url, ok: false };
  if (!entry.bio_url) return { ...base, reason: 'no url' };
  if (!isInstitutionalUrl(entry.bio_url)) return { ...base, reason: `blocked host ${hostOf(entry.bio_url)}` };
  let out;
  for (let attempt = 1; attempt <= RETRIES + 1; attempt++) {
    out = await attemptFetch(context, entry);
    if (out.ok || MANUAL || !isTransient(out)) break;
    if (attempt <= RETRIES) await sleep(700 * attempt);              // 0.7s, 1.4s backoff
  }
  return out;
}

async function pool(items, worker, n) {
  const out = []; let i = 0; let done = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++; out[idx] = await worker(items[idx]);
      if (++done % 100 === 0) console.log(`[fetch-bios]   ...${done}/${items.length}`);
    }
  }));
  return out;
}

// ---------------------------------------------------------------------------
// Cache self-heal: re-read every existing .txt and purge ones that are actually
// a blocked/error page (cached before this detector existed) so they re-fetch.
// ---------------------------------------------------------------------------
function healCache() {
  if (!existsSync(TEXT_DIR)) return 0;
  let purged = 0;
  for (const f of readdirSync(TEXT_DIR)) {
    if (!f.endsWith('.txt')) continue;
    const p = resolve(TEXT_DIR, f);
    const t = readFileSync(p, 'utf8');
    // strip the leading "# ..." header lines before judging the body
    const body = t.replace(/^(#.*\n)+\n?/, '');
    const title = (t.match(/^# title: (.*)$/m) || [])[1] || '';
    if (detectBlock(title, body, 0)) { unlinkSync(p); purged++; }
  }
  return purged;
}

// ---------------------------------------------------------------------------
// Discoverability index: one row per provider in urls.json, joining the fetched
// header + signals. Written as JSON (machine) and CSV (human/spreadsheet).
// ---------------------------------------------------------------------------
function parseHeaderField(txt, field) {
  const m = txt.match(new RegExp(`^# ${field}: (.*)$`, 'm'));
  return m ? m[1].trim() : '';
}
function buildIndex(entries) {
  const rows = entries.map((p) => {
    const npi = String(p.npi);
    const fp = resolve(TEXT_DIR, `${npi}.txt`);
    const row = {
      npi, name: p.name, org: '', location: [p.city, p.state].filter(Boolean).join(', '),
      specialty: p.specialtyLabel || p.specialty || '', url: p.bio_url || '',
      status: 'not_fetched', chars: 0, endometriosis: false, center_of_excellence: false, fellowships: [],
    };
    if (existsSync(fp)) {
      const t = readFileSync(fp, 'utf8');
      const body = t.replace(/^(#.*\n)+\n?/, '');
      row.status = 'fetched';
      row.chars = body.length;
      row.org = parseHeaderField(t, 'org') || '';
      const locH = parseHeaderField(t, 'location'); if (locH) row.location = locH;
      const specH = parseHeaderField(t, 'specialty'); if (specH) row.specialty = specH;
      const sig = signalsOf(t);
      row.endometriosis = sig.endo;
      row.center_of_excellence = sig.center;
      row.fellowships = sig.fellowships;
    }
    return row;
  }).sort((a, b) => (a.name || '').localeCompare(b.name || ''));

  writeFileSync(INDEX_JSON, JSON.stringify({ generatedAt: new Date().toISOString().slice(0, 10), count: rows.length, rows }, null, 1) + '\n');
  const esc = (v) => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const head = ['npi', 'name', 'org', 'location', 'specialty', 'status', 'chars', 'endometriosis', 'center_of_excellence', 'fellowships', 'url'];
  const csv = [head.join(',')].concat(rows.map((r) => head.map((h) => esc(h === 'fellowships' ? r[h].join('|') : r[h])).join(','))).join('\n');
  writeFileSync(INDEX_CSV, csv + '\n');
  const fetched = rows.filter((r) => r.status === 'fetched');
  return {
    total: rows.length,
    fetched: fetched.length,
    endo: fetched.filter((r) => r.endometriosis).length,
    center: fetched.filter((r) => r.center_of_excellence).length,
  };
}

// ---------------------------------------------------------------------------
// Browser launch. Playwright's BUNDLED Chromium is fingerprinted as automation
// by Akamai/Cloudflare (e.g. AdventHealth, Mayo, Cone all 403 it). Launching the
// REAL Chrome app (channel:'chrome') with a webdriver mask clears the bulk of
// those walls — verified to recover AdventHealth's 64 providers. We prefer real
// Chrome and fall back to bundled Chromium on hosts without it (e.g. CI), so the
// script stays portable. The residual hard 403s (uwmedicine/inova tier) key on
// datacenter-IP reputation and no client-side change beats them.
// ---------------------------------------------------------------------------
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
async function launchBrowser() {
  if (!args['no-chrome']) {
    try { const b = await chromium.launch({ headless: !HEADED, channel: 'chrome' }); return { browser: b, engine: 'chrome' }; }
    catch { /* real Chrome not installed — fall back */ }
  }
  return { browser: await chromium.launch({ headless: !HEADED }), engine: 'bundled-chromium' };
}
async function makeContext(browser) {
  const context = await browser.newContext({
    userAgent: UA,
    locale: 'en-US',
    timezoneId: 'America/New_York',
    viewport: { width: 1366, height: 900 },
    extraHTTPHeaders: { 'Accept-Language': 'en-US,en;q=0.9' },
    ignoreHTTPSErrors: true,   // proceed past expired/broken certs to still capture the bio
  });
  // Mask the most obvious headless "tells" before any page script runs.
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
    Object.defineProperty(navigator, 'languages', { get: () => ['en-US', 'en'] });
    Object.defineProperty(navigator, 'plugins', { get: () => [1, 2, 3, 4, 5] });
  });
  return context;
}

async function main() {
  if (!existsSync(URLS_PATH)) throw new Error(`missing ${URLS_PATH} — run Stage 1 (discovery) first`);
  // Fetch over EVERY provider that has a bio_url — both the working set (urls.json)
  // and the errored set (error-urls.json). A plain re-run (e.g. with a VPN on) thus
  // retries the errored URLs automatically; whatever now renders gets re-partitioned
  // by split-provider-files.mjs.
  const rdProviders = (p) => (existsSync(p) ? (JSON.parse(readFileSync(p, 'utf8')).providers || []) : []);
  // --urls-only restricts the fetch to the working set (skip the 121 error-urls so a
  // targeted "fill in urls.json's missing text" run doesn't re-hammer the bot-walls).
  let providers = [
    ...rdProviders(FINAL_PATH), ...rdProviders(REVIEW_PATH),
    ...rdProviders(URLS_PATH), ...(args['urls-only'] ? [] : rdProviders(ERROR_PATH)),
  ].filter((p) => p.bio_url);
  // De-dup by NPI (a provider appears in exactly one file, but be defensive).
  providers = [...new Map(providers.map((p) => [String(p.npi), p])).values()];
  // --npis=a,b,c targets a specific set — used to refresh records whose bio_url changed
  // or whose cached page turned out to be a bot-wall, without touching anything else.
  if (args.npis) {
    const want = new Set(String(args.npis).split(',').map((s) => s.trim()).filter(Boolean));
    providers = providers.filter((p) => want.has(String(p.npi)));
    console.log(`[fetch-bios] --npis filter: ${providers.length} of ${want.size} requested NPIs matched`);
  }
  mkdirSync(TEXT_DIR, { recursive: true });

  if (args['index-only']) {
    const stats = buildIndex(providers);
    console.log(`[fetch-bios] index rebuilt → bio-index.{json,csv}: ${stats.fetched}/${stats.total} fetched, ${stats.endo} mention endometriosis, ${stats.center} name a center of excellence`);
    return;
  }

  const healed = args['no-heal'] ? 0 : healCache();
  if (healed) console.log(`[fetch-bios] self-heal: purged ${healed} previously-cached blocked/error page(s) → will re-fetch`);

  const entries = providers.map((p) => ({ npi: String(p.npi), name: p.name, bio_url: p.bio_url }));
  let todo = entries.filter((e) => args.force || !existsSync(resolve(TEXT_DIR, `${e.npi}.txt`)));
  if (todo.length > LIMIT) todo = todo.slice(0, LIMIT);
  console.log(`[fetch-bios] ${entries.length} URLs, ${todo.length} to fetch (${entries.length - todo.length} cached), concurrency ${CONCURRENCY}`);

  let results = [];
  if (todo.length) {
    const { browser, engine } = await launchBrowser();
    console.log(`[fetch-bios] browser engine: ${engine}${engine === 'bundled-chromium' ? ' (real Chrome not found — some sites will 403)' : ''}`);
    const context = await makeContext(browser);
    const t0 = Date.now();
    results = await pool(todo, (e) => fetchOne(context, e), CONCURRENCY);
    await browser.close();

    const ok = results.filter((r) => r.ok).length;
    const blocked = results.filter((r) => r.blocked).length;
    const status = {
      generatedAt: new Date().toISOString().slice(0, 10),
      ok, blocked, failed: results.length - ok, results,
    };
    writeFileSync(STATUS_PATH, JSON.stringify(status, null, 2) + '\n');
    console.log(`[fetch-bios] done in ${((Date.now() - t0) / 1000).toFixed(0)}s — ${ok}/${results.length} rendered, ${blocked} blocked/error → bio-text/`);
    const fails = results.filter((r) => !r.ok);
    if (fails.length) { console.log('  sample failures:'); fails.slice(0, 12).forEach((r) => console.log(`    ${r.npi} ${r.name}: ${r.reason || 'status ' + r.status}`)); }
  } else {
    console.log('[fetch-bios] nothing to fetch — all cached.');
  }

  const stats = buildIndex(providers);
  console.log(`[fetch-bios] index → bio-index.{json,csv}: ${stats.fetched}/${stats.total} fetched, ${stats.endo} mention endometriosis, ${stats.center} name a center of excellence`);
}
main().catch((e) => { console.error(e); process.exit(1); });
