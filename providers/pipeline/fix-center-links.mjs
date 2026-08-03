#!/usr/bin/env node
/**
 * fix-center-links.mjs — repair and canonicalize the `website` on every Center of Excellence.
 *
 * WHY: the finder renders a "Website" button per accredited centre, so these links are
 * patient-facing. An audit (tests/check-center-links.mjs) found the stored set had rotted:
 * 2 links dead, 2 centres with no link at all, 46 stored as plain http://, and 50 of 51
 * redirecting — several to an entirely different path (WWW.UCHC.EDU → health.uconn.edu,
 * Dignity Health → commonspirit.org) after hospital-system rebrands.
 *
 * WHAT IT DOES: loads each URL in a real browser and rewrites `website` to the URL the browser
 * actually ENDED ON. That upgrades http→https and fixes stale paths in one verified pass — we
 * only ever adopt a URL we just watched load successfully. A real browser is required because
 * hospital sites 403 plain HTTP clients (same reason fetch-bios.mjs drives real Chrome).
 *
 * MANUAL_FIXES below are the four the crawler cannot repair on its own — a dead host and a
 * 404 need a human to find the replacement, and a missing link cannot be resolved from nothing.
 *
 * SPECIFICITY: adopting a redirect target can trade a deep link for a homepage when the deep
 * page has been retired. That is still where a patient lands, so it is adopted — but every
 * such case is REPORTED so it can be re-pointed by hand if a better page exists.
 *
 * USAGE  node providers/pipeline/fix-center-links.mjs [--dry-run] [--concurrency=5]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const CENTERS = resolve(ROOT, 'providers/runtime/centers.json');
const DRY = process.argv.includes('--dry-run');
const CONCURRENCY = Number((process.argv.find((a) => a.startsWith('--concurrency=')) || '--concurrency=5').split('=')[1]);

/** Hand-resolved 2026-08-01: two dead links and two centres that had no website at all. */
const MANUAL_FIXES = {
  // http://www.lij.northwell.edu → ERR_NAME_NOT_RESOLVED. The `www.` host does not exist;
  // the campus site is served from the bare subdomain.
  'long-island-jewish-medical-center': 'https://lij.northwell.edu/',
  // The stored /for-patients/... path now 404s ("Page not found").
  'sutter-health-cpmc-mission-bernal-campus':
    'https://www.sutterhealth.org/find-location/facility/cpmc-mission-bernal-campus-orthopedic-institute-1043246991',
  // Had NO website field at all.
  'sutter-maternity-and-surgery-center':
    'https://www.sutterhealth.org/find-location/facility/sutter-maternity-surgery-center-of-santa-cruz-1043246642',
  'sentara-northern-virginia-medical-center':
    'https://www.sentara.com/hospitalslocations/sentara-northern-virginia-medical-center',
  // The stored AMITA Health URL survives only as a redirect to the Ascension homepage after the
  // AMITA→Ascension rebrand, which loses the centre entirely. This is its page on the new site.
  'ascension-saint-alexius':
    'https://healthcare.ascension.org/locations/illinois/ilchi/hoffman-estates-ascension-saint-alexius',
};

const ERROR_MARKERS = [/page not found/i, /404\b.*not found/i, /access denied/i, /forbidden/i];
const hasPath = (u) => { try { return new URL(u).pathname.replace(/\/$/, '') !== ''; } catch { return false; } };
const sameUrl = (a, b) => String(a).replace(/\/$/, '') === String(b).replace(/\/$/, '');

async function resolveUrl(ctx, url) {
  const page = await ctx.newPage();
  try {
    const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 });
    await page.waitForTimeout(1000);
    const text = (await page.innerText('body').catch(() => '')).replace(/\s+/g, ' ').trim();
    const bad = ERROR_MARKERS.some((re) => re.test(text.slice(0, 3000)));
    if (!res || res.status() >= 400 || text.length < 200 || bad) {
      return { ok: false, reason: !res ? 'no response' : res.status() >= 400 ? `HTTP ${res.status()}` : bad ? 'error page' : `thin (${text.length} chars)` };
    }
    return { ok: true, finalUrl: page.url() };
  } catch (e) {
    return { ok: false, reason: String(e.message || e).split('\n')[0].slice(0, 90) };
  } finally {
    await page.close().catch(() => {});
  }
}

async function main() {
  const doc = JSON.parse(readFileSync(CENTERS, 'utf8'));
  const centers = doc.centers || [];

  // Stage the manual fixes first so they are canonicalized in the same pass.
  let manual = 0;
  for (const c of centers) {
    if (MANUAL_FIXES[c.id] && c.website !== MANUAL_FIXES[c.id]) { c.website = MANUAL_FIXES[c.id]; manual++; }
  }
  console.log(`[fix-centers] applied ${manual} manual fix(es); resolving ${centers.filter((c) => c.website).length} URLs in a real browser…`);

  const browser = await chromium.launch();
  const ctx = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
    ignoreHTTPSErrors: true,
    viewport: { width: 1280, height: 900 },
  });

  const changed = [], downgraded = [], failed = [];
  const queue = centers.filter((c) => c.website);
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
    while (queue.length) {
      const c = queue.shift();
      const before = c.website;
      const r = await resolveUrl(ctx, before);
      if (!r.ok) { failed.push({ c, before, reason: r.reason }); process.stdout.write('X'); continue; }
      if (!sameUrl(before, r.finalUrl)) {
        c.website = r.finalUrl;
        changed.push({ name: c.name, before, after: r.finalUrl });
        if (hasPath(before) && !hasPath(r.finalUrl)) downgraded.push({ name: c.name, before, after: r.finalUrl });
      }
      process.stdout.write('.');
    }
  }));
  process.stdout.write('\n');

  // ---- https upgrade pass ----
  // Canonicalizing alone does not catch a site that serves http WITHOUT redirecting (Lahey did
  // exactly this): the browser ends on the http URL, so it looks canonical. Try the https
  // twin explicitly and adopt it when it loads — a patient-facing link should not be plain http.
  const stillHttp = centers.filter((c) => /^http:\/\//i.test(c.website || ''));
  const upgraded = [];
  for (const c of stillHttp) {
    const httpsUrl = c.website.replace(/^http:\/\//i, 'https://');
    const r = await resolveUrl(ctx, httpsUrl);
    if (r.ok) { c.website = r.finalUrl; upgraded.push({ name: c.name, after: r.finalUrl }); }
  }
  if (stillHttp.length) console.log(`[fix-centers] https upgrade: ${upgraded.length}/${stillHttp.length} succeeded`);

  await browser.close();

  console.log(`\n[fix-centers] ${changed.length} URL(s) canonicalized · ${failed.length} still failing`);
  if (downgraded.length) {
    console.log(`\n  ⚠ ${downgraded.length} lost path specificity (a deep link now lands on a homepage — re-point by hand if a better page exists):`);
    for (const d of downgraded) console.log(`    ${d.name}\n        ${d.before}\n     -> ${d.after}`);
  }
  if (failed.length) {
    console.log(`\n  ✗ ${failed.length} could not be resolved:`);
    for (const f of failed) console.log(`    ${f.c.name} — ${f.before} (${f.reason})`);
  }
  const still = centers.filter((c) => !c.website);
  if (still.length) console.log(`\n  ${still.length} centre(s) still have NO website: ${still.map((c) => c.name).join(', ')}`);

  const http = centers.filter((c) => /^http:\/\//i.test(c.website || ''));
  console.log(`\n[fix-centers] plain-http links remaining: ${http.length}${http.length ? ' — ' + http.map((c) => c.name).join(', ') : ''}`);

  if (DRY) { console.log('\n[fix-centers] DRY RUN — centers.json not written.'); return; }
  writeFileSync(CENTERS, JSON.stringify(doc, null, 2) + '\n');
  console.log('\n[fix-centers] wrote centers.json. Re-run tests/check-center-links.mjs to confirm.');
}
main();
