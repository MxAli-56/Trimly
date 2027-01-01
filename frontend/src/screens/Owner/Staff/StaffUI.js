import React, { useState } from 'react';
import { Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ui, touch } from '../../../theme/luxury';
import { initialsOf } from '../../../utils/salonMap';
import { karachiDate } from '../../../utils/bookingUtils';
import { useOwnerStyle } from '../Profile/profileStyles';
import { useThemedStyles } from '../../../theme/useTheme';

const makeStyles = ({ owner: c, luxury }) => ({
  pearl: { backgroundColor: c.canvas, backgroundImage: c.wash },
  card: { backgroundColor: c.paper, backgroundImage: c.panel, borderColor: c.soft, borderWidth: 1,
    borderRadius: 16, padding: 14, gap: 11, boxShadow: c.shadow },
  glass: { ...luxury.glass, padding: 16, borderRadius: 19, borderWidth: 1, borderColor: c.gold, gap: 10 },
  muted: { color: c.muted, fontSize: 15, flexShrink: 1 },
  error: { color: c.danger, fontSize: 15, fontWeight: '600' },
  button: { ...ui.action, minHeight: 50, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: c.ink },
  input: { ...ui.field, padding: 12, backgroundColor: c.paper, color: c.text, fontSize: 16, borderColor: c.line },
  circle: { ...ui.iconButton, backgroundColor: c.paper, boxShadow: c.shadow },
  shade: { flex: 1, backgroundColor: c.overlay, justifyContent: 'flex-end' },
});

export function useStaffStyle() {
  const { s: p, c, gold, bronze } = useOwnerStyle();
  return { p, c, gold, bronze, s: useThemedStyles(makeStyles) };
}

export function Sheet({ title, close, children, busy, list, back, icon, refreshControl }) {
  const { s, p, c, gold } = useStaffStyle();
  const insets = useSafeAreaInsets();
  return <KeyboardAvoidingView style={[s.shade, { paddingTop: insets.top + 12 }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <Pressable accessibilityLabel="Dismiss" disabled={busy} style={StyleSheet.absoluteFill} onPress={close} />
    <View accessibilityViewIsModal style={[ui.sheet, s.pearl, { maxHeight: '100%', paddingBottom: insets.bottom + 8 }]}>
      <View style={{ alignSelf: 'center', width: 48, height: 5, borderRadius: 5, backgroundColor: c.line, marginTop: 10 }} />
      <View style={[p.row, { padding: 16, paddingTop: 8 }]}>
        {back && <Pressable accessibilityLabel="Back" style={touch(ui.iconButton)} disabled={busy} onPress={back}>
          <Ionicons name="chevron-back" size={24} color={c.text} /></Pressable>}
        {icon && <View style={[s.glass, { padding: 10 }]}><Ionicons name={icon} size={25} color={gold} /></View>}
        <Text accessibilityRole="header" style={[p.heading, p.flex]}>{title}</Text>
        <Pressable accessibilityLabel="Close" style={touch(s.circle)} disabled={busy} onPress={close}>
          <Ionicons name="close" size={23} color={c.text} /></Pressable>
      </View>
      {list ? children : <ScrollView keyboardShouldPersistTaps="handled" refreshControl={refreshControl}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 18, gap: 15 }}>{children}</ScrollView>}
    </View>
  </KeyboardAvoidingView>;
}

export function Confirm({ dialog, dismiss }) {
  const { s, p, c, bronze } = useStaffStyle();
  if (!dialog) return null;
  const { title, message, icon, danger, cancel, label, send } = dialog;
  return <Modal transparent visible animationType="fade" onRequestClose={dismiss}>
    <View style={[s.shade, { justifyContent: 'center', padding: 18 }]}>
      <ScrollView style={{ flexGrow: 0, borderRadius: 24, backgroundColor: c.paper }}
        contentContainerStyle={{ padding: 20, gap: 16, alignItems: 'center' }}>
        <View style={{ padding: 15, borderRadius: 45, backgroundColor: danger ? c.warning : c.neutral }}>
          <Ionicons name={icon} size={38} color={danger ? c.danger : bronze} />
        </View>
        <Text style={[p.heading, { textAlign: 'center' }]}>{title}</Text>
        <Text style={[s.muted, { textAlign: 'center', lineHeight: 23 }]}>{message}</Text>
        <View style={p.row}>
          <Pressable style={touch([s.button, p.flex, { backgroundColor: c.soft }])} onPress={dismiss}>
            <Text style={p.text}>{cancel}</Text></Pressable>
          <Pressable style={touch([s.button, p.flex, danger && { backgroundImage: c.destructiveFill }])}
            onPress={() => { dismiss(); return send(); }}><Text style={ui.actionText}>{label}</Text></Pressable>
        </View>
      </ScrollView>
    </View>
  </Modal>;
}

export function Avatar({ name, photo }) {
  const { p, gold } = useStaffStyle();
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
  const { s, p, c, gold, bronze } = useStaffStyle();
  const available = availableToday(item);
  const color = dark ? c.onGlass : c.text;
  const count = item.ratingCount || 0;
  const stats = { fontSize: 14, fontWeight: '700', color, flexShrink: 1 };
  const icon = dark ? gold : bronze;
  const body = <>
    <View style={[p.row, { flexWrap: 'wrap' }]}>
      <Avatar name={item.name} photo={item.profilePhoto} />
      <View style={{ flex: 1, minWidth: 104 }}>
        <Text style={[p.text, { color, fontSize: 17 }]}>{item.name || 'Barber'}</Text>
        <Text style={[s.muted, dark && { color: c.glassMuted }]}>{item.phone || item.email || 'No contact'}</Text>
      </View>
      <Text style={{ fontSize: 13, fontWeight: '700', paddingHorizontal: 9, paddingVertical: 6, borderRadius: 20,
        backgroundColor: available ? c.approvedFill : c.soft, color: available ? c.approved : c.text }}>
        {available ? '●  Available' : '●  Unavailable'}</Text>
    </View>
    <View style={[p.row, { borderTopWidth: 1, borderColor: dark ? c.glassRule : c.soft, paddingTop: 10, gap: 7 }]}>
      <Ionicons name="calendar-outline" size={20} color={icon} />
      <Text style={[stats, p.flex]}>{item.stats?.completedBookings ?? item.completedBookings ?? 0} completed</Text>
      <View style={{ width: 1, height: 20, backgroundColor: c.line }} />
      <Ionicons name="star-outline" size={20} color={icon} />
      <Text style={stats}>{count ? Number(item.avgRating || 0).toFixed(1) + ' (' + count + (count === 1 ? ' review)' : ' reviews)') : 'No reviews'}</Text>
      {onPress && <Ionicons name="chevron-forward" color={color} size={18} />}
    </View>
  </>;
  return onPress ? <Pressable accessibilityRole="button" style={touch(s.card)} onPress={onPress}>{body}</Pressable>
    : <View style={s.glass}>{body}</View>;
}
