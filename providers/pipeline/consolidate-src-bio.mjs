#!/usr/bin/env node
/**
 * consolidate-src-bio.mjs — fold the per-batch bio-URL research into one committed data file.
 *
 * WHY THIS FILE IS COMMITTED: the research batches are produced by web-research agents writing
 * into a session scratchpad, which is neither durable nor reproducible. The judgement in them —
 * "this page is the right Ghadir Salame" — cannot be regenerated deterministically, so it is
 * treated the same way as the human review workbooks: captured once, committed, and merged by an
 * idempotent script. data/src-bio-urls.json is that capture.
 *
 * THE NPI GATE. `resolve-src-surgeons.mjs` classifies every NPI as confirmed / provisional /
 * none. Only CONFIRMED rows are written to `providers`; everything else goes to `needsRuling`
 * and is NOT merged. A provisional NPI is one where NPPES offered several plausible people or a
 * single one that failed the scoring threshold, and guessing there attaches a real doctor's
 * registry identity to someone else. `apply-src-surgeons.mjs` reads `providers` only.
 *
 * To promote a needsRuling row after checking it by hand: move it into `providers` and set
 * `npi_ruled_by: 'human'` with the evidence you used.
 *
 * USAGE  node providers/pipeline/consolidate-src-bio.mjs --dir=<folder of src-bio-out-*.json>
 */
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const NPI_DOC = resolve(ROOT, 'providers/pipeline/data/src-surgeon-npi.json');
const OUT = resolve(ROOT, 'providers/pipeline/data/src-bio-urls.json');
const DIR = (process.argv.find((a) => a.startsWith('--dir=')) || '').split('=')[1];

const norm = (s) => String(s || '').toUpperCase().replace(/[^A-Z]/g, '');

function main() {
  if (!DIR || !existsSync(DIR)) { console.error('[src-bio] pass --dir=<folder containing src-bio-out-*.json>'); process.exit(1); }
  const npiDoc = JSON.parse(readFileSync(NPI_DOC, 'utf8'));

  // Status + SRC context, keyed BOTH by NPI and by normalised name — a research row may carry
  // either, and rows with no NPI at all can only be matched by name.
  const meta = new Map();
  const put = (npi, name, m) => {
    if (npi) meta.set(`npi:${npi}`, m);
    if (name) meta.set(`name:${norm(name)}`, m);
  };
  for (const r of npiDoc.resolved) put(r.npi, r.src.name, { status: 'confirmed', npi: r.npi, src: r.src });
  for (const r of npiDoc.ambiguous) put(r.candidates[0]?.npi, r.src.name, { status: 'provisional', npi: '', src: r.src, candidates: r.candidates });
  for (const r of npiDoc.unresolved) put('', r.src.name, { status: 'none', npi: '', src: r.src });
  for (const r of npiDoc.heldNoBio) put(r.npi, r.name, { status: 'confirmed', npi: r.npi, src: { name: r.name, affiliation: r.affiliation, contexts: r.contexts, city: r.city }, already_in_directory: r.file });

  const files = readdirSync(DIR).filter((f) => /^src-bio-out-\d+\.json$/.test(f)).sort();
  const seen = new Set();
  const providers = [], needsRuling = [], notFound = [];
  let rows = 0;

  for (const f of files) {
    let batch;
    try { batch = JSON.parse(readFileSync(resolve(DIR, f), 'utf8')); }
    catch (e) { console.warn(`   ! ${f} is not valid JSON (${e.message}) — skipped`); continue; }
    for (const r of batch) {
      rows++;
      const m = meta.get(`npi:${r.npi}`) || meta.get(`name:${norm(r.name)}`);
      if (!m) { console.warn(`   ! no resolver record for "${r.name}" — skipped`); continue; }
      const key = m.npi || `name:${norm(r.name)}`;
      if (seen.has(key)) continue;           // a surgeon listed by SRC twice
      seen.add(key);

      const row = {
        npi: m.npi, name: r.name,
        bio_url: r.found ? (r.bio_url || null) : null,
        source_type: r.found ? (r.source_type || null) : null,
        identity_evidence: r.identity_evidence || '',
        mentions_migs: !!r.mentions_migs, migs_quote: r.migs_quote || '',
        mentions_endometriosis: !!r.mentions_endometriosis, endo_quote: r.endo_quote || '',
        notes: r.notes || '',
        src: m.src,
      };
      if (m.already_in_directory) row.already_in_directory = m.already_in_directory;

      if (m.status !== 'confirmed') {
        needsRuling.push({ ...row, npi_status: m.status, npi_candidates: m.candidates || [],
          researcher_npi_note: r.npi_note || '', full_name_from_page: r.full_name_from_page || '' });
        continue;
      }
      providers.push(row);
      if (!row.bio_url) notFound.push(row.name);
    }
  }

  const withUrl = providers.filter((p) => p.bio_url);
  const doximity = withUrl.filter((p) => p.source_type === 'doximity');
  writeFileSync(OUT, JSON.stringify({
    generatedAt: new Date().toISOString().slice(0, 10),
    source: 'https://www.surgicalreview.org/find-a-provider/ (US + Minimally Invasive Gynecology)',
    method: 'NPIs resolved deterministically from NPPES (resolve-src-surgeons.mjs); bio URLs found by web research and identity-checked against name + employer/city.',
    caution: 'mentions_migs / mentions_endometriosis are RESEARCH HINTS ONLY. They must not set fellowship or endo flags — those require a quote checked against page text cached by fetch-bios.mjs.',
    counts: { researched: rows, mergeable: providers.length, withBioUrl: withUrl.length, doximity: doximity.length, noBioUrl: notFound.length, needsRuling: needsRuling.length },
    providers, needsRuling,
  }, null, 2) + '\n');

  console.log(`[src-bio] ${files.length} batch files · ${rows} rows`);
  console.log(`   mergeable (confirmed NPI) : ${providers.length}   — ${withUrl.length} with a bio URL (${doximity.length} Doximity), ${notFound.length} without`);
  console.log(`   needs a human ruling      : ${needsRuling.length}  (provisional or unresolved NPI — NOT merged)`);
  console.log(`[src-bio] wrote ${OUT.replace(ROOT + '/', '')}`);
}
main();
