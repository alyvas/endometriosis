#!/usr/bin/env node
/**
 * check-center-links.mjs — verify every Center of Excellence in centers.json has a website
 * link that actually loads. These are patient-facing: the finder renders a "Website" button
 * per center, so a dead link sends someone looking for an accredited endometriosis centre to
 * an error page.
 *
 * WHY A REAL BROWSER, not fetch(). Hospital sites sit behind Akamai/Cloudflare and 403 plain
 * HTTP clients that a browser sails through — the same reason fetch-bios.mjs drives real
 * Chrome. A naive fetch-based checker reports healthy hospital sites as dead. It also follows
 * redirects the way a patient's browser would, which matters: RWJBarnabas provider URLs 301 to
 * a MyChart host that IS a real page, and a fetcher makes that look broken.
 *
 * A link counts as WORKING when the browser reaches a 2xx/3xx final response AND the rendered
 * page has real text on it — a 200 that renders an empty shell or an error page is not a
 * working link for our purposes.
 *
 * USAGE  node tests/check-center-links.mjs [--concurrency=5] [--timeout=25000]
 * Exit 0 if every center's link works (or it has none), 1 if any is broken.
 */
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => Number((process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).split('=')[1]);
const CONCURRENCY = arg('concurrency', 5);
const TIMEOUT = arg('timeout', 25000);

// Text that means "we loaded something, but it is not the page a patient wanted".
const ERROR_MARKERS = [
  /page not found/i, /404\b.*not found/i, /\bnot found\b.*404/i,
  /access denied/i, /forbidden/i, /site can[’']?t be reached/i,
  /this site is temporarily unavailable/i, /account suspended/i,
  /domain (is )?(for sale|parked)/i,
];

async function checkOne(ctx, center) {
  const page = await ctx.newPage();
  const out = { id: center.id, name: center.name, url: center.website };
  try {
    const res = await page.goto(center.website, { waitUntil: 'domcontentloaded', timeout: TIMEOUT });
    out.status = res ? res.status() : 0;
    out.finalUrl = page.url();
    // Let client-rendered sites paint before judging emptiness.
    await page.waitForTimeout(1200);
    const text = (await page.innerText('body').catch(() => '')).replace(/\s+/g, ' ').trim();
    out.chars = text.length;
    out.errorMarker = ERROR_MARKERS.find((re) => re.test(text.slice(0, 3000)))?.source || null;
    out.ok = !!res && res.status() < 400 && text.length >= 200 && !out.errorMarker;
  } catch (e) {
    out.ok = false;
    out.error = String(e.message || e).split('\n')[0].slice(0, 110);
  } finally {
    await page.close().catch(() => {});
  }
  return out;
}

async function main() {
  const path = resolve(ROOT, 'providers/runtime/centers.json');
  if (!existsSync(path)) { console.error('centers.json not found'); process.exit(1); }
  const centers = (JSON.parse(readFileSync(path, 'utf8')).centers) || [];
  const withUrl = centers.filter((c) => c.website);
  const without = centers.filter((c) => !c.website);

  console.log(`[center-links] ${centers.length} centers · ${withUrl.length} with a website · ${without.length} with none`);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
    ignoreHTTPSErrors: true,
    viewport: { width: 1280, height: 900 },
  });

  const results = [];
  const queue = [...withUrl];
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
    while (queue.length) {
      const c = queue.shift();
      const r = await checkOne(ctx, c);
      results.push(r);
      process.stdout.write(r.ok ? '.' : 'X');
    }
  }));
  process.stdout.write('\n');
  await browser.close();

  const broken = results.filter((r) => !r.ok).sort((a, b) => a.name.localeCompare(b.name));
  const ok = results.filter((r) => r.ok);
  const redirected = ok.filter((r) => r.finalUrl && r.finalUrl.replace(/\/$/, '') !== r.url.replace(/\/$/, ''));
  const insecure = ok.filter((r) => /^http:\/\//i.test(r.url));

  console.log(`\n[center-links] WORKING ${ok.length}/${withUrl.length}`);
  if (redirected.length) {
    console.log(`\n  (${redirected.length} redirect — fine, but the stored URL is stale:)`);
    for (const r of redirected) console.log(`    ${r.name}\n        ${r.url}\n     -> ${r.finalUrl}`);
  }
  if (insecure.length) {
    console.log(`\n  (${insecure.length} stored as http:// — they work, but a patient-facing link should be https:)`);
    for (const r of insecure) console.log(`    ${r.name} — ${r.url}`);
  }
  if (without.length) {
    console.log(`\n  (${without.length} center(s) have NO website; the finder renders no button for them:)`);
    for (const c of without) console.log(`    ${c.name} — ${c.city}, ${c.state}`);
  }
  if (broken.length) {
    console.log(`\n  ✗ BROKEN ${broken.length}:`);
    for (const r of broken) {
      const why = r.error ? `error: ${r.error}`
        : r.errorMarker ? `page says: /${r.errorMarker}/`
        : r.status >= 400 ? `HTTP ${r.status}`
        : `only ${r.chars} chars of text`;
      console.log(`    ${r.name}\n        ${r.url}\n        ${why}`);
    }
  }
  console.log(`\n[center-links] ${ok.length} working · ${broken.length} broken · ${without.length} missing`);
  process.exit(broken.length ? 1 : 0);
}
main();
