#!/usr/bin/env node
/**
 * export-verify-lists.mjs — write hand-off CSVs for an INDEPENDENT review (ChatGPT, or a human).
 *
 * WHY: every claim in this directory is patient-facing, and the project's own precedent is that a
 * single automated read is not trustworthy enough to decide who a patient sees — that is exactly
 * what the 2026-07-24 ChatGPT audit and the two-read agreement gate exist for. This script
 * packages the current state so a second reader can disagree with it cheaply and offline.
 *
 * Each row carries OUR CLAIM plus blank VERDICT / NOTES columns for the reviewer to fill. Nothing
 * here is a question about our reasoning; every column is a question about a PAGE — does this URL
 * load, is it this person, does it say this. That is the only kind of question a second read can
 * settle.
 *
 * OUTPUT  verify-<date>/
 *   centers-to-verify.csv    58 accredited facilities + their patient-facing link
 *   providers-to-verify.csv  every SRC-accredited surgeon we hold a record for
 *   providers-unresolved.csv the SRC surgeons with no confirmable NPI (NOT in the directory)
 *   README.md                the brief to paste in alongside the files
 *
 * USAGE  node providers/pipeline/export-verify-lists.mjs [--out=verify-2026-08-01]
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const TODAY = new Date().toISOString().slice(0, 10);
const OUTDIR = resolve(ROOT, (process.argv.find((a) => a.startsWith('--out=')) || `--out=verify-${TODAY}`).split('=')[1]);
const rd = (p) => JSON.parse(readFileSync(resolve(ROOT, p), 'utf8'));

/** RFC-4180 quoting. Newlines inside a quoted field are legal and Excel/Sheets handle them. */
const cell = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csv = (headers, rows) => [headers, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';

const TIER_MEANING = {
  1: 'endometriosis page',
  2: 'minimally invasive gyn surgery page',
  3: "women's health / gynecology page naming endometriosis",
  4: 'NOTHING suitable found — no link is shown to patients',
};

function centers() {
  const doc = rd('providers/runtime/centers.json');
  const rows = doc.centers.map((c) => [
    c.id, c.name, c.city, c.state, c.zip, c.phone,
    c.endo_accreditation ? `SRC ${c.endo_accreditation}` : 'COEMIG (minimally invasive gyn) ONLY',
    c.website_tier === 4 ? '(no link shown to patients)' : c.website,
    c.website_tier, TIER_MEANING[c.website_tier] || '',
    c.website_note || '',
    '', '', '', '', '',
  ]);
  return csv([
    'center_id', 'center_name', 'city', 'state', 'zip', 'phone',
    'our_claim__accreditation', 'link_shown_to_patients', 'tier', 'tier_meaning', 'our_note',
    'VERDICT__link_loads (yes/no)',
    'VERDICT__link_is_this_org (yes/no)',
    'VERDICT__link_covers_endometriosis_or_MIGS (yes/no)',
    'VERDICT__accreditation_label_correct (yes/no)',
    'better_url_or_notes',
  ], rows);
}

function providers() {
  const FILES = ['final', 'urls', 'no-url', 'error-urls', 'to-review', 'currently-fellows'];
  const rows = [];
  for (const f of FILES) {
    for (const p of rd(`providers/runtime/providers.${f}.json`).providers) {
      if (!p.SRC_MIGS_surgeon) continue;
      const src = p.src_accreditation || {};
      const hint = p.src_bio_hint || {};
      rows.push([
        p.npi, p.name, p.city, p.state,
        src.affiliation || '', (src.listed_as || []).join(' | '),
        f === 'final' ? 'YES — shown in the app' : `no — held in ${f}.json`,
        p.bio_url || '(none found)', p.bio_url_source || '',
        p.bio_url_roster ? 'ROSTER PAGE — covers several doctors, check the text is about THIS person' : '',
        (p.fellowships || []).join(' | ') || '(none)',
        hint.migs ? 'hint: page may state a MIGS fellowship' : '',
        hint.migs_quote || '',
        hint.endometriosis ? 'hint: page may state endometriosis care' : '',
        hint.endo_quote || '',
        p.taxonomy_note || '',
        '', '', '', '',
      ]);
    }
  }
  rows.sort((a, b) => String(a[3]).localeCompare(String(b[3])) || String(a[1]).localeCompare(String(b[1])));
  return csv([
    'npi', 'name', 'city', 'state', 'src_listed_employer', 'src_listed_as',
    'currently_displayed', 'bio_url', 'bio_url_source', 'roster_warning',
    'our_claim__fellowships',
    'our_hint__migs', 'migs_quote_we_recorded',
    'our_hint__endometriosis', 'endo_quote_we_recorded',
    'data_caveat',
    'VERDICT__url_is_this_person (yes/no/unsure)',
    'VERDICT__completed_MIGS_fellowship (yes/no/unsure)',
    'VERDICT__treats_endometriosis (yes/no/unsure)',
    'better_url_or_notes',
  ], rows);
}

function unresolved() {
  const doc = rd('providers/pipeline/data/src-bio-urls.json');
  const rows = (doc.needsRuling || []).map((r) => [
    r.name, r.src?.city || '', r.src?.state || '', r.src?.affiliation || '',
    r.npi_status === 'none' ? 'NPPES returned nothing usable' : 'several plausible NPPES people — could not choose',
    (r.npi_checked || []).join(' | '),
    (r.npi_candidates || []).map((c) => `${c.npi} ${c.name} (${c.credential}, ${c.taxonomy}, ${c.city})`).join(' | '),
    r.bio_url || '', r.researcher_npi_note || '', '', '',
  ]);
  return csv([
    'name_as_SRC_prints_it', 'city', 'state', 'src_listed_employer',
    'why_not_added', 'npis_we_checked_and_scored', 'npi_candidates_seen',
    'bio_url_if_any', 'researcher_note',
    'VERDICT__correct_npi (10 digits, or blank)', 'notes',
  ], rows);
}

function readme(counts) {
  return `# Independent verification pack — ${TODAY}

Two lists from the EndoScreen specialist finder, for a second reader to check. Everything here is
patient-facing, so the point is to **disagree where we are wrong**, not to confirm us.

## What's in here

| file | rows | what it is |
|---|---|---|
| \`centers-to-verify.csv\` | ${counts.centers} | Accredited facilities the app lists, and the link a patient clicks |
| \`providers-to-verify.csv\` | ${counts.providers} | Every Surgical Review Corporation-accredited surgeon we hold a record for |
| \`providers-unresolved.csv\` | ${counts.unresolved} | SRC surgeons we could NOT add, because we could not confirm which NPI is theirs |

Each row has our claim, then blank \`VERDICT__…\` columns to fill in. Leave a row alone if you
cannot check it — **"unsure" is a useful answer and a guess is not.**

## Prompt to use

> You are auditing a patient-facing directory of endometriosis specialists. For each row, open the
> URL and answer only from what the page actually says. Do not infer from the doctor's job title,
> their employer's reputation, or your prior knowledge.
>
> Fill in the VERDICT columns and quote the exact sentence you relied on. Rules:
> - **"Minimally invasive gynecologic surgeon" as a job title is NOT a completed fellowship.** Only
>   a stated fellowship, or the ABOG Focused Practice designation in MIGS, counts.
> - **A condition merely being listed is weak.** Say so in the notes rather than upgrading it.
> - **If the page is about a different person with a similar name, say NO loudly** — a wrong-person
>   match is the worst error in this dataset.
> - If a page will not load for you, mark it and move on; do not substitute a directory site like
>   Healthgrades, Vitals or Zocdoc as evidence.
> - Where you disagree with our claim, say what the page says instead.

## Things to look at first

1. **Sinai Chicago (centers file, tier 4) is UNVERIFIED.** Their robots.txt blocks our crawler, so
   nobody has actually read their pages. We show no link. If they do have an endometriosis or
   minimally-invasive-gyn page, that is a real correction.
2. **The 17 Doximity links in the providers file.** Doximity is a profile the doctor maintains, so
   it is decent evidence FOR a credential's absence and weak evidence for its presence. We used it
   only where the institution's own site was unreachable or robots-blocked.
3. **Rows with a \`roster_warning\`.** The page covers several doctors, so any endometriosis
   sentence on it may belong to a partner rather than the named surgeon.
4. **The four centre links marked "does NOT name endometriosis"** in \`our_note\` — these are
   minimally-invasive-gyn pages chosen over broader pages that did mention endometriosis. Worth a
   second opinion on whether that trade was right.

## What we already know is weak

- **NPPES taxonomy and addresses are only as fresh as the doctor's last registration.** Several
  surgeons are coded Gyn-Onc, "Specialist", or even "Student", which usually means a stale record
  rather than the wrong person.
- **SRC accreditation does not mean endometriosis.** COEMIG accredits minimally invasive
  *gynecology*; only a handful of facilities hold an endometriosis-specific SRC accreditation, and
  the centers file distinguishes them.
- **None of the surgeons in \`providers-to-verify.csv\` marked "held" is shown to patients yet.**
  They are waiting on exactly this kind of confirmation.
`;
}

function main() {
  if (!existsSync(OUTDIR)) mkdirSync(OUTDIR, { recursive: true });
  const c = centers(), p = providers(), u = unresolved();
  const counts = {
    centers: c.trim().split('\r\n').length - 1,
    providers: p.trim().split('\r\n').length - 1,
    unresolved: u.trim().split('\r\n').length - 1,
  };
  writeFileSync(resolve(OUTDIR, 'centers-to-verify.csv'), c);
  writeFileSync(resolve(OUTDIR, 'providers-to-verify.csv'), p);
  writeFileSync(resolve(OUTDIR, 'providers-unresolved.csv'), u);
  writeFileSync(resolve(OUTDIR, 'README.md'), readme(counts));
  console.log(`[export-verify] ${OUTDIR.replace(ROOT + '/', '')}/`);
  console.log(`   centers-to-verify.csv     ${counts.centers} rows`);
  console.log(`   providers-to-verify.csv   ${counts.providers} rows`);
  console.log(`   providers-unresolved.csv  ${counts.unresolved} rows`);
  console.log('   README.md                 the brief to paste alongside them');
}
main();
