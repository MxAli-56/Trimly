import React from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import Colors from '../../constants/Colors';

function Field({ label, error, style, styles, ...props }) {
  return (
    <View style={style}>
      <Text style={styles.label}>{label}</Text>
      <TextInput style={[styles.input, error && styles.inputError]} placeholderTextColor={Colors.textMuted}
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
    </>
  );
}

const layout = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12 },
  half: { flex: 1 },
});
const sheet = StyleSheet.create({
  label: { color: Colors.textSecondary, fontSize: 12, fontWeight: '600', marginBottom: 6 },
  input: {
    minHeight: 46, borderWidth: 1, borderColor: Colors.border, borderRadius: 12, paddingHorizontal: 14,
    backgroundColor: Colors.surface, color: Colors.text, fontSize: 15,
  },
  inputError: { borderColor: Colors.error },
  error: { color: Colors.error, fontSize: 12, marginTop: 4 },
  gap: { marginTop: 12 },
});
const screen = StyleSheet.create({
  label: { color: Colors.text, fontSize: 13, fontWeight: '600', marginBottom: 7 },
  input: { height: 48, backgroundColor: Colors.background, borderWidth: 1, borderColor: Colors.border, borderRadius: 10, paddingHorizontal: 13, fontSize: 14, color: Colors.text },
  inputError: { borderColor: '#B33A3A' },
  error: { color: '#B33A3A', fontSize: 11, marginTop: 5 },
  gap: { marginTop: 14 },
});
