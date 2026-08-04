/**
 * Fauconnier ENDOPAIN-4D short-form endometriosis screening model.
 *
 * ---------------------------------------------------------------------------
 * SOURCE — EXACT VALIDATED MODEL
 * ---------------------------------------------------------------------------
 * Implements the "full question set" logistic-regression prediction model from:
 *
 *   Fauconnier A, et al. "Early identification of women with endometriosis by
 *   means of a simple patient-completed questionnaire screening tool: a
 *   diagnostic study." Fertility and Sterility. 2021;116(6):1580-1589.
 *
 * The 21 yes/no items are the short form of the ENDOPAIN-4D questionnaire.
 * The intercept, age coefficient, and per-item coefficients below are taken
 * verbatim from the paper's Supplemental Table 2. Age (in years) enters the
 * model as a continuous term.
 *
 *   logit(p) = INTERCEPT + AGE_COEF * age + Σ (coef_i * item_i)   [item_i ∈ {0,1}]
 *   p        = 1 / (1 + e^(-logit))
 *
 * Two validated classification rules on the predicted probability p:
 *   - RULE-OUT (low risk):  p < 0.11  → sensitivity 98.1%, LR− 0.03
 *   - RULE-IN  (high risk): p ≥ 0.83  → specificity 98.0%, LR+ 30.5
 *   - between 0.11 and 0.83 → intermediate
 *
 * Full-model ROC-AUC 0.95 (0.92 after leave-one-out validation). Derived in a
 * case-control sample (105 cases / 197 controls), so real-world performance in
 * a lower-prevalence setting will be lower and the rule-in group can include
 * false positives. This is a screening aid, NOT a diagnosis.
 *
 * NOTE ON WORDING: the scoring math (coefficients) is exact. The patient-facing
 * question text below is written from the published abridged item descriptors;
 * production use should license the verbatim ENDOPAIN-4D item wording.
 * ---------------------------------------------------------------------------
 */

export const FAUCONNIER_VERSION = 'fauconnier-endopain4d-exact-1.0';

export const FAUCONNIER_CITATION =
  'Fauconnier A, et al. Early identification of women with endometriosis by ' +
  'means of a simple patient-completed questionnaire screening tool: a ' +
  'diagnostic study. Fertil Steril. 2021;116(6):1580-1589.';

export const FAUCONNIER_INTERCEPT = -7.11592;
export const FAUCONNIER_AGE_COEF = 0.07954;

export const FAUCONNIER_RULES = {
  ruleOut: 0.11, // p < 0.11  => low risk
  ruleIn: 0.83, // p >= 0.83 => high risk
};

/**
 * The 21 items, in the four ENDOPAIN-4D subparts, each with its exact
 * Supplemental Table 2 coefficient.
 */
export const FAUCONNIER_QUESTIONS = [
  // Subpart 1 — Spontaneous pelvic pain and dysmenorrhea (items 1–10)
  { id: 'dysmenorrhoea', section: 'Pelvic pain & periods', coef: 0.47058, text: 'Do you have painful periods (menstrual cramps)?' },
  { id: 'nonMenstrualPelvicPain', section: 'Pelvic pain & periods', coef: 1.01086, text: 'Do you have pelvic pain at times other than during your period?' },
  { id: 'intensePain', section: 'Pelvic pain & periods', coef: 0.12454, text: 'Is your pelvic pain intense or severe?' },
  { id: 'worseningPain', section: 'Pelvic pain & periods', coef: 2.06677, text: 'Has your pelvic pain been getting worse over time?' },
  { id: 'painBeforePeriod', section: 'Pelvic pain & periods', coef: 0.41621, text: 'Do you get pain in the days before your period starts?' },
  { id: 'stabbingPain', section: 'Pelvic pain & periods', coef: -0.50397, text: 'Is your pain stabbing in nature?' },
  { id: 'lowerBackPain', section: 'Pelvic pain & periods', coef: -0.23761, text: 'Do you get lower back pain with your pelvic pain or periods?' },
  { id: 'legHipPain', section: 'Pelvic pain & periods', coef: -1.01338, text: 'Does the pain spread to your legs or hips?' },
  { id: 'disablingPain', section: 'Pelvic pain & periods', coef: 1.19157, text: 'Is your pain disabling — does it stop you doing normal activities?' },
  { id: 'painAffectsMobility', section: 'Pelvic pain & periods', coef: 0.36398, text: 'Does the pain affect your ability to move around?' },

  // Subpart 2 — Dyspareunia (items 11–13)
  { id: 'dyspareunia', section: 'Pain with sex', coef: -0.9589, text: 'Do you have pain during sexual intercourse?' },
  { id: 'positionalDyspareunia', section: 'Pain with sex', coef: -0.76672, text: 'Is the pain during sex worse in certain positions?' },
  { id: 'interruptionSex', section: 'Pain with sex', coef: 1.5806, text: 'Does pain ever make you interrupt or avoid sexual intercourse?' },

  // Subpart 3 — Intestinal pain symptoms (items 14–16)
  { id: 'painfulBowel', section: 'Bowel symptoms', coef: 1.09474, text: 'Do you have painful bowel movements, especially around your period?' },
  { id: 'bowelSpasms', section: 'Bowel symptoms', coef: 1.0158, text: 'Do you get bowel spasms or cramping?' },
  { id: 'diarrheaConstipation', section: 'Bowel symptoms', coef: 0.35057, text: 'Do you get diarrhea or constipation linked to your cycle?' },

  // Subpart 4 — Other symptoms (items 17–21)
  { id: 'painUrinating', section: 'Other symptoms', coef: 1.70728, text: 'Do you have pain when urinating (not caused by a urine infection)?' },
  { id: 'bladderPain', section: 'Other symptoms', coef: 0.82828, text: 'Do you have bladder pain or pressure?' },
  { id: 'sciatica', section: 'Other symptoms', coef: -0.90821, text: 'Do you get sciatica-type pain shooting down your leg?' },
  { id: 'rightShoulderPain', section: 'Other symptoms', coef: -0.4595, text: 'Do you get right shoulder pain, especially around your period?' },
  { id: 'infertility', section: 'Other symptoms', coef: 2.25768, text: 'Have you had difficulty getting pregnant (infertility)?' },
];

export const FAUCONNIER_LEVELS = {
  ruleOut: {
    key: 'ruleOut',
    label: 'Lower risk (rule-out)',
    headline: 'Your answers place you in the low-risk (rule-out) group.',
    body:
      'Your estimated probability is below the study’s rule-out threshold, a level with very ' +
      'high sensitivity (few true cases fall here). Endometriosis is unlikely, but not ' +
      'impossible — if symptoms persist or worsen, still see a provider.',
  },
  intermediate: {
    key: 'intermediate',
    label: 'Intermediate',
    headline: 'Your answers fall in the intermediate range.',
    body:
      'Your estimated probability is between the rule-out and rule-in thresholds. This is ' +
      'not reassuring or alarming on its own. Discussing your symptoms with a gynecologist ' +
      'or endometriosis specialist is a reasonable next step.',
  },
  ruleIn: {
    key: 'ruleIn',
    label: 'Higher risk (rule-in)',
    headline: 'Your answers place you in the high-risk (rule-in) group.',
    body:
      'Your estimated probability is at or above the study’s rule-in threshold, a level with ' +
      'very high specificity. We strongly encourage evaluation by a gynecologist or ' +
      'endometriosis specialist. Bringing this result to your appointment may help.',
  },
};

/**
 * Compute the Fauconnier predicted probability and risk band.
 * @param {Object} answers - map of questionId -> 'yes' | 'no'
 * @param {number|string} age - age in years (required by the model)
 * @returns {{ probability:number|null, percent:number|null, level:object|null,
 *             levelKey:string|null, answeredCount:number, totalCount:number,
 *             hasAge:boolean }}
 */
export function computeFauconnier(answers, age) {
  const ageNum = parseFloat(age);
  const hasAge = !Number.isNaN(ageNum) && ageNum > 0;

  let logit = FAUCONNIER_INTERCEPT + (hasAge ? FAUCONNIER_AGE_COEF * ageNum : 0);
  let answeredCount = 0;

  for (const q of FAUCONNIER_QUESTIONS) {
    const value = answers?.[q.id];
    if (value === undefined || value === null) continue;
    answeredCount += 1;
    if (value === 'yes') logit += q.coef;
  }

  if (!hasAge) {
    return {
      probability: null,
      percent: null,
      level: null,
      levelKey: null,
      answeredCount,
      totalCount: FAUCONNIER_QUESTIONS.length,
      hasAge: false,
    };
  }

  const probability = 1 / (1 + Math.exp(-logit));
  let levelKey;
  if (probability >= FAUCONNIER_RULES.ruleIn) levelKey = 'ruleIn';
  else if (probability < FAUCONNIER_RULES.ruleOut) levelKey = 'ruleOut';
  else levelKey = 'intermediate';

  return {
    probability,
    percent: Math.round(probability * 100),
    level: FAUCONNIER_LEVELS[levelKey],
    levelKey,
    answeredCount,
    totalCount: FAUCONNIER_QUESTIONS.length,
    hasAge: true,
  };
}
