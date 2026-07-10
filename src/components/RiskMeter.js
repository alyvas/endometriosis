import React from 'react';
import { Text, View, StyleSheet } from 'react-native';
import { colors, spacing, radius, font } from '../theme';
import { THRESHOLDS, MAX_SCORE } from '../data/chapronScore';

const LEVEL_STYLES = {
  low: { color: colors.riskLow, bg: colors.riskLowBg },
  moderate: { color: colors.riskModerate, bg: colors.riskModerateBg },
  high: { color: colors.riskHigh, bg: colors.riskHighBg },
  veryHigh: { color: colors.riskVeryHigh, bg: colors.riskVeryHighBg },
};

export function levelStyle(levelKey) {
  return LEVEL_STYLES[levelKey] || LEVEL_STYLES.low;
}

/**
 * Horizontal bar showing where the score falls relative to the validated
 * thresholds (11 / 18 / 25).
 */
export function RiskMeter({ score, levelKey }) {
  const ls = levelStyle(levelKey);
  const pct = Math.max(0, Math.min(1, score / MAX_SCORE));

  // Marker positions as percentages of the track.
  const markers = [
    { value: THRESHOLDS.low, label: '11' },
    { value: THRESHOLDS.high, label: '18' },
    { value: THRESHOLDS.veryHigh, label: '25' },
  ];

  return (
    <View style={styles.wrap}>
      <View style={styles.scoreRow}>
        <Text style={[styles.score, { color: ls.color }]}>{score}</Text>
        <Text style={styles.scoreMax}> / {MAX_SCORE}</Text>
      </View>

      <View style={styles.track}>
        <View
          style={[styles.fill, { width: `${pct * 100}%`, backgroundColor: ls.color }]}
        />
        {markers.map((m) => (
          <View
            key={m.label}
            style={[styles.tick, { left: `${(m.value / MAX_SCORE) * 100}%` }]}
          />
        ))}
      </View>

      <View style={styles.markerLabels}>
        {markers.map((m) => (
          <Text
            key={m.label}
            style={[styles.markerLabel, { left: `${(m.value / MAX_SCORE) * 100}%` }]}
          >
            {m.label}
          </Text>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginTop: spacing.sm,
  },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginBottom: spacing.md,
  },
  score: {
    fontSize: 44,
    fontWeight: '800',
  },
  scoreMax: {
    fontSize: font.h3,
    color: colors.textFaint,
    fontWeight: '600',
  },
  track: {
    height: 12,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  fill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: radius.pill,
  },
  tick: {
    position: 'absolute',
    width: 2,
    top: 0,
    bottom: 0,
    backgroundColor: colors.white,
    opacity: 0.9,
  },
  markerLabels: {
    height: 18,
    marginTop: spacing.xs,
  },
  markerLabel: {
    position: 'absolute',
    transform: [{ translateX: -6 }],
    fontSize: font.tiny,
    color: colors.textFaint,
    fontWeight: '700',
  },
});
