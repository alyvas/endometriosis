import React from 'react';
import { Text, View, ScrollView, StyleSheet, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Card, PrimaryButton, SecondaryButton } from '../src/components/ui';
import { Disclaimer } from '../src/components/Disclaimer';
import { RiskMeter, levelStyle } from '../src/components/RiskMeter';
import { colors, spacing, radius, font, fonts } from '../src/theme';
import { CITATION, getContributions, applicabilityNote } from '../src/data/chapronScore';
import { useScreening } from '../src/state/ScreeningContext';

export default function Results() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { result, answers, age, reset } = useScreening();

  if (!result) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyText}>
          No results yet. Take the symptom screening to see your estimate.
        </Text>
        <PrimaryButton title="Start the screening" onPress={() => router.replace('/screening')} />
      </View>
    );
  }

  const ls = levelStyle(result.levelKey);
  const contributions = getContributions(answers);
  const activeFactors = contributions.filter((c) => c.active);
  const note = applicabilityNote(age);

  const retake = () => {
    reset();
    router.replace('/screening');
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: insets.bottom + spacing.xxl },
      ]}
    >
      <Card style={[styles.resultCard, { borderColor: ls.color }]}>
        <View style={[styles.levelPill, { backgroundColor: ls.bg }]}>
          <Text style={[styles.levelPillText, { color: ls.color }]}>
            {result.level.label}
          </Text>
        </View>
        <RiskMeter score={result.score} levelKey={result.levelKey} />
        <Text style={styles.headline}>{result.level.headline}</Text>
        <Text style={styles.body}>{result.level.body}</Text>
      </Card>

      {note ? (
        <View style={[styles.noteBox, note.tone === 'warn' ? styles.noteWarn : styles.noteInfo]}>
          <Text style={[styles.noteText, note.tone === 'warn' ? styles.noteTextWarn : styles.noteTextInfo]}>
            {note.text}
          </Text>
          {note.tone === 'warn' ? (
            <Pressable onPress={() => router.push('/safe')} style={styles.noteLinkBtn}>
              <Text style={styles.noteLinkText}>Try the teen &amp; young adult version →</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <Card style={styles.breakdownCard}>
        <Text style={styles.breakdownTitle}>What contributed to your score</Text>
        {activeFactors.length === 0 ? (
          <Text style={styles.breakdownEmpty}>
            None of the scored factors were present in your answers.
          </Text>
        ) : (
          activeFactors.map((c) => (
            <View key={c.id} style={styles.factorRow}>
              <Text style={styles.factorLabel}>{c.label}</Text>
              <Text style={[styles.factorPoints, { color: ls.color }]}>+{c.points}</Text>
            </View>
          ))
        )}
        <View style={styles.factorDivider} />
        <View style={styles.factorRow}>
          <Text style={styles.factorTotalLabel}>Total</Text>
          <Text style={styles.factorTotal}>
            {result.score} / {result.maxScore}
          </Text>
        </View>
        <Text style={styles.breakdownNote}>
          Each factor adds fixed points from the validated model only when it crosses the
          study’s threshold. Factors you left blank were counted as 0.
        </Text>
      </Card>

      <Disclaimer variant="block" />

      <Card style={styles.nextCard}>
        <Text style={styles.nextTitle}>What you can do next</Text>
        <Text style={styles.nextItem}>
          • Talk with a gynecologist or endometriosis specialist about your symptoms.
        </Text>
        <Text style={styles.nextItem}>
          • Consider tracking your symptoms (pain, timing, severity) to share at your visit.
        </Text>
        <Text style={styles.nextItem}>
          • You can bring this result with you — it may help start the conversation.
        </Text>
        <SecondaryButton
          title="🖨  Print / save my result"
          onPress={() => router.push('/results-print')}
          style={{ marginTop: spacing.md }}
        />
        <PrimaryButton
          title="Find a specialist near me"
          onPress={() => router.push('/find-care')}
        />
        <SecondaryButton
          title="Second opinion: detailed 21-question check"
          onPress={() => router.push('/fauconnier')}
        />
        <SecondaryButton title="Retake the screening" onPress={retake} />
      </Card>

      <Text style={styles.citation}>Screening model based on: {CITATION}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    gap: spacing.lg,
    backgroundColor: colors.bg,
  },
  emptyText: {
    color: colors.textMuted,
    fontSize: font.body,
    textAlign: 'center',
    lineHeight: 23,
  },
  resultCard: {
    borderWidth: 2,
    gap: spacing.md,
  },
  levelPill: {
    alignSelf: 'flex-start',
    paddingVertical: 6,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
  },
  levelPillText: {
    fontSize: font.small,
    fontWeight: '800',
  },
  headline: {
    color: colors.text,
    fontFamily: fonts.serif,
    fontSize: font.h2,
    fontWeight: '600',
    lineHeight: 28,
  },
  body: {
    color: colors.textMuted,
    fontSize: font.small,
    lineHeight: 22,
  },
  noteBox: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.lg,
  },
  noteWarn: {
    backgroundColor: colors.riskVeryHighBg,
    borderColor: colors.riskVeryHigh,
  },
  noteInfo: {
    backgroundColor: colors.warningBg,
    borderColor: colors.warningBorder,
  },
  noteText: { fontSize: font.small, lineHeight: 21, fontWeight: '600' },
  noteTextWarn: { color: colors.riskVeryHigh },
  noteTextInfo: { color: colors.warningText },
  noteLinkBtn: { marginTop: spacing.md },
  noteLinkText: { color: colors.riskVeryHigh, fontWeight: '800', fontSize: font.small },
  breakdownCard: {
    gap: spacing.sm,
  },
  breakdownTitle: {
    color: colors.text,
    fontFamily: fonts.serif,
    fontSize: font.h3,
    fontWeight: '600',
    marginBottom: spacing.xs,
  },
  breakdownEmpty: {
    color: colors.textMuted,
    fontSize: font.small,
    lineHeight: 21,
  },
  factorRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 5,
  },
  factorLabel: {
    color: colors.text,
    fontSize: font.small,
    flex: 1,
    paddingRight: spacing.md,
  },
  factorPoints: {
    fontSize: font.body,
    fontWeight: '800',
  },
  factorDivider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: spacing.xs,
  },
  factorTotalLabel: {
    color: colors.text,
    fontSize: font.body,
    fontWeight: '800',
  },
  factorTotal: {
    color: colors.text,
    fontSize: font.body,
    fontWeight: '800',
  },
  breakdownNote: {
    color: colors.textFaint,
    fontSize: font.tiny,
    lineHeight: 17,
    marginTop: spacing.sm,
  },
  nextCard: {
    gap: spacing.sm,
  },
  nextTitle: {
    color: colors.text,
    fontFamily: fonts.serif,
    fontSize: font.h3,
    fontWeight: '600',
    marginBottom: spacing.xs,
  },
  nextItem: {
    color: colors.textMuted,
    fontSize: font.small,
    lineHeight: 22,
  },
  citation: {
    color: colors.textFaint,
    fontSize: font.tiny,
    lineHeight: 17,
    fontStyle: 'italic',
    textAlign: 'center',
  },
});
