import React, { useMemo, useState } from 'react';
import { Text, View, ScrollView, StyleSheet, Pressable, TextInput } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Card, PrimaryButton, SecondaryButton, SectionLabel } from '../src/components/ui';
import { Disclaimer } from '../src/components/Disclaimer';
import { colors, spacing, radius, font } from '../src/theme';
import {
  FAUCONNIER_QUESTIONS,
  FAUCONNIER_CITATION,
  FAUCONNIER_RULES,
  computeFauconnier,
} from '../src/data/fauconnierScore';

const LEVEL_COLORS = {
  ruleOut: { color: colors.riskLow, bg: colors.riskLowBg },
  intermediate: { color: colors.riskModerate, bg: colors.riskModerateBg },
  ruleIn: { color: colors.riskVeryHigh, bg: colors.riskVeryHighBg },
};

export default function Fauconnier() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [answers, setAnswers] = useState({});
  const [age, setAge] = useState('');
  const [result, setResult] = useState(null);

  const answeredCount = useMemo(
    () => FAUCONNIER_QUESTIONS.filter((q) => answers[q.id] !== undefined).length,
    [answers]
  );
  const allAnswered = answeredCount === FAUCONNIER_QUESTIONS.length;
  const ageValid = parseInt(age, 10) > 0;
  const canSubmit = allAnswered && ageValid;

  const setAnswer = (id, value) => setAnswers((p) => ({ ...p, [id]: value }));

  const sections = useMemo(() => {
    const map = new Map();
    FAUCONNIER_QUESTIONS.forEach((q) => {
      if (!map.has(q.section)) map.set(q.section, []);
      map.get(q.section).push(q);
    });
    return Array.from(map.entries());
  }, []);

  const submit = () => setResult(computeFauconnier(answers, age));

  if (result && result.hasAge) {
    const lc = LEVEL_COLORS[result.levelKey];
    return (
      <ScrollView
        style={styles.screen}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xxl }]}
      >
        <Card style={[styles.resultCard, { borderColor: lc.color }]}>
          <View style={[styles.pill, { backgroundColor: lc.bg }]}>
            <Text style={[styles.pillText, { color: lc.color }]}>{result.level.label}</Text>
          </View>
          <View style={styles.scoreRow}>
            <Text style={[styles.score, { color: lc.color }]}>{result.percent}%</Text>
            <Text style={styles.scoreMax}> estimated probability</Text>
          </View>
          <Text style={styles.headline}>{result.level.headline}</Text>
          <Text style={styles.body}>{result.level.body}</Text>
          <Text style={styles.ruleNote}>
            Rule-out threshold {Math.round(FAUCONNIER_RULES.ruleOut * 100)}% · rule-in threshold{' '}
            {Math.round(FAUCONNIER_RULES.ruleIn * 100)}%.
          </Text>
        </Card>

        <Disclaimer variant="block" />

        <Card style={styles.nextCard}>
          <Text style={styles.nextTitle}>What you can do next</Text>
          <Text style={styles.nextItem}>• Talk with a gynecologist or endometriosis specialist.</Text>
          <Text style={styles.nextItem}>• Bring this result and your symptom history to the visit.</Text>
          <PrimaryButton
            title="Find a specialist near me"
            onPress={() => router.push('/find-care')}
            style={{ marginTop: spacing.md }}
          />
          <SecondaryButton
            title="Retake"
            onPress={() => { setResult(null); setAnswers({}); }}
          />
        </Card>

        <Text style={styles.citation}>Based on: {FAUCONNIER_CITATION}</Text>
      </ScrollView>
    );
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xxl }]}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.intro}>
        A detailed 21-question check (the ENDOPAIN-4D short form). It estimates your probability
        of endometriosis and sorts you into a rule-out, intermediate, or rule-in group. Answer
        yes or no to each.
      </Text>
      {/* No disclaimer here — shown at the screening entry point instead. */}

      <Card style={styles.qCard}>
        <SectionLabel>About you</SectionLabel>
        <Text style={styles.qText}>How old are you?</Text>
        <Text style={styles.qHelp}>Age is part of this score, so it’s required here.</Text>
        <TextInput
          value={age}
          onChangeText={(t) => setAge(t.replace(/[^0-9]/g, '').slice(0, 2))}
          placeholder="e.g. 31"
          placeholderTextColor={colors.textFaint}
          keyboardType="number-pad"
          inputMode="numeric"
          maxLength={2}
          style={styles.ageInput}
          accessibilityLabel="Age in years"
        />
      </Card>

      {sections.map(([section, qs]) => (
        <View key={section} style={styles.section}>
          <SectionLabel>{section}</SectionLabel>
          {qs.map((q) => {
            const val = answers[q.id];
            return (
              <Card key={q.id} style={styles.qCard}>
                <Text style={styles.qText}>{q.text}</Text>
                <View style={styles.yesNoRow}>
                  {[
                    { label: 'No', value: 'no' },
                    { label: 'Yes', value: 'yes' },
                  ].map((opt) => {
                    const selected = val === opt.value;
                    return (
                      <Pressable
                        key={opt.value}
                        onPress={() => setAnswer(q.id, opt.value)}
                        style={[styles.yesNo, selected && styles.yesNoSelected]}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                      >
                        <Text style={[styles.yesNoText, selected && styles.yesNoTextSelected]}>
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </Card>
            );
          })}
        </View>
      ))}

      <PrimaryButton
        title={
          canSubmit
            ? 'See my result'
            : !ageValid
            ? 'Enter your age to continue'
            : `Answer all ${FAUCONNIER_QUESTIONS.length} to continue`
        }
        onPress={submit}
        disabled={!canSubmit}
        style={{ marginTop: spacing.md }}
      />
      <Text style={styles.progressNote}>
        {answeredCount} of {FAUCONNIER_QUESTIONS.length} answered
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
  ageInput: {
    marginTop: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: 12,
    paddingHorizontal: spacing.md,
    fontSize: font.body,
    color: colors.text,
    backgroundColor: colors.surface,
    maxWidth: 140,
  },
  yesNoRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  yesNo: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
  },
  yesNoSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  yesNoText: { color: colors.text, fontSize: font.body, fontWeight: '700' },
  yesNoTextSelected: { color: colors.primaryDark },
  progressNote: {
    color: colors.textFaint,
    fontSize: font.tiny,
    textAlign: 'center',
    marginTop: spacing.sm,
  },
  // Result view
  resultCard: { borderWidth: 2, gap: spacing.md },
  pill: { alignSelf: 'flex-start', paddingVertical: 6, paddingHorizontal: spacing.md, borderRadius: radius.pill },
  pillText: { fontSize: font.small, fontWeight: '800' },
  scoreRow: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap' },
  score: { fontSize: 44, fontWeight: '800' },
  scoreMax: { fontSize: font.small, color: colors.textFaint, fontWeight: '600' },
  headline: { color: colors.text, fontSize: font.h3, fontWeight: '800', lineHeight: 24 },
  body: { color: colors.textMuted, fontSize: font.small, lineHeight: 22 },
  ruleNote: { color: colors.textFaint, fontSize: font.tiny, lineHeight: 17 },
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
