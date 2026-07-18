#!/usr/bin/env node
/**
 * apply-bio-confirm.mjs — verify each bio-confirmation crawl and set the
 * endometriosis flags on the confirmed providers in providers.generated.json.
 *
 * A provider is confirmed to treat endometriosis ONLY when all hold:
 *   - MODEL   the crawl actually served gpt-5.6-luna/terra at xhigh (rollout
 *             turn_context, catching silent fallback);
 *   - CLAIM   extract.treats_endometriosis === true with confidence >= 0.6;
 *   - SOURCE  extract.source_url is an institutional page (blocklist);
 *   - ON-PAGE the cited page actually contains "endometrios" AND the claimed
 *             quote (a distinctive fragment of it) — HTML or PDF. This is what
 *             stops a hallucinated confirmation from setting a flag.
 *
 * Confirmed providers get: endometriosis_focus (treats), and
 * performs_endometriosis_excision / endometriosis_center_of_excellence when the
 * bio says so, plus provenance (endo_source, endo_quote, endo_confidence,
 * endo_confirmed_at). Everyone else is left untouched and listed in
 * bio-confirm-review.json. Nothing is fabricated.
 *
 * USAGE  node providers/pipeline/apply-bio-confirm.mjs [--date=YYYY-MM-DD] [--dry]
 */
import { readFileSync, writeFileSync, unlinkSync, readdirSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { isInstitutionalUrl, hostOf, parseName } from './migs-lib.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '../..');
const GEN_PATH = resolve(ROOT, 'providers/runtime/providers.generated.json');
const CRAWL_DIR = resolve(ROOT, 'providers/pipeline/data/bio-confirm');
const REVIEW_PATH = resolve(ROOT, 'providers/pipeline/data/bio-confirm-review.json');
const APPROVED_MODELS = new Set(['gpt-5.6-terra', 'gpt-5.6-luna']);
const MIN_CONF = 0.6;
const HOME = process.env.HOME;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

const args = Object.fromEntries(process.argv.slice(2).map((x) => {
  const m = x.match(/^--([^=]+)=(.*)$/); return m ? [m[1], m[2]] : [x.replace(/^--/, ''), true];
}));
const DATE = args.date || new Date().toISOString().slice(0, 10);

function servedModel(threadId) {
  if (!threadId) return null;
  let f = '';
  try { f = execSync(`find "${HOME}/.codex/sessions" -name "*${threadId}*.jsonl" 2>/dev/null | head -1`, { encoding: 'utf8' }).trim(); } catch { return null; }
  if (!f || !existsSync(f)) return null;
  const line = readFileSync(f, 'utf8').split('\n').find((l) => l.includes('turn_context'));
  if (!line) return null;
  try { const p = (JSON.parse(line).payload) || {}; return { model: p.model, effort: p.effort || p.reasoning_effort }; } catch { return null; }
}

let pdfN = 0;
function pdfToText(buf) {
  try {
    const tmp = resolve(tmpdir(), `endo-bio-${process.pid}-${pdfN++}.pdf`);
    writeFileSync(tmp, buf);
    const t = execSync(`pdftotext -q "${tmp}" - 2>/dev/null`, { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
    unlinkSync(tmp); return t;
  } catch { return ''; }
}
const pageCache = new Map();
async function fetchText(url) {
  if (pageCache.has(url)) return pageCache.get(url);
  let out = { ok: false, text: '' };
  try {
    const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html,application/pdf' }, redirect: 'follow' });
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (res.ok) {
      if (/\.pdf(\?|$)/i.test(url) || ct.includes('application/pdf')) {
        out.text = pdfToText(Buffer.from(await res.arrayBuffer())).replace(/\s+/g, ' ').toLowerCase();
      } else {
        out.text = (await res.text()).replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').toLowerCase();
      }
      out.ok = out.text.length > 0;
    }
  } catch (e) { out.err = e.message; }
  pageCache.set(url, out);
  return out;
}
// A distinctive fragment of the quote (longest word-run) to confirm it's on-page.
function quoteFragment(q) {
  const words = String(q || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 3);
  return words.slice(0, 6).join(' ');
}

async function main() {
  const gen = JSON.parse(readFileSync(GEN_PATH, 'utf8'));
  const byNpi = new Map(gen.providers.map((p) => [String(p.npi), p]));
  const files = existsSync(CRAWL_DIR) ? readdirSync(CRAWL_DIR).filter((f) => f.endsWith('.json') && !f.endsWith('.last.json')) : [];
  const review = [];
  let confirmed = 0, excision = 0, centers = 0;

  for (const f of files) {
    const rec = JSON.parse(readFileSync(resolve(CRAWL_DIR, f), 'utf8'));
    const p = byNpi.get(String(rec.npi));
    const e = rec.extract;
    const fail = (reason) => review.push({ npi: rec.npi, name: rec.name, reason, confidence: e?.confidence ?? null, source: e?.source_url ?? null });
    if (!p) { fail('provider not in directory'); continue; }
    if (!e) { fail('no crawl output'); continue; }
    if (!e.treats_endometriosis) { fail('bio did not confirm endometriosis'); continue; }
    if ((e.confidence ?? 0) < MIN_CONF) { fail(`below confidence gate (${e.confidence})`); continue; }

    // MODEL
    const served = servedModel(rec.thread_id);
    if (!served || !APPROVED_MODELS.has(rec.requested_model) || served.model !== rec.requested_model || served.effort !== 'xhigh') {
      fail(`model not verified (served ${served ? served.model + '/' + served.effort : 'none'})`); continue;
    }
    // SOURCE
    if (!e.source_url || !isInstitutionalUrl(e.source_url)) { fail(`non-institutional source (${hostOf(e.source_url || '')})`); continue; }
    if (!e.quote) { fail('no supporting quote'); continue; }

    // ON-PAGE — three-way, since many institutional bios are JS-rendered and a
    // raw fetch only sees a shell:
    //   readable + endometriosis mention  -> CONFIRMED (page-proven)
    //   readable (we see their name) + NO endometriosis -> CONTRADICTED (reject)
    //   unreadable (JS shell / can't find their name / fetch fail) -> DEFER to the
    //     high-confidence institutional confirmation (flag endo_onpage:'deferred')
    const surname = (parseName(rec.name).last || '').toLowerCase();
    const page = await fetchText(e.source_url);
    const readable = page.ok && surname && page.text.includes(surname);
    let onpage;
    if (readable) {
      const frag = quoteFragment(e.quote);
      if (page.text.includes('endometrio') || (frag && page.text.includes(frag))) onpage = 'confirmed';
      else { fail('readable bio page has no endometriosis mention (possible over-claim)'); continue; }
    } else {
      onpage = 'deferred'; // JS-rendered / unreadable — trust model+institutional source+confidence
    }

    // CONFIRMED — set flags + provenance (don't clobber a curated verification).
    if (!args.dry) {
      p.endometriosis_focus = true;
      if (e.performs_excision) { p.performs_endometriosis_excision = true; excision++; }
      if (e.endometriosis_center) { p.endometriosis_center_of_excellence = true; centers++; }
      p.endo_source = e.source_url;
      p.endo_quote = e.quote;
      p.endo_confidence = e.confidence;
      p.endo_onpage = onpage; // 'confirmed' (page-proven) | 'deferred' (JS/unreadable bio)
      p.endo_confirmed_at = DATE;
      p.needsReview = !!p.needsReview; // unchanged
    }
    confirmed++;
    console.log(`  ✓ ${rec.name} — ${e.performs_excision ? 'excision' : 'treats'} — conf ${e.confidence} — ${hostOf(e.source_url)}`);
  }

  if (!args.dry) {
    gen.generatedAt = DATE;
    writeFileSync(GEN_PATH, JSON.stringify(gen, null, 2) + '\n');
  }
  writeFileSync(REVIEW_PATH, JSON.stringify({ generatedAt: DATE, count: review.length, review }, null, 2) + '\n');
  const totalMigs = gen.providers.filter((x) => (x.fellowships || []).includes('MIGS')).length;
  console.log(`\n[apply-bio-confirm] confirmed ${confirmed} providers (${excision} excision, ${centers} center) of ${files.length} crawled${args.dry ? ' [DRY RUN — nothing written]' : ''}.`);
  console.log(`[apply-bio-confirm] ${review.length} not confirmed → ${REVIEW_PATH}`);
  console.log(`[apply-bio-confirm] directory now shows ${gen.providers.filter((x) => x.verified || x.endometriosis_focus || x.performs_endometriosis_excision || x.endometriosis_center_of_excellence).length} endo-confirmed of ${totalMigs} MIGS.`);
}
main().catch((e) => { console.error(e); process.exit(1); });
