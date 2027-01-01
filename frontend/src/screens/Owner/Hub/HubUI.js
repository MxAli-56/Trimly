import React, { useState } from 'react';
import { Image, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { touch, ui } from '../../../theme/luxury';
import SalonSwitcher from '../../../components/Owner/SalonSwitcher';
import { useOwnerStyle } from '../Profile/profileStyles';

export function Header({ title, back }) {
  const { s, c } = useOwnerStyle();
  return <View style={[s.header, { justifyContent: 'flex-start', paddingHorizontal: 10 }]}>
    <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={back} style={touch(ui.iconButton)}>
      <Ionicons name="chevron-back" size={26} color={c.onGlass} />
    </Pressable>
    <Text accessibilityRole="header" style={s.title}>{title}</Text>
  </View>;
}

export function Page({ title, navigation, children, refreshControl }) {
  const { s } = useOwnerStyle();
  return <SafeAreaView style={s.root} edges={['top']}>
    <Header title={title} back={() => navigation.goBack()} />
    <ScrollView style={s.page} contentContainerStyle={s.body} refreshControl={refreshControl}
      keyboardShouldPersistTaps="handled">{children}</ScrollView>
  </SafeAreaView>;
}

export function SalonChoice({ salons, activeId, select, disabled, allowReselect }) {
  const [open, setOpen] = useState(false);
  const { s, c } = useOwnerStyle();
  const salon = salons.find(row => row._id === activeId);
  const enabled = !disabled && (salons.length > 1 || allowReselect || !salon);
  return <>
    <Pressable accessibilityRole={enabled ? 'button' : 'text'} disabled={!enabled}
      accessibilityLabel={enabled ? 'Change salon, ' + (salon?.name || 'Choose a salon') : salon?.name}
      style={touch([s.paper, s.row, { padding: 14 }])} onPress={() => setOpen(true)}>
      <Ionicons name="storefront-outline" size={25} color={c.bronze} />
      <Text style={[s.text, s.flex]}>{salon?.name || 'Choose a salon'}</Text>
      {enabled && <Ionicons name="chevron-down" size={23} color={c.text} />}
    </Pressable>
    <SalonSwitcher visible={open} salons={salons} activeId={activeId} onSelect={select} onClose={() => setOpen(false)} />
  </>;
}

export function Button({ title, onPress, disabled, outline, danger, compact }) {
  const { s, c } = useOwnerStyle();
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} disabled={disabled}
    onPress={onPress} style={touch([s.center, { minHeight: 46, paddingHorizontal: compact ? 10 : 14,
      paddingVertical: 10, borderRadius: 14, borderWidth: 1, borderColor: disabled ? c.soft : c.text,
      backgroundColor: disabled ? c.soft : outline ? c.paper : c.ink },
      !outline && !disabled && { backgroundImage: danger ? c.destructiveFill : c.action }])}>
    <Text style={[s.text, { textAlign: 'center', fontSize: compact ? 14 : 16,
      color: disabled ? c.muted : outline ? c.text : c.onGlass }]}>{title}</Text>
  </Pressable>;
}

export function Pager({ page, pages, change, previous = 'Previous', next = 'Next' }) {
  const { s } = useOwnerStyle();
  if (pages <= 1) return null;
  return <View style={s.row}>
    <View style={s.flex}><Button compact outline title={previous} disabled={page <= 1} onPress={() => change(page - 1)} /></View>
    <Text style={s.text}>{page} of {pages}</Text>
    <View style={s.flex}><Button compact title={next} disabled={page >= pages} onPress={() => change(page + 1)} /></View>
  </View>;
}

export function Art({ source, size = 85 }) {
  const { c } = useOwnerStyle();
  return <Image accessible={false} resizeMode="contain" source={source} style={{ width: size, height: size, filter: c.artFilter }} />;
}

export function Banner({ message, close, success }) {
  const { s, c } = useOwnerStyle();
  if (!message) return null;
  return <View style={[s.paper, s.row, { paddingHorizontal: 12, paddingVertical: 8 }]}>
    <Ionicons name={success ? 'checkmark-circle' : 'information-circle-outline'} size={24} color={success ? c.approved : c.bronze} />
    <Text accessibilityLiveRegion="polite" style={[s.text, s.flex]}>{message}</Text>
    {!!close && <Pressable accessibilityRole="button" style={touch(ui.iconButton)} onPress={close}>
      <Text style={s.sub}>Dismiss</Text></Pressable>}
  </View>;
}

export function Confirmation({ prompt, close }) {
  const { s } = useOwnerStyle();
  if (!prompt) return null;
  const { title, summary, message, art, back, action, danger, confirm } = prompt;
  return <Modal visible transparent animationType="fade" onRequestClose={close}>
    <View style={s.scrim} accessibilityViewIsModal>
      <ScrollView style={s.dialog} contentContainerStyle={s.dialogBody}>
        <Art source={art} size={98} />
        <Text accessibilityRole="header" style={[s.heading, { textAlign: 'center' }]}>{title}</Text>
        {!!summary && <Text style={[s.text, { textAlign: 'center' }]}>{summary}</Text>}
        <Text style={[s.sub, { textAlign: 'center' }]}>{message}</Text>
        <View style={s.rule} />
        <View style={[s.row, { alignSelf: 'stretch' }]}>
          <View style={s.flex}><Button outline title={back} onPress={close} /></View>
          <View style={{ flex: 1.25 }}><Button title={action} danger={danger} onPress={() => { close(); confirm(); }} /></View>
        </View>
      </ScrollView>
    </View>
  </Modal>;
}
