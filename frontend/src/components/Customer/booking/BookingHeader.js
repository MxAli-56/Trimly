import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { bk, press } from '../../../constants/bookingTheme';

export const BOOKING_STEPS = ['Service', 'Barber', 'Time', 'Review'];

const DOT = 26;
const HALO = 34;
const UPCOMING = '#D9D2C7'; // warm neutral: a step not reached yet

// Back button, the screen's one question and where it sits in the four booking steps.
export default function BookingHeader({ title, step, onBack, disabled }) {
  return (
    <SafeAreaView edges={['top']} style={styles.header}>
      <View style={styles.row}>
        <Pressable accessibilityRole="button" accessibilityLabel="Go back" style={press(styles.back)}
          onPress={onBack} disabled={disabled}>
          <Ionicons name="arrow-back" size={23} color={bk.c.text} />
        </Pressable>
        <Text style={styles.title} accessibilityRole="header">{title}</Text>
      </View>
      {!!step && (
        <View style={styles.steps} accessible
          accessibilityLabel={`Step ${step} of ${BOOKING_STEPS.length}: ${BOOKING_STEPS[step - 1]}`}>
          {BOOKING_STEPS.map((name, index) => {
            const done = index < step - 1;
            const now = index === step - 1;
            return (
              <View key={name} style={styles.step}>
                {/* Two half lines per step join into one track between the circles. */}
                {index > 0 && <View style={[styles.line, styles.lineBefore, index < step && styles.lineDone]} />}
                {index < BOOKING_STEPS.length - 1 && <View style={[styles.line, styles.lineAfter, done && styles.lineDone]} />}
                <View style={[styles.halo, now && styles.haloNow]}>
                  <View style={[styles.dot, done && styles.dotDone, now && styles.dotNow]}>
                    {done ? <Ionicons name="checkmark" size={15} color={bk.c.onGold} />
                      : <Text style={[styles.number, now && styles.numberNow]} allowFontScaling={false}>{index + 1}</Text>}
                  </View>
                </View>
                <Text style={[styles.stepName, done && styles.stepDone, now && styles.stepNow]}
                  numberOfLines={1} maxFontSizeMultiplier={1.3}>{name}</Text>
              </View>
            );
          })}
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: { backgroundColor: bk.c.background, paddingHorizontal: bk.spacing.sm,
    borderBottomWidth: 1, borderColor: bk.c.border, paddingBottom: bk.spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: bk.spacing.xs },
  back: { width: bk.minTouchSize, height: bk.minTouchSize, alignItems: 'center', justifyContent: 'center' },
  title: { ...bk.heading, flex: 1 },
  steps: { flexDirection: 'row', paddingTop: bk.spacing.sm },
  step: { flex: 1, alignItems: 'center', gap: bk.spacing.xs },
  line: { position: 'absolute', top: HALO / 2 - 1.5, height: 3, backgroundColor: UPCOMING },
  lineBefore: { left: 0, right: '50%', marginRight: HALO / 2 },
  lineAfter: { left: '50%', right: 0, marginLeft: HALO / 2 },
  lineDone: { backgroundColor: bk.c.gold },
  halo: { width: HALO, height: HALO, borderRadius: HALO / 2, alignItems: 'center', justifyContent: 'center' },
  haloNow: { backgroundColor: bk.c.raised },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: UPCOMING, backgroundColor: bk.c.background },
  dotDone: { borderColor: bk.c.gold, backgroundColor: bk.c.gold },
  dotNow: { borderWidth: 3, borderColor: bk.c.gold, backgroundColor: bk.c.surface },
  number: { fontSize: 12, fontWeight: '700', color: bk.c.muted },
  numberNow: { fontWeight: '800', color: bk.c.text },
  stepName: { ...bk.muted, textAlign: 'center' },
  stepDone: { color: bk.c.goldSoft },
  stepNow: { color: bk.c.text, fontWeight: '800' },
});
