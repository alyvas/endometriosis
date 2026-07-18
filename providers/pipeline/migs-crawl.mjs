#!/usr/bin/env node
/**
 * migs-crawl.mjs — fan out one Codex web-crawl per CBGF/FMIGS program.
 *
 * Owner directive: web-crawling agents run on Codex **gpt-5.6-terra** at
 * **xhigh** reasoning effort ONLY. Web access is via the model's native
 * web_search tool (works under a read-only sandbox — no shell network needed).
 * Each run's actually-served model is later checked by verify-crawl.mjs against
 * the session rollout's turn_context (catches silent fallback).
 *
 * Sourcing policy (see CLAUDE.md decision log): institutional program pages ONLY
 * — never aggregators (Healthgrades/Vitals/Doximity), never the ToS-protected
 * specialist directories (iCareBetter / Nancy's Nook), never LinkedIn.
 *
 * USAGE
 *   node providers/pipeline/migs-crawl.mjs --programs=5,45          # by index (dry run)
 *   node providers/pipeline/migs-crawl.mjs --all                    # all US programs
 *   node providers/pipeline/migs-crawl.mjs --all --concurrency=4
 *
 * Writes one JSON per program to providers/pipeline/data/migs-crawl/<slug>.json:
 *   { program, index, requested_model, requested_effort, thread_id, rollout_path,
 *     exit_code, extract:<schema-valid object|null>, raw_last_message, error }
 */
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { slugify, isUsProgram } from './migs-lib.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '../..');
const PROGRAMS_PATH = resolve(ROOT, 'providers/pipeline/data/cbgf-programs.json');
const SCHEMA_PATH = resolve(ROOT, 'providers/pipeline/migs-extract.schema.json');
const OUT_DIR = resolve(ROOT, 'providers/pipeline/data/migs-crawl');

// Web-crawl model. Owner directive is a Codex gpt-5.6 model at xhigh effort only.
// gpt-5.6-luna and gpt-5.6-terra are both approved (luna: ~15x faster + dodges the
// terra rate-limit contention, identical verified extraction quality). Override
// with --model / --effort; verify-crawl asserts served == requested (no fallback).
const APPROVED_MODELS = new Set(['gpt-5.6-terra', 'gpt-5.6-luna']);
const APPROVED_EFFORTS = new Set(['xhigh']);

function parseArgs(argv) {
  const a = {};
  for (const x of argv.slice(2)) {
    const m = x.match(/^--([^=]+)=(.*)$/);
    if (m) a[m[1]] = m[2];
    else if (x.startsWith('--')) a[x.slice(2)] = true;
  }
  return a;
}
const args = parseArgs(process.argv);
const MODEL = args.model || 'gpt-5.6-luna';
const EFFORT = args.effort || 'xhigh';
if (!APPROVED_MODELS.has(MODEL)) { console.error(`Model ${MODEL} not approved (${[...APPROVED_MODELS].join(', ')}).`); process.exit(1); }
if (!APPROVED_EFFORTS.has(EFFORT)) { console.error(`Effort ${EFFORT} not approved (must be xhigh).`); process.exit(1); }

function buildPrompt(program) {
  return `You are extracting fellowship-roster data for a free, public-good endometriosis specialist-finder app. Target program: the AAGL/CBGF (Complex Benign Gynecology) / FMIGS (Fellowship in Minimally Invasive Gynecologic Surgery) fellowship at **${program}**.

TASK — use your web_search tool to locate this program's OWN institutional fellowship page (the hospital's or medical school's official domain), then from that institutional page extract:
1. Current fellow(s) — this year's and last year's.
2. Recent alumni / graduates IF the institutional page lists them ("past fellows" / "where our graduates are now").
For each person, capture their stated current practice (institution, city, state) if the page shows it.

STRICT SOURCING (hard requirement — violating this invalidates the result):
- Extract names ONLY from the program's own institutional pages (its hospital/medical-school domain, e.g. an .edu or the health system's official site). You may use web_search to FIND that page, but extract only from the institutional page itself.
- NEVER extract from or cite aggregators (Healthgrades, Vitals, Doximity, U.S. News, WebMD, Zocdoc, Castle Connolly, ratemds), the ToS-protected directories (iCareBetter, Nancy's Nook / Nook), or LinkedIn.
- If you cannot find an institutional page listing names, return an empty people[] with an honest note. NEVER fabricate, guess, or fill from memory — only report names you actually saw on an institutional page during this run.

Transcribe names exactly as shown (keep middle initials). It is far better to return 3 confirmed names than 10 guessed ones. Populate every schema field (use null where a value is not stated). Set searched_but_rejected to any aggregator/ToS URLs you saw in search results and deliberately did not use.`;
}

// Run one Codex crawl; resolve to a result record (never rejects).
function crawlOne(program, index) {
  return new Promise((res) => {
    const slug = slugify(program);
    const outFile = resolve(OUT_DIR, `${slug}.last.json`);
    const cmd = 'codex';
    const cliArgs = [
      'exec',
      '--model', MODEL,
      '-c', `model_reasoning_effort=${EFFORT}`,
      '--sandbox', 'read-only',
      '--skip-git-repo-check',
      '--output-schema', SCHEMA_PATH,
      '-o', outFile,
      '--json',
      buildPrompt(program),
    ];
    // stdin MUST be closed: `codex exec` reads stdin for additional input and
    // hangs forever if it stays an open pipe (the prompt is passed as argv, not
    // stdin). 'ignore' gives it immediate EOF so it proceeds to the model turn.
    const child = spawn(cmd, cliArgs, { cwd: ROOT, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
    let events = '';
    let stderr = '';
    child.stdout.on('data', (d) => { events += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('close', (code) => {
      // thread_id from the JSONL event stream → locate the rollout later.
      const tid = (events.match(/"thread_id":"([^"]+)"/) || [])[1] || null;
      let extract = null;
      let raw = '';
      try { raw = readFileSync(outFile, 'utf8'); extract = JSON.parse(raw); } catch { /* left null */ }
      const rec = {
        program, index,
        requested_model: MODEL, requested_effort: EFFORT,
        thread_id: tid,
        rollout_path: null, // filled by verify step (found via thread_id)
        exit_code: code,
        extract,
        raw_last_message: raw.slice(0, 200),
        error: extract ? null : (stderr.slice(-400) || 'no schema-valid output'),
      };
      writeFileSync(resolve(OUT_DIR, `${slug}.json`), JSON.stringify(rec, null, 2) + '\n');
      const n = extract?.people?.length ?? 0;
      console.log(`  [${index}] ${program}: exit ${code}, ${n} people${extract ? '' : ' (NO OUTPUT — ' + rec.error?.slice(0, 80) + ')'}`);
      res(rec);
    });
  });
}

// Bounded-concurrency pool.
async function runPool(items, worker, concurrency) {
  const out = [];
  let i = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await worker(items[idx].program, items[idx].index);
    }
  });
  await Promise.all(runners);
  return out;
}

async function main() {
  if (!existsSync(SCHEMA_PATH)) throw new Error(`missing schema ${SCHEMA_PATH}`);
  mkdirSync(OUT_DIR, { recursive: true });
  const all = JSON.parse(readFileSync(PROGRAMS_PATH, 'utf8'));

  let selected;
  if (args.programs) {
    const idxs = String(args.programs).split(',').map((s) => parseInt(s.trim(), 10));
    selected = idxs.map((i) => ({ program: all[i].name, index: i }));
  } else if (args.all) {
    selected = all.filter((p) => isUsProgram(p.name)).map((p) => ({ program: p.name, index: p.i }));
  } else {
    console.error('Provide --programs=5,45 (dry run) or --all. Aborting.');
    process.exit(1);
  }

  const concurrency = parseInt(args.concurrency || '4', 10);
  console.log(`[migs-crawl] ${selected.length} program(s), model=${MODEL} effort=${EFFORT}, concurrency=${concurrency}`);
  const t0 = Date.now();
  const results = await runPool(selected, crawlOne, concurrency);
  const ok = results.filter((r) => r.extract).length;
  const people = results.reduce((n, r) => n + (r.extract?.people?.length || 0), 0);
  console.log(`[migs-crawl] done in ${((Date.now() - t0) / 1000).toFixed(0)}s — ${ok}/${selected.length} produced output, ${people} people total.`);
}

main().catch((e) => { console.error(e); process.exit(1); });
