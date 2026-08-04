#!/usr/bin/env node
/**
 * apply-src-surgeons.mjs — admit SRC-accredited surgeons into the runtime files.
 *
 * WHY THEY ARE WORTH ADMITTING: SRC accredits FACILITIES ("Center of Excellence") and also
 * INDIVIDUALS ("Surgeon of Excellence" / "Master Surgeon"). We already list the facilities, so
 * listing the facility while omitting the accredited surgeon inside it is the exact gap a patient
 * falls into. The 2026-08-01 audit found 194 of 207 SRC surgeons undisplayed — the biggest single
 * recall gap in the directory.
 *
 * WHAT THIS SCRIPT DOES *NOT* DO — and this is the point:
 * Being SRC-accredited does NOT make a provider displayable. Display still requires what it has
 * always required: a working bio link plus a MIGS fellowship, a bio-confirmed endometriosis flag,
 * or a human ruling. So every record created here lands in a POOL, never in final.json:
 *   bio URL found     → providers.urls.json      (working link, nothing confirmed from it yet)
 *   no bio URL found  → providers.no-url.json    (never displayed)
 * Both carry `SRC_MIGS_surgeon: true` so the cohort stays queryable, and `src_accreditation`
 * recording how SRC lists them. Promotion happens later and only through the normal gate:
 * fetch-bios.mjs → sanitize-fellowships.mjs → apply-bio-extract.mjs → build-final.mjs.
 *
 * WHY THE MIGS/ENDO HINTS FROM RESEARCH ARE NOT APPLIED AS FLAGS: the research pass reports what
 * a bio page appeared to say, but this project's endo/fellowship flags mean something stricter —
 * a quote whose significant words were checked against page text cached on disk. Setting a flag
 * from a research summary would bypass the one mechanism that makes the badge trustworthy. The
 * hints are stored as `src_bio_hint` so pre-extract.mjs can prioritise them, and nothing more.
 *
 * INPUT  providers/pipeline/data/src-bio-urls.json — the consolidated research result, committed
 *        because it is human/agent judgement that cannot be deterministically regenerated:
 *        [{ npi, name, bio_url|null, source_type, identity_evidence, mentions_migs, migs_quote,
 *           mentions_endometriosis, endo_quote, src:{affiliation, contexts, city, state} }]
 *
 * USAGE  node providers/pipeline/apply-src-surgeons.mjs [--dry-run]
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchNppesByNpi, normalizeNppes, SPECIALTY } from './fetch-providers.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const IN = resolve(ROOT, 'providers/pipeline/data/src-bio-urls.json');
const DRY = process.argv.includes('--dry-run');
const TODAY = new Date().toISOString().slice(0, 10);
const FILES = ['final', 'to-review', 'urls', 'error-urls', 'no-url', 'currently-fellows'];
const pathOf = (f) => resolve(ROOT, `providers/runtime/providers.${f}.json`);
const isNpi = (n) => /^\d{10}$/.test(String(n || ''));
/** A URL ending at a group listing rather than one doctor's own profile. */
const ROSTER_URL = /\/(doctors|providers|our-team|physicians|meet-our-doctors|find-a-provider|staff|team)\/?$/i;

/**
 * Bio URLs that more than one surgeon resolved to. That is the strongest available signal that a
 * page is a group roster rather than one doctor's profile — stronger than the path heuristic,
 * because it is evidence from the data instead of a guess about URL shape. (A real case: one
 * Flushing Hospital roster page serves three of their accredited surgeons.)
 */
function sharedUrls(rows) {
  const count = {};
  for (const r of rows) if (r.bio_url) count[r.bio_url] = (count[r.bio_url] || 0) + 1;
  return new Set(Object.keys(count).filter((u) => count[u] > 1));
}

/** A runtime record in the pipeline's own shape, with SRC provenance attached. */
function buildRecord(nppesRec, row, shared = new Set()) {
  const norm = normalizeNppes(nppesRec);
  const spec = SPECIALTY[norm.taxonomyCode] || { code: 'obgyn', label: 'OB/GYN' };
  const rec = {
    ...norm,
    specialty: spec.code,
    specialtyLabel: spec.label,
    fellowships: [],
    website: '',
    performs_endometriosis_excision: false,
    endometriosis_center_of_excellence: false,
    endometriosis_focus: false,
    verified: false,
    status: 'new',
    missCount: 0,
    firstSeen: TODAY,
    lastSeen: TODAY,
    practice_location_source: 'nppes',
    location_conflict: null,
    needsReview: false,
    // --- SRC provenance ---
    SRC_MIGS_surgeon: true,
    src_accreditation: {
      body: 'Surgical Review Corporation',
      category: 'Minimally Invasive Gynecology',
      listed_as: row.src?.contexts || [],
      affiliation: row.src?.affiliation || '',
      src_city: [row.src?.city, row.src?.state].filter(Boolean).join(', '),
      source: 'https://www.surgicalreview.org/find-a-provider/',
      audited_at: '2026-08-01',
    },
  };
  if (row.bio_url) {
    rec.bio_url = row.bio_url;
    rec.bio_url_source = row.source_type || 'institutional';
    rec.bio_identity_evidence = row.identity_evidence || '';
    // A practice ROSTER is a usable link for a patient but a hazard for extraction: the page
    // covers several doctors, so an endometriosis sentence on it may belong to a partner. Flagged
    // here so the Sonnet extract pass can hold it to a stricter name-proximity check.
    if (ROSTER_URL.test(row.bio_url) || shared.has(row.bio_url)) rec.bio_url_roster = true;
    // HINTS ONLY — never flags. See the header note.
    if (row.mentions_migs || row.mentions_endometriosis) {
      rec.src_bio_hint = {
        migs: !!row.mentions_migs, migs_quote: row.migs_quote || '',
        endometriosis: !!row.mentions_endometriosis, endo_quote: row.endo_quote || '',
        note: 'Reported by the 2026-08-01 bio-URL research pass. NOT verified against cached page text — must go through fetch-bios + apply-bio-extract before any flag is set.',
      };
    }
  } else {
    rec.bio_url_not_found = true;
    rec.bio_search_note = row.notes || 'no first-party or Doximity bio page found (2026-08-01 SRC sweep)';
  }
  return rec;
}

/** The SRC provenance block, attached to new and existing records alike. */
const provenance = (src) => ({
  body: 'Surgical Review Corporation',
  category: 'Minimally Invasive Gynecology',
  listed_as: src?.contexts || [],
  affiliation: src?.affiliation || '',
  src_city: src?.src_city || [src?.city, src?.state].filter(Boolean).join(', '),
  source: 'https://www.surgicalreview.org/find-a-provider/',
  audited_at: '2026-08-01',
});

async function main() {
  if (!existsSync(IN)) { console.error(`[src-apply] missing ${IN} — consolidate the bio research first`); process.exit(1); }
  const rows = JSON.parse(readFileSync(IN, 'utf8')).providers;

  const docs = Object.fromEntries(FILES.map((f) => [f, JSON.parse(readFileSync(pathOf(f), 'utf8'))]));
  const held = new Map();          // npi → { file, rec }
  for (const f of FILES) for (const p of docs[f].providers) held.set(String(p.npi), { file: f, rec: p });

  const added = { urls: [], nourl: [] };
  const linked = [], stamped = [], failed = [];
  const touched = new Set();
  const shared = sharedUrls(rows);
  if (shared.size) console.log(`   ${shared.size} bio URL(s) shared by more than one surgeon — flagged bio_url_roster`);

  for (const row of rows) {
    const npi = String(row.npi || '');
    if (!isNpi(npi)) { failed.push(`${row.name}: no valid NPI`); continue; }

    // ALREADY IN THE DIRECTORY — update in place, never duplicate (the six-file rule) and never
    // overwrite. A human ruling or a confirmed flag on an existing record outranks this sweep, so
    // the only writes are ADDITIVE: the SRC provenance, and a bio_url where the record had none.
    const hit = held.get(npi);
    if (hit) {
      hit.rec.SRC_MIGS_surgeon = true;
      hit.rec.src_accreditation = provenance(row.src);
      if (row.bio_url && !hit.rec.bio_url) {
        hit.rec.bio_url = row.bio_url;
        hit.rec.bio_url_source = row.source_type || 'institutional';
        hit.rec.bio_identity_evidence = row.identity_evidence || '';
        delete hit.rec.bio_url_not_found;
        // split-provider-files.mjs routes an unclassified URL to urls.json, so the record moves
        // out of no-url on the next partition run rather than being moved by hand here.
        linked.push(`${hit.rec.name} (${hit.file}) → bio_url found`);
      } else {
        stamped.push(`${hit.rec.name} (${hit.file})`);
      }
      touched.add(hit.file);
      continue;
    }

    let nppesRec = null;
    try { nppesRec = await fetchNppesByNpi(npi); } catch (e) { failed.push(`${row.name} (${npi}): ${e.message}`); continue; }
    if (!nppesRec) { failed.push(`${row.name} (${npi}): NPPES returned no record`); continue; }

    const rec = buildRecord(nppesRec, row, shared);
    held.set(npi, { file: row.bio_url ? 'urls' : 'no-url', rec });
    (row.bio_url ? added.urls : added.nourl).push(rec);
  }

  // Every OTHER surgeon the SRC audit matched to a record we already hold gets the same
  // provenance stamp, so "SRC-accredited" is a queryable property of the whole cohort rather
  // than only of the ones this sweep happened to research. Strictly additive.
  const auditPath = resolve(ROOT, 'providers/pipeline/data/src-surgeon-audit.json');
  if (existsSync(auditPath)) {
    const audit = JSON.parse(readFileSync(auditPath, 'utf8'));
    for (const a of [...audit.displayed, ...audit.held]) {
      const hit = held.get(String(a.npi || ''));
      if (!hit || hit.rec.SRC_MIGS_surgeon) continue;
      hit.rec.SRC_MIGS_surgeon = true;
      hit.rec.src_accreditation = provenance({ contexts: a.contexts, city: a.city });
      stamped.push(`${hit.rec.name} (${hit.file})`);
      touched.add(hit.file);
    }
  }

  console.log(`[src-apply] ${rows.length} researched · +${added.urls.length} new → urls.json · +${added.nourl.length} new → no-url.json`);
  if (linked.length) { console.log(`   ${linked.length} existing record(s) gained a bio_url:`); linked.forEach((l) => console.log(`     + ${l}`)); }
  if (stamped.length) console.log(`   ${stamped.length} existing record(s) stamped SRC_MIGS_surgeon (additive only)`);
  if (failed.length) { console.log(`   ${failed.length} could not be built:`); failed.slice(0, 20).forEach((f) => console.log(`     ! ${f}`)); }

  if (DRY) { console.log('[src-apply] DRY RUN — nothing written.'); return; }
  if (added.urls.length) { docs.urls.providers.push(...added.urls); touched.add('urls'); }
  if (added.nourl.length) { docs['no-url'].providers.push(...added.nourl); touched.add('no-url'); }
  for (const f of touched) {
    docs[f].generatedAt = TODAY;
    writeFileSync(pathOf(f), JSON.stringify(docs[f], null, 2) + '\n');
  }
  console.log(`[src-apply] wrote ${[...touched].join(', ')}. Next: split-provider-files.mjs → sanitize-fellowships.mjs → build-final.mjs → tests/data-integrity.mjs`);
}
main();
