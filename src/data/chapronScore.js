/**
 * Chapron questionnaire-based endometriosis screening score.
 *
 * ---------------------------------------------------------------------------
 * SOURCE — EXACT VALIDATED MODEL
 * ---------------------------------------------------------------------------
 * This implements "Score 1" exactly as published in:
 *
 *   Chapron C, et al. "A new validated screening method for endometriosis
 *   diagnosis based on patient questionnaires." eClinicalMedicine. 2022;44:101263.
 *
 * The authors dichotomized each predictor (0 or 1), took the beta coefficients
 * from the multivariable logistic regression, rounded them and multiplied by
 * ten, and summed. Score 1 (8 variables, C-index 0.81) is defined as:
 *
 *   Score 1 = (family history of endometriosis  × 14)
 *           + (VAS GI symptoms ≥ 5              × 14)
 *           + (VAS urinary tract symptoms ≥ 1   × 12)
 *           + (VAS dysmenorrhea ≥ 6             × 11)
 *           + (BMI < 22                          × 7)
 *           + (primary infertility               × 6)
 *           + (VAS deep dyspareunia ≥ 3          × 6)
 *           + (regular cycles < 28 days          × 4)
 *
 * Validated risk thresholds:
 *   - score < 11  => low risk   (sensitivity 91%)
 *   - score >= 18 => high risk  (specificity 75%, sensitivity 73%)
 *   - score >= 25 => very high risk (specificity 91%)
 *
 * (The paper also defines "Score 2", a 5-variable variant that minimizes
 * patient pain self-evaluation — family history ×17, primary infertility ×5,
 * BMI < 22 ×7, regular cycles < 28 days ×2, VAS dysmenorrhea ≥6 ×17, with
 * thresholds <7 / >=17 / >=24, C-index 0.75. Score 1 is the better performer
 * and is used here.)
 *
 * IMPORTANT CONTEXT: the score was derived in a referral-center surgical
 * population of symptomatic patients under ~42 who underwent operative
 * evaluation (cases histologically confirmed). Performance in a broad,
 * lower-prevalence, community/self-screening setting is expected to be lower.
 * This is a risk-stratification aid, NOT a diagnostic test. Only a licensed
 * medical provider can diagnose endometriosis.
 * ---------------------------------------------------------------------------
 */

export const SCORE_VERSION = 'chapron-score1-exact-1.0';

export const CITATION =
  'Chapron C, et al. A new validated screening method for endometriosis ' +
  'diagnosis based on patient questionnaires. eClinicalMedicine. 2022;44:101263.';

// Validated Score 1 thresholds.
export const THRESHOLDS = {
  low: 11, // score < 11  => low risk
  high: 18, // score >= 18 => high risk
  veryHigh: 25, // score >= 25 => very high risk
};

/**
 * Questions. Each has:
 *  - id, section, text, help
 *  - type: 'choice' (radio) or 'bmi' (height/weight -> BMI < 22 flag)
 *  - options: { label, value, points } — for 'bmi', the UI sets the value to
 *    one of these based on the computed BMI, so scoring stays uniform.
 *
 * The VAS items are dichotomized at the exact published cut-points, so the
 * answer bands below split precisely where the score does.
 */
export const QUESTIONS = [
  {
    id: 'dysmenorrhea',
    section: 'Menstrual pain',
    type: 'choice',
    text: 'At its worst, how severe is your menstrual (period) pain on a 0–10 scale?',
    help: '0 = no pain, 10 = worst pain imaginable. Scores of 6 or more count toward the total.',
    options: [
      { label: 'None (0)', value: '0', points: 0 },
      { label: 'Mild (1–3)', value: '1-3', points: 0 },
      { label: 'Moderate (4–5)', value: '4-5', points: 0 },
      { label: 'Severe (6–10)', value: '6-10', points: 11 },
    ],
  },
  {
    id: 'dyspareunia',
    section: 'Pelvic pain',
    type: 'choice',
    text: 'Do you feel deep pelvic pain during or after sex? Rate it 0–10.',
    help: '0 = none, 10 = worst. Scores of 3 or more count toward the total.',
    options: [
      { label: 'None / not applicable (0)', value: '0', points: 0 },
      { label: 'Mild (1–2)', value: '1-2', points: 0 },
      { label: 'Moderate to severe (3–10)', value: '3-10', points: 6 },
    ],
  },
  {
    id: 'giSymptoms',
    section: 'Cyclic symptoms',
    type: 'choice',
    text: 'Around your period, how severe are gut symptoms (painful bowel movements, cramping, bloating, diarrhea)? Rate 0–10.',
    help: 'Symptoms that track your cycle. Scores of 5 or more count toward the total.',
    options: [
      { label: 'None (0)', value: '0', points: 0 },
      { label: 'Mild (1–4)', value: '1-4', points: 0 },
      { label: 'Moderate to severe (5–10)', value: '5-10', points: 14 },
    ],
  },
  {
    id: 'urinarySymptoms',
    section: 'Cyclic symptoms',
    type: 'choice',
    text: 'Around your period, do you have any urinary symptoms (pain passing urine, urgency, or blood)?',
    help: 'Any cyclic urinary symptom (a rating of 1 or more) counts toward the total.',
    options: [
      { label: 'None (0)', value: '0', points: 0 },
      { label: 'Yes — any (1–10)', value: '1-10', points: 12 },
    ],
  },
  {
    id: 'cycleLength',
    section: 'Menstrual history',
    type: 'choice',
    text: 'Are your periods regular and typically shorter than 28 days apart?',
    help: 'Cycle length is counted from the first day of one period to the first day of the next.',
    options: [
      { label: 'No — 28 days or longer, or irregular', value: 'no', points: 0 },
      { label: 'Yes — regular and under 28 days', value: 'yes', points: 4 },
    ],
  },
  {
    id: 'infertility',
    section: 'History',
    type: 'choice',
    text: 'Have you tried to become pregnant for more than 12 months without success, without ever having been pregnant?',
    help: 'This describes primary infertility.',
    options: [
      { label: 'No / not applicable', value: 'no', points: 0 },
      { label: 'Yes', value: 'yes', points: 6 },
    ],
  },
  {
    id: 'familyHistory',
    section: 'History',
    type: 'choice',
    text: 'Has your mother or a sister been diagnosed with endometriosis?',
    help: 'A first-degree family history.',
    options: [
      { label: 'No / unknown', value: 'no', points: 0 },
      { label: 'Yes', value: 'yes', points: 14 },
    ],
  },
  {
    id: 'bmi',
    section: 'About you',
    type: 'bmi',
    text: 'Your height and weight',
    help: 'Used only to check whether your BMI is under 22, which the score counts. You can skip this.',
    // The BMI input sets the answer to one of these values based on computed BMI.
    options: [
      { label: 'BMI under 22', value: 'under', points: 7 },
      { label: 'BMI 22 or higher', value: 'over', points: 0 },
      { label: 'Prefer not to say', value: 'skip', points: 0 },
    ],
  },
];

// Maximum achievable score, computed from the options so it stays in sync (74).
export const MAX_SCORE = QUESTIONS.reduce(
  (sum, q) => sum + Math.max(...q.options.map((o) => o.points)),
  0
);

export const RISK_LEVELS = {
  low: {
    key: 'low',
    label: 'Lower likelihood',
    headline: 'Your answers suggest a lower likelihood of endometriosis.',
    body:
      'Your responses fall below the screening threshold associated with elevated risk. ' +
      'This is not a guarantee that you do not have endometriosis. If your symptoms ' +
      'persist, worsen, or interfere with your life, talk with a healthcare provider.',
  },
  moderate: {
    key: 'moderate',
    label: 'Intermediate likelihood',
    headline: 'Your answers suggest an intermediate likelihood of endometriosis.',
    body:
      'Several of your symptoms are associated with endometriosis. Consider discussing ' +
      'these results with a gynecologist or endometriosis specialist, especially if your ' +
      'symptoms affect your daily life.',
  },
  high: {
    key: 'high',
    label: 'Higher likelihood',
    headline: 'Your answers suggest a higher likelihood of endometriosis.',
    body:
      'Your responses match a pattern that screening research links to a higher chance of ' +
      'endometriosis. We strongly encourage you to consult a gynecologist or endometriosis ' +
      'specialist for a proper evaluation.',
  },
  veryHigh: {
    key: 'veryHigh',
    label: 'Much higher likelihood',
    headline: 'Your answers suggest a much higher likelihood of endometriosis.',
    body:
      'Your responses strongly match the screening pattern associated with endometriosis. ' +
      'Please seek an evaluation with a gynecologist or endometriosis specialist. Bringing ' +
      'these results to your appointment may help start the conversation.',
  },
};

// Short labels for the per-factor breakdown shown on the results screen.
export const FACTOR_LABELS = {
  familyHistory: 'Family history of endometriosis',
  giSymptoms: 'Cyclic gut symptoms (VAS ≥ 5)',
  urinarySymptoms: 'Cyclic urinary symptoms',
  dysmenorrhea: 'Severe menstrual pain (VAS ≥ 6)',
  bmi: 'BMI under 22',
  infertility: 'Primary infertility',
  dyspareunia: 'Deep pain with sex (VAS ≥ 3)',
  cycleLength: 'Regular cycles under 28 days',
};

/**
 * Per-factor breakdown of the score, sorted by each factor's maximum weight.
 * @returns {Array<{id, label, points, max, active, answered}>}
 */
export function getContributions(answers) {
  return QUESTIONS.map((q) => {
    const value = answers?.[q.id];
    const opt = q.options.find((o) => o.value === value);
    const points = opt ? opt.points : 0;
    const max = Math.max(...q.options.map((o) => o.points));
    return {
      id: q.id,
      label: FACTOR_LABELS[q.id] || q.section,
      points,
      max,
      active: points > 0,
      answered: value !== undefined && value !== null,
    };
  }).sort((a, b) => b.max - a.max);
}

/**
 * Applicability caveat based on the user's age relative to the study
 * population (symptomatic patients under ~42; not validated in adolescents).
 * @returns {{tone:'warn'|'info', text:string}|null}
 */
export function applicabilityNote(age) {
  const a = parseInt(age, 10);
  if (!a || Number.isNaN(a)) return null;
  if (a < 18) {
    return {
      tone: 'warn',
      text:
        'This score was developed and validated in adults. It has not been validated in ' +
        'people under 18, and adolescent endometriosis can present differently. Please ' +
        'discuss your symptoms with an adolescent gynecology provider, and treat this ' +
        'result as general information only.',
    };
  }
  if (a > 42) {
    return {
      tone: 'info',
      text:
        'This score was derived mainly in patients under about 42. If you are older, ' +
        'interpret the result with extra caution and discuss it with your provider.',
    };
  }
  return null;
}

/**
 * Compute BMI from height/weight in either unit system.
 * @returns {number|null} BMI, or null if inputs are incomplete/invalid.
 */
export function computeBmi({ system, cm, kg, ft, inch, lb }) {
  if (system === 'metric') {
    const h = parseFloat(cm);
    const w = parseFloat(kg);
    if (!h || !w || h <= 0 || w <= 0) return null;
    const m = h / 100;
    return w / (m * m);
  }
  // imperial
  const totalInches = (parseFloat(ft) || 0) * 12 + (parseFloat(inch) || 0);
  const w = parseFloat(lb);
  if (!totalInches || !w || totalInches <= 0 || w <= 0) return null;
  return (703 * w) / (totalInches * totalInches);
}

/**
 * Compute the score and risk level from an answers object.
 * @param {Object} answers - map of questionId -> selected option value
 */
export function computeScore(answers) {
  let score = 0;
  let answeredCount = 0;

  for (const q of QUESTIONS) {
    const value = answers?.[q.id];
    if (value === undefined || value === null) continue;
    const option = q.options.find((o) => o.value === value);
    if (option) {
      score += option.points;
      answeredCount += 1;
    }
  }

  let levelKey;
  if (score >= THRESHOLDS.veryHigh) levelKey = 'veryHigh';
  else if (score >= THRESHOLDS.high) levelKey = 'high';
  else if (score >= THRESHOLDS.low) levelKey = 'moderate';
  else levelKey = 'low';

  return {
    score,
    maxScore: MAX_SCORE,
    level: RISK_LEVELS[levelKey],
    levelKey,
    answeredCount,
    totalCount: QUESTIONS.length,
  };
}
