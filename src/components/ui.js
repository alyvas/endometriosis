import React from 'react';
import {
  Text,
  View,
  Pressable,
  StyleSheet,
} from 'react-native';
import { colors, spacing, radius, font, fonts, shadow } from '../theme';

export function Card({ style, children }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

/**
 * The page header: eyebrow, title, and an optional standfirst.
 *
 * WHY THIS IS A COMPONENT. Five screens each hand-rolled the same three lines, and the spacing
 * drifted to four different rhythms. The cause is structural rather than careless: the three
 * <Text> elements were direct children of the screen's ScrollView, so the container's `gap`
 * fired BETWEEN them and then each screen layered its own margins on top. Change the container
 * gap for an unrelated reason and the header silently re-spaces.
 *
 * Wrapping them in a View with no gap of its own fixes that for good: the header spaces itself
 * internally, and the container's gap applies once, to the block. Screens pass content, never
 * spacing.
 *
 * `children` renders in the standfirst slot, so a screen can pass rich text (bold spans, links)
 * rather than a plain string.
 */
export function PageHeader({ kicker, title, sub, children }) {
  const body = children ?? sub;
  return (
    <View style={styles.pageHeader}>
      {kicker ? <Text style={styles.pageKicker}>{kicker}</Text> : null}
      <Text style={styles.pageTitle}>{title}</Text>
      {body ? <Text style={styles.pageSub}>{body}</Text> : null}
    </View>
  );
}

export function PrimaryButton({ title, onPress, disabled, style }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.primaryBtn,
        disabled && styles.btnDisabled,
        pressed && !disabled && styles.btnPressed,
        style,
      ]}
      accessibilityRole="button"
    >
      <Text style={styles.primaryBtnText}>{title}</Text>
    </Pressable>
  );
}

export function SecondaryButton({ title, onPress, disabled, style }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.secondaryBtn,
        disabled && styles.btnDisabled,
        pressed && !disabled && styles.btnPressedLight,
        style,
      ]}
      accessibilityRole="button"
    >
      <Text style={styles.secondaryBtnText}>{title}</Text>
    </Pressable>
  );
}

export function Chip({ label, selected, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        selected && styles.chipSelected,
        pressed && styles.chipPressed,
      ]}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
    >
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

export function SectionLabel({ children }) {
  return <Text style={styles.sectionLabel}>{children}</Text>;
}

const styles = StyleSheet.create({
  // Page header. One rhythm for every screen: 8px eyebrow-to-title, 12px title-to-standfirst.
  // The wrapper deliberately sets no gap, so a screen's container gap cannot reach inside.
  pageHeader: { width: '100%' },
  pageKicker: {
    color: colors.primary,
    fontSize: font.tiny,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: spacing.sm,
  },
  pageTitle: {
    color: colors.text,
    fontFamily: fonts.serif,
    fontSize: font.h1,
    fontWeight: '700',
    lineHeight: Math.round(font.h1 * 1.18),
  },
  pageSub: {
    color: colors.textMuted,
    fontSize: font.small,
    lineHeight: 21,
    marginTop: spacing.md,
  },

  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.card,
  },
  primaryBtn: {
    backgroundColor: colors.primary,
    paddingVertical: 15,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: colors.white,
    fontFamily: fonts.sans,
    fontSize: font.body,
    fontWeight: '700',
  },
  secondaryBtn: {
    backgroundColor: colors.primarySoft,
    paddingVertical: 15,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    color: colors.primaryDark,
    fontFamily: fonts.sans,
    fontSize: font.body,
    fontWeight: '700',
  },
  btnDisabled: {
    opacity: 0.45,
  },
  btnPressed: {
    backgroundColor: colors.primaryDark,
  },
  btnPressedLight: {
    opacity: 0.8,
  },
  chip: {
    paddingVertical: 9,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    margin: spacing.xs,
  },
  chipSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipPressed: {
    opacity: 0.85,
  },
  chipText: {
    color: colors.text,
    fontFamily: fonts.sans,
    fontSize: font.small,
    fontWeight: '600',
  },
  chipTextSelected: {
    color: colors.white,
  },
  sectionLabel: {
    fontFamily: fonts.sans,
    fontSize: font.tiny,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.primary,
    marginBottom: spacing.sm,
  },
});
