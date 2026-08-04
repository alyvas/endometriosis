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
// Subspecialties whose fellowships ALSO advertise "advanced gynecologic surgery"
// / "advanced laparoscopy". When one of these appears right next to such a phrase,
// the fellowship being described is theirs, not MIGS — so the loose MIGS aliases
// below are suppressed near them.
const SUBSPECIALTY_CONFUSERS = /gynecolog(ic|ical) oncolog|urogynecolog|female pelvic medicine|reconstructive surgery|maternal.?fetal|reproductive endocrinolog/i;

export const FELLOWSHIP_PATTERNS = {
  MIGS: {
    label: 'MIGS',
    // A MIGS *fellowship* — NOT merely performing minimally invasive surgery. Every
    // trigger must carry fellowship wording, because "minimally invasive gynecologic
    // surgery" on its own is a SERVICE that urogynecologists, generalists, and gyn-oncs
    // all perform (owner directive 2026-07-24 — the false-MIGS-on-service bug). So the
    // bare service phrases are gone; only explicit fellowship language fires.
    phrases: [
      'fellowship in minimally invasive',
      'fellowship-trained in minimally invasive',
      'fellowship trained in minimally invasive',
      'fmigs fellowship',
      'aagl fellowship',          // AAGL runs the FMIGS fellowship
      'fellowship of the aagl',
    ],
    acronyms: ['fmigs'],          // FMIGS = the fellowship acronym; bare "MIGS"/"AAGL" is not enough
    // CONTEXT-GATED: the fellowship under its various names, each REQUIRING nearby
    // "fellow" wording (in either order). Verified against the saved bio corpus.
    regexes: [
      // Spelled-out MIGS surgery, ONLY next to a fellowship — this is the fix: a
      // service mention with no "fellow" nearby no longer tags MIGS.
      { re: /minimally invasive gyn\w*[^.]{0,50}fellow/i, notNear: SUBSPECIALTY_CONFUSERS },
      { re: /fellow\w*[^.]{0,50}minimally invasive gyn/i, notNear: SUBSPECIALTY_CONFUSERS },
      // The MIGS acronym, only as a fellowship (not "performs MIGS procedures").
      { re: /\bmigs\b[^.]{0,25}fellow/i },
      { re: /fellow\w*[^.]{0,25}\bmigs\b/i },
      // Mayo / Baylor / UConn renamed their FMIGS program "Complex Benign Gynecology"
      // — proven: fellow pages sit at .../minimally-invasive-gynecologic-surgery-
      // fellowship-.../ while the title reads "Complex Benign Gynecology Fellowship".
      { re: /complex benign gyn\w*[^.]{0,40}fellow/i },
      { re: /fellow\w*[^.]{0,40}complex benign gyn/i },
      // "Minimally Invasive Gynecology" WITHOUT the word surgery, near a fellowship.
      { re: /minimally invasive gynecolog(y|ical)[^.]{0,40}fellow/i, notNear: SUBSPECIALTY_CONFUSERS },
      { re: /fellow\w*[^.]{0,40}minimally invasive gynecolog(y|ical)/i, notNear: SUBSPECIALTY_CONFUSERS },
      // Pre-FMIGS-branding names for the same training. These NEED the guard:
      // gyn-onc and urogyn fellowships also describe themselves as "advanced
      // gynecologic surgery" / "advanced laparoscopy" (verified false positives:
      // "two fellowships in advanced gynecologic surgery: the first in Pelvic
      // Surgery through the division of Gynecologic Oncology…").
      { re: /fellowship[^.]{0,60}advanced laparoscop/i, notNear: SUBSPECIALTY_CONFUSERS },
      { re: /advanced laparoscop\w*[^.]{0,40}fellowship/i, notNear: SUBSPECIALTY_CONFUSERS },
      { re: /fellowship[^.]{0,60}advanced gynecolog\w* surg/i, notNear: SUBSPECIALTY_CONFUSERS },
      { re: /advanced gynecolog\w* surg\w*[^.]{0,40}fellowship/i, notNear: SUBSPECIALTY_CONFUSERS },
      { re: /fellowship[^.]{0,50}minimally invasive laparoscopic/i, notNear: SUBSPECIALTY_CONFUSERS },
    ],
    // Deliberately NOT included (checked against the corpus, too ambiguous):
    //   "advanced pelvic surgery fellowship" — the real hits are urogyn/FPMRS.
    //   "fellowship in gynecologic surgery"  — generic; several subspecialties use it.
    //   bare "MIS" / bare "MIGS"             — service mention, not a fellowship.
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
    // The FPMRS/urogyn fellowship-subspecialty. "urogynecologist" is the credentialed
    // person; the full "female pelvic medicine and reconstructive surgery" is the
    // fellowship name. The bare adjective ("urogynecologic conditions") is dropped —
    // that's a service context, not the credential.
    phrases: [
      'female pelvic medicine and reconstructive surgery',
      'female pelvic medicine & reconstructive surgery',
      'urogynecology',
      'urogynecologist',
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
    // Context-gated aliases (see FELLOWSHIP_PATTERNS): store the matched span as
    // the evidence so a reviewer can see exactly what fired.
    if (!evidence) {
      for (const spec of (def.regexes || [])) {
        const re = spec instanceof RegExp ? spec : spec.re;
        const m = lc.match(re);
        if (!m) continue;
        // A `notNear` guard disqualifies the hit when a competing subspecialty is
        // named in the surrounding window (the fellowship described is theirs).
        if (spec.notNear) {
          const i = m.index ?? lc.indexOf(m[0]);
          const window = lc.slice(Math.max(0, i - 120), i + m[0].length + 160);
          if (spec.notNear.test(window)) continue;
        }
        evidence = m[0].slice(0, 80);
        break;
      }
    }
    if (evidence) out.push({ tag, label: def.label, evidence });
  }
  return out;
}

// Fellowship tags that, on their own, are NOT an endometriosis signal (the app
// treats FPMRS this way — a urogyn credential, not endo). Kept for display/filter
// but never used to infer endo treatment.
export const NON_ENDO_FELLOWSHIPS = new Set(['FPMRS', 'GYN_ONC', 'MFM', 'CFP', 'PAG']);

// Minimally invasive surgery as a SERVICE (not the fellowship) — a page saying the
// provider performs minimally invasive gyn surgery, or the bare "MIGS" acronym. This is
// a surgical-capability sub-field shown next to the endometriosis signals; it is NOT a
// fellowship and never makes a provider displayable on its own. Deliberately loose here
// (the opposite tradeoff from the fellowship, which is strict) — callers must still guard
// against hospital-wide directory menus (isMenu) the same way fellowship detection does.
export function performsMinimallyInvasive(text) {
  const lc = String(text || '').toLowerCase();
  return /minimally invasive\s+(gyn\w*\s+)?(surg|procedure)/.test(lc)
    || /\bmigs\b/.test(lc)
    || /laparoscopic and robotic surg/.test(lc);
}
