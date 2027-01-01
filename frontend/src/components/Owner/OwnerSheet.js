import React from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { touch, ui } from '../../theme/luxury';
import { useOwnerStyle } from '../../screens/Owner/Profile/profileStyles';
import ToastHost from '../shared/ToastHost';

export function Panel({ title, busy, onClose, back, children }) {
  const { s, c } = useOwnerStyle();
  return <Modal transparent visible animationType="slide" onRequestClose={() => { if (!busy) (back || onClose)(); }}>
    <KeyboardAvoidingView style={[s.scrim, { alignItems: 'stretch', justifyContent: 'flex-end' }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Pressable accessible={false} disabled={busy} style={StyleSheet.absoluteFill} onPress={onClose} />
      <SafeAreaView edges={['bottom', 'left', 'right']} style={s.panel} accessibilityViewIsModal>
        <View style={s.handle} />
        <View style={[s.row, { paddingHorizontal: 16, paddingBottom: 6 }]}>
          {!!back && <Pressable accessibilityLabel="Back" disabled={busy} style={touch(ui.iconButton)} onPress={back}>
            <Ionicons name="chevron-back" color={c.text} size={24} /></Pressable>}
          <Text style={[s.heading, s.flex]} accessibilityRole="header">{title}</Text>
          <Pressable accessibilityLabel="Close" disabled={busy} style={touch(s.close)} onPress={onClose}>
            <Ionicons name="close" color={c.text} size={24} /></Pressable>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.body}>{children}</ScrollView>
      </SafeAreaView>
    </KeyboardAvoidingView>
    <ToastHost />
  </Modal>;
}

export function Button({ title, disabled, onPress, icon, secondary }) {
  const { s, c, gold } = useOwnerStyle();
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
    style={touch([icon ? [s.paper, s.row, { padding: 9 }] : secondary ? ui.iconButton : s.button, disabled && { opacity: 0.5 }])}>
    {!!icon && <><View style={[s.dark, s.center, { width: 51, height: 44, borderRadius: 11 }]}>
      <Ionicons name={icon} size={24} color={gold} /></View><View style={s.split} /></>}
    <Text style={icon ? [s.text, s.flex] : secondary ? s.text : s.buttonText}>{title}</Text>
    {!!icon && <Ionicons name="chevron-forward" color={c.text} size={21} />}
  </Pressable>;
}

export function Note({ children, icon = 'information-circle-outline' }) {
  const { s, bronze } = useOwnerStyle();
  return <View style={[s.row, s.line]}>
    <Ionicons name={icon} size={25} color={bronze} />
    <Text style={[s.sub, s.flex, { lineHeight: 21 }]}>{children}</Text>
  </View>;
}
