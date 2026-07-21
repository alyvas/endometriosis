/**
 * fellowship-lib.mjs — deterministic fellowship/subspecialty detection from a
 * provider's own institutional bio text.
 *
 * Fellowship training is a first-class signal in this project (MIGS is the key
 * endometriosis-surgery credential; REI is fertility/endo-adjacent), so the bio
 * pipeline must capture it — not only "treats endometriosis". The saved bio text
 * already contains the language, so we detect it deterministically (phrase match,
 * word-boundary for short acronyms) with no model tokens, and it can backfill
 * every provider already fetched.
 *
 * Tags (normalized): MIGS, REI, FPMRS, GYN_ONC, MFM, CFP.
 * Returned with the matched phrase so provenance can be stored + reviewed.
 */

// Each tag: an array of phrases/acronyms. Long phrases are substring-matched on
// the lowercased text; short acronyms use a word boundary so "migs" doesn't fire
// inside another word. A tag needs at least one phrase to hit.
export const FELLOWSHIP_PATTERNS = {
  MIGS: {
    label: 'MIGS',
    phrases: [
      'minimally invasive gynecologic surgery',
      'minimally invasive gynecological surgery',
      'minimally invasive gyn surgery',
      'minimally invasive gynecologic surgeon',
      'fellowship in minimally invasive',
      'fellowship-trained in minimally invasive',
      'advanced minimally invasive gynecologic',
      'aagl fellowship',          // AAGL runs the FMIGS fellowship
      'fellowship of the aagl',
    ],
    acronyms: ['migs', 'fmigs'], // bare "AAGL" excluded — that's often just membership
  },
  REI: {
    label: 'REI',
    phrases: [
      'reproductive endocrinology and infertility',
      'reproductive endocrinology & infertility',
      'reproductive endocrinologist',
      'reproductive endocrinology',
    ],
    acronyms: ['rei'],
  },
  FPMRS: {
    label: 'FPMRS',
    phrases: [
      'female pelvic medicine and reconstructive surgery',
      'female pelvic medicine & reconstructive surgery',
      'female pelvic medicine',
      'urogynecology',
      'urogynecologist',
      'urogynecologic',
    ],
    acronyms: ['fpmrs', 'urps'],
  },
  GYN_ONC: {
    label: 'GYN_ONC',
    phrases: ['gynecologic oncology', 'gynecological oncology', 'gynecologic oncologist'],
    acronyms: [],
  },
  MFM: {
    label: 'MFM',
    phrases: ['maternal-fetal medicine', 'maternal fetal medicine', 'maternal–fetal medicine'],
    acronyms: ['mfm'],
  },
  CFP: {
    label: 'CFP',
    phrases: ['complex family planning', 'family planning fellowship', 'fellowship in family planning'],
    acronyms: [],
  },
  PAG: {
    label: 'PAG',
    phrases: ['pediatric and adolescent gynecology', 'pediatric & adolescent gynecology', 'pediatric adolescent gynecology'],
    acronyms: ['pag'],
  },
};

const hasAcronym = (text, acr) => new RegExp(`(^|[^a-z])${acr}([^a-z]|$)`, 'i').test(text);

/**
 * Detect fellowship tags in bio text.
 * @param {string} text  raw bio text (any case)
 * @returns {Array<{tag,label,evidence}>}  one entry per detected fellowship
 */
export function detectFellowships(text) {
  const lc = String(text || '').toLowerCase();
  if (!lc) return [];
  const out = [];
  for (const [tag, def] of Object.entries(FELLOWSHIP_PATTERNS)) {
    let evidence = def.phrases.find((p) => lc.includes(p));
    if (!evidence) { const a = def.acronyms.find((acr) => hasAcronym(lc, acr)); if (a) evidence = a; }
    if (evidence) out.push({ tag, label: def.label, evidence });
  }
  return out;
}

// Fellowship tags that, on their own, are NOT an endometriosis signal (the app
// treats FPMRS this way — a urogyn credential, not endo). Kept for display/filter
// but never used to infer endo treatment.
export const NON_ENDO_FELLOWSHIPS = new Set(['FPMRS', 'GYN_ONC', 'MFM', 'CFP', 'PAG']);
