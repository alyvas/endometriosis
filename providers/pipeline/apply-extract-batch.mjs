#!/usr/bin/env node
/**
 * apply-extract-batch.mjs — reconcile a batch's extraction output (item 2g of the
 * roadmap: keep the directory clean & accurate).
 *
 * Reads providers/temp/bio-extract-batch<N>.json (from the extraction agent) and:
 *   - GOOD (name_matches !== false): merged into the canonical bio-extract.json by
 *     NPI (so apply-bio-extract can set/confirm endo flags).
 *   - BAD  (name_matches === false): the fetched page is the wrong person / a
 *     blocked or error page. Its cached bio-text/<npi>.txt is DELETED and its
 *     bio-urls.json entry REMOVED, so the provider re-enters the discovery pool on
 *     a later batch instead of being permanently parked on a wrong page. Logged to
 *     providers/temp/bio-mismatch.json for review.
 *
 * USAGE  node providers/pipeline/apply-extract-batch.mjs <N>
 */
import { readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const N = process.argv[2];
if (!N) { console.error('usage: apply-extract-batch.mjs <N>'); process.exit(1); }
const TEMP = resolve(ROOT, 'providers/temp');
const rd = (p, fb) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : fb);
const wr = (p, d) => writeFileSync(p, JSON.stringify(d, null, 1) + '\n');

const batchPath = resolve(TEMP, `bio-extract-batch${N}.json`);
const batch = rd(batchPath, null);
if (!Array.isArray(batch)) { console.error(`missing/invalid ${batchPath}`); process.exit(1); }

const good = batch.filter((e) => e.name_matches !== false);
const bad = batch.filter((e) => e.name_matches === false);

// Merge GOOD into canonical bio-extract.json (by NPI, batch wins).
const extractPath = resolve(TEMP, 'bio-extract.json');
const canon = new Map(rd(extractPath, []).map((e) => [String(e.npi), e]));
let added = 0, updated = 0;
for (const e of good) { const k = String(e.npi); (canon.has(k) ? updated++ : added++); canon.set(k, { ...e, npi: k }); }
wr(extractPath, [...canon.values()]);

// Purge BAD: delete cached text + drop URL entry so they re-enter discovery.
const badNpis = new Set(bad.map((e) => String(e.npi)));
let purged = 0;
for (const npi of badNpis) { const p = resolve(TEMP, `bio-text/${npi}.txt`); if (existsSync(p)) { unlinkSync(p); purged++; } }
const urls = rd(resolve(TEMP, 'bio-urls.json'), []);
const keptUrls = urls.filter((u) => !badNpis.has(String(u.npi)));
wr(resolve(TEMP, 'bio-urls.json'), keptUrls);

// Log quarantine (dedupe by NPI).
const q = new Map(rd(resolve(TEMP, 'bio-mismatch.json'), []).map((x) => [String(x.npi), x]));
for (const e of bad) q.set(String(e.npi), { npi: String(e.npi), name: e.name, page_person: e.page_person || '', reason: 'name_mismatch_or_blocked', at: `batch${N}` });
wr(resolve(TEMP, 'bio-mismatch.json'), [...q.values()]);

console.log(`[apply-extract-batch ${N}] good +${added}/${updated}~ merged | bad ${bad.length} purged (${purged} text, ${urls.length - keptUrls.length} urls) → re-enter discovery`);
