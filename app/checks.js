import React from 'react';
import { Text, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Card, PrimaryButton } from '../src/components/ui';
import { Disclaimer } from '../src/components/Disclaimer';
import { colors, spacing, font, fonts } from '../src/theme';

// The Screening tab lands HERE (owner directive 2026-08-01): ONE general button, plus the
// disclaimer and the on-device guarantee. Choosing between the three instruments happens on
// the NEXT screen (/choose-check).
//
// Why the split: this is the screen where someone decides whether to type symptoms into a
// website at all, so it is the one place the "not a diagnosis" notice and "nothing is saved"
// promise are actually read rather than skimmed past. Presenting three near-identical
// questionnaire buttons here made the first decision look like a menu problem.
export default function Checks() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xxl }]}
    >
      <Text style={styles.kicker}>SYMPTOM SCREENING</Text>
      <Text style={styles.title}>Symptom screening</Text>
      <Text style={styles.sub}>
        A short, private questionnaire based on published endometriosis screening research,
        followed by guidance on what to do next.
      </Text>

      <Card style={styles.card}>
        <PrimaryButton
          title="Check whether your symptoms could be endometriosis"
          onPress={() => router.push('/choose-check')}
        />
        <Disclaimer variant="banner" privacy style={{ marginTop: spacing.sm }} />
      </Card>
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
  card: { gap: spacing.sm },
});
