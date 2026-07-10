import React, { useState, useEffect } from 'react';
import { Text, View, TextInput, Pressable, StyleSheet } from 'react-native';
import { colors, spacing, radius, font } from '../theme';
import { computeBmi } from '../data/chapronScore';

/**
 * Collects height & weight (metric or imperial), computes BMI, and reports
 * whether BMI < 22 by calling onResolve('under' | 'over' | 'skip').
 * The parent stores that value as the answer so scoring stays uniform.
 */
export function BmiInput({ value, onResolve }) {
  const [system, setSystem] = useState('imperial');
  const [cm, setCm] = useState('');
  const [kg, setKg] = useState('');
  const [ft, setFt] = useState('');
  const [inch, setInch] = useState('');
  const [lb, setLb] = useState('');

  const bmi = computeBmi({ system, cm, kg, ft, inch, lb });

  useEffect(() => {
    if (value === 'skip') return; // don't override an explicit skip
    if (bmi == null) {
      // inputs incomplete -> clear any prior resolution unless skipped
      if (value === 'under' || value === 'over') onResolve(undefined);
      return;
    }
    onResolve(bmi < 22 ? 'under' : 'over');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bmi]);

  const skipped = value === 'skip';

  const num = (v, set) => (t) => set(t.replace(/[^0-9.]/g, '').slice(0, 6));

  return (
    <View>
      <View style={styles.toggleRow}>
        {['imperial', 'metric'].map((s) => (
          <Pressable
            key={s}
            onPress={() => setSystem(s)}
            style={[styles.toggle, system === s && styles.toggleActive]}
          >
            <Text style={[styles.toggleText, system === s && styles.toggleTextActive]}>
              {s === 'imperial' ? 'ft / lb' : 'cm / kg'}
            </Text>
          </Pressable>
        ))}
      </View>

      {system === 'imperial' ? (
        <View style={styles.fieldsRow}>
          <Field label="Height (ft)" value={ft} onChangeText={num(ft, setFt)} placeholder="5" />
          <Field label="(in)" value={inch} onChangeText={num(inch, setInch)} placeholder="6" />
          <Field label="Weight (lb)" value={lb} onChangeText={num(lb, setLb)} placeholder="150" />
        </View>
      ) : (
        <View style={styles.fieldsRow}>
          <Field label="Height (cm)" value={cm} onChangeText={num(cm, setCm)} placeholder="168" />
          <Field label="Weight (kg)" value={kg} onChangeText={num(kg, setKg)} placeholder="68" />
        </View>
      )}

      {bmi != null && !skipped ? (
        <Text style={styles.bmiOut}>
          BMI ≈ {bmi.toFixed(1)} — {bmi < 22 ? 'under 22 (counts)' : '22 or higher'}
        </Text>
      ) : null}

      <Pressable
        onPress={() => onResolve(skipped ? undefined : 'skip')}
        style={styles.skipRow}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: skipped }}
      >
        <View style={[styles.checkbox, skipped && styles.checkboxOn]}>
          {skipped ? <Text style={styles.checkboxMark}>✓</Text> : null}
        </View>
        <Text style={styles.skipText}>Prefer not to say</Text>
      </Pressable>
    </View>
  );
}

function Field({ label, ...props }) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        {...props}
        keyboardType="decimal-pad"
        inputMode="decimal"
        placeholderTextColor={colors.textFaint}
        style={styles.input}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  toggleRow: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.pill,
    padding: 3,
    alignSelf: 'flex-start',
    marginBottom: spacing.md,
  },
  toggle: {
    paddingVertical: 6,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
  },
  toggleActive: { backgroundColor: colors.surface },
  toggleText: { color: colors.textMuted, fontWeight: '700', fontSize: font.small },
  toggleTextActive: { color: colors.primaryDark },
  fieldsRow: { flexDirection: 'row', gap: spacing.sm },
  field: { flex: 1 },
  fieldLabel: { color: colors.textMuted, fontSize: font.tiny, marginBottom: 4, fontWeight: '600' },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: 10,
    paddingHorizontal: spacing.md,
    fontSize: font.body,
    color: colors.text,
    backgroundColor: colors.surface,
  },
  bmiOut: {
    marginTop: spacing.md,
    color: colors.primaryDark,
    fontWeight: '700',
    fontSize: font.small,
  },
  skipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.textFaint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  checkboxMark: { color: colors.white, fontSize: 13, fontWeight: '900' },
  skipText: { color: colors.text, fontSize: font.small, fontWeight: '600' },
});
