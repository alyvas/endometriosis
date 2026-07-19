#!/usr/bin/env node
/**
 * fetch-bios.mjs — Stage 2 of the lean bio pipeline: DETERMINISTIC, no LLM.
 *
 * Reads the discovered bio URLs (bio-urls.json), visits each in a headless
 * Chromium (Playwright — so JS-rendered institutional bios render fully), and
 * writes cleaned page text to bio-text/<npi>.txt. Idempotent + resumable: a URL
 * already fetched is skipped unless --force, so re-runs cost nothing and the
 * expensive network step never repeats. This replaces the Codex web_search
 * crawl entirely — no model tokens are spent here.
 *
 * USAGE
 *   node providers/pipeline/fetch-bios.mjs                 # fetch all not-yet-fetched
 *   node providers/pipeline/fetch-bios.mjs --force         # refetch everything
 *   node providers/pipeline/fetch-bios.mjs --concurrency=4
 */
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isInstitutionalUrl, hostOf } from './migs-lib.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '../..');
const URLS_PATH = resolve(ROOT, 'providers/pipeline/data/bio-urls.json');
const TEXT_DIR = resolve(ROOT, 'providers/pipeline/data/bio-text');
const STATUS_PATH = resolve(ROOT, 'providers/pipeline/data/bio-fetch-status.json');

const args = Object.fromEntries(process.argv.slice(2).map((x) => {
  const m = x.match(/^--([^=]+)=(.*)$/); return m ? [m[1], m[2]] : [x.replace(/^--/, ''), true];
}));
const CONCURRENCY = parseInt(args.concurrency || '4', 10);
const NAV_TIMEOUT = 25000;

function cleanText(raw) {
  return String(raw || '')
    .replace(/ /g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .split('\n').map((l) => l.trim()).filter(Boolean).join('\n')
    .slice(0, 12000); // plenty for a bio; keeps the extract agent lean
}

async function fetchOne(context, entry) {
  const { npi, name, bio_url } = entry;
  const out = { npi, name, url: bio_url, ok: false };
  if (!bio_url) { out.reason = 'no url'; return out; }
  if (!isInstitutionalUrl(bio_url)) { out.reason = `blocked host ${hostOf(bio_url)}`; return out; }
  const page = await context.newPage();
  try {
    const resp = await page.goto(bio_url, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT });
    out.status = resp ? resp.status() : 0;
    // let client-rendered content settle
    await page.waitForTimeout(1200);
    try { await page.waitForLoadState('networkidle', { timeout: 4000 }); } catch { /* fine */ }
    const title = await page.title().catch(() => '');
    const bodyText = await page.evaluate(() => (document.body ? document.body.innerText : '')).catch(() => '');
    const text = cleanText(bodyText);
    out.ok = text.length > 120;
    out.chars = text.length;
    if (out.ok) {
      const header = `# ${name}\n# ${bio_url}\n# title: ${title}\n# fetched: (deterministic Playwright render)\n\n`;
      writeFileSync(resolve(TEXT_DIR, `${npi}.txt`), header + text + '\n');
    } else {
      out.reason = `thin/empty render (${text.length} chars)`;
    }
  } catch (e) {
    out.reason = e.message.split('\n')[0].slice(0, 120);
  } finally {
    await page.close().catch(() => {});
  }
  return out;
}

async function pool(items, worker, n) {
  const out = []; let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const idx = i++; out[idx] = await worker(items[idx]); }
  }));
  return out;
}

async function main() {
  if (!existsSync(URLS_PATH)) throw new Error(`missing ${URLS_PATH} — run Stage 1 (discovery) first`);
  mkdirSync(TEXT_DIR, { recursive: true });
  const entries = JSON.parse(readFileSync(URLS_PATH, 'utf8'));
  const todo = entries.filter((e) => args.force || !existsSync(resolve(TEXT_DIR, `${e.npi}.txt`)));
  console.log(`[fetch-bios] ${entries.length} URLs, ${todo.length} to fetch (${entries.length - todo.length} cached), concurrency ${CONCURRENCY}`);
  if (todo.length === 0) { console.log('[fetch-bios] nothing to do — all cached.'); return; }

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
    viewport: { width: 1280, height: 900 },
  });
  const t0 = Date.now();
  const results = await pool(todo, (e) => fetchOne(context, e), CONCURRENCY);
  await browser.close();

  const ok = results.filter((r) => r.ok).length;
  const status = { generatedAt: new Date().toISOString().slice(0, 10), ok, failed: results.length - ok, results };
  writeFileSync(STATUS_PATH, JSON.stringify(status, null, 2) + '\n');
  console.log(`[fetch-bios] done in ${((Date.now() - t0) / 1000).toFixed(0)}s — ${ok}/${results.length} rendered → bio-text/`);
  const fails = results.filter((r) => !r.ok);
  if (fails.length) { console.log('  failed:'); fails.slice(0, 12).forEach((r) => console.log(`    ${r.npi} ${r.name}: ${r.reason || 'status ' + r.status}`)); }
}
main().catch((e) => { console.error(e); process.exit(1); });
