import React from 'react';
import { Text, View, StyleSheet } from 'react-native';
import { colors, spacing, radius, font } from '../theme';

/**
 * Reusable "not a diagnosis" notice. `variant` controls emphasis:
 *  - 'banner'  : compact inline warning
 *  - 'block'   : full paragraph for results / detailed screens
 */
export function Disclaimer({ variant = 'banner', style }) {
  if (variant === 'block') {
    return (
      <View style={[styles.block, style]}>
        <Text style={styles.blockTitle}>This is not a diagnosis</Text>
        <Text style={styles.blockText}>
          This screening tool does not diagnose endometriosis or any other medical
          condition. It only estimates how closely your reported symptoms match
          patterns seen in screening research. A result of any level — including a
          lower-likelihood result — cannot rule endometriosis in or out.
          {'\n\n'}
          Endometriosis can only be diagnosed by a licensed medical provider,
          typically through clinical evaluation, imaging, and sometimes laparoscopic
          surgery. Please share these results with a qualified healthcare
          professional and follow their guidance. If you have severe or sudden pain,
          seek medical care right away.
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.banner, style]}>
      <Text style={styles.bannerIcon}>ⓘ</Text>
      <Text style={styles.bannerText}>
        Screening aid only — this is <Text style={styles.bold}>not a diagnosis</Text>.
        Only a licensed medical provider can diagnose endometriosis.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.warningBg,
    borderColor: colors.warningBorder,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  bannerIcon: {
    color: colors.warningText,
    fontSize: font.body,
    fontWeight: '700',
    lineHeight: 20,
  },
  bannerText: {
    flex: 1,
    color: colors.warningText,
    fontSize: font.small,
    lineHeight: 20,
  },
  bold: {
    fontWeight: '800',
  },
  block: {
    backgroundColor: colors.warningBg,
    borderColor: colors.warningBorder,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.lg,
  },
  blockTitle: {
    color: colors.warningText,
    fontSize: font.h3,
    fontWeight: '800',
    marginBottom: spacing.sm,
  },
  blockText: {
    color: colors.warningText,
    fontSize: font.small,
    lineHeight: 21,
  },
});
