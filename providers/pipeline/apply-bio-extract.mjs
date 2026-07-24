#!/usr/bin/env node
/**
 * apply-bio-extract.mjs — Stage 3 merge of the lean bio pipeline.
 *
 * Reads the extraction JSON (bio-extract.json, produced by a Sonnet agent that
 * read the Playwright-saved bio text) and sets the endometriosis flags on the
 * confirmed providers in providers.urls.json.
 *
 * Verification here is DETERMINISTIC and free — no model rollout to check, no
 * page to re-fetch, because Stage 2 already saved the exact rendered page text:
 *   - CLAIM    treats_endometriosis === true, confidence >= 0.6
 *   - SOURCE   the discovered URL is institutional (bio-urls.json + blocklist)
 *   - ON-TEXT  the claimed quote (a distinctive fragment) actually appears in the
 *              saved bio-text/<npi>.txt, and that text mentions "endometrios".
 * A hallucinated quote fails ON-TEXT against the saved file.
 *
 * USAGE  node providers/pipeline/apply-bio-extract.mjs [--date=YYYY-MM-DD] [--dry]
 */
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isInstitutionalUrl, hostOf } from './migs-lib.mjs';
import { detectFellowships } from './fellowship-lib.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '../..');
const GEN_PATH = resolve(ROOT, 'providers/runtime/providers.urls.json');
const EXTRACT_PATH = resolve(ROOT, 'providers/temp/bio/bio-extract.json');
const URLS_PATH = GEN_PATH; // bio_url lives on the provider record now
const TEXT_DIR = resolve(ROOT, 'providers/temp/bio/bio-text');
const REVIEW_PATH = resolve(ROOT, 'providers/temp/bio/bio-extract-review.json');
const MIN_CONF = 0.6;

const args = Object.fromEntries(process.argv.slice(2).map((x) => {
  const m = x.match(/^--([^=]+)=(.*)$/); return m ? [m[1], m[2]] : [x.replace(/^--/, ''), true];
}));
const DATE = args.date || new Date().toISOString().slice(0, 10);

// Does the quote genuinely come from the saved page? Check WORD OVERLAP, not a
// contiguous substring — the cleaned innerText collapses/concatenates list items
// ("focusendometriosisfibroids") and drops joining words, so an exact-substring
// match is brittle. A hallucinated quote shares few words; a real one shares most.
function quoteOnText(quote, text) {
  const words = String(quote || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 3);
  if (words.length === 0) return false;
  const hit = words.filter((w) => text.includes(w)).length;
  return hit / words.length >= 0.6;
}

function main() {
  const gen = JSON.parse(readFileSync(GEN_PATH, 'utf8'));
  const byNpi = new Map(gen.providers.map((p) => [String(p.npi), p]));
  // bio_url now lives on the provider record itself (providers.urls.json).
  const urls = new Map((existsSync(URLS_PATH) ? (JSON.parse(readFileSync(URLS_PATH, 'utf8')).providers || []) : [])
    .filter((p) => p.bio_url).map((p) => [String(p.npi), { npi: String(p.npi), name: p.name, bio_url: p.bio_url }]));
  const extracts = existsSync(EXTRACT_PATH) ? JSON.parse(readFileSync(EXTRACT_PATH, 'utf8')) : [];
  const review = [];
  let confirmed = 0, excision = 0, centers = 0;

  for (const e of extracts) {
    const npi = String(e.npi);
    const p = byNpi.get(npi);
    const u = urls.get(npi);
    const fail = (reason) => review.push({ npi, name: e.name || (p && p.name), reason, confidence: e.confidence ?? null });
    if (!p) { fail('provider not in directory'); continue; }
    if (!e.treats_endometriosis) { fail('text did not confirm endometriosis'); continue; }
    if ((e.confidence ?? 0) < MIN_CONF) { fail(`below confidence gate (${e.confidence})`); continue; }
    const src = u && u.bio_url;
    if (!src || !isInstitutionalUrl(src)) { fail(`no/blocked source (${hostOf(src || '')})`); continue; }
    const textPath = resolve(TEXT_DIR, `${npi}.txt`);
    if (!existsSync(textPath)) { fail('no saved bio text'); continue; }
    const text = readFileSync(textPath, 'utf8').toLowerCase();
    if (!text.includes('endometrios')) { fail('saved text has no endometriosis mention'); continue; }
    if (!e.quote || !quoteOnText(e.quote, text)) { fail('quote words not found in saved text'); continue; }

    if (!args.dry) {
      p.endometriosis_focus = true;
      if (e.performs_excision) { p.performs_endometriosis_excision = true; excision++; }
      if (e.endometriosis_center) { p.endometriosis_center_of_excellence = true; centers++; }
      p.endo_source = src;
      p.endo_quote = e.quote;
      p.endo_confidence = e.confidence;
      p.endo_method = 'playwright+sonnet';
      p.endo_confirmed_at = DATE;
    }
    confirmed++;
    console.log(`  ✓ ${e.name || p.name} — ${e.performs_excision ? 'excision' : 'treats'} — conf ${e.confidence} — ${hostOf(src)}`);
  }

  // ---- fellowship pass (deterministic, over ALL saved bio text) ----
  // Fellowship training (MIGS/REI/FPMRS/…) is a first-class signal, orthogonal to
  // endo confirmation (MIGS-trained ≠ treats-endo — that's why we still bio-confirm).
  // Scans the saved bio text every provider was fetched from and unions detected
  // fellowships into their record, so nationally-swept specialists keep their tags.
  let fellowProviders = 0, newTags = 0;
  if (existsSync(TEXT_DIR)) for (const f of readdirSync(TEXT_DIR)) {
    if (!f.endsWith('.txt')) continue;
    const p = byNpi.get(f.replace(/\.txt$/, ''));
    if (!p) continue;
    const tags = detectFellowships(readFileSync(resolve(TEXT_DIR, f), 'utf8'));
    if (!tags.length) continue;
    const set = new Set(p.fellowships || []);
    const before = set.size;
    for (const t of tags) set.add(t.label);
    if (set.size === before) continue;
    newTags += set.size - before;
    fellowProviders++;
    if (!args.dry) {
      p.fellowships = [...set];
      p.fellowship_source = 'bio/bio-text';
      p.fellowship_evidence = tags.map((t) => `${t.label}: ${t.evidence}`).join('; ');
    }
  }
  console.log(`[apply-bio-extract] fellowships: ${fellowProviders} providers gained tags (+${newTags})${args.dry ? ' [DRY]' : ''}`);

  if (!args.dry) { gen.generatedAt = DATE; writeFileSync(GEN_PATH, JSON.stringify(gen, null, 2) + '\n'); }
  writeFileSync(REVIEW_PATH, JSON.stringify({ generatedAt: DATE, count: review.length, review }, null, 2) + '\n');
  const shown = gen.providers.filter((x) => x.verified || x.endometriosis_focus || x.performs_endometriosis_excision || x.endometriosis_center_of_excellence).length;
  console.log(`\n[apply-bio-extract] confirmed ${confirmed} (${excision} excision, ${centers} center) of ${extracts.length}${args.dry ? ' [DRY]' : ''}.`);
  console.log(`[apply-bio-extract] ${review.length} not confirmed → ${REVIEW_PATH}`);
  console.log(`[apply-bio-extract] directory now shows ${shown} endo-confirmed providers.`);
}
main();
