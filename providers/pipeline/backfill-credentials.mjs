#!/usr/bin/env node
/**
 * backfill-credentials.mjs — fill a blank `credential` from the provider's OWN bio page,
 * and queue for review anyone whose MD/DO cannot be substantiated (owner directive
 * 2026-07-27).
 *
 * THE BUG. 13 displayed providers had `credential: ""`, so their card rendered
 * "CYNTHIA ARVIZO" with no ", MD" — on a directory whose entire premise is MD/DO-only.
 * The cause is upstream: NPPES `basic.credential` is an OPTIONAL field and is simply
 * empty for these records, so there was never anything to normalize. (Several of them
 * are curated/MIGS-seed records that never passed through the `isMdOrDo` NPPES gate.)
 *
 * THE RULE — same evidence standard as the endo flags: the credential must appear in
 * the provider's own cached bio text, adjacent to their surname, or in the page URL
 * slug the institution itself publishes (e.g. `/cynthia-arvizo-md`). We do NOT infer a
 * degree from "Dr.", which does not distinguish MD from DO, and we do NOT take the
 * external audit's word for it unless our own cached copy corroborates.
 *
 * Anyone who fails corroboration is stamped review_status:'pending' with
 * review_conflict:'credential_unverified' — build-final.mjs then moves them out of the
 * app into to-review.json. Displaying an unlabelled name on an MD/DO directory is
 * exactly the kind of quiet inaccuracy this project keeps paying for.
 *
 * IDEMPOTENT: only touches records whose credential is still blank. Run before
 * build-final.mjs.
 *
 * USAGE  node providers/pipeline/backfill-credentials.mjs [--dry-run]
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeCredential } from './fetch-providers.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const FILES = ['final', 'to-review', 'urls', 'error-urls', 'no-url', 'currently-fellows']
  .map((n) => ({ name: n, path: resolve(ROOT, `providers/runtime/providers.${n}.json`) }));
const DRY = process.argv.includes('--dry-run');
const bioPath = (npi) => resolve(ROOT, `providers/temp/bio/bio-text/${npi}.txt`);

/**
 * HAND-VERIFIED credentials (2026-07-30). These three AZGyn physicians address themselves
 * only as "Dr." on their practice page and left NPPES `credential` blank, so neither the bio
 * text nor the registry could settle MD vs DO. Each was resolved by looking up the medical
 * school they name in their own bio: all three are LCME-accredited, MD-granting institutions
 * that do not award a DO, so the school alone determines the degree. Each is corroborated by
 * a second institutional listing.
 */
const VERIFIED = {
  1386104800: { degree: 'MD', evidence: 'Medical College of Wisconsin (MD-granting); HonorHealth lists "Erin Ferrigni, MD" — honorhealth.com/physicians/erin-ferrigni' },
  1730576927: { degree: 'MD', evidence: 'Marshall University Joan C. Edwards School of Medicine 2015 (MD-granting); listed "John Davitt, MD" — pmc-arizonagc.provider-match.com' },
  1164876256: { degree: 'MD', evidence: 'Univ. of Arizona COM-Phoenix faculty directory: "MD: University of Miami, Miller School of Medicine, 2016" — phoenixmed.arizona.edu/directory/garg-nisha' },
};

/**
 * Look for a degree tied to THIS person: "<Surname>, MD" / "<Surname> M.D." within a
 * short window, or the institution's own URL slug "<surname>-md". Returns 'MD' | 'DO'
 * | null plus the matched evidence.
 */
function credentialFromBio(provider) {
  const p = bioPath(provider.npi);
  if (!existsSync(p)) return null;
  const text = readFileSync(p, 'utf8');
  const surname = String(provider.name || '').replace(/,.*$/, '').trim().split(/\s+/).pop();
  if (!surname || surname.length < 3) return null;
  const esc = surname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Name followed closely by the degree (allows a middle initial / suffix in between).
  const adjacent = new RegExp(`${esc}[^\\n]{0,40}?,?\\s*(M\\.?\\s?D\\.?|D\\.?\\s?O\\.?)(?![a-z])`, 'i');
  // The institution's own URL slug, e.g. /cynthia-arvizo-md
  const slug = new RegExp(`${esc}[-_](md|do)\\b`, 'i');
  const m = text.match(adjacent) || text.match(slug);
  if (!m) return null;
  const degree = /d\W*o/i.test(m[1] || m[0].slice(-2)) ? 'DO' : 'MD';
  return { degree, evidence: m[0].trim().slice(0, 80) };
}

function main() {
  const found = [], unverified = [];

  for (const { name: file, path } of FILES) {
    if (!existsSync(path)) continue;
    const doc = JSON.parse(readFileSync(path, 'utf8'));
    let touched = 0;

    for (const p of doc.providers || []) {
      if (p.credential) continue;
      if (p.review_status === 'pending') continue; // already queued

      const manual = VERIFIED[p.npi];
      const hit = manual
        ? { degree: manual.degree, evidence: manual.evidence, source: 'verified-lookup' }
        : credentialFromBio(p);
      if (hit) {
        p.credential = normalizeCredential(hit.degree);
        p.credential_source = hit.source || 'bio-text';
        p.credential_evidence = hit.evidence;
        // The displayed name carries the degree suffix (see fetch-providers.mjs).
        const base = String(p.name || '').replace(/,\s*(MD|DO)\b.*$/i, '').trim();
        p.name = `${base}, ${p.credential}`;
        found.push({ file, npi: p.npi, name: p.name, evidence: hit.evidence });
        touched++;
      } else if (file === 'final') {
        // Displayed but unlabelled: hold out of the app until a human confirms.
        p.review_status = 'pending';
        p.review_conflict = 'credential_unverified';
        p.review_evidence = {
          ours: { credential: '', note: 'NPPES credential blank; no MD/DO adjacent to surname in cached bio text' },
          audit: { credential: 'MD (claimed by the 2026-07-24 audit, not reproducible from our cached bio)' },
        };
        unverified.push({ file, npi: p.npi, name: p.name, bio_url: p.bio_url });
        touched++;
      }
    }
    if (!DRY && touched) writeFileSync(path, JSON.stringify(doc, null, 2) + '\n');
  }

  console.log(`[backfill-credentials] corroborated from bio text: ${found.length}`);
  for (const f of found) console.log(`   ✓ ${f.npi} ${f.name.padEnd(26)} "${f.evidence}"`);
  console.log(`[backfill-credentials] displayed but UNVERIFIABLE → queued for review: ${unverified.length}`);
  for (const u of unverified) console.log(`   ? ${u.npi} ${String(u.name).padEnd(26)} ${u.bio_url}`);
  if (DRY) console.log('[backfill-credentials] DRY RUN — no files written.');
  else if (unverified.length) console.log('[backfill-credentials] run build-final.mjs to move the queued records into to-review.json.');
}
main();
