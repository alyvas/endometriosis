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
        <Text style={styles.h2}>Other screening tools</Text>
        <Text style={styles.p}>
          Chapron isn’t the only endometriosis questionnaire. We chose it because it has the
          strongest overall evidence (a surgical/histologic reference standard with internal
          and external validation). A few others are worth knowing about:
        </Text>
        <Text style={styles.toolName}>Fauconnier questionnaire</Text>
        <Text style={styles.pSmall}>
          A 21-item self-report tool with very strong rule-in/rule-out numbers, but built on a
          smaller, more bias-prone sample without the same external validation.
        </Text>
        <Text style={styles.toolName}>SAFE score (2026)</Text>
        <Text style={styles.pSmall}>
          A newer 6-factor tool designed for adolescents and young adults — a promising fit
          for a group the adult scores were never validated in, but still very new.
        </Text>
        <Text style={styles.pSmall}>
          These use published statistical models whose exact coefficients we don’t yet have on
          hand, so we haven’t added them. They can be layered in later without changing how
          this app works — for example, running a second tool as a confidence check, or using
          an age-appropriate tool for younger users.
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
