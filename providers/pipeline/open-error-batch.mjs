#!/usr/bin/env node
/**
 * open-error-batch.mjs — walk providers.error-urls.json in batches of ~10, opening
 * each provider's bio URL in your DEFAULT browser (so it uses your local VPN /
 * residential IP that clears the datacenter bot-walls). You then save each tab's
 * HTML into providers/temp/bio/manual-html/<npi>.html, and `ingest-manual-html.mjs`
 * turns them into bio text and promotes the recovered providers back to urls.json.
 *
 * WHY MANUAL: the residual error-urls are mostly Akamai/Cloudflare IP-reputation
 * blocks. Nothing client-side beats them, but YOUR browser on a VPN often can.
 * (If your VPN is system-wide, re-running `fetch-bios.mjs` may recover them with
 * no manual step — try that first.)
 *
 * USAGE
 *   node providers/pipeline/open-error-batch.mjs                 # first 10
 *   node providers/pipeline/open-error-batch.mjs --start=10      # next 10
 *   node providers/pipeline/open-error-batch.mjs --count=5       # smaller batch
 *   node providers/pipeline/open-error-batch.mjs --status=bot_blocked   # filter by error type
 *   node providers/pipeline/open-error-batch.mjs --list          # just print, don't open
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const ERROR_FILE = resolve(ROOT, 'providers/runtime/providers.error-urls.json');
const HTML_DIR = resolve(ROOT, 'providers/temp/bio/manual-html');
const MANIFEST = resolve(ROOT, 'providers/temp/bio/manual-batch.json');
const TEXT_DIR = resolve(ROOT, 'providers/temp/bio/bio-text');

const args = Object.fromEntries(process.argv.slice(2).map((x) => {
  const m = x.match(/^--([^=]+)=(.*)$/); return m ? [m[1], m[2]] : [x.replace(/^--/, ''), true];
}));
const START = parseInt(args.start || '0', 10);
const COUNT = parseInt(args.count || '10', 10);

const doc = existsSync(ERROR_FILE) ? JSON.parse(readFileSync(ERROR_FILE, 'utf8')) : { providers: [] };
mkdirSync(HTML_DIR, { recursive: true });

// Stable order (by NPI); skip any already recovered (text already cached).
let pool = doc.providers
  .filter((p) => p.bio_url)
  .filter((p) => !existsSync(resolve(TEXT_DIR, `${p.npi}.txt`)))
  .filter((p) => !args.status || (p.bio_error && p.bio_error.status === args.status))
  .sort((a, b) => String(a.npi).localeCompare(String(b.npi)));

console.log(`[open-batch] ${pool.length} error-url provider(s) still need HTML${args.status ? ` (status=${args.status})` : ''}.`);
const batch = pool.slice(START, START + COUNT);
if (!batch.length) { console.log('[open-batch] nothing in this range — done.'); process.exit(0); }

console.log(`\nBatch ${START}–${START + batch.length - 1}.  Save each tab's page as the given filename into:\n  ${HTML_DIR.replace(ROOT + '/', '')}/\n`);
batch.forEach((p, i) => {
  console.log(`  [${START + i}] ${p.npi}.html  ←  ${p.name}  (${p.bio_error?.status || 'error'})\n        ${p.bio_url}`);
});
writeFileSync(MANIFEST, JSON.stringify({ at: '2026-07-24', start: START, batch: batch.map((p) => ({ npi: String(p.npi), name: p.name, url: p.bio_url })) }, null, 2) + '\n');

console.log(`\nIn your browser: for each tab, File ▸ Save As ▸ "Web Page, HTML Only" (or Complete), named <npi>.html.`);
console.log(`When done with this batch, ingest them:\n  node providers/pipeline/ingest-manual-html.mjs`);
console.log(`Then open the next batch:\n  node providers/pipeline/open-error-batch.mjs --start=${START + batch.length}${args.status ? ` --status=${args.status}` : ''}\n`);

if (args.list) process.exit(0);
if (process.platform !== 'darwin') { console.log('[open-batch] non-macOS — open the URLs above manually.'); process.exit(0); }
// Open all tabs in the default browser (uses the system network / VPN).
execFile('open', batch.map((p) => p.bio_url), (err) => {
  if (err) console.log('[open-batch] could not auto-open; open the URLs above manually.');
});
