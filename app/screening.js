import React, { useMemo, useRef } from 'react';
import {
  Text,
  View,
  ScrollView,
  StyleSheet,
  Pressable,
  TextInput,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Card, PrimaryButton, SectionLabel } from '../src/components/ui';
import { Disclaimer } from '../src/components/Disclaimer';
import { BmiInput } from '../src/components/BmiInput';
import { colors, spacing, radius, font } from '../src/theme';
import { QUESTIONS } from '../src/data/chapronScore';
import { useScreening } from '../src/state/ScreeningContext';

export default function Screening() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { answers, age, setAnswer, setAge, submit } = useScreening();
  const scrollRef = useRef(null);

  const answeredCount = useMemo(
    () => QUESTIONS.filter((q) => answers[q.id] !== undefined).length,
    [answers]
  );
  const allAnswered = answeredCount === QUESTIONS.length;
  const progress = answeredCount / QUESTIONS.length;

  const onSubmit = () => {
    submit();
    router.push('/results');
  };

  // Group questions by section, preserving order.
  const sections = useMemo(() => {
    const map = new Map();
    QUESTIONS.forEach((q) => {
      if (!map.has(q.section)) map.set(q.section, []);
      map.get(q.section).push(q);
    });
    return Array.from(map.entries());
  }, []);

  return (
    <View style={styles.screen}>
      <View style={styles.progressBarWrap}>
        <View style={[styles.progressBar, { width: `${progress * 100}%` }]} />
      </View>

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + 120 },
        ]}
      >
        <Text style={styles.progressText}>
          {answeredCount} of {QUESTIONS.length} answered
        </Text>
        <Text style={styles.intro}>
          Answer as best you can. There are no right or wrong answers, and your
          responses stay on your device.
        </Text>

        <Disclaimer variant="banner" style={{ marginBottom: spacing.md }} />

        <Card style={styles.qCard}>
          <SectionLabel>About you</SectionLabel>
          <Text style={styles.qText}>How old are you?</Text>
          <Text style={styles.qHelp}>
            Optional. This isn’t part of the score — it only helps us tell you how well the
            score applies to your age group.
          </Text>
          <TextInput
            value={age}
            onChangeText={(t) => setAge(t.replace(/[^0-9]/g, '').slice(0, 2))}
            placeholder="e.g. 29"
            placeholderTextColor={colors.textFaint}
            keyboardType="number-pad"
            inputMode="numeric"
            maxLength={2}
            style={styles.ageInput}
            accessibilityLabel="Age in years"
          />
        </Card>

        {sections.map(([section, qs]) => (
          <View key={section} style={styles.section}>
            <SectionLabel>{section}</SectionLabel>
            {qs.map((q) => (
              <Card key={q.id} style={styles.qCard}>
                <Text style={styles.qText}>{q.text}</Text>
                {q.help ? <Text style={styles.qHelp}>{q.help}</Text> : null}
                {q.type === 'bmi' ? (
                  <View style={styles.options}>
                    <BmiInput
                      value={answers[q.id]}
                      onResolve={(v) => setAnswer(q.id, v)}
                    />
                  </View>
                ) : (
                  <View style={styles.options}>
                    {q.options.map((opt) => {
                      const selected = answers[q.id] === opt.value;
                      return (
                        <Pressable
                          key={opt.value}
                          onPress={() => setAnswer(q.id, opt.value)}
                          style={[styles.option, selected && styles.optionSelected]}
                          accessibilityRole="radio"
                          accessibilityState={{ selected }}
                        >
                          <View style={[styles.radio, selected && styles.radioSelected]}>
                            {selected ? <View style={styles.radioDot} /> : null}
                          </View>
                          <Text
                            style={[styles.optionText, selected && styles.optionTextSelected]}
                          >
                            {opt.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                )}
              </Card>
            ))}
          </View>
        ))}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.md }]}>
        <PrimaryButton
          title={allAnswered ? 'See my results' : `Answer all ${QUESTIONS.length} to continue`}
          onPress={onSubmit}
          disabled={!allAnswered}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  progressBarWrap: {
    height: 4,
    backgroundColor: colors.surfaceAlt,
  },
  progressBar: {
    height: 4,
    backgroundColor: colors.primary,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.md,
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
  },
  progressText: {
    color: colors.primary,
    fontWeight: '700',
    fontSize: font.small,
  },
  intro: {
    color: colors.textMuted,
    fontSize: font.small,
    lineHeight: 21,
    marginBottom: spacing.xs,
  },
  section: {
    marginTop: spacing.md,
    gap: spacing.md,
  },
  qCard: {
    gap: spacing.sm,
  },
  qText: {
    color: colors.text,
    fontSize: font.body,
    fontWeight: '700',
    lineHeight: 22,
  },
  qHelp: {
    color: colors.textMuted,
    fontSize: font.small,
    lineHeight: 19,
  },
  ageInput: {
    marginTop: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: 12,
    paddingHorizontal: spacing.md,
    fontSize: font.body,
    color: colors.text,
    backgroundColor: colors.surface,
    maxWidth: 140,
  },
  options: {
    marginTop: spacing.sm,
    gap: spacing.sm,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    gap: spacing.md,
  },
  optionSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.textFaint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: {
    borderColor: colors.primary,
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.primary,
  },
  optionText: {
    flex: 1,
    color: colors.text,
    fontSize: font.small,
    fontWeight: '600',
  },
  optionTextSelected: {
    color: colors.primaryDark,
  },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
});
