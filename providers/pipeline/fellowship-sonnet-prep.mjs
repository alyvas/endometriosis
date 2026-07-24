#!/usr/bin/env node
/**
 * fellowship-sonnet-prep.mjs — deterministic phrase-matching can't tell a board
 * certification ("ABOG Focused Practice in MIGS") from a specialty listing, can't read
 * around misspellings ("Laproscopic"), and can't confine itself to the credentials section
 * — so it both misses real fellowships and invents false ones. This stages a Sonnet pass
 * that reads each DISPLAYED provider's credentials text and decides MIGS / FPMRS from the
 * CREDENTIALS SECTION ONLY.
 *
 * For every provider in providers.final.json with cached bio text, it pulls a focused
 * "credential excerpt" (the Board-Certifications / Education-and-Training / Credentials /
 * Fellowship region, else a keyword-anchored window, else the head of the page) so the
 * agent reads signal, not the whole page. Writes batches to
 *   providers/temp/bio/fsonnet/batch-<K>.json   [{npi, name, excerpt}]
 * plus fsonnet/todo.json (the batch manifest). Then spawn ONE Sonnet agent per batch.
 *
 * USAGE  node providers/pipeline/fellowship-sonnet-prep.mjs [--batch=55]
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const BIO = resolve(ROOT, 'providers/temp/bio/bio-text');
const OUT = resolve(ROOT, 'providers/temp/bio/fsonnet');
const BATCH = Number((process.argv.find((a) => a.startsWith('--batch=')) || '').split('=')[1]) || 55;

const providers = JSON.parse(readFileSync(resolve(ROOT, 'providers/runtime/providers.final.json'), 'utf8')).providers;

// Pull the credentials-relevant lines of a bio (wherever they sit) so the agent reads
// the actual board-certifications / education / fellowship statements, not page chrome or
// the About-Me narrative. Credential lines are usually self-contained, e.g.
// "ABOG (Focused Practice in Minimally Invasive Gyn Surgery), 2021".
// Send the actual cleaned page text (fellowship statements live in prose sentences AND in
// structured board-cert lists — so we can't pre-filter to short lines without dropping real
// credentials). Strip the metadata header and obvious nav chrome; if the page is long, keep
// the head plus a wide window around the first credential keyword so the fellowship sentence
// (wherever it sits) is always included. The model decides from this — that's the whole point.
const NAV = /^(schedule( now| appoin)|call today|traducir|menu|skip to|home\b|about( us|\b)|for patients|research|contact us|blog|reviews? of|return to|meet our team|make an appointment|request (an )?appointment|our team|patient portal|locations?|insurance|offerings?|close$|we use cookies)/i;
const CREDKW = /fellow|board cert|focused practice|residency|minimally invasive|urogyn|laparoscop|laproscop|reconstructive|abog|fmigs|fpmrs|education|training|graduat/i;
function excerpt(text) {
  const clean = text.replace(/^#.*$/gm, '')
    .split('\n').map((l) => l.trim()).filter((l) => l && !NAV.test(l))
    .join('\n').replace(/\n{2,}/g, '\n').trim();
  if (clean.length <= 3400) return clean;
  const i = clean.search(CREDKW);
  const start = i > 0 ? Math.max(0, i - 300) : 0;
  return `${clean.slice(0, 500)}\n...\n${clean.slice(start, start + 2900)}`.slice(0, 3600);
}

if (existsSync(OUT)) rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const rows = [];
for (const p of providers) {
  const f = resolve(BIO, `${p.npi}.txt`);
  if (!existsSync(f)) continue;
  rows.push({ npi: String(p.npi), name: p.name, excerpt: excerpt(readFileSync(f, 'utf8')) });
}

const batches = [];
for (let i = 0; i < rows.length; i += BATCH) {
  const k = batches.length + 1;
  writeFileSync(resolve(OUT, `batch-${k}.json`), JSON.stringify(rows.slice(i, i + BATCH), null, 2) + '\n');
  batches.push(`batch-${k}.json`);
}
writeFileSync(resolve(OUT, 'todo.json'), JSON.stringify({ total: rows.length, batchSize: BATCH, batches }, null, 2) + '\n');
console.log(`[fellowship-sonnet-prep] ${rows.length} displayed providers with bio text → ${batches.length} batches of ${BATCH} in providers/temp/bio/fsonnet/`);
console.log('[fellowship-sonnet-prep] spawn ONE Sonnet agent per batch (see the extraction contract).');
