#!/usr/bin/env node
/**
 * pre-extract.mjs — build the Step-2 work list: which saved bios still need a
 * Sonnet extraction pass → providers/temp/bio/extract-todo.json (+ per-agent
 * batch lists).
 *
 * THE GATE THAT MAKES THIS CHEAP: apply-bio-extract.mjs will only confirm a
 * provider whose SAVED TEXT actually contains "endometrios". So a bio that never
 * mentions endometriosis can never pass the gate, and extracting it is pure
 * wasted tokens. We therefore hand the agent ONLY the bios that mention
 * endometriosis and aren't already extracted (~450 of 3,441 — a ~87% saving with
 * no loss of signal). Fellowship tags are detected deterministically over ALL
 * saved text by apply-bio-extract, so nothing is lost there either.
 *
 * USAGE
 *   node providers/pipeline/pre-extract.mjs                # work list + batches of 48
 *   node providers/pipeline/pre-extract.mjs --batch-size=60
 *   node providers/pipeline/pre-extract.mjs --all          # ignore the endo-mention gate
 */
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const TEXT_DIR = resolve(ROOT, 'providers/temp/bio/bio-text');
const URLS_FILE = resolve(ROOT, 'providers/runtime/providers.urls.json');
const EXTRACT_FILE = resolve(ROOT, 'providers/temp/bio/bio-extract.json');
const TODO_FILE = resolve(ROOT, 'providers/temp/bio/extract-todo.json');
const BATCH_DIR = resolve(ROOT, 'providers/temp/bio');

const args = Object.fromEntries(process.argv.slice(2).map((x) => {
  const m = x.match(/^--([^=]+)=(.*)$/); return m ? [m[1], m[2]] : [x.replace(/^--/, ''), true];
}));
const BATCH_SIZE = parseInt(args['batch-size'] || '48', 10);
const rd = (p, fb) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : fb);

const inUrls = new Set((rd(URLS_FILE, { providers: [] }).providers).map((p) => String(p.npi)));
const done = new Set(rd(EXTRACT_FILE, []).map((e) => String(e.npi)));

const todo = [];
let mentions = 0, skippedNoMention = 0, chars = 0;
for (const f of (existsSync(TEXT_DIR) ? readdirSync(TEXT_DIR) : [])) {
  if (!f.endsWith('.txt')) continue;
  const npi = f.replace(/\.txt$/, '');
  if (!inUrls.has(npi)) continue;                       // only the displayable set
  const text = readFileSync(resolve(TEXT_DIR, f), 'utf8');
  if (!args.all && !/endometrios/i.test(text)) { skippedNoMention++; continue; }
  mentions++;
  if (done.has(npi)) continue;
  todo.push(npi);
  chars += text.length;
}

writeFileSync(TODO_FILE, JSON.stringify(todo) + '\n');
const batches = [];
for (let i = 0; i < todo.length; i += BATCH_SIZE) batches.push(todo.slice(i, i + BATCH_SIZE));
batches.forEach((b, i) => writeFileSync(resolve(BATCH_DIR, `extract-batch${i + 1}.json`), JSON.stringify(b) + '\n'));

console.log(`[pre-extract] ${mentions} bio(s) mention endometriosis${args.all ? ' (--all: gate ignored)' : ` (${skippedNoMention} skipped — no mention, can never pass the confirm gate)`}`);
console.log(`[pre-extract] ${mentions - todo.length} already extracted → ${todo.length} TO EXTRACT (~${Math.round(chars / 4000)}k tokens of bio text)`);
console.log(`[pre-extract] wrote extract-todo.json + ${batches.length} batch file(s) of ≤${BATCH_SIZE} → bio/extract-batch<N>.json`);
