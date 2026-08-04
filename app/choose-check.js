import React from 'react';
import { Text, View, ScrollView, StyleSheet, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Card } from '../src/components/ui';
import { colors, spacing, font, fonts } from '../src/theme';
import { QUESTIONS } from '../src/data/chapronScore';
import { FAUCONNIER_QUESTIONS } from '../src/data/fauconnierScore';
import { SAFE_QUESTIONS } from '../src/data/safeScore';

// Step 2 of screening (owner directive 2026-08-01): the general "check my symptoms" button on
// the home page and the Screening tab both land HERE, where you pick which validated
// instrument to take. Splitting the entry point from the choice keeps the first screen a
// single decision ("do I want to do this?") and this one a second, separate decision
// ("which one?") — rather than presenting three similar-looking buttons up front.
//
// Question counts are derived from the question banks themselves, never hardcoded, so they
// cannot drift if an instrument is edited.
const CHECKS = [
  {
    key: 'chapron',
    title: 'Adult check (Chapron)',
    count: QUESTIONS.length,
    blurb: 'Best if you’re roughly 20 or older. About 3 minutes.',
    route: '/screening',
  },
  {
    key: 'fauconnier',
    title: 'Adult check (Fauconnier)',
    count: FAUCONNIER_QUESTIONS.length,
    blurb: 'A detailed pain profile (ENDOPAIN-4D) characterizing pelvic pain and its impact.',
    route: '/fauconnier',
  },
  {
    key: 'safe',
    title: 'Teen & young adult check (SAFE)',
    count: SAFE_QUESTIONS.length,
    blurb: 'Tuned for adolescent symptoms. Best if you’re under about 20.',
    route: '/safe',
  },
];

export default function ChooseCheck() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xxl }]}
    >
      <Text style={styles.kicker}>SYMPTOM SCREENING</Text>
      <Text style={styles.title}>Which check is right for you?</Text>
      <Text style={styles.sub}>
        Each is a published, validated endometriosis screening questionnaire. Pick the one
        that fits — you can take another afterwards.
      </Text>

      {CHECKS.map((c) => (
        <Pressable
          key={c.key}
          onPress={() => router.push(c.route)}
          accessibilityRole="button"
          accessibilityLabel={`${c.title}, ${c.count} questions`}
          style={({ pressed }) => [styles.option, pressed && styles.optionPressed]}
        >
          <Card style={styles.optionCard}>
            <Text style={styles.optionTitle}>{c.title}</Text>
            <Text style={styles.optionCount}>{c.count} questions</Text>
            <Text style={styles.optionBlurb}>{c.blurb}</Text>
          </Card>
        </Pressable>
      ))}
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
    paddingTop: spacing.xl,
  },
  kicker: { color: colors.primary, fontSize: font.tiny, fontWeight: '800', letterSpacing: 1.2 },
  title: {
    color: colors.text,
    fontFamily: fonts.serif,
    fontSize: font.h1,
    fontWeight: '700',
    marginTop: spacing.xs,
  },
  sub: { color: colors.textMuted, fontSize: font.small, lineHeight: 21, marginBottom: spacing.xs },
  option: { borderRadius: 6 },
  optionPressed: { opacity: 0.7 },
  optionCard: { gap: 2 },
  optionTitle: { color: colors.text, fontSize: font.h3, fontWeight: '800' },
  // The question count sits directly under the title, italic, as a quiet cost signal —
  // it is the thing people actually weigh when choosing between three instruments.
  optionCount: { color: colors.textMuted, fontSize: font.small, fontStyle: 'italic' },
  optionBlurb: { color: colors.textMuted, fontSize: font.small, lineHeight: 20, marginTop: spacing.xs },
});
