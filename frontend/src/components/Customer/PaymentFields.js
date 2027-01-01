import { bk } from '../../constants/bookingTheme';
import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

function Field({ label, error, style, styles, ...props }) {
  return (
    <View style={style}>
      <Text style={styles.label}>{label}</Text>
      <TextInput style={[styles.input, error && styles.inputError]} placeholderTextColor={bk.c.muted}
        accessibilityLabel={label} {...props} />
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

export default function PaymentFields({ form, compact = false }) {
  const styles = compact ? sheet : screen;
  const bind = key => ({
    styles, value: form.values[key], onChangeText: form.edit(key), error: form.errors[key],
  });
  return (
    <>
      <Field {...bind('cardholder')} label="Cardholder name" placeholder="Name on card" autoCapitalize="words" />
      <Field {...bind('cardNumber')} style={styles.gap} label="Card number" placeholder="0000 0000 0000 0000"
        keyboardType="number-pad" maxLength={19} />
      <View style={[layout.row, styles.gap]}>
        <Field {...bind('expiry')} style={layout.half} label="Expiry" placeholder="MM/YY"
          keyboardType="number-pad" maxLength={5} />
        <Field {...bind('cvv')} style={layout.half} label="CVV" placeholder="123"
          keyboardType="number-pad" secureTextEntry maxLength={4} />
      </View>
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: form.save }}
        onPress={form.toggleSave} style={layout.save}>
        <Ionicons name={form.save ? 'checkbox' : 'square-outline'} size={22} color={form.save ? bk.c.gold : bk.c.muted} />
        <View style={layout.grow}>
          <Text style={styles.saveText}>{form.saved ? 'Card saved on this phone' : 'Save card for next time'}</Text>
          <Text style={styles.hint}>{form.saved ? 'Untick to remove it.' : 'Your CVV is never saved.'}</Text>
        </View>
      </Pressable>
    </>
  );
}

const layout = StyleSheet.create({
  row: { flexDirection: 'row', gap: bk.spacing.md },
  half: { flex: 1 },
  save: { flexDirection: 'row', alignItems: 'center', gap: bk.spacing.sm, minHeight: bk.minTouchSize,
    marginTop: bk.spacing.md },
  grow: { flex: 1 },
});
const sheet = StyleSheet.create({
  label: { ...bk.muted, marginBottom: bk.spacing.xs },
  input: { ...bk.field, backgroundColor: bk.c.raised, paddingHorizontal: bk.spacing.md, color: bk.c.text, fontSize: 16 },
  inputError: { borderColor: bk.c.danger },
  error: { ...bk.muted, color: bk.c.danger, marginTop: bk.spacing.xs },
  gap: { marginTop: bk.spacing.md },
  saveText: bk.label,
  hint: bk.muted,
});
// The checkout page and the deposit sheet share one look.
const screen = sheet;
