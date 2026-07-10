/**
 * Chapron-based endometriosis screening questionnaire and scoring engine.
 *
 * ---------------------------------------------------------------------------
 * IMPORTANT — MEDICAL / IMPLEMENTATION NOTE
 * ---------------------------------------------------------------------------
 * This screening model is adapted from the questionnaire-based endometriosis
 * screening score described by Chapron et al., "A new validated screening
 * method for endometriosis diagnosis based on patient questionnaires,"
 * eClinicalMedicine, 2022 (PMID: 35128372).
 *
 * That study derived a weighted score from clinical markers collected in a
 * pre-operative patient questionnaire and validated three risk thresholds:
 *   - a score < 11  identifies a LOW-risk population (high sensitivity, ~91%)
 *   - a score >= 18 identifies a HIGH-risk population
 *   - a score >= 25 identifies a VERY-HIGH-risk population (high specificity, ~91%)
 *
 * The exact per-item regression coefficients from that paper are not published
 * in an openly reusable form. The point weights below are a transparent,
 * clinically-informed approximation of the SAME validated markers (severe
 * primary dysmenorrhea, absenteeism, NSAID-resistant pain, oral contraceptives
 * prescribed for dysmenorrhea, deep dyspareunia, non-menstrual pelvic pain,
 * cyclic GI/urinary symptoms, family history, etc.), scaled so the published
 * cutoffs (11 / 18 / 25) remain meaningful.
 *
 * The weights and thresholds are centralized in this single file so a
 * clinical team can drop in the exact validated coefficients without touching
 * any UI code. Update SCORE_VERSION whenever the model changes.
 *
 * This tool is a screening aid ONLY. It does not diagnose endometriosis.
 * Only a licensed medical provider can diagnose the condition.
 * ---------------------------------------------------------------------------
 */

export const SCORE_VERSION = 'chapron-adapted-1.0';

export const CITATION =
  'Chapron C, et al. A new validated screening method for endometriosis ' +
  'diagnosis based on patient questionnaires. eClinicalMedicine. 2022;44:101263.';

// Validated score thresholds (see note above).
export const THRESHOLDS = {
  low: 11, // score < 11  => low risk
  high: 18, // score >= 18 => high risk
  veryHigh: 25, // score >= 25 => very high risk
};

/**
 * Each question has:
 *  - id: stable key used for scoring and storage
 *  - section: grouping label
 *  - text: the patient-facing prompt
 *  - help: optional supporting explanation
 *  - options: array of { label, value, points }
 */
export const QUESTIONS = [
  {
    id: 'primaryDysmenorrhea',
    section: 'Menstrual pain',
    text: 'Have you had severe menstrual cramps since your very first periods (as a teenager)?',
    help: 'Early-onset severe period pain (primary dysmenorrhea) is one of the strongest markers.',
    options: [
      { label: 'No', value: 'no', points: 0 },
      { label: 'Somewhat', value: 'somewhat', points: 3 },
      { label: 'Yes, severe since my first periods', value: 'yes', points: 6 },
    ],
  },
  {
    id: 'painSeverity',
    section: 'Menstrual pain',
    text: 'On a scale of 0–10, how intense is your menstrual pain at its worst?',
    help: '0 = no pain, 10 = the worst pain imaginable.',
    options: [
      { label: 'None (0)', value: 'none', points: 0 },
      { label: 'Mild (1–3)', value: 'mild', points: 1 },
      { label: 'Moderate (4–6)', value: 'moderate', points: 3 },
      { label: 'Severe (7–10)', value: 'severe', points: 5 },
    ],
  },
  {
    id: 'absenteeism',
    section: 'Menstrual pain',
    text: 'Do you miss school, work, or daily activities because of menstrual pain?',
    help: 'Absenteeism during periods was a key marker in the screening study.',
    options: [
      { label: 'Never', value: 'never', points: 0 },
      { label: 'Occasionally', value: 'occasionally', points: 2 },
      { label: 'Regularly (almost every cycle)', value: 'regularly', points: 4 },
    ],
  },
  {
    id: 'nsaidResistant',
    section: 'Menstrual pain',
    text: 'Do over-the-counter painkillers (ibuprofen, naproxen, etc.) fail to control your menstrual pain?',
    help: 'Pain that does not respond to NSAIDs is associated with endometriosis.',
    options: [
      { label: 'They control it well', value: 'no', points: 0 },
      { label: 'They help only a little / not at all', value: 'yes', points: 4 },
    ],
  },
  {
    id: 'ocpForPain',
    section: 'History',
    text: 'Were you ever prescribed birth control pills mainly to manage severe period pain?',
    help: 'Especially if this happened during your teenage years.',
    options: [
      { label: 'No', value: 'no', points: 0 },
      { label: 'Yes', value: 'yes', points: 3 },
    ],
  },
  {
    id: 'deepDyspareunia',
    section: 'Pelvic pain',
    text: 'Do you feel deep pelvic pain during or after sexual intercourse?',
    help: 'Deep dyspareunia is a recognized symptom of endometriosis.',
    options: [
      { label: 'Never / not applicable', value: 'never', points: 0 },
      { label: 'Sometimes', value: 'sometimes', points: 2 },
      { label: 'Often', value: 'often', points: 4 },
    ],
  },
  {
    id: 'nonMenstrualPain',
    section: 'Pelvic pain',
    text: 'Do you have pelvic pain at times other than during your period (chronic pelvic pain)?',
    options: [
      { label: 'No', value: 'no', points: 0 },
      { label: 'Yes', value: 'yes', points: 4 },
    ],
  },
  {
    id: 'giSymptoms',
    section: 'Cyclic symptoms',
    text: 'Around your period, do you have painful bowel movements, diarrhea, or bloating that clearly tracks your cycle?',
    options: [
      { label: 'No', value: 'no', points: 0 },
      { label: 'Yes', value: 'yes', points: 3 },
    ],
  },
  {
    id: 'urinarySymptoms',
    section: 'Cyclic symptoms',
    text: 'Around your period, do you have painful urination or blood in your urine that tracks your cycle?',
    options: [
      { label: 'No', value: 'no', points: 0 },
      { label: 'Yes', value: 'yes', points: 3 },
    ],
  },
  {
    id: 'heavyBleeding',
    section: 'Cyclic symptoms',
    text: 'Do you have very heavy menstrual bleeding (soaking through protection, passing large clots)?',
    options: [
      { label: 'No', value: 'no', points: 0 },
      { label: 'Yes', value: 'yes', points: 2 },
    ],
  },
  {
    id: 'infertility',
    section: 'History',
    text: 'Have you tried to conceive for more than 12 months without success?',
    help: 'Difficulty conceiving can be associated with endometriosis.',
    options: [
      { label: 'No / not applicable', value: 'no', points: 0 },
      { label: 'Yes', value: 'yes', points: 3 },
    ],
  },
  {
    id: 'familyHistory',
    section: 'History',
    text: 'Has your mother or a sister been diagnosed with endometriosis?',
    help: 'A first-degree family history increases risk.',
    options: [
      { label: 'No / unknown', value: 'no', points: 0 },
      { label: 'Yes', value: 'yes', points: 3 },
    ],
  },
];

// Maximum achievable score, computed from the options so it stays in sync.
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
    label: 'Moderate likelihood',
    headline: 'Your answers suggest a moderate likelihood of endometriosis.',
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

/**
 * Compute the score and risk level from an answers object.
 * @param {Object} answers - map of questionId -> selected option value
 * @returns {{ score:number, maxScore:number, level:object, levelKey:string,
 *             answeredCount:number, totalCount:number }}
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
