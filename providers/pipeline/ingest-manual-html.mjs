#!/usr/bin/env node
/**
 * ingest-manual-html.mjs — turn manually-saved HTML (from open-error-batch.mjs)
 * into bio text, then promote the recovered providers out of error-urls.json.
 *
 * Reads providers/temp/bio/manual-html/<npi>.html (saved from your VPN'd browser),
 * renders each LOCALLY with Playwright (same expand + JSON-LD + clean + block +
 * non-physician checks as fetch-bios), and writes providers/temp/bio/bio-text/<npi>.txt.
 * Then it re-stamps status and re-partitions the three files, so anything that now
 * has clean text moves error-urls → urls.json (visible if endo-confirmed).
 *
 * USAGE
 *   node providers/pipeline/ingest-manual-html.mjs            # ingest + repartition
 *   node providers/pipeline/ingest-manual-html.mjs --no-split # ingest only
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
import { classifyCredential } from './migs-lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const ERROR_FILE = resolve(ROOT, 'providers/runtime/providers.error-urls.json');
const HTML_DIR = resolve(ROOT, 'providers/temp/bio/manual-html');
const TEXT_DIR = resolve(ROOT, 'providers/temp/bio/bio-text');
const args = new Set(process.argv.slice(2));

const cleanText = (raw) => String(raw || '')
  .replace(/ /g, ' ').replace(/[ \t]+/g, ' ')
  .split('\n').map((l) => l.trim()).filter(Boolean).join('\n')
  .replace(/\n{3,}/g, '\n\n').slice(0, 14000);

async function render(browser, fileUrl) {
  const page = await browser.newPage();
  try {
    await page.goto(fileUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await page.waitForTimeout(400);
    return await page.evaluate(() => {
      document.querySelectorAll('details:not([open])').forEach((d) => { d.open = true; });
      document.querySelectorAll('[hidden]').forEach((el) => el.removeAttribute('hidden'));
      const flat = [];
      for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
        try { const j = JSON.parse(s.textContent); (Array.isArray(j) ? j : [j]).forEach((o) => flat.push(o)); } catch { /* skip */ }
      }
      const person = flat.find((o) => /physician|person/i.test([].concat(o['@type'] || []).join(',')));
      return { title: document.title || '', text: document.body ? document.body.innerText : '', ldName: person && typeof person.name === 'string' ? person.name : '' };
    });
  } finally { await page.close().catch(() => {}); }
}

async function main() {
  mkdirSync(HTML_DIR, { recursive: true });
  const files = readdirSync(HTML_DIR).filter((f) => /^\d{10}\.html?$/.test(f));
  if (!files.length) { console.log(`[ingest] no <npi>.html files in ${HTML_DIR.replace(ROOT + '/', '')}/ — save some first (see open-error-batch.mjs).`); return; }

  const errDoc = existsSync(ERROR_FILE) ? JSON.parse(readFileSync(ERROR_FILE, 'utf8')) : { providers: [] };
  const byNpi = new Map(errDoc.providers.map((p) => [String(p.npi), p]));

  const browser = await chromium.launch({ headless: true });
  let ok = 0, skipped = 0;
  for (const f of files) {
    const npi = f.replace(/\.html?$/, '');
    const rec = byNpi.get(npi);
    const probe = await render(browser, pathToFileURL(resolve(HTML_DIR, f)).href);
    const text = cleanText(probe.text);
    const bioHead = `${probe.title}\n${probe.ldName}\n${text.slice(0, 90)}`;
    if (text.length <= 120) { console.log(`  skip ${npi}: thin (${text.length} chars) — re-save the full page`); skipped++; continue; }
    if (classifyCredential({ bioHead }) === 'non_physician') { console.log(`  skip ${npi}: non-physician page (wrong person)`); skipped++; continue; }
    const header = `# ${rec ? rec.name : npi}\n# url: ${rec ? rec.bio_url : '(manual)'}\n# title: ${probe.title}\n# fetched: manual HTML (VPN) via ingest-manual-html\n\n`;
    writeFileSync(resolve(TEXT_DIR, `${npi}.txt`), header + text + '\n');
    ok++;
  }
  await browser.close();
  console.log(`[ingest] wrote ${ok} bio-text file(s), skipped ${skipped}.`);

  if (ok && !args.has('--no-split')) {
    // Re-stamp status + re-partition so recovered providers move error-urls → urls.
    execFileSync('node', [resolve(ROOT, 'providers/pipeline/apply-bio-status.mjs')], { stdio: 'inherit' });
    execFileSync('node', [resolve(ROOT, 'providers/pipeline/split-provider-files.mjs')], { stdio: 'inherit' });
    console.log('[ingest] done. Run `node tests/data-integrity.mjs`. Ingested HTML can be deleted from manual-html/.');
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
