import React, { useMemo, useState } from 'react';
import { Text, View, ScrollView, StyleSheet, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Card, PrimaryButton, SecondaryButton, SectionLabel } from '../src/components/ui';
import { Disclaimer } from '../src/components/Disclaimer';
import { colors, spacing, radius, font } from '../src/theme';
import {
  SAFE_QUESTIONS,
  SAFE_MAX,
  SAFE_CUTPOINT,
  SAFE_CITATION,
  computeSafeScore,
} from '../src/data/safeScore';

export default function Safe() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [answers, setAnswers] = useState({});
  const [result, setResult] = useState(null);

  const answeredCount = useMemo(
    () => SAFE_QUESTIONS.filter((q) => answers[q.id] !== undefined).length,
    [answers]
  );
  const allAnswered = answeredCount === SAFE_QUESTIONS.length;

  const setAnswer = (id, value) => setAnswers((p) => ({ ...p, [id]: value }));

  const sections = useMemo(() => {
    const map = new Map();
    SAFE_QUESTIONS.forEach((q) => {
      if (!map.has(q.section)) map.set(q.section, []);
      map.get(q.section).push(q);
    });
    return Array.from(map.entries());
  }, []);

  const submit = () => setResult(computeSafeScore(answers));

  if (result) {
    const higher = result.levelKey === 'higher';
    const color = higher ? colors.riskHigh : colors.riskLow;
    const bg = higher ? colors.riskHighBg : colors.riskLowBg;
    return (
      <ScrollView
        style={styles.screen}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xxl }]}
      >
        <Card style={[styles.resultCard, { borderColor: color }]}>
          <View style={[styles.pill, { backgroundColor: bg }]}>
            <Text style={[styles.pillText, { color }]}>{result.level.label}</Text>
          </View>
          <View style={styles.scoreRow}>
            <Text style={[styles.score, { color }]}>{result.score}</Text>
            <Text style={styles.scoreMax}> / {SAFE_MAX}</Text>
          </View>
          <Text style={styles.headline}>{result.level.headline}</Text>
          <Text style={styles.body}>{result.level.body}</Text>
        </Card>

        <Disclaimer variant="block" />

        <Card style={styles.nextCard}>
          <Text style={styles.nextTitle}>What you can do next</Text>
          <Text style={styles.nextItem}>• Share this result with a parent/guardian and a healthcare provider.</Text>
          <Text style={styles.nextItem}>• Ask specifically about endometriosis and next steps.</Text>
          <Text style={styles.nextItem}>• Tracking your pain and periods can help the conversation.</Text>
          <PrimaryButton
            title="Find a specialist near me"
            onPress={() => router.push('/find-care')}
            style={{ marginTop: spacing.md }}
          />
          <SecondaryButton title="Retake" onPress={() => { setResult(null); setAnswers({}); }} />
        </Card>

        <Text style={styles.citation}>Based on: {SAFE_CITATION}</Text>
      </ScrollView>
    );
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xxl }]}
    >
      <Text style={styles.intro}>
        The SAFE score is a 6-question screen designed for teenagers and young adults. Answer
        for how things are for you now, or were during your teen years.
      </Text>
      {/* No disclaimer here — shown at the screening entry point instead. */}

      {sections.map(([section, qs]) => (
        <View key={section} style={styles.section}>
          <SectionLabel>{section}</SectionLabel>
          {qs.map((q) => (
            <Card key={q.id} style={styles.qCard}>
              <Text style={styles.qText}>{q.text}</Text>
              {q.help ? <Text style={styles.qHelp}>{q.help}</Text> : null}
              <View style={styles.options}>
                {q.options.map((opt) => {
                  const selected = answers[q.id] === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      onPress={() => setAnswer(q.id, opt.value)}
                      style={[styles.option, selected && styles.optionSelected]}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                    >
                      <View style={[styles.radio, selected && styles.radioSelected]}>
                        {selected ? <View style={styles.radioDot} /> : null}
                      </View>
                      <Text style={[styles.optionText, selected && styles.optionTextSelected]}>
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </Card>
          ))}
        </View>
      ))}

      <PrimaryButton
        title={allAnswered ? 'See my SAFE result' : `Answer all ${SAFE_QUESTIONS.length} to continue`}
        onPress={submit}
        disabled={!allAnswered}
        style={{ marginTop: spacing.md }}
      />
      <Text style={styles.cutNote}>
        A score of {SAFE_CUTPOINT} or more is the study’s threshold for a referral conversation.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: {
    padding: spacing.lg,
    gap: spacing.md,
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
  },
  intro: { color: colors.textMuted, fontSize: font.small, lineHeight: 21 },
  section: { marginTop: spacing.sm, gap: spacing.md },
  qCard: { gap: spacing.sm },
  qText: { color: colors.text, fontSize: font.body, fontWeight: '700', lineHeight: 22 },
  qHelp: { color: colors.textMuted, fontSize: font.small, lineHeight: 19 },
  options: { marginTop: spacing.sm, gap: spacing.sm },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    gap: spacing.md,
  },
  optionSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.textFaint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: { borderColor: colors.primary },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  optionText: { flex: 1, color: colors.text, fontSize: font.small, fontWeight: '600' },
  optionTextSelected: { color: colors.primaryDark },
  cutNote: {
    color: colors.textFaint,
    fontSize: font.tiny,
    textAlign: 'center',
    marginTop: spacing.sm,
    lineHeight: 17,
  },
  // Result view
  resultCard: { borderWidth: 2, gap: spacing.md },
  pill: { alignSelf: 'flex-start', paddingVertical: 6, paddingHorizontal: spacing.md, borderRadius: radius.pill },
  pillText: { fontSize: font.small, fontWeight: '800' },
  scoreRow: { flexDirection: 'row', alignItems: 'baseline' },
  score: { fontSize: 44, fontWeight: '800' },
  scoreMax: { fontSize: font.h3, color: colors.textFaint, fontWeight: '600' },
  headline: { color: colors.text, fontSize: font.h3, fontWeight: '800', lineHeight: 24 },
  body: { color: colors.textMuted, fontSize: font.small, lineHeight: 22 },
  nextCard: { gap: spacing.sm },
  nextTitle: { color: colors.text, fontSize: font.h3, fontWeight: '800', marginBottom: spacing.xs },
  nextItem: { color: colors.textMuted, fontSize: font.small, lineHeight: 22 },
  citation: {
    color: colors.textFaint,
    fontSize: font.tiny,
    fontStyle: 'italic',
    textAlign: 'center',
    lineHeight: 17,
  },
});
