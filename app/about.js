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
          This tool is based on the questionnaire-based endometriosis screening approach
          described by Chapron and colleagues. Their research showed that answers to a set
          of symptom and history questions can identify people who are more likely to have
          endometriosis and who may benefit from specialist evaluation.
        </Text>
        <Text style={styles.p}>
          You answer {QUESTIONS.length} questions about menstrual pain, pelvic pain,
          cyclic symptoms, and personal and family history. Each answer contributes points,
          and the total (out of {MAX_SCORE}) places you into a likelihood band.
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
          The thresholds ({THRESHOLDS.low} / {THRESHOLDS.high} / {THRESHOLDS.veryHigh}) come
          from the validated screening study. The point weights used here are a transparent
          approximation of the study’s markers, scaled to those thresholds; they are not the
          study’s exact proprietary coefficients.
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
