import React from 'react';
import { Text, View, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Card, PrimaryButton, SecondaryButton } from '../src/components/ui';
import { Disclaimer } from '../src/components/Disclaimer';
import { RiskMeter, levelStyle } from '../src/components/RiskMeter';
import { colors, spacing, radius, font } from '../src/theme';
import { CITATION } from '../src/data/chapronScore';
import { useScreening } from '../src/state/ScreeningContext';

export default function Results() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { result, reset } = useScreening();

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
        <PrimaryButton
          title="Find a specialist near me"
          onPress={() => router.push('/find-care')}
          style={{ marginTop: spacing.md }}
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
    fontSize: font.h3,
    fontWeight: '800',
    lineHeight: 24,
  },
  body: {
    color: colors.textMuted,
    fontSize: font.small,
    lineHeight: 22,
  },
  nextCard: {
    gap: spacing.sm,
  },
  nextTitle: {
    color: colors.text,
    fontSize: font.h3,
    fontWeight: '800',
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
