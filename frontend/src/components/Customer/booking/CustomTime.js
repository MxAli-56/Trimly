import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { bk, press } from '../../../constants/bookingTheme';

// "2", "30", PM to "14:30"; empty when it is not a time.
export function to24(hour, minute, period) {
  const h = Number(hour);
  const m = Number(minute || 0);
  if (!/^\d{1,2}$/.test(hour) || !/^\d{0,2}$/.test(minute) || h < 1 || h > 12 || m > 59) return '';
  return `${String((h % 12) + (period === 'PM' ? 12 : 0)).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export default function CustomTime({ onChoose }) {
  const [open, setOpen] = useState(false);
  const [hour, setHour] = useState('');
  const [minute, setMinute] = useState('');
  const [period, setPeriod] = useState('PM');
  const [message, setMessage] = useState('');
  const [checking, setChecking] = useState(false);

  const submit = async () => {
    const time = to24(hour, minute, period);
    if (!time) return setMessage('Enter an hour from 1 to 12 and minutes from 00 to 59.');
    setMessage('');
    setChecking(true);
    const problem = await onChoose(time);
    setChecking(false);
    if (problem) setMessage(problem);
    else setOpen(false);
  };

  if (!open) {
    return (
      <Pressable accessibilityRole="button" style={press([styles.open])} onPress={() => setOpen(true)}>
        <Text style={styles.openText}>Choose a custom time</Text>
      </Pressable>
    );
  }

  return (
    <View style={styles.box}>
      <Text style={styles.title}>Custom time</Text>
      <View style={styles.row}>
        <TextInput style={styles.input} value={hour} onChangeText={setHour} keyboardType="number-pad" maxLength={2}
          placeholder="Hour" placeholderTextColor={bk.muted.color} accessibilityLabel="Hour" />
        <Text style={styles.title}>:</Text>
        <TextInput style={styles.input} value={minute} onChangeText={setMinute} keyboardType="number-pad" maxLength={2}
          placeholder="Min" placeholderTextColor={bk.muted.color} accessibilityLabel="Minutes" />
        {['AM', 'PM'].map(item => (
          <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected: period === item }}
            style={press([styles.period, period === item && styles.periodOn])} onPress={() => setPeriod(item)}>
            <Text style={[styles.periodText, period === item && styles.periodTextOn]}>{item}</Text>
          </Pressable>
        ))}
      </View>
      {!!message && <Text style={styles.message}>{message}</Text>}
      <Pressable accessibilityRole="button" style={press([styles.button, checking && styles.off])} disabled={checking}
        onPress={submit}>
        {checking ? <ActivityIndicator color={bk.primaryText.color} />
          : <Text style={styles.buttonText}>Use this time</Text>}
      </Pressable>
    </View>
  );
}

const { spacing: p } = bk;
const styles = StyleSheet.create({
  open: { ...bk.field, alignItems: 'center', justifyContent: 'center', minHeight: bk.minTouchSize, marginTop: p.sm },
  openText: bk.label,
  box: { ...bk.card, padding: p.md, gap: p.sm, marginTop: p.sm },
  title: bk.label,
  row: { flexDirection: 'row', alignItems: 'center', gap: p.sm },
  input: { ...bk.field, flex: 1, textAlign: 'center', minHeight: bk.minTouchSize, color: bk.label.color },
  period: { ...bk.field, alignItems: 'center', justifyContent: 'center', minWidth: 52, minHeight: bk.minTouchSize },
  periodOn: bk.primary,
  periodText: bk.label,
  periodTextOn: bk.primaryText,
  message: bk.muted,
  button: { ...bk.primary, alignItems: 'center', justifyContent: 'center', minHeight: bk.minTouchSize },
  buttonText: bk.primaryText,
  off: bk.off,
});
