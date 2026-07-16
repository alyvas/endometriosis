/**
 * SAFE score — Simplified Adolescent Factors for Endometriosis.
 *
 * ---------------------------------------------------------------------------
 * SOURCE — EXACT VALIDATED MODEL (open access)
 * ---------------------------------------------------------------------------
 * Implements the SAFE score exactly as published in:
 *
 *   "Development of an early prediction model for endometriosis risk: the
 *   simplified adolescent factors for endometriosis (SAFE) score."
 *   eClinicalMedicine, 2026. (PIIS2589-5370(26)00053-2)
 *
 * A bootstrap-stable set of SIX risk factors was identified. Each factor is
 * assigned one point and the SAFE score is their sum (range 0–6):
 *   1. Experienced pelvic pain often / very often   (ages 16–19)
 *   2. Sought treatment for pelvic pain             (ages 16–19)
 *   3. Took painkillers for pelvic pain             (ages 16–19)
 *   4. Heavy menstrual flow                         (ages 16–19)
 *   5. Painful periods by age 19
 *   6. Family history of endometriosis (mother, sister, grandmother, aunt,
 *      or cousin, on either side)
 *
 * Heavy menstrual flow has three answers ('no', 'yes', 'on contraception');
 * per the paper, ONLY 'yes' scores a point — 'on contraception' scores 0
 * because it reflects hormonally suppressed bleeding, not symptom presence.
 *
 * Validated cut-point: SAFE >= 2 identifies higher-risk women (cut-point chosen
 * to maximize the Youden index). Reported performance at >= 2 across the
 * training / internal-test / external-test samples: sensitivity 59.6 / 64.2 /
 * 46.7%, specificity 83.4 / 82.6 / 85.7%, NPV 94.6 / 94.4 / 89.7%; SAFE-score
 * AUC 0.79 / 0.79 / 0.71.
 *
 * INTENDED USE: an adolescent / young-adult, primary-care-oriented referral aid.
 * Note the modest sensitivity — a score below 2 does NOT rule out endometriosis.
 * This is a screening aid, NOT a diagnosis. Only a licensed medical provider can
 * diagnose endometriosis.
 * ---------------------------------------------------------------------------
 */

export const SAFE_VERSION = 'safe-exact-1.0';

export const SAFE_CITATION =
  'Development of an early prediction model for endometriosis risk: the ' +
  'simplified adolescent factors for endometriosis (SAFE) score. ' +
  'eClinicalMedicine. 2026.';

// Validated cut-point.
export const SAFE_CUTPOINT = 2; // score >= 2 => higher risk

export const SAFE_QUESTIONS = [
  {
    id: 'pelvicPainOften',
    section: 'Pelvic pain',
    text: 'Do you experience pelvic pain often or very often?',
    help: 'Pain in the lower abdomen / pelvis, in your teen years or now.',
    options: [
      { label: 'No / rarely', value: 'no', points: 0 },
      { label: 'Yes — often or very often', value: 'yes', points: 1 },
    ],
  },
  {
    id: 'soughtTreatment',
    section: 'Pelvic pain',
    text: 'Have you ever sought treatment (seen a doctor or nurse) for pelvic pain?',
    options: [
      { label: 'No', value: 'no', points: 0 },
      { label: 'Yes', value: 'yes', points: 1 },
    ],
  },
  {
    id: 'tookPainkillers',
    section: 'Pelvic pain',
    text: 'Have you taken painkillers for pelvic pain?',
    options: [
      { label: 'No', value: 'no', points: 0 },
      { label: 'Yes', value: 'yes', points: 1 },
    ],
  },
  {
    id: 'heavyFlow',
    section: 'Periods',
    text: 'Do you have heavy menstrual bleeding?',
    help: 'If your bleeding is light because of hormonal birth control, choose “On contraception.”',
    options: [
      { label: 'No', value: 'no', points: 0 },
      { label: 'Yes', value: 'yes', points: 1 },
      { label: 'On contraception (bleeding is suppressed)', value: 'contraception', points: 0 },
    ],
  },
  {
    id: 'painfulPeriods',
    section: 'Periods',
    text: 'Do you (or did you by age 19) have painful periods?',
    options: [
      { label: 'No', value: 'no', points: 0 },
      { label: 'Yes', value: 'yes', points: 1 },
    ],
  },
  {
    id: 'familyHistory',
    section: 'Family',
    text: 'Does a blood relative have endometriosis (mother, sister, grandmother, aunt, or cousin, on either side)?',
    options: [
      { label: 'No / unknown', value: 'no', points: 0 },
      { label: 'Yes', value: 'yes', points: 1 },
    ],
  },
];

export const SAFE_MAX = SAFE_QUESTIONS.length; // 6

export const SAFE_LEVELS = {
  lower: {
    key: 'lower',
    label: 'Lower risk (score under 2)',
    headline: 'Your answers place you below the SAFE referral threshold.',
    body:
      'Your score is under 2. Because this tool catches only about half to two-thirds of ' +
      'cases, a score under 2 does NOT rule out endometriosis. If you have ongoing or ' +
      'worsening pain, still talk with a healthcare provider.',
  },
  higher: {
    key: 'higher',
    label: 'Higher risk (score 2 or more)',
    headline: 'Your answers meet the SAFE threshold that suggests a referral conversation.',
    body:
      'Your score is 2 or more. The SAFE tool was designed so that this level should prompt ' +
      'a conversation about endometriosis with a healthcare provider, and referral where ' +
      'appropriate. Bringing this result to a visit may help.',
  },
};

/**
 * Compute the SAFE score from an answers object.
 * @param {Object} answers - map of questionId -> selected option value
 */
export function computeSafeScore(answers) {
  let score = 0;
  let answeredCount = 0;
  for (const q of SAFE_QUESTIONS) {
    const value = answers?.[q.id];
    if (value === undefined || value === null) continue;
    const opt = q.options.find((o) => o.value === value);
    if (opt) {
      score += opt.points;
      answeredCount += 1;
    }
  }
  const levelKey = score >= SAFE_CUTPOINT ? 'higher' : 'lower';
  return {
    score,
    maxScore: SAFE_MAX,
    level: SAFE_LEVELS[levelKey],
    levelKey,
    answeredCount,
    totalCount: SAFE_QUESTIONS.length,
  };
}
