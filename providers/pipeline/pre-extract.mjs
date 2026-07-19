#!/usr/bin/env node
/**
 * pre-extract.mjs — after fetch-bios, list the current batch's NPIs that now have
 * saved bio text but no extraction yet → providers/temp/extract-todo.json (a JSON
 * array of NPI strings for the extraction agent to read).
 *
 * USAGE  node providers/pipeline/pre-extract.mjs
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const rd = (p, fb) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : fb);
const targets = rd(resolve(ROOT, 'providers/temp/bio-targets.json'), []);
const done = new Set(rd(resolve(ROOT, 'providers/temp/bio-extract.json'), []).map((e) => String(e.npi)));
const todo = targets
  .map((t) => String(t.npi))
  .filter((npi) => existsSync(resolve(ROOT, `providers/temp/bio-text/${npi}.txt`)) && !done.has(npi));
writeFileSync(resolve(ROOT, 'providers/temp/extract-todo.json'), JSON.stringify(todo, null, 0) + '\n');
console.log(`[pre-extract] ${todo.length} NPIs need extraction (of ${targets.length} targets) → extract-todo.json`);
