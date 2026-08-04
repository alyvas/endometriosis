import React from 'react';
import { Text, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Card, PrimaryButton, PageHeader } from '../src/components/ui';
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
      <PageHeader
        kicker="SYMPTOM SCREENING"
        title="Symptom screening"
        sub="A short, private questionnaire based on published endometriosis screening research, followed by guidance on what to do next."
      />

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
  card: { gap: spacing.sm },
});
