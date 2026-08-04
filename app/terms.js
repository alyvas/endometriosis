import React from 'react';
import { Text, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Disclaimer } from '../src/components/Disclaimer';
import { colors, spacing, font } from '../src/theme';

export default function Terms() {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xxl }]}
    >
      <Text style={styles.h1}>Terms of use & disclaimer</Text>

      <Disclaimer variant="block" />

      <Text style={styles.h2}>Not a medical device or diagnostic test</Text>
      <Text style={styles.p}>
        EndoScreen (“the app”) is an educational and informational screening aid. It is not
        a medical device, not a diagnostic test, and not a substitute for professional
        medical advice, diagnosis, or treatment. The app does not diagnose endometriosis or
        any other condition, and its results do not confirm or rule out any condition.
      </Text>

      <Text style={styles.h2}>No doctor–patient relationship</Text>
      <Text style={styles.p}>
        Using the app does not create a doctor–patient, provider–patient, or any other
        professional relationship between you and the app or its creators. Only a licensed
        healthcare provider who evaluates you directly can diagnose endometriosis, typically
        through clinical assessment, imaging, and sometimes surgery.
      </Text>

      <Text style={styles.h2}>Always seek professional advice</Text>
      <Text style={styles.p}>
        Always seek the advice of a qualified health provider with any questions you have
        about a medical condition. Never disregard professional medical advice or delay
        seeking it because of something you read or received from this app. If you think you
        may have a medical emergency, or you have severe, sudden, or worsening symptoms,
        call your local emergency number or seek immediate care.
      </Text>

      <Text style={styles.h2}>About the provider directory</Text>
      <Text style={styles.p}>
        Any surgeons, specialists, practices, contact details, and insurance information
        shown in the app are provided for convenience and, in this version, are sample
        demonstration data. Listings do not constitute an endorsement, recommendation, or
        referral of any provider, and they do not guarantee availability, credentials,
        quality of care, network participation, or insurance coverage. You are responsible
        for independently verifying any provider’s licensure, credentials, and current
        insurance participation before relying on this information.
      </Text>

      <Text style={styles.h2}>No warranty</Text>
      <Text style={styles.p}>
        The app and its content are provided “as is” and “as available,” without warranties
        of any kind, whether express or implied, including but not limited to warranties of
        accuracy, completeness, merchantability, fitness for a particular purpose, or
        non-infringement. Screening tools have inherent limitations, including false
        positives and false negatives, and individual results may not reflect your true
        medical status.
      </Text>

      <Text style={styles.h2}>Limitation of liability</Text>
      <Text style={styles.p}>
        To the fullest extent permitted by law, the app, its creators, contributors, and
        affiliates shall not be liable for any direct, indirect, incidental, consequential,
        special, or exemplary damages arising out of or related to your use of, or inability
        to use, the app, its results, or the provider information it contains — including any
        decisions made or actions taken based on that information.
      </Text>

      <Text style={styles.h2}>Privacy</Text>
      <Text style={styles.p}>
        Your questionnaire answers are used to calculate your result on your device during
        your session and are not required to be transmitted to use the core screening. Do
        not enter information you do not wish to provide.
      </Text>

      <Text style={styles.h2}>Your acknowledgement</Text>
      <Text style={styles.p}>
        By using the app, you acknowledge that you have read, understood, and agree to this
        disclaimer and these terms, and that you will use the app only as an informational
        screening aid and not as a diagnosis.
      </Text>

      <Text style={styles.footer}>
        This template is provided for product development and does not constitute legal
        advice. Have qualified legal and regulatory counsel review this language before
        launch.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: {
    padding: spacing.lg,
    gap: spacing.sm,
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
  },
  h1: { color: colors.text, fontSize: font.h1, fontWeight: '800', marginBottom: spacing.sm },
  h2: {
    color: colors.text,
    fontSize: font.h3,
    fontWeight: '800',
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  p: { color: colors.textMuted, fontSize: font.small, lineHeight: 22 },
  footer: {
    color: colors.textFaint,
    fontSize: font.tiny,
    lineHeight: 18,
    fontStyle: 'italic',
    marginTop: spacing.lg,
  },
});
