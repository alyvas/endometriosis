#!/usr/bin/env node
/**
 * bio-confirm.mjs — for each MIGS provider, run a Codex web-crawl that checks the
 * provider's OWN institutional bio for an explicit endometriosis-treatment
 * confirmation. This is the "MIGS-trained → still bio-confirm" step: MIGS
 * fellowship is training, not proof the provider treats endometriosis.
 *
 * Same rules as migs-crawl: Codex gpt-5.6-luna xhigh (owner directive; luna to
 * conserve Codex usage), native web_search under a read-only sandbox, stdin
 * closed so codex doesn't hang, institutional pages only.
 *
 * USAGE
 *   node providers/pipeline/bio-confirm.mjs --npis=1326401696,1407813694   # test
 *   node providers/pipeline/bio-confirm.mjs --all                          # all MIGS
 *   node providers/pipeline/bio-confirm.mjs --all --concurrency=6
 *
 * Writes one JSON per provider to providers/pipeline/data/bio-confirm/<npi>.json.
 */
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseName } from './migs-lib.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '../..');
const GEN_PATH = resolve(ROOT, 'providers/runtime/providers.generated.json');
const SCHEMA_PATH = resolve(ROOT, 'providers/pipeline/bio-confirm.schema.json');
const OUT_DIR = resolve(ROOT, 'providers/pipeline/data/bio-confirm');

const APPROVED_MODELS = new Set(['gpt-5.6-terra', 'gpt-5.6-luna']);
const args = Object.fromEntries(process.argv.slice(2).map((x) => {
  const m = x.match(/^--([^=]+)=(.*)$/); return m ? [m[1], m[2]] : [x.replace(/^--/, ''), true];
}));
const MODEL = args.model || 'gpt-5.6-luna';   // luna: conserve Codex usage (owner directive)
const EFFORT = args.effort || 'xhigh';
if (!APPROVED_MODELS.has(MODEL)) { console.error(`Model ${MODEL} not approved.`); process.exit(1); }

function buildPrompt(p) {
  const nm = parseName(p.name).full || p.name;
  const where = [p.practice, [p.city, p.state].filter(Boolean).join(', ')].filter(Boolean).join(' — ');
  return `You are confirming whether a specific physician TREATS ENDOMETRIOSIS, for a free public-good endometriosis specialist-finder. Being accurate matters more than saying yes.

Physician: Dr. ${nm} (${p.specialtyLabel || 'OB/GYN'}), NPI ${p.npi}${where ? ', currently at ' + where : ''}.

TASK — use your web_search tool to find THIS physician's OWN institutional bio/profile: their current hospital's or medical group's official page for this doctor. From that institutional page only, decide whether it explicitly indicates the physician treats endometriosis or performs endometriosis surgery.

STRICT SOURCING (hard requirement):
- Use ONLY the physician's own institutional bio (hospital / university / group practice official domain). web_search may LOCATE it; confirm only from the institutional page.
- NEVER use aggregators (Healthgrades, Vitals, Doximity, U.S. News, WebMD, Zocdoc, Castle Connolly, ratemds), the ToS-protected directories (iCareBetter, Nancy's Nook / Nook), or LinkedIn.
- The right physician: match the name AND the practice/city/NPI context above. If you're not confident it's the same person, treat as not found.

Return:
- treats_endometriosis: true ONLY if the bio explicitly names endometriosis among what they treat/manage.
- performs_excision: true ONLY if it explicitly says excision / surgery for endometriosis.
- endometriosis_center: true ONLY if it names a dedicated endometriosis center/program they're part of.
- quote: the exact sentence from the page that mentions endometriosis (verbatim), or null if none.
- source_url: the institutional bio URL. confidence: 0-1. used_web: true if you searched.
- If you cannot find their institutional bio, or it does not mention endometriosis, return treats_endometriosis=false, performs_excision=false, endometriosis_center=false, quote=null, low confidence. NEVER guess or infer from the MIGS fellowship alone.`;
}

function crawlOne(p) {
  return new Promise((res) => {
    const outFile = resolve(OUT_DIR, `${p.npi}.last.json`);
    const cliArgs = [
      'exec', '--model', MODEL, '-c', `model_reasoning_effort=${EFFORT}`,
      '--sandbox', 'read-only', '--skip-git-repo-check',
      '--output-schema', SCHEMA_PATH, '-o', outFile, '--json',
      buildPrompt(p),
    ];
    // stdin MUST be closed or codex exec hangs reading it.
    const child = spawn('codex', cliArgs, { cwd: ROOT, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
    let events = '', stderr = '';
    child.stdout.on('data', (d) => { events += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('close', (code) => {
      const tid = (events.match(/"thread_id":"([^"]+)"/) || [])[1] || null;
      let extract = null, raw = '';
      try { raw = readFileSync(outFile, 'utf8'); extract = JSON.parse(raw); } catch { /* null */ }
      const rec = {
        npi: p.npi, name: p.name, program: (p.migs_source && p.migs_source.program) || null,
        requested_model: MODEL, requested_effort: EFFORT, thread_id: tid, exit_code: code,
        extract, error: extract ? null : (stderr.slice(-300) || 'no output'),
      };
      writeFileSync(resolve(OUT_DIR, `${p.npi}.json`), JSON.stringify(rec, null, 2) + '\n');
      const e = extract;
      console.log(`  ${p.npi} ${parseName(p.name).full}: ${e ? (e.treats_endometriosis ? 'TREATS' + (e.performs_excision ? '+EXCISION' : '') + ` conf=${e.confidence}` : 'no confirmation') : 'NO OUTPUT'}`);
      res(rec);
    });
  });
}

async function runPool(items, worker, concurrency) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (i < items.length) { const idx = i++; await worker(items[idx]); }
  }));
}

async function main() {
  if (!existsSync(SCHEMA_PATH)) throw new Error(`missing schema ${SCHEMA_PATH}`);
  mkdirSync(OUT_DIR, { recursive: true });
  const gen = JSON.parse(readFileSync(GEN_PATH, 'utf8'));
  const migs = gen.providers.filter((p) => (p.fellowships || []).includes('MIGS'));

  let selected;
  if (args.npis) {
    const set = new Set(String(args.npis).split(','));
    selected = migs.filter((p) => set.has(String(p.npi)));
  } else if (args.all) {
    selected = migs;
  } else {
    console.error('Provide --npis=a,b (test) or --all. Aborting.');
    process.exit(1);
  }
  const concurrency = parseInt(args.concurrency || '6', 10);
  console.log(`[bio-confirm] ${selected.length} MIGS provider(s), model=${MODEL}/${EFFORT}, concurrency=${concurrency}`);
  const t0 = Date.now();
  await runPool(selected, crawlOne, concurrency);
  console.log(`[bio-confirm] done in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
main().catch((e) => { console.error(e); process.exit(1); });
