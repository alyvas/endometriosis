#!/usr/bin/env node
/**
 * apply-src-endo-accreditation.mjs — add SRC's ENDOMETRIOSIS-specific accreditations to the
 * centre registry (owner directive 2026-08-01).
 *
 * THE DISTINCTION THIS FIXES. Every one of the 55 centres already in centers.json holds
 * **COEMIG** — Center of Excellence in *Minimally Invasive Gynecology*. That is not an
 * endometriosis credential, and badging all 55 "Accredited Center of Excellence" on a page
 * titled "Find endometriosis specialists" invited patients to read one. SRC separately
 * accredits, far more rarely:
 *     Center of Excellence in Complex Endometriosis Care
 *     Center of Excellence in Endometriosis Care          (incl. "Multidisciplinary")
 *     Master Surgeon in Complex Endometriosis Care        ← an INDIVIDUAL, not a facility
 *
 * Source: SRC's own Find-a-Provider registry (surgicalreview.org/find-a-provider/), read
 * 2026-08-01. Worldwide it lists 42 endometriosis accreditations; 16 are in the US, and those
 * 16 resolve to 8 FACILITIES and 6 INDIVIDUALS.
 *
 * MASTER SURGEONS ARE NOT CENTRES and are deliberately NOT added here — a person is not a
 * facility, and listing one under "Centers of Excellence" would misrepresent both. They belong
 * in the PROVIDER directory instead; see apply-src-master-surgeons.mjs.
 *
 * USAGE  node providers/pipeline/apply-src-endo-accreditation.mjs [--dry-run]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const CENTERS = resolve(ROOT, 'providers/runtime/centers.json');
const DRY = process.argv.includes('--dry-run');
const READ_AT = '2026-08-01';

/** Facilities SRC accredits for endometriosis care, matched to centers.json by name. */
const ENDO_ACCREDITED = [
  { match: /^Lahey Hospital/i,               designation: 'Center of Excellence in Endometriosis Care' },
  { match: /^Maimonides Medical Center/i,    designation: 'Center of Excellence in Endometriosis Care' },
  { match: /^Secaucus University Hospital/i, designation: 'Center of Excellence in Complex Endometriosis Care' },
  { match: /^Tampa General Hospital/i,       designation: 'Center of Excellence in Complex Endometriosis Care' },
  { match: /^UF Health Shands Hospital/i,    designation: 'Center of Excellence in Complex Endometriosis Care' },
];

/** SRC endometriosis-accredited facilities NOT previously in the registry. */
const NEW_CENTERS = [
  {
    id: 'chi-saint-joseph-east-hospital',
    name: 'CHI Saint Joseph East Hospital',
    accreditation: 'SRC COE Complex Endometriosis Care',
    designation: 'Center of Excellence in Complex Endometriosis Care',
    address: '150 North Eagle Creek Dr.', city: 'Lexington', state: 'KY', zip: '40509',
    phone: '(859) 313-4138',
    website: 'https://www.commonspirit.org/conditions-treatments/endometriosis',
    website_tier: 1,
    provider_npis: [],
  },
  {
    id: 'hmh-pascack-valley-medical-center',
    name: 'HMH Pascack Valley Medical Center',
    accreditation: 'SRC COE Complex Endometriosis Care',
    designation: 'Center of Excellence in Complex Endometriosis Care',
    address: '250 Old Hook Rd.', city: 'Westwood', state: 'NJ', zip: '07675',
    phone: '(201) 781-1057',
    website: 'https://www.hackensackmeridianhealth.org/en/services/obstetrics-and-gynecology/gynecology',
    website_tier: 3,
    provider_npis: [],
  },
  {
    id: 'hoag-memorial-hospital-presbyterian',
    name: 'Hoag Memorial Hospital Presbyterian',
    accreditation: 'SRC COE Endometriosis Care',
    designation: 'Center of Excellence in Endometriosis Care',
    address: '1 Hoag Dr.', city: 'Newport Beach', state: 'CA', zip: '92663',
    phone: '(949) 371-3196',
    website: 'https://www.hoag.org/specialties-services/womens-health/services/gynecology/endometriosis/',
    website_tier: 1,
    provider_npis: [],
  },
];

function main() {
  const doc = JSON.parse(readFileSync(CENTERS, 'utf8'));
  const centers = doc.centers || [];

  // Flag the existing COEMIG centres that ALSO hold an endometriosis accreditation.
  let flagged = 0;
  for (const spec of ENDO_ACCREDITED) {
    const hit = centers.find((c) => spec.match.test(c.name));
    if (!hit) { console.log(`  ! no centre matched ${spec.match}`); continue; }
    hit.endo_accreditation = spec.designation;
    hit.endo_accreditation_source = 'https://www.surgicalreview.org/find-a-provider/';
    hit.endo_accreditation_read_at = READ_AT;
    flagged++;
    console.log(`  ✓ ${hit.name} — ${spec.designation}`);
  }

  // Add the endometriosis-accredited facilities we did not already have.
  let added = 0;
  for (const c of NEW_CENTERS) {
    if (centers.some((x) => x.id === c.id)) { console.log(`  · ${c.name} already present`); continue; }
    const { designation, ...rest } = c;
    centers.push({
      ...rest,
      endo_accreditation: designation,
      endo_accreditation_source: 'https://www.surgicalreview.org/find-a-provider/',
      endo_accreditation_read_at: READ_AT,
    });
    added++;
    console.log(`  + ${c.name} — ${c.city}, ${c.state} — ${designation}`);
  }

  centers.sort((a, b) => (a.state || '').localeCompare(b.state) || (a.name || '').localeCompare(b.name));
  const withEndo = centers.filter((c) => c.endo_accreditation).length;
  console.log(`\n[src-endo] ${centers.length} centres · ${withEndo} hold an SRC ENDOMETRIOSIS accreditation (${flagged} flagged, ${added} newly added)`);

  if (DRY) { console.log('[src-endo] DRY RUN — centers.json not written.'); return; }
  writeFileSync(CENTERS, JSON.stringify(doc, null, 2) + '\n');
  console.log('[src-endo] wrote centers.json. Run tests/check-center-links.mjs to verify the new links load.');
}
main();
