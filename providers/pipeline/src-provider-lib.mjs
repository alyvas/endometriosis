/**
 * src-provider-lib.mjs — the ONE parser for SRC's Find-a-Provider export.
 *
 * Shared by check-src-surgeons.mjs (audit against the directory) and
 * resolve-src-surgeons.mjs (NPI resolution). Kept in one place deliberately: two copies of a
 * parser over the same fragile text format drift, and this repo has paid for duplicated data
 * sources before.
 *
 * THE FORMAT (pdftotext -layout output). There are NO bullet characters — the only structure is
 * INDENTATION and blank lines:
 *     <3 spaces>  Entry title              (a FACILITY or an individually-accredited PERSON)
 *     <10 spaces>   street
 *     <10 spaces>   City, State, ZIP, United States
 *     <10 spaces>   phone                  (digits, sometimes with a leading country code 1)
 *     <17 spaces>     Minimally / Invasive / Gynecology     (the accreditation category)
 *     <3 spaces>  Maimonides Medical Center                 (an individual's AFFILIATION)
 *   or
 *     <3 spaces>  Surgeon of Excellence:                    (a facility's accredited surgeons)
 *     <3 spaces>  Name, MD                                  (repeated)
 *     <blank>                                               <- entry boundary
 *
 * TWO GOTCHAS worth keeping in mind:
 *  1. pdftotext DROPS the blank line at a PAGE BREAK, so one "block" can hold the tail of one
 *     entry and the head of the next. Non-person lines are therefore SKIPPED rather than treated
 *     as a terminator — stopping at them silently truncated ~20 real surgeons.
 *  2. Because of (1) a block can contain several addresses, so an address is bound to a person by
 *     DIRECTION, not proximity: an entry TITLE owns the address that FOLLOWS it, while a
 *     "Surgeon of Excellence" owns the address of the entry they sit under (the one BEFORE).
 */

const CRED_TAIL = /,\s*(MD|DO|M\.D\.|D\.O\.|Md)\b/i;
// Tokens that are credentials/suffixes, not name parts — dropped before building a match key.
const DROP = /^(MD|DO|PHD|PHD\.|MS|MSC|M|D|MBA|MPH|FACOG|FACS|FICS|FPMRS|FSGO|NCMP|MSCP|CCD|JR|SR|II|III|IV)$/i;
const ORG_WORD = /\b(Hospital|Medical Center|Health|Clinic|University|Institute|Associates|Center|Centre|Care|Group|Women's|OB\/GYN|Surgery|Pavilion|Practice|Inc|PC|LLC)\b/i;
const CATEGORY = /^(Minimally|Invasive|Gynecology|Bariatric|Surgery|Robotic|Hernia|Obesity)$/i;

/**
 * Is this line a person's name rather than the next entry bleeding across a PDF page break?
 * Addresses and phones carry digits; facility names carry an org word; "United States" ends an
 * address line. Everything else that reads as two capitalised words is treated as a person.
 */
export function looksLikePerson(l) {
  if (/\d/.test(l)) return false;
  if (/United States\s*$/.test(l)) return false;
  if (/^Surgeon of Excellence/i.test(l)) return false;
  if (ORG_WORD.test(l) && !/,\s*(MD|DO|M\.D\.|D\.O\.)\b/i.test(l)) return false;
  const bare = l.split(',')[0].replace(/^Dr\.\s*/i, '').trim();
  return /^[A-Z][A-Za-z'’.-]*(\s+[A-Z][A-Za-z'’.-]*)+$/.test(bare);
}

/** FIRST|LAST, credentials and middle names removed, so it lines up with our NPPES records. */
export function nameKey(raw) {
  const bare = String(raw).split(',')[0].replace(/^Dr\.\s*/i, '').trim();
  const w = nameWords(bare);
  if (w.length < 2) return null;
  return `${w[0]}|${w[w.length - 1]}`.toUpperCase();
}

/** The name split into real name words — credentials, suffixes and punctuation stripped. */
export function nameWords(raw) {
  return String(raw).split(',')[0].replace(/^Dr\.\s*/i, '').trim()
    .split(/\s+/).map((x) => x.replace(/[^A-Za-z'-]/g, ''))
    .filter((x) => x && !DROP.test(x));
}

/** "Apopka, Florida, 34736, United States" → {city, stateName, zip}. */
function parseCityLine(line) {
  const m = line.trim().match(/^(.+?),\s*([A-Za-z .]+),\s*(\d{5})(?:-\d{4})?,\s*United States$/);
  if (!m) return null;
  return { city: m[1].trim(), stateName: m[2].trim(), zip: m[3] };
}

/** SRC writes phones as raw digits, often with a leading US country code: 14076097000. */
function normalizePhone(line) {
  const d = String(line).replace(/\D/g, '');
  const ten = d.length === 11 && d.startsWith('1') ? d.slice(1) : d;
  return ten.length === 10 ? `(${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}` : '';
}

/**
 * Every address inside a block, with the line index it sat on, so a person can be bound to the
 * right one by direction (see gotcha 2 above).
 */
function addressesIn(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const cityParts = parseCityLine(lines[i]);
    if (!cityParts) continue;
    const prev = (lines[i - 1] || '').trim();
    const next = (lines[i + 1] || '').trim();
    out.push({
      at: i,
      street: prev && !CRED_TAIL.test(prev) && !parseCityLine(prev) ? prev : '',
      ...cityParts,
      phone: normalizePhone(next),
    });
  }
  return out;
}

/**
 * Parse the export into one record per accredited PERSON.
 *
 * Returns `{ name, key, contexts[], addr, location{street,city,stateName,zip,phone},
 *            affiliation }` where:
 *   contexts     how SRC lists them — "listed independently" and/or "Surgeon of Excellence — X"
 *   addr         the raw "City, State, ZIP, United States" line (kept for existing callers)
 *   location     that line parsed, plus street + phone
 *   affiliation  for an individually-listed surgeon, the organisation named after their
 *                accreditation category — the best hint for where their bio page lives
 */
export function parseSrc(text) {
  const blocks = text.replace(/^SRC Providers List\n/, '').split(/\n\s*\n/);
  const people = new Map();

  const push = (name, ctx, loc, affiliation) => {
    const key = nameKey(name);
    if (!key) return;
    if (!people.has(key)) {
      people.set(key, { name: name.trim(), key, contexts: [], addr: '', location: null, affiliation: '' });
    }
    const p = people.get(key);
    if (!p.contexts.includes(ctx)) p.contexts.push(ctx);
    if (!p.location && loc) {
      p.location = loc;
      p.addr = `${loc.city}, ${loc.stateName}, ${loc.zip}, United States`;
    }
    if (!p.affiliation && affiliation) p.affiliation = affiliation;
  };

  for (const block of blocks) {
    const lines = block.split('\n').filter((l) => l.trim());
    if (!lines.length) continue;

    // A page break can pack SEVERAL entries into one block, each with its own address and its own
    // "Surgeon of Excellence:" list. So walk the block as a sequence of entries rather than
    // assuming one — binding every surgeon to whichever entry was open when their name appeared.
    const entries = entriesIn(lines);
    let cur = entries[0] || { titleIdx: 0, title: lines[0].trim(), addr: null };
    let inSoe = false;

    for (let i = 0; i < lines.length; i++) {
      const l = lines[i].trim();
      const startsHere = entries.find((e) => e.titleIdx === i);
      if (startsHere) {
        cur = startsHere;
        inSoe = false;
        // An entry title carrying a credential IS an individually accredited surgeon.
        if (CRED_TAIL.test(l) || /^Dr\.\s/i.test(l)) {
          push(l, 'listed independently', cur.addr, affiliationAfter(lines, i, entries));
        }
        continue;
      }
      if (/^Surgeon of Excellence:?$/i.test(l)) { inSoe = true; continue; }
      if (!inSoe) continue;
      // Inside a surgeon list, SKIP anything that is not a person rather than stopping — a page
      // break can drop stray address fragments mid-list, and stopping truncated ~20 real surgeons.
      if (!looksLikePerson(l)) continue;
      push(l, `Surgeon of Excellence — ${cur.title}`, cur.addr, cur.title);
    }
  }
  return [...people.values()];
}

/**
 * The entries inside one block: each address belongs to the nearest preceding line that is not
 * its own street line. That line is the entry title — a facility, or an individually accredited
 * surgeon. Deriving entries from ADDRESSES (rather than from titles) works because every SRC
 * entry has exactly one address, whereas titles have no reliable marker of their own.
 */
function entriesIn(lines) {
  return addressesIn(lines).map((addr) => {
    let t = addr.at - 1;
    while (t >= 0) {
      const l = lines[t].trim();
      // Skip the street line and any category / surgeon-list scaffolding above it.
      if (/\d/.test(l) || CATEGORY.test(l) || /^Surgeon of Excellence:?$/i.test(l)) { t--; continue; }
      break;
    }
    return { titleIdx: Math.max(t, 0), title: (lines[Math.max(t, 0)] || '').trim(), addr };
  }).filter((e) => e.title);
}

/**
 * For an individually-listed surgeon, the organisation line printed after their accreditation
 * category ("Minimally / Invasive / Gynecology") — the best available hint for where their bio
 * page lives. Stops at the next entry title, the next person, or a surgeon list, so a page-break
 * bleed cannot hand one surgeon the following entry's employer.
 */
function affiliationAfter(lines, titleIdx, entries) {
  const nextTitle = entries.map((e) => e.titleIdx).find((t) => t > titleIdx) ?? lines.length;
  let seenCategory = false;
  for (let i = titleIdx + 1; i < Math.min(nextTitle, lines.length); i++) {
    const l = lines[i].trim();
    if (CATEGORY.test(l)) { seenCategory = true; continue; }
    if (!seenCategory) continue;
    if (/^Surgeon of Excellence:?$/i.test(l)) break;
    if (looksLikePerson(l)) break;
    if (ORG_WORD.test(l) && !/\d/.test(l)) return l;
  }
  return '';
}

/** Full state name → USPS code, for lining SRC's spelled-out states up with NPPES. */
export const STATE_CODE = {
  Alabama: 'AL', Alaska: 'AK', Arizona: 'AZ', Arkansas: 'AR', California: 'CA', Colorado: 'CO',
  Connecticut: 'CT', Delaware: 'DE', 'District of Columbia': 'DC', Florida: 'FL', Georgia: 'GA',
  Hawaii: 'HI', Idaho: 'ID', Illinois: 'IL', Indiana: 'IN', Iowa: 'IA', Kansas: 'KS',
  Kentucky: 'KY', Louisiana: 'LA', Maine: 'ME', Maryland: 'MD', Massachusetts: 'MA',
  Michigan: 'MI', Minnesota: 'MN', Mississippi: 'MS', Missouri: 'MO', Montana: 'MT',
  Nebraska: 'NE', Nevada: 'NV', 'New Hampshire': 'NH', 'New Jersey': 'NJ', 'New Mexico': 'NM',
  'New York': 'NY', 'North Carolina': 'NC', 'North Dakota': 'ND', Ohio: 'OH', Oklahoma: 'OK',
  Oregon: 'OR', Pennsylvania: 'PA', 'Rhode Island': 'RI', 'South Carolina': 'SC',
  'South Dakota': 'SD', Tennessee: 'TN', Texas: 'TX', Utah: 'UT', Vermont: 'VT', Virginia: 'VA',
  Washington: 'WA', 'West Virginia': 'WV', Wisconsin: 'WI', Wyoming: 'WY', 'Puerto Rico': 'PR',
};
