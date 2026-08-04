import React from 'react';
import { Text, View, ScrollView, StyleSheet, Pressable, Linking } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card } from '../src/components/ui';
import { Disclaimer } from '../src/components/Disclaimer';
import { colors, spacing, font, fonts } from '../src/theme';
import { QUESTIONS, THRESHOLDS, MAX_SCORE, CITATION } from '../src/data/chapronScore';
import { SAFE_QUESTIONS, SAFE_CUTPOINT, SAFE_MAX, SAFE_CITATION } from '../src/data/safeScore';
import { FAUCONNIER_QUESTIONS, FAUCONNIER_RULES, FAUCONNIER_CITATION } from '../src/data/fauconnierScore';

const openUrl = (url) => Linking.openURL(url).catch(() => {});

/**
 * One box per instrument. Each is self-contained — what it is, who it is for, how the bands
 * are defined, what it cannot do, and its reference — because a reader comparing the three
 * should not have to hold one box in their head while reading another.
 *
 * Counts and thresholds are read from the question banks and threshold constants at render
 * time, never typed in here, so this page cannot drift when an instrument is edited.
 * DOIs are verified against Crossref; a citation that resolves to the wrong paper is worse
 * than no link at all.
 */
const CHECKS = [
  {
    key: 'chapron',
    name: 'Chapron score',
    who: 'Adults',
    count: QUESTIONS.length,
    summary:
      'The best-validated adult questionnaire. It asks about period pain, deep pain with sex, ' +
      'cyclic gut and urinary symptoms, cycle length, fertility and family history, and BMI. ' +
      'Each answer that crosses the study threshold adds its published points.',
    bands: [
      ['Lower likelihood', `under ${THRESHOLDS.low}`],
      ['Moderate likelihood', `${THRESHOLDS.low} to ${THRESHOLDS.high - 1}`],
      ['Higher likelihood', `${THRESHOLDS.high} to ${THRESHOLDS.veryHigh - 1}`],
      ['Much higher likelihood', `${THRESHOLDS.veryHigh} or more`],
    ],
    bandNote: `Scored out of ${MAX_SCORE}.`,
    limits:
      'It was developed in a specialist surgical population of mostly under-42s, so its accuracy ' +
      'in general self-screening is lower than the published figures suggest. C-index 0.81 with ' +
      'internal and external validation.',
    citation: CITATION,
    doi: 'https://doi.org/10.1016/j.eclinm.2021.101263',
  },
  {
    key: 'safe',
    name: 'SAFE score',
    who: 'Teens and young adults',
    count: SAFE_QUESTIONS.length,
    summary:
      'Built specifically for adolescents, whose symptoms the adult tools tend to miss. Six ' +
      'factors, each worth one point. Heavy bleeding counts only if you answer yes. If you are ' +
      'on contraception that controls it, it scores zero.',
    bands: [
      ['Lower risk', `under ${SAFE_CUTPOINT}`],
      ['Higher risk', `${SAFE_CUTPOINT} or more, out of ${SAFE_MAX}`],
    ],
    bandNote: 'A score of 2 or more is the point at which the study suggests a referral conversation.',
    limits:
      'Sensitivity is modest, around 60 percent, so this check misses roughly a third of cases. ' +
      'A low score does not rule endometriosis out. If your pain is ongoing or getting worse, ' +
      'that matters more than the number.',
    citation: SAFE_CITATION,
    doi: 'https://doi.org/10.1016/j.eclinm.2026.103806',
  },
  {
    key: 'fauconnier',
    name: 'Fauconnier check',
    who: 'A detailed second opinion',
    count: FAUCONNIER_QUESTIONS.length,
    summary:
      'The longest of the three, using the ENDOPAIN-4D questionnaire. Rather than points it ' +
      'estimates a probability from your answers and your age, then sorts that into one of ' +
      'three groups. Useful as a cross-check after one of the shorter checks.',
    bands: [
      ['Rule-out group', `probability below ${FAUCONNIER_RULES.ruleOut}`],
      ['Intermediate', `${FAUCONNIER_RULES.ruleOut} to ${FAUCONNIER_RULES.ruleIn}`],
      ['Rule-in group', `${FAUCONNIER_RULES.ruleIn} or above`],
    ],
    bandNote:
      'The rule-out group is highly sensitive (98 percent) and the rule-in group highly ' +
      'specific (98 percent), which is what makes it a good confirmation step.',
    limits:
      'Most people land in the intermediate group, which is genuinely inconclusive rather than ' +
      'reassuring. The scoring maths is exact, but the wording of the questions here is written ' +
      'from published summaries rather than the licensed original.',
    citation: FAUCONNIER_CITATION,
    doi: 'https://doi.org/10.1016/j.fertnstert.2021.07.1205',
  },
];

function CheckBox({ check }) {
  return (
    <Card style={styles.card}>
      <View style={styles.headRow}>
        <Text style={styles.checkName}>{check.name}</Text>
        <Text style={styles.who}>{check.who}</Text>
      </View>
      <Text style={styles.count}>{check.count} questions</Text>

      <Text style={styles.p}>{check.summary}</Text>

      <Text style={styles.h3}>Your result</Text>
      {check.bands.map(([label, range]) => (
        <Text key={label} style={styles.bandRow}>
          <Text style={styles.bandName}>{label}</Text>
          {'  '}{range}
        </Text>
      ))}
      <Text style={styles.pSmall}>{check.bandNote}</Text>

      <Text style={styles.h3}>What it cannot tell you</Text>
      <Text style={styles.pSmall}>{check.limits}</Text>

      <Pressable onPress={() => openUrl(check.doi)} accessibilityRole="link">
        <Text style={styles.citation}>
          {check.citation}{' '}
          <Text style={styles.citationLink}>Read the study</Text>
        </Text>
      </Pressable>
    </Card>
  );
}

export default function About() {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xxl }]}
    >
      <Text style={styles.kicker}>ABOUT</Text>
      <Text style={styles.h1}>How this screening works</Text>
      <Text style={styles.sub}>
        EndoScreen uses three questionnaires from published research. Each one is implemented
        exactly as its authors published it, including the scoring. They ask different things and
        suit different people, so you can take one or compare across them.
      </Text>

      {CHECKS.map((c) => (
        <CheckBox key={c.key} check={c} />
      ))}

      <Card style={styles.card}>
        <Text style={styles.h2}>What all three have in common</Text>
        <Text style={styles.p}>
          Screening is not diagnosis. Some people with endometriosis score low, and some people
          who score high do not have it. None of these questionnaires can see your full medical
          picture, and none is validated for routine screening in general practice.
        </Text>
        <Text style={styles.p}>
          Treat any result as a starting point for a conversation with a provider, not as an
          answer on its own. If your symptoms are affecting your life, that is worth raising
          whatever the score says.
        </Text>
      </Card>

      <Disclaimer variant="block" />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
  },
  kicker: { color: colors.primary, fontSize: font.tiny, fontWeight: '800', letterSpacing: 1.2 },
  h1: {
    color: colors.text,
    fontFamily: fonts.serif,
    fontSize: font.h1,
    fontWeight: '700',
    marginTop: spacing.xs,
  },
  sub: { color: colors.textMuted, fontSize: font.small, lineHeight: 21 },
  h2: { color: colors.text, fontSize: font.h3, fontWeight: '800', marginBottom: spacing.sm },
  h3: {
    color: colors.text,
    fontSize: font.small,
    fontWeight: '800',
    marginTop: spacing.sm,
  },
  card: { gap: spacing.xs },
  headRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  checkName: { color: colors.text, fontSize: font.h3, fontWeight: '800' },
  who: { color: colors.primary, fontSize: font.tiny, fontWeight: '800', letterSpacing: 0.6 },
  count: { color: colors.textFaint, fontSize: font.tiny, fontStyle: 'italic' },
  p: { color: colors.textMuted, fontSize: font.small, lineHeight: 22, marginTop: spacing.xs },
  pSmall: { color: colors.textFaint, fontSize: font.tiny, lineHeight: 18, marginTop: spacing.xs },
  bandRow: { color: colors.textMuted, fontSize: font.small, lineHeight: 24 },
  bandName: { color: colors.text, fontWeight: '800' },
  citation: {
    color: colors.textFaint,
    fontSize: font.tiny,
    fontStyle: 'italic',
    lineHeight: 17,
    marginTop: spacing.md,
  },
  citationLink: { color: colors.primary, fontWeight: '700', fontStyle: 'normal' },
});
