import React, { useEffect, useSyncExternalStore } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import Colors from '../../constants/Colors';
import { ui, touch } from '../../theme/luxury';
import { addDialogHost, closeDialog, currentDialog, subscribeDialog } from '../../utils/dialog';

export default function DialogHost() {
  const dialog = useSyncExternalStore(subscribeDialog, currentDialog);
  useEffect(() => addDialogHost(), []);
  if (!dialog) return null;

  const { id, title, message, buttons, options } = dialog;
  const choose = button => {
    closeDialog(id);
    button?.onPress?.();
  };
  // The Android back button means "Back" or "Cancel", never the action itself.
  const back = () => {
    const cancel = buttons.find(button => button.style === 'cancel');
    if (cancel) choose(cancel);
    else if (options?.cancelable !== false) {
      closeDialog(id);
      options?.onDismiss?.();
    }
  };
  const danger = buttons.some(button => button.style === 'destructive');
  const stacked = buttons.length > 2;

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={back}>
      <View style={styles.overlay}>
        <View style={styles.card} accessibilityViewIsModal accessibilityRole="alert">
          <View style={[styles.badge, danger && styles.badgeDanger]}>
            <Ionicons name={danger ? 'alert' : 'information'} size={26}
              color={danger ? Colors.error : Colors.secondary} />
          </View>
          <Text style={styles.title} accessibilityRole="header">{title}</Text>
          {!!message && <Text style={styles.message}>{message}</Text>}
          <View style={[styles.actions, stacked && styles.stacked]}>
            {buttons.map(button => {
              const quiet = button.style === 'cancel';
              const red = button.style === 'destructive';
              return (
                <Pressable key={button.text} accessibilityRole="button" onPress={() => choose(button)}
                  style={touch([styles.button, !stacked && styles.side, quiet && styles.quiet, red && styles.red])}>
                  <Text style={[styles.label, quiet && styles.quietLabel, red && styles.redLabel]}>{button.text}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', padding: 28, backgroundColor: 'rgba(0,0,0,0.55)' },
  card: { ...ui.card, alignItems: 'center', padding: 22, borderWidth: 1, borderColor: Colors.secondary,
    width: '100%', maxWidth: 420, alignSelf: 'center' },
  badge: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1.5, borderColor: Colors.secondary, marginBottom: 14 },
  badgeDanger: { borderColor: Colors.error },
  title: { ...ui.heading, fontSize: 19, textAlign: 'center' },
  message: { color: Colors.textSecondary, fontSize: 14, lineHeight: 21, textAlign: 'center', marginTop: 8 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 22, alignSelf: 'stretch' },
  stacked: { flexDirection: 'column' },
  button: { ...ui.action, paddingHorizontal: 14, paddingVertical: 10 },
  side: { flex: 1 },
  quiet: { backgroundColor: 'transparent', borderWidth: 1, borderColor: Colors.textMuted },
  red: { backgroundColor: Colors.error },
  label: { ...ui.actionText, fontWeight: '800' },
  quietLabel: { color: ui.c.onCard },
  redLabel: { color: Colors.white },
});
