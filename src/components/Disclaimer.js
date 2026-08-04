import React from 'react';
import { Text, View, StyleSheet } from 'react-native';
import { colors, spacing, radius, font } from '../theme';

/**
 * Reusable "not a diagnosis" notice. `variant` controls emphasis:
 *  - 'banner'  : compact inline warning
 *  - 'block'   : full paragraph for results / detailed screens
 *
 * WHERE THE BANNER GOES (owner directive 2026-08-01): the SCREENING ENTRY POINT only — the
 * home page's screening card and the Screening tab's landing screen, i.e. the moment before
 * someone starts a questionnaire. It is deliberately NOT repeated on Find care, on provider
 * detail, or at the foot of every screen: a warning shown on every page is wallpaper, and
 * stops being read exactly where it matters. The `block` variant is a different thing and
 * stays where it is — on results, About and Terms — because that is the substantive
 * "what this result does and does not mean" explanation.
 *
 * `privacy` appends the on-device guarantee. Use it at the entry point, where the user is
 * deciding whether to type symptoms in.
 */
export function Disclaimer({ variant = 'banner', style, privacy = false }) {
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
      <View style={styles.bannerBody}>
        <Text style={styles.bannerText}>
          EndoScreen is a screening aid only — it does{' '}
          <Text style={styles.bold}>not provide a diagnosis</Text> of endometriosis. Only a
          licensed medical provider can diagnose endometriosis.
        </Text>
        {privacy ? (
          <Text style={[styles.bannerText, styles.bannerPrivacy]}>
            No information you enter is saved or recorded anywhere — everything stays on your
            own device.
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.noticeBg,
    borderColor: colors.noticeBorder,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  bannerIcon: {
    color: colors.noticeText,
    fontSize: font.body,
    fontWeight: '700',
    lineHeight: 20,
  },
  bannerBody: {
    flex: 1,
    gap: spacing.xs,
  },
  bannerText: {
    color: colors.noticeText,
    fontSize: font.small,
    lineHeight: 20,
  },
  bannerPrivacy: {
    fontWeight: '700',
  },
  bold: {
    fontWeight: '800',
  },
  block: {
    backgroundColor: colors.noticeBg,
    borderColor: colors.noticeBorder,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.lg,
  },
  blockTitle: {
    color: colors.noticeText,
    fontSize: font.h3,
    fontWeight: '800',
    marginBottom: spacing.sm,
  },
  blockText: {
    color: colors.noticeText,
    fontSize: font.small,
    lineHeight: 21,
  },
});
