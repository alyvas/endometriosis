/**
 * Shared helpers for the MIGS-seed pipeline (crawl → verify → NPPES match → merge).
 *
 * Design constraints (see CLAUDE.md "Provider discovery — decision log"):
 *   - free / public-domain / no-ToS sources only;
 *   - institutional pages only for extraction — never aggregators or the
 *     ToS-protected specialist directories;
 *   - precision-first: it is better to drop an ambiguous match than to assert a
 *     wrong one.
 */

// ---- source policy ---------------------------------------------------------

// Hosts we must NEVER extract names from (aggregators + ToS-protected directories
// + social). A source URL on any of these fails verification.
export const BLOCKED_HOST_PATTERNS = [
  // aggregators / rating sites
  /(^|\.)healthgrades\.com$/i, /(^|\.)vitals\.com$/i, /(^|\.)doximity\.com$/i,
  /(^|\.)usnews\.com$/i, /(^|\.)webmd\.com$/i, /(^|\.)zocdoc\.com$/i,
  /(^|\.)castleconnolly\.com$/i, /(^|\.)sharecare\.com$/i, /(^|\.)ratemds\.com$/i,
  /(^|\.)wellness\.com$/i, /(^|\.)findatopdoc\.com$/i, /(^|\.)md\.com$/i,
  // ToS-protected specialist directories
  /(^|\.)icarebetter\.com$/i, /(^|\.)nancysnook\.com$/i, /(^|\.)nook\.com$/i,
  // social / non-institutional
  /(^|\.)linkedin\.com$/i, /(^|\.)facebook\.com$/i, /(^|\.)twitter\.com$/i,
  /(^|\.)x\.com$/i, /(^|\.)instagram\.com$/i, /(^|\.)youtube\.com$/i,
  // generic encyclopedic / search
  /(^|\.)wikipedia\.org$/i, /(^|\.)google\.com$/i, /(^|\.)bing\.com$/i,
];

export function hostOf(url) {
  try { return new URL(url).host.toLowerCase(); } catch { return ''; }
}

export function isBlockedHost(url) {
  const h = hostOf(url);
  return !h || BLOCKED_HOST_PATTERNS.some((re) => re.test(h));
}

// An institutional source is simply one that is NOT on the blocklist and is a
// real https host. (We can't maintain a positive allowlist of every hospital
// domain, so we gate by exclusion — the blocklist is the hard rule.)
export function isInstitutionalUrl(url) {
  return /^https?:\/\//i.test(url) && !isBlockedHost(url);
}

// ---- credential classification ---------------------------------------------

// Positive evidence of a NON-physician (mid-level) credential. Kept tight to
// credential tokens that only appear as post-nominals — bare "PA" is excluded
// (it collides with the state abbreviation) except in explicit "Name, PA"
// position. These must be weighed only against high-precision context (the
// NPPES credential field, the name suffix, the page title / name headline) —
// never deep body prose, which routinely names an MD's nurse-practitioner
// colleagues and would false-positive.
const NONPHYS_CRED_RE = /\bPA-?C\b|,\s*PA\b(?![A-Za-z])|physician assistant|nurse practitioner|\bA[RP]NP\b|\bAPRN\b|\bC[RF]NP\b|\bWHNP\b|\bFNP-?C?\b|\bPNP\b|\bCNM\b|certified nurse[-\s]?midwife|\bDNP\b|\bCRNA\b|\bLPN\b|\bMSN\b/i;
const MDDO_CRED_RE = /\bM\.?\s?D\.?\b|\bD\.?\s?O\.?\b|medical doctor|osteopath|\bMBBS\b|\bMBChB\b/i;

// Classify a provider as 'md_do' | 'non_physician' | 'unknown' from high-precision
// signals only: NPPES credential field, name post-nominal, and the bio's title +
// name headline (pass the first ~300 chars of the fetched text as `bioHead`).
// MBBS counts as a physician degree here (foreign MD-equivalent) — flag separately
// if strict MD/DO-only is required.
export function classifyCredential({ credential = '', name = '', bioHead = '' } = {}) {
  const fields = `${credential} || ${name}`;
  const head = String(bioHead || '').slice(0, 300);
  const mddo = MDDO_CRED_RE.test(fields) || MDDO_CRED_RE.test(head);
  const nonphys = NONPHYS_CRED_RE.test(fields) || NONPHYS_CRED_RE.test(head);
  if (nonphys && !mddo) return 'non_physician';
  if (mddo) return 'md_do';
  return 'unknown';
}

// ---- name parsing ----------------------------------------------------------

const CRED_RE = /\b(MD|DO|MPH|MS|MSC|PHD|FACOG|MBA|MHS|MSCE|BS|BA|RN|MBBS|MSN|DipABLM|FACS|MSPH|MEng)\b/gi;

// Parse "Sarah (Cohen) Rassier, MD MPH" -> {first, last, maiden, full}.
// Periods are stripped FIRST so dotted credentials ("M.D.", "Ph.D.", "D.O.")
// collapse to MD/PHD/DO and get removed — otherwise "Jon Einarsson, M.D." parses
// to last name "M.D." and never matches NPPES.
export function parseName(raw) {
  const s0 = String(raw || '');
  const paren = s0.match(/\(([^)]+)\)/);
  // Credentials almost always follow the first comma ("Xiaoming Guan, M.D., Ph.D.")
  // — take the part before it as the name core. This avoids period-fragment bugs
  // like "Ph.D." -> "Ph" surviving as a fake surname.
  let core = s0.split(',')[0].replace(/\([^)]*\)/g, ' ');
  // No-comma case ("Michelle Han MD"): collapse periods and strip credential words.
  core = core.replace(/\./g, ' ').replace(CRED_RE, ' ').replace(/\s+/g, ' ').trim();
  // Drop leftover single letters (middle initials, split-credential stragglers).
  const parts = core.split(' ').filter((t) => t.length > 1);
  return {
    first: parts[0] || '',
    last: parts.length > 1 ? parts[parts.length - 1] : '',
    maiden: paren ? paren[1].replace(/\./g, '').trim() : null,
    full: parts.join(' '),
  };
}

// ---- US state normalization ------------------------------------------------
// Roster-stated locations arrive as full names ("California"), dotted abbrevs
// ("N.C.", "Mich."), or codes ("CA"). Normalize to a canonical 2-letter code so
// state comparisons (match confidence + location-conflict detection) are real.
const STATE_TO_CODE = {
  alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA',
  colorado: 'CO', connecticut: 'CT', delaware: 'DE', 'district of columbia': 'DC',
  florida: 'FL', georgia: 'GA', hawaii: 'HI', idaho: 'ID', illinois: 'IL',
  indiana: 'IN', iowa: 'IA', kansas: 'KS', kentucky: 'KY', louisiana: 'LA',
  maine: 'ME', maryland: 'MD', massachusetts: 'MA', michigan: 'MI', minnesota: 'MN',
  mississippi: 'MS', missouri: 'MO', montana: 'MT', nebraska: 'NE', nevada: 'NV',
  'new hampshire': 'NH', 'new jersey': 'NJ', 'new mexico': 'NM', 'new york': 'NY',
  'north carolina': 'NC', 'north dakota': 'ND', ohio: 'OH', oklahoma: 'OK',
  oregon: 'OR', pennsylvania: 'PA', 'rhode island': 'RI', 'south carolina': 'SC',
  'south dakota': 'SD', tennessee: 'TN', texas: 'TX', utah: 'UT', vermont: 'VT',
  virginia: 'VA', washington: 'WA', 'west virginia': 'WV', wisconsin: 'WI',
  wyoming: 'WY', 'puerto rico': 'PR',
};
// Common dotted / nonstandard abbreviations → code.
const ABBREV_TO_CODE = {
  mich: 'MI', calif: 'CA', cal: 'CA', fla: 'FL', tex: 'TX', mass: 'MA', penn: 'PA',
  pa: 'PA', conn: 'CT', tenn: 'TN', wash: 'WA', wis: 'WI', wisc: 'WI', ariz: 'AZ',
  colo: 'CO', minn: 'MN', okla: 'OK', ore: 'OR', ind: 'IN', ill: 'IL', ky: 'KY',
};
export function normalizeState(s) {
  if (!s) return null;
  const raw = String(s).trim();
  const noDot = raw.replace(/\./g, '').trim();
  if (/^[A-Za-z]{2}$/.test(noDot)) return noDot.toUpperCase();     // "CA", "N.C."->"NC"
  const lower = noDot.toLowerCase();
  if (STATE_TO_CODE[lower]) return STATE_TO_CODE[lower];           // "California"
  if (ABBREV_TO_CODE[lower]) return ABBREV_TO_CODE[lower];         // "Mich"
  // First token fallback for "MD; Ohio" style multi-state strings.
  const first = lower.split(/[;,/]/)[0].trim();
  return STATE_TO_CODE[first] || ABBREV_TO_CODE[first] || (/^[a-z]{2}$/.test(first) ? first.toUpperCase() : null);
}

// ---- NPPES taxonomy gate ---------------------------------------------------

// OB/GYN-family taxonomy codes we accept as a valid specialty match. This is the
// HARD GATE: a candidate whose NPPES primary taxonomy is not in this set (and
// whose description isn't obstetrics/gynecology) can NEVER auto-accept.
export const OBGYN_TAXONOMY_CODES = new Set([
  '207V00000X', // Obstetrics & Gynecology (general)
  '207VG0400X', // Gynecology
  '207VF0040X', // FPMRS / Urogynecology
  '207VX0000X', // Obstetrics
  '207VE0102X', // Reproductive Endocrinology
  '207VB0002X', // Obesity medicine (OBGYN)
  '207VM0101X', // Maternal & Fetal Medicine
  '207VX0201X', // Gynecologic Oncology
  '207VH0002X', // Hospice/Palliative (OBGYN)
]);

export function isObgynTaxonomy(code, desc) {
  return OBGYN_TAXONOMY_CODES.has(code) || /obstetric|gynecolog/i.test(desc || '');
}

// ---- program helpers -------------------------------------------------------

export function slugify(name) {
  return String(name)
    .toLowerCase()
    .replace(/[’'".,()]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

// International CBGF programs (not in NPPES; excluded from the US crawl). Matched
// by name substring against cbgf-programs.json.
export const NON_US_PROGRAM_MARKERS = [
  'Comfamiliar', 'Clínica del Prado', 'ACCCP',        // Colombia
  'Beneficência Portuguesa', 'São Paulo',              // Brazil
  'Mount Sinai Hospital & Women', "Women’s College",   // Toronto, Canada
  'Sunnybrook', 'University of Toronto',                // Canada
  'Rotunda', 'RCSI',                                    // Ireland
  'Tecnológico de Monterrey', 'TecSalud',              // Mexico
];

export function isUsProgram(name) {
  return !NON_US_PROGRAM_MARKERS.some((m) => name.includes(m));
}
