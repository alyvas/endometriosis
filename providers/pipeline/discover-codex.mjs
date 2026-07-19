#!/usr/bin/env node
/**
 * discover-codex.mjs — STAGE 1 (discovery) via Codex, not a Sonnet agent.
 *
 * Owner directive (2026-07-19): bio-URL discovery runs on **Codex gpt-5.6-luna at
 * `high` reasoning effort ONLY**, using Codex's native web_search under a
 * read-only sandbox. One Codex call per physician finds that doctor's OWN
 * institutional bio/profile URL (never aggregators / ToS directories / social).
 *
 * Resumable: one result file per NPI at providers/temp/discover-codex/<npi>.json
 * (the resume key — a re-run skips any NPI already done or already in bio-urls.json).
 * The actually-served model+effort is read back from the Codex session rollout
 * (turn_context) and asserted == luna/high, catching any silent fallback.
 *
 * USAGE
 *   node providers/pipeline/discover-codex.mjs --chunk=providers/temp/discovery-chunks/chunk001.json
 *   node providers/pipeline/discover-codex.mjs --all-chunks [--concurrency=4] [--limit=N]
 *   node providers/pipeline/discover-codex.mjs --chunk=<f> --merge   # also merge results → bio-urls.json
 */
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import { isInstitutionalUrl, hostOf } from './migs-lib.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '../..');
const SCHEMA_PATH = resolve(ROOT, 'providers/pipeline/bio-url.schema.json');
const OUT_DIR = resolve(ROOT, 'providers/temp/discover-codex');
const CHUNK_DIR = resolve(ROOT, 'providers/temp/discovery-chunks');
const URLS_PATH = resolve(ROOT, 'providers/temp/bio-urls.json');

const APPROVED_MODELS = new Set(['gpt-5.6-luna', 'gpt-5.6-terra']);
const args = Object.fromEntries(process.argv.slice(2).map((x) => {
  const m = x.match(/^--([^=]+)=(.*)$/); return m ? [m[1], m[2]] : [x.replace(/^--/, ''), true];
}));
const MODEL = args.model || 'gpt-5.6-luna';   // owner directive: luna only
const EFFORT = args.effort || 'high';          // owner directive: high
if (!APPROVED_MODELS.has(MODEL)) { console.error(`Model ${MODEL} not approved.`); process.exit(1); }
const CONCURRENCY = parseInt(args.concurrency || '4', 10);
const rd = (p, fb) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : fb);

function buildPrompt(t) {
  const where = [t.practice, [t.city, t.state].filter(Boolean).join(', ')].filter(Boolean).join(' — ');
  return `You are finding one physician's OWN institutional biography/profile page URL, for a free public-good endometriosis specialist-finder. Accuracy matters more than returning a URL.

Physician: Dr. ${t.name} (${t.specialty || 'OB/GYN'}), NPI ${t.npi}${where ? ', at ' + where : ''}.

TASK — use your web_search tool to locate THIS physician's own institutional bio/provider profile: the official page hosted by their hospital, health system, university, academic medical center, or their own group medical practice, describing this specific doctor (match name AND city/state/specialty).

STRICT SOURCING (hard requirement — a URL violating these is NOT acceptable; return bio_url=null instead):
- Institutional page ONLY. NEVER aggregators (Healthgrades, Vitals, Doximity, U.S. News, WebMD, Zocdoc, Castle Connolly, Sharecare, ratemds, wellness.com, findatopdoc, md.com), the ToS-protected directories (iCareBetter, Nancy's Nook / Nook), or social/encyclopedic (LinkedIn, Facebook, Twitter/X, Instagram, YouTube, Wikipedia, Google, Bing).
- A DIRECT https provider-profile page for this doctor — not a search-results page, not a department landing page, not a PDF.
- If you are not confident it is the same physician, or no institutional bio exists, return bio_url=null.

Return JSON: bio_url (the https URL or null), source_host (the host, or null), note (short: who you matched + institution + confidence rationale), confidence (0-1).`;
}

function findServedModel(threadId) {
  if (!threadId) return null;
  const base = resolve(homedir(), '.codex/sessions');
  if (!existsSync(base)) return null;
  // rollout path: ~/.codex/sessions/YYYY/MM/DD/rollout-*-<thread_id>.jsonl
  const stack = [base];
  while (stack.length) {
    const dir = stack.pop();
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = resolve(dir, e.name);
      if (e.isDirectory()) { stack.push(p); continue; }
      if (e.isFile() && e.name.includes(threadId) && e.name.endsWith('.jsonl')) {
        const line = readFileSync(p, 'utf8').split('\n').find((l) => l.includes('turn_context'));
        if (!line) return null;
        try { const tc = JSON.parse(line); const c = tc.payload || tc; return { model: c.model, effort: c.effort || (c.model_reasoning_effort) }; } catch { return null; }
      }
    }
  }
  return null;
}

function discoverOne(t) {
  return new Promise((res) => {
    const outFile = resolve(OUT_DIR, `${t.npi}.last.json`);
    const cliArgs = [
      'exec', '--model', MODEL, '-c', `model_reasoning_effort=${EFFORT}`,
      '--sandbox', 'read-only', '--skip-git-repo-check',
      '--output-schema', SCHEMA_PATH, '-o', outFile, '--json',
      buildPrompt(t),
    ];
    const child = spawn('codex', cliArgs, { cwd: ROOT, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
    let events = '', stderr = '';
    child.stdout.on('data', (d) => { events += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('close', (code) => {
      const tid = (events.match(/"thread_id":"([^"]+)"/) || [])[1] || null;
      let out = null;
      try { out = JSON.parse(readFileSync(outFile, 'utf8')); } catch { /* null */ }
      const served = findServedModel(tid);
      const modelOk = served && served.model && served.model.includes(MODEL);
      // out===null → Codex produced no schema decision (error / rate-limit / hang).
      // Treat as TRANSIENT: log to .err.json but DO NOT write the .json resume file,
      // so the NPI is retried on the next run instead of being frozen as a false null.
      if (out === null) {
        const err = stderr.match(/error[^\n]*/i)?.[0] || stderr.slice(-200) || `exit ${code}`;
        writeFileSync(resolve(OUT_DIR, `${t.npi}.err.json`), JSON.stringify({ npi: String(t.npi), name: t.name, thread_id: tid, exit_code: code, error: err }, null, 2) + '\n');
        console.log(`  ${t.npi} ${t.name}: TRANSIENT (will retry) — ${err.slice(0, 80)}`);
        return res({ npi: String(t.npi), name: t.name, transient: true });
      }
      const rec = {
        npi: String(t.npi), name: t.name,
        bio_url: out.bio_url || null,
        source_host: out.source_host || (out.bio_url ? hostOf(out.bio_url) : null),
        note: out.note, confidence: out.confidence,
        requested: `${MODEL}/${EFFORT}`, served: served ? `${served.model}/${served.effort}` : null,
        model_ok: !!modelOk, thread_id: tid, exit_code: code,
      };
      // Enforce institutional-only at the source: drop a blocked host to null.
      if (rec.bio_url && !isInstitutionalUrl(rec.bio_url)) { rec.note = `[dropped blocked host ${hostOf(rec.bio_url)}] ${rec.note}`; rec.bio_url = null; rec.source_host = null; }
      writeFileSync(resolve(OUT_DIR, `${t.npi}.json`), JSON.stringify(rec, null, 2) + '\n');
      console.log(`  ${t.npi} ${t.name}: ${rec.bio_url ? hostOf(rec.bio_url) : 'null'}${modelOk ? '' : ` ⚠ served=${rec.served}`}`);
      res(rec);
    });
  });
}

async function runPool(items, worker, concurrency) {
  const out = []; let i = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (i < items.length) { const idx = i++; out[idx] = await worker(items[idx]); }
  }));
  return out;
}

function loadTargets() {
  if (args.chunk) return rd(resolve(ROOT, args.chunk), []);
  if (args['all-chunks']) {
    const man = rd(resolve(CHUNK_DIR, 'manifest.json'), { chunks: [] });
    return man.chunks.flatMap((c) => rd(resolve(CHUNK_DIR, c), []));
  }
  return rd(resolve(ROOT, 'providers/temp/bio-targets.json'), []);
}

// Fold every saved per-NPI result into bio-urls.json (durable, run-independent).
function assemble() {
  const canon = new Map(rd(URLS_PATH, []).map((u) => [String(u.npi), u]));
  let added = 0;
  for (const f of readdirSync(OUT_DIR).filter((f) => f.endsWith('.json') && !f.endsWith('.last.json'))) {
    const r = rd(resolve(OUT_DIR, f), null); if (!r) continue;
    if (!canon.has(String(r.npi))) added++;
    canon.set(String(r.npi), { npi: String(r.npi), name: r.name, bio_url: r.bio_url || null, source_host: r.source_host || null, note: r.note });
  }
  writeFileSync(URLS_PATH, JSON.stringify([...canon.values()], null, 1) + '\n');
  console.log(`[discover-codex] assembled ${added} new into bio-urls.json (${canon.size} total)`);
}

async function main() {
  if (!existsSync(SCHEMA_PATH)) throw new Error(`missing schema ${SCHEMA_PATH}`);
  mkdirSync(OUT_DIR, { recursive: true });
  if (args.assemble) { assemble(); return; }
  let targets = loadTargets();
  const already = new Set(rd(URLS_PATH, []).map((u) => String(u.npi)));
  // Resume: skip NPIs already discovered (in bio-urls.json) or with a saved result.
  targets = targets.filter((t) => !already.has(String(t.npi)) && !existsSync(resolve(OUT_DIR, `${t.npi}.json`)));
  if (args.limit) targets = targets.slice(0, parseInt(args.limit, 10));
  console.log(`[discover-codex] ${targets.length} to discover — model=${MODEL}/${EFFORT}, concurrency=${CONCURRENCY}`);
  if (!targets.length) { console.log('[discover-codex] nothing to do.'); return; }
  const t0 = Date.now();
  const results = await runPool(targets, discoverOne, CONCURRENCY);
  const withUrl = results.filter((r) => r.bio_url).length;
  const transient = results.filter((r) => r.transient).length;
  const nullUrl = results.length - withUrl - transient;
  const badModel = results.filter((r) => !r.transient && !r.model_ok).length;
  console.log(`[discover-codex] done in ${((Date.now() - t0) / 1000).toFixed(0)}s — ${withUrl} URLs, ${nullUrl} null, ${transient} transient(retry)${badModel ? `, ⚠ ${badModel} served non-${MODEL}` : ''}`);
  if (badModel) console.error(`[discover-codex] WARNING: ${badModel} calls did not serve ${MODEL} — inspect discover-codex/<npi>.json served field.`);

  if (args.merge) {
    const canon = new Map(rd(URLS_PATH, []).map((u) => [String(u.npi), u]));
    for (const r of results) canon.set(r.npi, { npi: r.npi, name: r.name, bio_url: r.bio_url, source_host: r.source_host, note: r.note });
    writeFileSync(URLS_PATH, JSON.stringify([...canon.values()], null, 1) + '\n');
    console.log(`[discover-codex] merged → bio-urls.json (${canon.size} total)`);
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
