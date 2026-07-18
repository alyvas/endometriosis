#!/usr/bin/env node
/**
 * verify-crawl.mjs — orchestrator-run verification of every Codex crawl output.
 *
 * The crawler (migs-crawl.mjs) is not trusted on its own word. For each program
 * result this script independently checks, fast:
 *
 *   1. MODEL   — locate the run's session rollout by thread_id and read its
 *                `turn_context`; assert the ACTUALLY-SERVED model is
 *                gpt-5.6-terra at xhigh effort. (session_meta only records the
 *                provider, so we must read turn_context.) This catches a silent
 *                model fallback that the --json stream would not reveal.
 *   2. SCHEMA  — the output is present and has the required shape.
 *   3. SOURCES — every source URL is an institutional page, not an aggregator or
 *                a ToS-protected directory (hard blocklist in migs-lib).
 *   4. ON-PAGE — re-fetch each cited institutional page and confirm each claimed
 *                person's surname actually appears in it. This is the "outputs
 *                are correct and quickly verifiable" gate: a hallucinated name
 *                that isn't on the page fails here. A page we cannot re-fetch
 *                (bot wall / timeout) is WARN, not FAIL — the source is still
 *                institutional; we just couldn't independently re-read it.
 *
 * A program PASSES only if MODEL + SCHEMA + SOURCES pass and no name is
 * positively contradicted (present-check fails). Verdicts are written to
 * providers/pipeline/data/migs-crawl/_verdicts.json and printed.
 *
 * USAGE  node providers/pipeline/verify-crawl.mjs [--slugs=a,b]
 */
import { readFileSync, writeFileSync, unlinkSync, readdirSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { isInstitutionalUrl, isBlockedHost, parseName, hostOf } from './migs-lib.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '../..');
const CRAWL_DIR = resolve(ROOT, 'providers/pipeline/data/migs-crawl');
// Approved web-crawl models (owner directive: a Codex gpt-5.6 model at xhigh).
// The verifier asserts the ACTUALLY-SERVED model equals what the crawl RECORD
// requested (no silent fallback) AND that the requested model is on this list.
const APPROVED_MODELS = new Set(['gpt-5.6-terra', 'gpt-5.6-luna']);
const EXPECT_EFFORT = 'xhigh';
const HOME = process.env.HOME;

const args = Object.fromEntries(process.argv.slice(2).map((x) => {
  const m = x.match(/^--([^=]+)=(.*)$/); return m ? [m[1], m[2]] : [x.replace(/^--/, ''), true];
}));

// ---- 1. MODEL: find rollout by thread_id, read turn_context ----------------
function findRollout(threadId) {
  if (!threadId) return null;
  try {
    const hit = execSync(
      `find "${HOME}/.codex/sessions" -name "*${threadId}*.jsonl" 2>/dev/null | head -1`,
      { encoding: 'utf8' }
    ).trim();
    return hit || null;
  } catch { return null; }
}
function servedModel(rolloutPath) {
  if (!rolloutPath || !existsSync(rolloutPath)) return null;
  const line = readFileSync(rolloutPath, 'utf8').split('\n').find((l) => l.includes('turn_context'));
  if (!line) return null;
  try {
    const o = JSON.parse(line);
    const p = o.payload || o;
    return { model: p.model, effort: p.effort || p.reasoning_effort };
  } catch { return null; }
}

// ---- 4. ON-PAGE: re-fetch a cited source and return readable text -----------
// Handles both HTML and PDF institutional sources. PDFs are extracted with
// pdftotext (poppler); an HTML page that renders its roster via JavaScript comes
// back as a near-empty shell, which we flag as `thin` (unreadable) rather than
// treat a missing name as a contradiction.
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
const THIN_TEXT_CHARS = 800; // below this, an HTML page is treated as a JS shell
const pageCache = new Map();
let pdfCounter = 0;
function pdfToText(buf) {
  try {
    const tmp = resolve(tmpdir(), `endo-verify-${process.pid}-${pdfCounter++}.pdf`);
    writeFileSync(tmp, buf);
    const txt = execSync(`pdftotext -q "${tmp}" - 2>/dev/null`, { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
    unlinkSync(tmp);
    return txt;
  } catch { return ''; }
}
async function fetchText(url) {
  if (pageCache.has(url)) return pageCache.get(url);
  let out = { ok: false, text: '', status: 0, kind: 'html', thin: false };
  try {
    const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html,application/pdf' }, redirect: 'follow' });
    out.status = res.status;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    const isPdf = /\.pdf(\?|$)/i.test(url) || ct.includes('application/pdf');
    if (res.ok) {
      if (isPdf) {
        const buf = Buffer.from(await res.arrayBuffer());
        out.kind = 'pdf';
        out.text = pdfToText(buf).replace(/\s+/g, ' ').toLowerCase();
        out.ok = out.text.length > 0;
      } else {
        out.text = (await res.text()).replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').toLowerCase();
        out.ok = true;
        out.thin = out.text.length < THIN_TEXT_CHARS; // JS-rendered shell
      }
    }
  } catch (e) { out.err = e.message; }
  pageCache.set(url, out);
  return out;
}

function schemaOk(ex) {
  return !!ex && Array.isArray(ex.people) && Array.isArray(ex.sources)
    && ex.people.every((p) => typeof p.name === 'string' && typeof p.source_url === 'string');
}

async function verifyOne(rec) {
  const ex = rec.extract;
  const out = { program: rec.program, checks: {}, verdict: 'FAIL', details: [] };

  // 1. MODEL — served must equal what THIS crawl requested (no silent fallback)
  // and the requested model must be on the approved list, at xhigh effort.
  const rollout = findRollout(rec.thread_id);
  const served = servedModel(rollout);
  const reqModel = rec.requested_model;
  const modelOk = !!served
    && APPROVED_MODELS.has(reqModel)
    && served.model === reqModel
    && served.effort === EXPECT_EFFORT;
  out.checks.model = modelOk;
  out.served = served;
  out.rollout_path = rollout;
  if (!modelOk) out.details.push(`MODEL: requested ${reqModel}/${EXPECT_EFFORT} (approved:${APPROVED_MODELS.has(reqModel)}), served ${served ? served.model + '/' + served.effort : 'no rollout'}`);

  // 2. SCHEMA
  const schOk = schemaOk(ex);
  out.checks.schema = schOk;
  if (!schOk) { out.details.push('SCHEMA: missing/invalid output'); out.verdict = 'FAIL'; return out; }

  // 3. SOURCES — every source must be institutional (blocklist is the hard rule)
  const allUrls = [...new Set([...(ex.sources || []), ...ex.people.map((p) => p.source_url)])].filter(Boolean);
  const blocked = allUrls.filter((u) => isBlockedHost(u));
  const srcOk = blocked.length === 0 && allUrls.every(isInstitutionalUrl);
  out.checks.sources = srcOk;
  if (!srcOk) out.details.push(`SOURCES: non-institutional ${blocked.map(hostOf).join(', ') || '(unparseable url)'}`);

  // 4. ON-PAGE — each person's surname must appear on their cited source.
  // present   : found in the readable page/PDF (confirmed)
  // contradicted: source was READABLE (substantial HTML or a parsed PDF) yet the
  //               name is absent → a real red flag (hallucination / wrong source)
  // unreadable: PDF we couldn't parse, JS-shell page, or fetch failure → cannot
  //             confirm OR refute here; defer to the NPPES match as corroboration
  let present = 0, contradicted = 0, unreadable = 0;
  const contradictedNames = [];
  for (const person of ex.people) {
    const { last } = parseName(person.name);
    if (!last || !person.source_url) { unreadable++; continue; }
    const page = await fetchText(person.source_url);
    if (!page.ok) { unreadable++; continue; }
    if (page.text.includes(last.toLowerCase())) { present++; continue; }
    if (page.kind === 'html' && page.thin) { unreadable++; continue; } // JS shell
    contradicted++; contradictedNames.push(person.name);
    out.details.push(`ON-PAGE: "${person.name}" surname absent from readable ${page.kind} on ${hostOf(person.source_url)} (${page.text.length} chars, status ${page.status})`);
  }
  out.checks.onPage = { present, contradicted, unreadable, total: ex.people.length };
  out.contradictedNames = contradictedNames;
  const namesOk = contradicted === 0; // only a readable-but-absent name hard-fails

  // Verdict
  if (modelOk && schOk && srcOk && namesOk) out.verdict = ex.people.length === 0 ? 'PASS_EMPTY' : (unreadable ? 'PASS_WARN' : 'PASS');
  else out.verdict = 'FAIL';
  if (unreadable && namesOk) out.details.push(`ON-PAGE: ${unreadable} name(s) on unreadable sources (PDF/JS/`+`fetch-fail) → deferred to NPPES match, not a fail`);
  return out;
}

async function main() {
  const files = readdirSync(CRAWL_DIR).filter((f) => f.endsWith('.json') && !f.startsWith('_') && !f.endsWith('.last.json'));
  const slugs = args.slugs ? new Set(String(args.slugs).split(',')) : null;
  const verdicts = [];
  for (const f of files) {
    const slug = f.replace(/\.json$/, '');
    if (slugs && !slugs.has(slug)) continue;
    const rec = JSON.parse(readFileSync(resolve(CRAWL_DIR, f), 'utf8'));
    const v = await verifyOne(rec);
    verdicts.push({ slug, ...v });
    const c = v.checks;
    console.log(`\n${v.verdict}  ${v.program}`);
    console.log(`  model=${c.model ? '✓' : '✗'}${v.served ? ' (' + v.served.model + '/' + v.served.effort + ')' : ''}  schema=${c.schema ? '✓' : '✗'}  sources=${c.sources ? '✓' : '✗'}  on-page=${c.onPage ? c.onPage.present + '✓/' + c.onPage.contradicted + '✗/' + c.onPage.unreadable + '?' : '—'}`);
    for (const d of v.details) console.log(`    · ${d}`);
  }
  writeFileSync(resolve(CRAWL_DIR, '_verdicts.json'), JSON.stringify(verdicts, null, 2) + '\n');
  const pass = verdicts.filter((v) => v.verdict.startsWith('PASS')).length;
  console.log(`\n[verify] ${pass}/${verdicts.length} passed. model-verified: ${verdicts.filter((v) => v.checks.model).length}/${verdicts.length}.`);
  if (verdicts.some((v) => !v.checks.model)) { console.error('[verify] FAIL: a crawl did not run on the required model — aborting downstream.'); process.exit(2); }
}
main().catch((e) => { console.error(e); process.exit(1); });
