#!/usr/bin/env node
/**
 * apply-review-additions.mjs — add the providers the 2026-07-31 reviewer supplied as ROSTER
 * ROWS (names + a roster URL, no NPI) once each has been verified.
 *
 * WHY THEY COULDN'T RIDE THE NORMAL MERGE. A provider record is built from NPPES — address,
 * phone, taxonomy, practice states all come from the registry — so a name on a roster page
 * is not yet a record. Each addition needs three things before it can be displayed, and the
 * reviewer's ruling supplies only the first:
 *   1 a human saying "include them"        (the workbook)
 *   2 a real NPI                            (NPPES lookup by name; verified OB/GYN taxonomy)
 *   3 a bio that CONFIRMS the claim         (their own institutional page, quoted)
 * Owner directive 2026-07-31: "only include them if they have an actual NPI and confirmed
 * bios" — so a name that clears 1 and 2 but not 3 is NOT added here. It is reported instead.
 *
 * THE VERIFIED SET below is hand-entered from first-party institutional pages, each with the
 * verbatim quote that justifies its flags — the same evidence standard apply-bio-extract.mjs
 * enforces for the automated path. `fellowships` is set ONLY where the page states a
 * COMPLETED fellowship; a departmental job title ("Minimally Invasive Gynecologic Surgery" as
 * a specialty line) is never enough, which is the single most common false positive in this
 * dataset and the reason the Sonnet credentials pass exists.
 *
 * Records are inserted into providers.urls.json (they have working bio URLs but the partition
 * is build-final.mjs's job). Run build-final.mjs afterwards to promote them.
 *
 * USAGE  node providers/pipeline/apply-review-additions.mjs [--dry-run]
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeNppes, SPECIALTY } from './fetch-providers.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const DRY = process.argv.includes('--dry-run');
const RULED_AT = '2026-07-31';
const FILES = ['final', 'to-review', 'urls', 'error-urls', 'no-url', 'currently-fellows']
  .map((n) => ({ name: n, path: resolve(ROOT, `providers/runtime/providers.${n}.json`) }));

/**
 * ROUND 2 (2026-07-31, after the aggregator cross-check). The owner asked for every
 * unresolved provider to be re-checked against three sources — their institutional bio,
 * Doximity, and US News. That sweep found FIVE first-party pages the discovery pass had
 * never located (two of them because the provider had CHANGED INSTITUTION), and overturned
 * one sanitize drop. Its most useful property was negative: Doximity almost never created a
 * credential, it confirmed absences — 20 of 21 stripped MIGS badges were correctly stripped,
 * because a physician who completed a fellowship lists it on the profile they maintain.
 */

/**
 * CORRECTIONS to records we already hold. Each swaps in a better first-party page and, where
 * that page proves a credential, restores it with an ADJUDICATED fellowship_source so
 * sanitize-fellowships.mjs will not re-derive it from the older, thinner cached text.
 */
const CORRECTIONS = [
  {
    npi: '1477992402',  // NOOR DASOUKI ABUALNADI, MD — Chapel Hill, NC
    // sanitize-fellowships correctly found no fellowship in the cached text, because the
    // cached page was the THIN med.unc.edu department stub. UNC Health's own profile carries
    // a structured education section stating the fellowship outright. The badge was right;
    // the evidence page was wrong.
    bio_url: 'https://www.unchealth.org/care-services/doctors/d/noor-majed-dasouki-abu-alnadi-md',
    fellowships: ['MIGS'],
    fellowship_quote: 'FELLOWSHIP University of North Carolina at Chapel Hill, 2019 · Area: Minimally Invasive Gynecologic Surgery',
    endometriosis_focus: true,
    endo_quote: 'I am an expert in minimally invasive surgery and treat the full scope of gynecologic surgical and pelvic pain issues including fibroids, endometriosis, heavy or abnormal uterine bleeding, Essure-related pain, and pelvic floor dysfunction.',
    note: 'restored 2026-07-31: MIGS fellowship + endometriosis stated on UNC Health profile (the cached med.unc.edu page was a stub)',
    // HALF-APPLIED LOCATION CONFLICT. Her record already carried location_conflict{resolved:true}
    // with the flat city/state moved to NC — but locations[]/zips[]/states[] still held the stale
    // Ann Arbor MI residency address. searchSurgeons filters on `states`, so her card read
    // "Chapel Hill, NC" while she was only findable in MICHIGAN. Because the conflict was already
    // stamped resolved, resolve-location-conflicts.mjs skips her forever. Rebuilt from her real
    // UNC practice site.
    locationOverride: {
      locations: [
        { address: '460 WATERSTONE DR, THIRD FLOOR', city: 'HILLSBOROUGH', state: 'NC', zip: '27278', phone: '984-215-3050' },
      ],
      conflict: { nppes_state: 'MI', nppes_city: 'ANN ARBOR', roster_state: 'NC', roster_city: 'Hillsborough',
        source: 'unchealth.org provider page', reason: 'stale residency address; NPPES not updated', resolved: true },
    },
  },
  {
    npi: '1700826252',  // DAVID KMAK, MD — Detroit, MI
    // The cached dmc.org page is contentless; the reviewer's own hutzelwomens.com link is the
    // one that says anything. No fellowship and no endometriosis, so he is admitted on the
    // human ruling alone and ranks last.
    bio_url: 'https://hutzelwomens.com/meet-the-team/',
    minimally_invasive_surgery: true,
    endo_quote: null,
    note: 'reviewer roster row 129 — "Dr. Kmak\'s areas of specialty are minimally invasive and robotic surgeries"; no fellowship, no endometriosis',
  },

  // ---- HALF-APPLIED LOCATION CONFLICTS (owner-confirmed 2026-07-31) ----
  // Each of these already had the flat city/state corrected while locations[]/zips[]/states[]
  // kept the stale registry address, so the card showed one state and search reached them only
  // in another. resolve-location-conflicts.mjs skips them (already stamped resolved:true), so
  // the current practice address is rebuilt here from each provider's own employer page. Endo
  // flags are NOT touched — all four already matched the owner's ruling.
  {
    npi: '1104801471',  // ROSANNE KHO, MD — card AZ, was searchable only in OH
    // bio_url deliberately omitted: the owner asked to keep the existing Phoenix link.
    rule: false,
    locationOverride: {
      locations: [{ address: '475 N 5TH ST', city: 'PHOENIX', state: 'AZ', zip: '85004', phone: '' }],
      conflict: { nppes_state: 'OH', nppes_city: 'CLEVELAND', roster_state: 'AZ', roster_city: 'Phoenix',
        source: 'phoenixmed.arizona.edu directory', reason: 'moved to University of Arizona Phoenix', resolved: true },
    },
    note: 'location rebuilt 2026-07-31 from her University of Arizona Phoenix directory entry (was searchable only in OH)',
  },
  {
    npi: '1336143031',  // MICHAEL HEIT, MD — card GA, was searchable only in IN
    rule: false,
    locationOverride: {
      locations: [{ address: '5673 PEACHTREE DUNWOODY RD, FLOOR 7, SUITE 700', city: 'ATLANTA', state: 'GA', zip: '30342', phone: '404-778-3401' }],
      conflict: { nppes_state: 'IN', nppes_city: 'INDIANAPOLIS', roster_state: 'GA', roster_city: 'Atlanta',
        source: 'emoryhealthcare.org provider page', reason: 'moved to Emory Healthcare', resolved: true },
    },
    note: 'location rebuilt 2026-07-31 from his Emory Healthcare page (was searchable only in IN)',
  },
  {
    npi: '1902992274',  // MARK PRESTON, MD — card NJ, was searchable only in CT
    rule: false,
    locationOverride: {
      locations: [
        { address: '166 LYONS AVE, 2ND FLOOR', city: 'NEWARK', state: 'NJ', zip: '07112', phone: '973-926-4176' },
        { address: '240 WILLIAMSON ST, SUITE 305', city: 'ELIZABETH', state: 'NJ', zip: '07202', phone: '908-282-2000' },
      ],
      conflict: { nppes_state: 'CT', nppes_city: 'WATERBURY', roster_state: 'NJ', roster_city: 'Newark',
        source: 'rwjbh.org cached bio', reason: 'moved to RWJBarnabas New Jersey', resolved: true },
    },
    note: 'location rebuilt 2026-07-31 from his RWJBarnabas listing (was searchable only in CT)',
  },
  {
    npi: '1932561032',  // MEGAN ABRAMS, MD — card NJ, was searchable only in OH
    rule: false,
    locationOverride: {
      locations: [{ address: '200 WYCKOFF RD, SUITE 3300', city: 'EATONTOWN', state: 'NJ', zip: '07724', phone: '732-571-0972' }],
      conflict: { nppes_state: 'OH', nppes_city: 'CLEVELAND', roster_state: 'NJ', roster_city: 'Eatontown',
        source: 'rwjbh.org cached bio', reason: 'moved to RWJBarnabas New Jersey', resolved: true },
    },
    note: 'location rebuilt 2026-07-31 from her RWJBarnabas listing (was searchable only in OH)',
  },
];

/**
 * VERIFIED ADDITIONS — NPI confirmed in NPPES (single OB/GYN match), bio read on the
 * provider's own institutional page, quote copied verbatim.
 */
const VERIFIED = [
  {
    npi: '1598100059',
    bio_url: 'https://providers.clevelandclinic.org/provider/lindsey-valentine/4269532',
    fellowships: ['MIGS'],
    endometriosis_focus: true,
    // Two independent statements on one page: a COMPLETED fellowship, and endometriosis
    // named among the conditions she operates on.
    endo_quote: 'Dr. Valentine performs minimally invasive surgery for a variety of complex benign gynecologic conditions including endometriosis, large uterus, prior abdominal surgery and pelvic pain.',
    fellowship_quote: 'She completed her residency training in OB/Gyn at Cleveland Clinic followed by a fellowship in Minimally Invasive Gynecologic Surgery at Penn State Hershey Medical Center in Hershey, PA.',
    source: 'Cleveland Clinic (reviewer roster row 29)',
  },
  {
    npi: '1770044091',
    bio_url: 'https://providers.clevelandclinic.org/provider/paulette-griffin/5875515',
    fellowships: ['MIGS'],
    endometriosis_focus: true,
    // NOTE: the reviewer listed her under Cleveland Clinic OHIO, but her practice is
    // Cleveland Clinic Martin Health in FLORIDA, which is what NPPES agrees with. The
    // NPPES address is authoritative for location, so she surfaces in FL searches.
    endo_quote: 'Dr. Griffin’s clinical interests include the management of chronic pelvic pain, endometriosis, and uterine fibroids.',
    fellowship_quote: 'She completed her fellowship in Minimally Invasive Gynecologic Surgery at Mayo Clinic in Jacksonville, Florida.',
    source: 'Cleveland Clinic Martin Health (reviewer roster row 29)',
  },
  {
    npi: '1558536763',
    bio_url: 'https://www.medstarhealth.org/doctors/mireille-diem-my-truong-md',
    fellowships: ['MIGS'],
    endometriosis_focus: true,
    endo_quote: 'As a women’s health specialist, Dr. Truong is an expert in treating women with fibroids, endometriosis, abnormal uterine bleeding, and other gynecologic conditions.',
    fellowship_quote: 'the other in minimally invasive gynecologic surgery at Columbia University Medical Center',
    source: 'MedStar Health (reviewer roster row 54)',
    // SHE MOVED. NPPES still lists West Hollywood, CA; she is now Division Director of MIGS at
    // MedStar in the DC/Maryland area. Displaying the registry address would surface a DC
    // surgeon in California searches — the exact failure resolve-location-conflicts.mjs exists
    // to fix — so the bio location wins and the conflict is recorded.
    locationOverride: {
      locations: [
        { address: '3305 N LEISURE WORLD BLVD', city: 'SILVER SPRING', state: 'MD', zip: '20906', phone: '301-598-1590' },
        { address: '1133 21ST ST NW, SUITE 600', city: 'WASHINGTON', state: 'DC', zip: '20036', phone: '202-416-2000' },
        { address: '5454 WISCONSIN AVE, SUITE 1100', city: 'CHEVY CHASE', state: 'MD', zip: '20815', phone: '301-215-9420' },
      ],
      conflict: { nppes_state: 'CA', source: 'medstarhealth.org provider page', reason: 'provider relocated; NPPES registration stale', resolved: true },
    },
  },
  {
    npi: '1659486413',
    bio_url: 'https://chicago.medicine.uic.edu/obstetrics-gynecology/profiles/maurice-joseph/',
    fellowships: ['MIGS'],
    endometriosis_focus: true,
    // NOTE THE PROVENANCE SPLIT: the fellowship is quoted from his OWN profile; the
    // endometriosis quote is from the UIC MIGS division page he directs, not his personal bio.
    // endo_source therefore points at the division page, so the evidence is inspectable.
    endo_source: 'https://chicago.medicine.uic.edu/obstetrics-gynecology/divisions/division-of-minimally-invasive-gynecologic-surgery-migs/',
    endo_quote: 'Our World Class MIGS division offers thorough evaluation and treatment for various gynecologic conditions, including endometriosis, fibroids, ovarian cysts, and chronic pelvic pain.',
    fellowship_quote: 'a fellowship in Minimally Invasive Gynecologic Surgery (MIGS) at St. Joseph’s Hospital',
    source: 'UIC College of Medicine (reviewer roster row 76)',
  },
  {
    npi: '1275093569',
    bio_url: 'https://chicago.medicine.uic.edu/obstetrics-gynecology/profiles/massad-nicole/',
    fellowships: [],   // faculty in the MIGS division, but NO completed fellowship is stated
    endometriosis_focus: true,
    endo_quote: 'Her clinical and research interests include endometriosis, surgical outcomes, and innovations in gynecologic surgery and education.',
    source: 'UIC College of Medicine (reviewer roster row 76)',
  },
  {
    npi: '1720254261',
    bio_url: 'https://profiles.hopkinsmedicine.org/provider/shannon-b-green/2705673',
    fellowships: [],
    endometriosis_focus: false,   // her page never mentions it — admitted on the human ruling
    endo_quote: null,
    source: 'Johns Hopkins / Sibley Memorial (reviewer roster row 114)',
    misQuote: 'Dr. Green works in all areas of obstetrics and gynecology, including preventative women’s health and minimally invasive surgery.',
  },
  {
    npi: '1053473199',
    bio_url: 'https://profiles.hopkinsmedicine.org/provider/nichole-a-pardo/2703158',
    fellowships: [],
    endometriosis_focus: false,
    endo_quote: null,
    source: 'Johns Hopkins / Sibley Memorial (reviewer roster row 114)',
    misQuote: 'Dr. Pardo has an expertise in minimally invasive gynecologic surgery in addition to general obstetrics, gynecology and women’s health.',
  },
  {
    npi: '1194731604',
    // AGGREGATOR-SOURCED, BY EXPLICIT OWNER RULING (2026-07-31). No first-party page states
    // her fellowship: her Cedars/UCLA-era pages are gone and the Marin Fertility bio does not
    // render. Doximity is physician-maintained and its entry is corroborated by an independent
    // account of the same programme, so the owner ruled it in. Stamped with its own
    // fellowship_source so the provenance is never mistaken for an institutional confirmation
    // — and that value is registered in ADJUDICATED_SOURCES in sanitize-fellowships.mjs.
    bio_url: 'https://www.doximity.com/pub/joy-brotherton-md',
    fellowships: ['MIGS'],
    fellowshipSource: 'doximity-verified',
    endometriosis_focus: false,   // no endometriosis claim on any source that survived checking
    endo_quote: null,
    fellowship_quote: 'Fellowship, Minimally Invasive Gynecologic Surgery, AdventHealth Orlando, 2006-2007',
    source: 'Doximity (reviewer roster row 54) — owner-ruled 2026-07-31',
  },

  // ---- ROUND 3: the four previously HELD, ruled in by the owner 2026-07-31 ----
  // The owner's ruling after reviewing each provider's institutional bio, Doximity and US News
  // side by side: all four practise minimally invasive gynecologic surgery, none states
  // endometriosis. So each is admitted on the human ruling with the MIS service flag and NO
  // endometriosis flag — they rank in tier 5 and sort last, which is the honest presentation.
  // Doximity confirmed NO fellowship for three of them, so no fellowship is written; the
  // exception is Robinson, whose FPMRS the owner ruled in directly.
  {
    npi: '1285894063',
    bio_url: 'https://doctors.virtua.org/provider/katie-h-garrelts/2258005',
    fellowships: [], endometriosis_focus: false, endo_quote: null,
    source: 'Virtua (reviewer roster row 74) — owner-ruled 2026-07-31: practises MIGS, no fellowship, no endometriosis',
  },
  {
    npi: '1740496991',
    bio_url: 'https://doctors.virtua.org/provider/geoffrey-d-bowers/2135164',
    fellowships: [], endometriosis_focus: false, endo_quote: null,
    source: 'Virtua (reviewer roster row 74) — owner-ruled 2026-07-31: practises MIGS, no fellowship, no endometriosis',
  },
  {
    npi: '1750743324',
    bio_url: 'https://doctors.virtua.org/provider/elizabeth-r-shy/2136766',
    fellowships: [], endometriosis_focus: false, endo_quote: null,
    source: 'Virtua (reviewer roster row 74) — owner-ruled 2026-07-31: practises MIGS, no fellowship, no endometriosis',
  },
  {
    npi: '1346771490',
    // Her NPPES record carries NO credential string, so normalizeNppes yields a bare name and
    // the card would read "LINDSAY ROBINSON" with no MD. Doximity, US News and the reviewer's
    // own workbook row all give MD, so it is supplied here rather than shown blank.
    credential: 'MD',
    // Her rwjbh.org link 301s to a mychart.rwjbh.org URL, but that destination is a FULL
    // first-party bio (Philosophy of Care, Clinical Interests, credentials, locations) — not a
    // bare scheduling page. Verified in a real browser 2026-07-31; WebFetch alone lands on the
    // generic MyChart index and misleadingly looks like a dead link.
    bio_url: 'https://www.rwjbh.org/doctors/lindsay-m-robinson-md-facog',
    fellowships: ['FPMRS'],
    // The page's credentials table DOES list a Fellowship entry (Northwell, 2021) but never
    // names the subspecialty, and Doximity lists none at all while showing "Urogynecology &
    // Pelvic Reconstructive Surgery" as her subspecialty. So the page corroborates that a
    // fellowship exists; calling it FPMRS is the OWNER's ruling. fellowship_source
    // 'human-review' keeps sanitize-fellowships.mjs from re-deriving it away.
    fellowship_quote: 'Northwell Health/Donald and Barbara Zucker School of Medicine at Hofstra, New York, 2021 Fellowship — subspecialty not named on the page; FPMRS is the owner ruling 2026-07-31',
    misQuote: 'Clinical Interests: Pelvic Organ Prolapse, Urinary Incontinence, Robotic/Minimally Invasive Surgery, Overactive Bladder, Sacral Neuromodulation, Pelvic Floor Disorders',
    endometriosis_focus: false, endo_quote: null,
    source: 'RWJBarnabas (reviewer roster row 35) — owner-ruled 2026-07-31: FPMRS, practises MIGS, no endometriosis',
  },
];

/**
 * NOT ADDED — recorded so a future round starts from the finding instead of repeating the search.
 */
const HELD = [
  { npi: '1558459560', name: 'Randa Hassan, MD', where: 'UIC, Chicago IL', finding: 'EXCLUDED (owner, 2026-07-31): her UIC profile states a Family Planning fellowship, not MIGS.' },
];

/**
 * ALREADY IN THE DIRECTORY, ruled in by the reviewer's roster note rather than by a row of
 * their own. Their bio is already cached and confirms a surgical credential but NOT
 * endometriosis, so they are admitted exactly like the 66 others the reviewer kept on that
 * basis: displayed on the human ruling, ranked last, endo box NOT ticked.
 */
const KEEP_EXISTING = [
  { npi: '1932561032', note: 'performs Minimally Invasive Surgery (reviewer roster row 35, RWJBarnabas)' },
];

async function fetchNppes(npi) {
  const url = `https://npiregistry.cms.hhs.gov/api/?version=2.1&number=${npi}`;
  for (let i = 0; i < 4; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        const j = await res.json();
        if (j.results && j.results[0]) return j.results[0];
        return null;
      }
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 700 * (i + 1)));
  }
  throw new Error(`NPPES lookup failed for ${npi}`);
}

async function main() {
  const docs = FILES.map((f) => ({ ...f, doc: existsSync(f.path) ? JSON.parse(readFileSync(f.path, 'utf8')) : null }))
    .filter((f) => f.doc);
  const known = new Map();
  for (const { name, doc } of docs) for (const p of doc.providers || []) known.set(String(p.npi), name);

  // ---- corrections to records we already hold ----
  let corrected = 0;
  for (const c of CORRECTIONS) {
    let found = false;
    for (const { doc } of docs) for (const p of doc.providers || []) {
      if (String(p.npi) !== c.npi) continue;
      found = true;
      // Every field is OPTIONAL: a correction that only repairs a location must not silently
      // rewrite the provider's bio link or re-stamp a ruling they already carry.
      if (c.bio_url) {
        p.bio_url = c.bio_url;
        p.bio_status = 'ok';
        delete p.bio_error;
        delete p.bio_link_dead;
        delete p.bio_url_not_found;
      }
      if (c.fellowships) {
        p.fellowships = c.fellowships;
        // ADJUDICATED source, so sanitize-fellowships.mjs will not re-derive this from the
        // older cached text and strip it again.
        p.fellowship_source = 'human-review';
        p.fellowship_quote = c.fellowship_quote;
      }
      if (c.endometriosis_focus) {
        p.endometriosis_focus = true;
        p.endo_source = c.bio_url;
        p.endo_quote = c.endo_quote;
        p.endo_method = 'human-review';
        p.endo_confidence = 1;
        p.endo_confirmed_at = RULED_AT;
      }
      if (c.minimally_invasive_surgery) p.minimally_invasive_surgery = true;
      if (c.locationOverride) {
        const { locations, conflict } = c.locationOverride;
        p.locations = locations;
        p.zips = [...new Set(locations.map((l) => l.zip))];
        p.states = [...new Set(locations.map((l) => l.state))];
        Object.assign(p, locations[0]);
        p.address = `${locations[0].address}, ${locations[0].city}, ${locations[0].state} ${locations[0].zip}`;
        p.practice_location_source = 'first-party-bio';
        p.location_conflict = conflict;
      }
      if (c.rule !== false) {
        p.review_status = 'kept';
        p.review_ruled_by = 'human';
        p.review_ruled_at = RULED_AT;
        p.review_round = 'verify2-2026-07-31';
      }
      p.review_note = c.note;
      console.log(`  ~ ${c.npi} ${p.name} · ${c.note.slice(0, 70)}…`);
      corrected++;
    }
    if (!found) console.log(`  ! CORRECTION ${c.npi} not found in any file`);
  }

  // ---- rulings on providers we already hold ----
  let kept = 0;
  for (const k of KEEP_EXISTING) {
    let found = false;
    for (const { doc } of docs) for (const p of doc.providers || []) {
      if (String(p.npi) !== k.npi) continue;
      found = true;
      p.review_status = 'kept';
      p.review_ruled_by = 'human';
      p.review_ruled_at = RULED_AT;
      p.review_round = 'verify2-2026-07-31';
      p.review_note = k.note;
      if (/minimally invasive/i.test(k.note)) p.minimally_invasive_surgery = true;
      kept++;
    }
    if (!found) console.log(`  ! KEEP_EXISTING ${k.npi} not found in any file`);
  }

  // ---- brand-new records ----
  const urlsDoc = docs.find((d) => d.name === 'urls').doc;
  let added = 0, skipped = 0;
  for (const v of VERIFIED) {
    if (known.has(v.npi)) { console.log(`  · ${v.npi} already in ${known.get(v.npi)} — skipping insert`); skipped++; continue; }
    const raw = await fetchNppes(v.npi);
    if (!raw) { console.log(`  ! ${v.npi} not found in NPPES — skipped`); skipped++; continue; }
    const norm = normalizeNppes(raw);
    const spec = SPECIALTY[norm.taxonomyCode] || { code: 'obgyn', label: 'OB/GYN' };
    const rec = {
      ...norm,
      specialty: spec.code,
      specialtyLabel: spec.label,
      fellowships: v.fellowships,
      fellowship_source: v.fellowshipSource || 'human-review',
      fellowship_quote: v.fellowship_quote,
      website: '',
      performs_endometriosis_excision: false,
      endometriosis_center_of_excellence: false,
      endometriosis_focus: !!v.endometriosis_focus,
      minimally_invasive_surgery: true,
      verified: false,
      status: 'new',
      needsReview: false,
      bio_url: v.bio_url,
      bio_status: 'ok',
      review_status: 'kept',
      review_ruled_by: 'human',
      review_ruled_at: RULED_AT,
      review_round: 'verify2-2026-07-31',
      review_note: `added by reviewer — ${v.source}`,
      firstSeen: RULED_AT,
      lastSeen: RULED_AT,
    };
    // Endometriosis provenance is only stamped where a quote actually exists. A provider
    // admitted on the human ruling alone must NOT carry an endo_source pointing at a page
    // that never mentions endometriosis — that would fabricate evidence.
    if (v.endometriosis_focus && v.endo_quote) {
      rec.endo_source = v.endo_source || v.bio_url;
      rec.endo_quote = v.endo_quote;
      rec.endo_confidence = 1;
      rec.endo_method = 'human-review';
      rec.endo_confirmed_at = RULED_AT;
    }
    if (v.misQuote) rec.minimally_invasive_surgery_quote = v.misQuote;
    // NPPES leaves `credential` blank for some records; supply it rather than render a bare name.
    if (v.credential && !rec.credential) {
      rec.credential = v.credential;
      rec.name = `${rec.name}, ${v.credential}`;
    }
    // A provider who moved: the bio location wins, the stale registry location is dropped,
    // and the conflict is recorded so the override is auditable.
    if (v.locationOverride) {
      const { locations, conflict } = v.locationOverride;
      rec.locations = locations;
      rec.zips = [...new Set(locations.map((l) => l.zip))];
      rec.states = [...new Set(locations.map((l) => l.state))];
      Object.assign(rec, locations[0]);
      rec.address = `${locations[0].address}, ${locations[0].city}, ${locations[0].state} ${locations[0].zip}`;
      rec.practice_location_source = 'first-party-bio';
      rec.location_conflict = conflict;
    }
    urlsDoc.providers.push(rec);
    console.log(`  + ${v.npi} ${rec.name} · ${rec.city}, ${rec.state} · ${v.fellowships.join('/') || 'no fellowship'}${v.fellowshipSource ? ` [${v.fellowshipSource}]` : ''}${v.locationOverride ? ' [location overridden]' : ''}`);
    added++;
  }

  console.log(`[additions] inserted ${added} new record(s) · ${skipped} skipped · ${kept} ruled kept · ${corrected} corrected`);
  console.log(`[additions] HELD for owner review (not written): ${HELD.length}`);
  for (const h of HELD) console.log(`    ${h.npi} ${h.name.padEnd(24)} ${h.where.padEnd(26)} ${h.finding}`);
  if (DRY) { console.log('[additions] DRY RUN — no files written.'); return; }
  for (const { path, doc } of docs) writeFileSync(path, JSON.stringify(doc, null, 2) + '\n');
  console.log('[additions] wrote runtime files. Now run build-final.mjs, then data-integrity.mjs.');
}
main();
