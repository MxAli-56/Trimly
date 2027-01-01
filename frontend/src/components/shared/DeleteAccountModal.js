import React, { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import Colors from '../../constants/Colors';
import { ui } from '../../theme/luxury';
import api from '../../services/api';
import useAuthStore from '../../store/useAuthStore';
import { forgetCard } from '../../services/savedCard';
import { accountId } from '../../utils/noticeRoute';
import { friendlyMessage, toast } from '../../utils/toast';
import ToastHost from './ToastHost';

// Deleting asks for the password again, so a borrowed phone cannot do it.
export default function DeleteAccountModal({ onClose }) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const remove = async () => {
    const { token, logout } = useAuthStore.getState();
    if (busy || !password || !token) return;
    setBusy(true);
    setError('');
    try {
      await api.delete('/auth/account', { data: { password }, headers: { Authorization: 'Bearer ' + token } });
    } catch (failure) {
      setError(friendlyMessage(failure, 'Could not delete the account. Please try again.'));
      setBusy(false);
      return;
    }
    await forgetCard(accountId(useAuthStore.getState().user)).catch(() => {});
    toast.success('Your account has been deleted.');
    await logout();
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => { if (!busy) onClose(); }}>
      <KeyboardAvoidingView style={styles.shade} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={styles.card}>
          <Text style={styles.title} accessibilityRole="header">Delete account?</Text>
          <Text style={styles.text}>
            You will be signed out and can no longer use this account. Upcoming bookings must be finished or cancelled first.
          </Text>
          <TextInput style={styles.input} value={password} onChangeText={value => { setPassword(value); setError(''); }}
            secureTextEntry autoCapitalize="none" placeholder="Enter your password"
            placeholderTextColor={Colors.textMuted} editable={!busy} accessibilityLabel="Password" />
          {!!error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
          <Pressable accessibilityRole="button" style={[styles.button, styles.danger, (!password || busy) && styles.off]}
            disabled={!password || busy} onPress={remove}>
            {busy ? <ActivityIndicator color={Colors.white} /> : <Text style={styles.dangerText}>Delete my account</Text>}
          </Pressable>
          <Pressable accessibilityRole="button" style={[styles.button, styles.quiet]} disabled={busy} onPress={onClose}>
            <Text style={styles.quietText}>Keep my account</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
      <ToastHost />
    </Modal>
  );
}

const styles = StyleSheet.create({
  shade: { flex: 1, justifyContent: 'center', padding: 22, backgroundColor: 'rgba(0,0,0,0.55)' },
  card: { ...ui.card, padding: 20, gap: 12 },
  title: { fontSize: 20, fontWeight: '700', color: Colors.primary },
  text: { fontSize: 14, lineHeight: 20, color: Colors.textSecondary },
  input: { ...ui.field, padding: 12, color: Colors.primary },
  error: { fontSize: 13, lineHeight: 18, color: Colors.error },
  button: { minHeight: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5 },
  danger: { backgroundColor: Colors.error, borderColor: Colors.error },
  dangerText: { color: Colors.white, fontWeight: '700', fontSize: 14 },
  quiet: { borderColor: '#C5BDB2' },
  quietText: { color: Colors.primary, fontWeight: '600', fontSize: 14 },
  off: { opacity: 0.5 },
});
