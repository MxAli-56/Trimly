import React, { useState } from 'react';
import { Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ui, touch } from '../../../theme/luxury';
import { initialsOf } from '../../../utils/salonMap';
import { karachiDate } from '../../../utils/bookingUtils';
import p, { gold, bronze } from '../Profile/profileStyles';

export const red = '#b31010';
export const s = StyleSheet.create({
  pearl: { backgroundColor: '#eeeef1', backgroundImage: 'linear-gradient(132deg, #bdc4d5, #e9e9ee 48%, #fffcf8)' },
  card: { backgroundColor: '#fff', borderColor: '#ffffffaa', borderWidth: 1, borderRadius: 16,
    padding: 14, gap: 11, boxShadow: '0px 4px 9px rgba(10,10,24,0.1)' },
  glass: { ...ui.glass, padding: 16, borderRadius: 19, borderWidth: 1, borderColor: '#c9a462', gap: 10 },
  muted: { color: '#515158', fontSize: 15, flexShrink: 1 },
  error: { color: red, fontSize: 15, fontWeight: '600' },
  button: { ...ui.action, minHeight: 50, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: '#101012' },
  input: { ...ui.field, padding: 12, backgroundColor: '#fff', color: '#111', fontSize: 16, borderColor: '#aaaab1' },
  circle: { ...ui.iconButton, backgroundColor: 'white', boxShadow: '0px 3px 6px #0002' },
  shade: { flex: 1, backgroundColor: 'rgba(9,9,14,0.53)', justifyContent: 'flex-end' },
});

export function Sheet({ title, close, children, busy, list, back, icon, refreshControl }) {
  const insets = useSafeAreaInsets();
  return <KeyboardAvoidingView style={[s.shade, { paddingTop: insets.top + 12 }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <Pressable accessibilityLabel="Dismiss" disabled={busy} style={StyleSheet.absoluteFill} onPress={close} />
    <View accessibilityViewIsModal style={[ui.sheet, s.pearl, { maxHeight: '100%', paddingBottom: insets.bottom + 8 }]}>
      <View style={{ alignSelf: 'center', width: 48, height: 5, borderRadius: 5, backgroundColor: '#83848a', marginTop: 10 }} />
      <View style={[p.row, { padding: 16, paddingTop: 8 }]}>
        {back && <Pressable accessibilityLabel="Back" style={touch(ui.iconButton)} disabled={busy} onPress={back}>
          <Ionicons name="chevron-back" size={24} /></Pressable>}
        {icon && <View style={[s.glass, { padding: 10 }]}><Ionicons name={icon} size={25} color={gold} /></View>}
        <Text accessibilityRole="header" style={[p.heading, p.flex]}>{title}</Text>
        <Pressable accessibilityLabel="Close" style={touch(s.circle)} disabled={busy} onPress={close}>
          <Ionicons name="close" size={23} /></Pressable>
      </View>
      {list ? children : <ScrollView keyboardShouldPersistTaps="handled" refreshControl={refreshControl}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 18, gap: 15 }}>{children}</ScrollView>}
    </View>
  </KeyboardAvoidingView>;
}

export function Confirm({ dialog, dismiss }) {
  if (!dialog) return null;
  const { title, message, icon, danger, cancel, label, send } = dialog;
  return <Modal transparent visible animationType="fade" onRequestClose={dismiss}>
    <View style={[s.shade, { justifyContent: 'center', padding: 18 }]}>
      <ScrollView style={{ flexGrow: 0, borderRadius: 24, backgroundColor: 'white' }}
        contentContainerStyle={{ padding: 20, gap: 16, alignItems: 'center' }}>
        <View style={{ padding: 15, borderRadius: 45, backgroundColor: danger ? '#ffe4e4' : '#fff0d9' }}>
          <Ionicons name={icon} size={38} color={danger ? red : bronze} />
        </View>
        <Text style={[p.heading, { textAlign: 'center' }]}>{title}</Text>
        <Text style={[s.muted, { textAlign: 'center', lineHeight: 23 }]}>{message}</Text>
        <View style={p.row}>
          <Pressable style={touch([s.button, p.flex, { backgroundColor: '#e6e5e4' }])} onPress={dismiss}>
            <Text style={p.text}>{cancel}</Text></Pressable>
          <Pressable style={touch([s.button, p.flex, danger && { backgroundColor: red }])}
            onPress={() => { dismiss(); return send(); }}><Text style={ui.actionText}>{label}</Text></Pressable>
        </View>
      </ScrollView>
    </View>
  </Modal>;
}

export function Avatar({ name, photo }) {
  const [failed, fail] = useState(null);
  return <View style={[p.dark, ui.center, { width: 49, height: 49, borderRadius: 25, overflow: 'hidden' }]}>
    <Text style={[p.text, { color: gold, fontSize: 18 }]}>{initialsOf(name)}</Text>
    {!!photo && failed !== photo && <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} onError={() => fail(photo)} />}
  </View>;
}

export function availableToday(item, date = karachiDate()) {
  return !!item.isAvailable && !(item.unavailableFrom && item.unavailableTo &&
    item.unavailableFrom.slice(0, 10) <= date && item.unavailableTo.slice(0, 10) >= date);
}

export function BarberCard({ item, onPress, dark }) {
  const available = availableToday(item);
  const color = dark ? 'white' : '#111';
  const count = item.ratingCount || 0;
  const stats = { fontSize: 14, fontWeight: '700', color, flexShrink: 1 };
  const icon = dark ? gold : bronze;
  const body = <>
    <View style={[p.row, { flexWrap: 'wrap' }]}>
      <Avatar name={item.name} photo={item.profilePhoto} />
      <View style={{ flex: 1, minWidth: 104 }}>
        <Text style={[p.text, { color, fontSize: 17 }]}>{item.name || 'Barber'}</Text>
        <Text style={[s.muted, dark && { color: '#ddd' }]}>{item.phone || item.email || 'No contact'}</Text>
      </View>
      <Text style={{ fontSize: 13, fontWeight: '700', paddingHorizontal: 9, paddingVertical: 6, borderRadius: 20,
        backgroundColor: available ? '#cff7cb' : '#e7e7e7', color: available ? '#116315' : '#343434' }}>
        {available ? '●  Available' : '●  Unavailable'}</Text>
    </View>
    <View style={[p.row, { borderTopWidth: 1, borderColor: dark ? '#ffffff44' : '#ddd', paddingTop: 10, gap: 7 }]}>
      <Ionicons name="calendar-outline" size={20} color={icon} />
      <Text style={[stats, p.flex]}>{item.stats?.completedBookings ?? item.completedBookings ?? 0} completed</Text>
      <View style={{ width: 1, height: 20, backgroundColor: '#bbb' }} />
      <Ionicons name="star-outline" size={20} color={icon} />
      <Text style={stats}>{count ? Number(item.avgRating || 0).toFixed(1) + ' (' + count + (count === 1 ? ' review)' : ' reviews)') : 'No reviews'}</Text>
      {onPress && <Ionicons name="chevron-forward" size={18} />}
    </View>
  </>;
  return onPress ? <Pressable accessibilityRole="button" style={touch(s.card)} onPress={onPress}>{body}</Pressable>
    : <View style={s.glass}>{body}</View>;
}
