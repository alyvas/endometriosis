import React from 'react';
import { Text, View, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card } from '../src/components/ui';
import { Disclaimer } from '../src/components/Disclaimer';
import { colors, spacing, font } from '../src/theme';
import { QUESTIONS, THRESHOLDS, MAX_SCORE, CITATION } from '../src/data/chapronScore';

export default function About() {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xxl }]}
    >
      <Text style={styles.h1}>How this screening works</Text>

      <Card style={styles.card}>
        <Text style={styles.p}>
          This tool implements the questionnaire-based endometriosis screening score
          (“Score 1”) published by Chapron and colleagues. Their research showed that
          answers to a set of symptom and history questions can identify people who are
          more likely to have endometriosis and who may benefit from specialist evaluation.
        </Text>
        <Text style={styles.p}>
          You answer {QUESTIONS.length} questions covering menstrual pain, deep pain with
          sex, cyclic gut and urinary symptoms, cycle length, fertility history, family
          history, and BMI. Each item contributes the study’s published points when it
          crosses the study’s threshold, and the total (out of {MAX_SCORE}) places you into
          a likelihood band.
        </Text>
      </Card>

      <Card style={styles.card}>
        <Text style={styles.h2}>How the bands are defined</Text>
        <Text style={styles.bandRow}>
          <Text style={styles.bandName}>Lower likelihood</Text> — score below {THRESHOLDS.low}
        </Text>
        <Text style={styles.bandRow}>
          <Text style={styles.bandName}>Moderate likelihood</Text> — {THRESHOLDS.low} to {THRESHOLDS.high - 1}
        </Text>
        <Text style={styles.bandRow}>
          <Text style={styles.bandName}>Higher likelihood</Text> — {THRESHOLDS.high} to {THRESHOLDS.veryHigh - 1}
        </Text>
        <Text style={styles.bandRow}>
          <Text style={styles.bandName}>Much higher likelihood</Text> — {THRESHOLDS.veryHigh} or more
        </Text>
        <Text style={styles.pSmall}>
          The thresholds ({THRESHOLDS.low} / {THRESHOLDS.high} / {THRESHOLDS.veryHigh}) and the
          per-item points are taken directly from the published, internally- and
          externally-validated Score 1 (C-index 0.81). Note the score was developed in a
          specialist surgical population, so its accuracy in a general, self-screening setting
          is expected to be lower — treat the result as a risk estimate, not a diagnosis.
        </Text>
      </Card>

      <Card style={styles.card}>
        <Text style={styles.h2}>Important limits</Text>
        <Text style={styles.p}>
          Screening is not diagnosis. Some people with endometriosis will score low, and
          some people who score high will not have endometriosis. The tool cannot see your
          full medical picture. Use it as a conversation starter with a qualified provider,
          not as a decision by itself.
        </Text>
      </Card>

      <Card style={styles.card}>
        <Text style={styles.h2}>The two scores in this app</Text>
        <Text style={styles.p}>
          This app includes two validated, exactly-implemented scores and routes you by age:
        </Text>
        <Text style={styles.toolName}>Chapron score — adults</Text>
        <Text style={styles.pSmall}>
          The 8-factor score above (C-index 0.81), the best-validated adult tool, with a
          surgical/histologic reference standard and internal + external validation.
        </Text>
        <Text style={styles.toolName}>SAFE score — teens & young adults</Text>
        <Text style={styles.pSmall}>
          A 6-factor score (each factor 1 point; 2 or more suggests a referral conversation)
          built specifically for adolescents and young adults — the group the adult scores were
          never validated in. Note its modest sensitivity: a low score does not rule
          endometriosis out.
        </Text>
        <Text style={styles.h2}>Not yet included</Text>
        <Text style={styles.toolName}>Fauconnier questionnaire</Text>
        <Text style={styles.pSmall}>
          A 21-item tool with very strong rule-in/rule-out numbers. It uses a logistic model
          whose exact coefficients live in an online supplement we don’t yet have, so we have
          not implemented it rather than approximate it. It can be added later as a second
          “confidence check” without changing how this app works.
        </Text>
      </Card>

      <Disclaimer variant="block" />

      <Text style={styles.citation}>Reference: {CITATION}</Text>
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
  h1: { color: colors.text, fontSize: font.h1, fontWeight: '800' },
  h2: { color: colors.text, fontSize: font.h3, fontWeight: '800', marginBottom: spacing.sm },
  card: { gap: spacing.md },
  p: { color: colors.textMuted, fontSize: font.small, lineHeight: 22 },
  pSmall: { color: colors.textFaint, fontSize: font.tiny, lineHeight: 18, marginTop: spacing.sm },
  toolName: {
    color: colors.text,
    fontSize: font.small,
    fontWeight: '800',
    marginTop: spacing.md,
  },
  bandRow: { color: colors.textMuted, fontSize: font.small, lineHeight: 24 },
  bandName: { color: colors.text, fontWeight: '800' },
  citation: {
    color: colors.textFaint,
    fontSize: font.tiny,
    fontStyle: 'italic',
    lineHeight: 17,
    textAlign: 'center',
  },
});
