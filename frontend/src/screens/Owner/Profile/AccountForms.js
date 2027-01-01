import React, { useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView,
  StatusBar, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useOwnerStyle } from './profileStyles';
import { touch, ui } from '../../../theme/luxury';
import { Button, Note } from '../../../components/Owner/OwnerSheet';

function useCompactForm() {
  const { width, fontScale } = useWindowDimensions();
  return width / fontScale < 345;
}

function Page({ navigation, title, children, busy }) {
  const { s, c } = useOwnerStyle();
  return <SafeAreaView style={s.root} edges={['top', 'left', 'right']}>
    <StatusBar barStyle="light-content" />
    <View style={s.header}>
      <Pressable disabled={busy} accessibilityLabel="Back" style={touch(ui.iconButton)} onPress={() => navigation.goBack()}>
        <Ionicons name="chevron-back" color={c.onGlass} size={25} /></Pressable>
      <Text style={[s.title, s.flex]} accessibilityRole="header">{title}</Text>
    </View>
    <KeyboardAvoidingView style={s.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.body, { gap: 21 }]}>{children}</ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

function Entry({ label, secret, busy, ...props }) {
  const { s, c } = useOwnerStyle();
  const [visible, show] = useState(false);
  return <View style={{ gap: 9 }}>
    <Text style={s.text}>{label}</Text>
    <View style={[s.paper, s.row, { paddingHorizontal: 14, borderRadius: 13 }]}>
      <TextInput style={[s.flex, s.text, { minHeight: 54 }]} accessibilityLabel={label}
        placeholderTextColor={c.muted} editable={!busy} autoCorrect={false} autoCapitalize="none"
        secureTextEntry={!!secret && !visible} {...props} />
      {secret && <Pressable accessibilityLabel={(visible ? 'Hide ' : 'Show ') + label.toLowerCase()}
        accessibilityRole="button" style={touch(ui.iconButton)} onPress={() => show(!visible)}>
        <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} color={c.text} size={24} />
      </Pressable>}
    </View>
  </View>;
}

export function EditOwner({ navigation, user, initials, name, setName, busy, photoLoading, changePhoto, removePhoto, save }) {
  const { s, c, bronze } = useOwnerStyle();
  const compact = useCompactForm();
  return <Page title="Edit profile" navigation={navigation} busy={busy}>
    <View style={s.account}>
      <Pressable accessibilityRole="button" disabled={busy} style={touch(s.center)} onPress={changePhoto}>
        <View>
          <View style={[s.badge, { width: 106, height: 106, borderRadius: 53 }]}>
            {photoLoading ? <ActivityIndicator color={c.gold} /> : user?.profilePhoto ?
              <Image source={{ uri: user.profilePhoto }} style={StyleSheet.absoluteFill} /> : <Text style={s.initials}>{initials}</Text>}
          </View>
          <View style={[s.close, { position: 'absolute', bottom: 0, right: -10, minWidth: 35, minHeight: 35 }]}>
            <Ionicons name="camera-outline" size={21} color={c.text} /></View>
        </View>
        <Text style={[s.buttonText, { marginTop: 12, textDecorationLine: 'underline' }]}>Change photo</Text>
      </Pressable>
      {!!user?.profilePhoto && <Pressable style={touch(ui.iconButton)} disabled={busy} onPress={removePhoto}>
        <Text style={s.caption}>Remove photo</Text></Pressable>}
    </View>
    <Entry label="Full name" value={name} onChangeText={setName} autoCapitalize="words" busy={busy} />
    <View style={s.rule} />
    {[['email', 'mail-outline', 'Email'], ['phone', 'call-outline', 'Phone number']].map(([type, icon, label]) =>
      <Pressable key={type} accessibilityLabel={`Change ${label.toLowerCase()}, ${user?.[type] || 'Not added'}`} disabled={busy} accessibilityRole="button" style={touch([s.row, s.paper, { padding: 14 }])}
        onPress={() => navigation.navigate('ChangeContact', { type })}>
        <Ionicons name={icon} color={bronze} size={25} /><View style={s.split} />
        <View style={s.flex}><Text style={s.text}>{label}</Text><Text style={s.sub}>{user?.[type] || 'Not added'}</Text></View>
        {compact ? <Ionicons name="chevron-forward" size={20} color={c.text} /> : <Text style={s.text}>Change</Text>}
      </Pressable>)}
    <Note>Each contact needs a code and can be changed once every 15 days.</Note>
    <Button title={busy ? 'Saving…' : 'Save changes'} onPress={save} disabled={busy} />
  </Page>;
}

export function OwnerPassword({ navigation, values, busy, error, success, save }) {
  const { s } = useOwnerStyle();
  const compact = useCompactForm();
  return <Page title="Change password" navigation={navigation} busy={busy}>
    <View style={[s.passwordNotice, compact && s.stackedNotice]}>
      <View style={s.lockTile}>
        <Image accessible={false} resizeMode="contain" source={require('../../../assets/owner/padlock.png')}
          style={s.lockImage} />
      </View>
      {!compact && <View style={s.split} />}
      <Text style={[s.text, compact ? s.centeredNotice : s.flex]}>
        You’ll need to sign in again after changing your password.
      </Text>
    </View>
    {values.map(([label, value, update], i) => <View key={label} style={{ gap: 8 }}>
      <Entry secret label={label} value={value} onChangeText={update} busy={busy}
        autoComplete={i === 0 ? 'current-password' : 'new-password'} />
      {i === 1 && <Text style={s.sub}>Use at least 8 characters.</Text>}
    </View>)}
    {!!error && <Text accessibilityLiveRegion="polite" style={s.error}>{error}</Text>}
    {!!success && <Text accessibilityLiveRegion="polite" style={s.text}>{success}</Text>}
    <Button title={busy ? 'Updating…' : 'Change password'} disabled={busy} onPress={save} />
    <Button secondary title="Cancel" disabled={busy} onPress={() => navigation.goBack()} />
  </Page>;
}

function VerificationCode({ value, update, busy }) {
  const { s, c } = useOwnerStyle();
  const [focused, focus] = useState(false);
  return <View>
    <View accessible={false} importantForAccessibility="no-hide-descendants" pointerEvents="none" style={[s.row, { gap: 6 }]}>
      {Array.from({ length: 6 }, (_, i) => <View key={i} style={[s.paper, s.flex, s.center,
        { minHeight: 58, borderRadius: 12 }, focused && i === value.length && { borderColor: c.bronze, borderWidth: 2 }]}>
        <Text style={s.heading}>{value[i] || ''}</Text></View>)}
    </View>
    <TextInput autoFocus value={value} onChangeText={v => update(v.replace(/\D/g, '').slice(0, 6))} editable={!busy}
      maxLength={6} keyboardType="number-pad" accessibilityLabel="Six-digit verification code"
      onFocus={() => focus(true)} onBlur={() => focus(false)} style={[StyleSheet.absoluteFill, { opacity: 0.01 }]}
      autoComplete={Platform.OS === 'android' ? 'sms-otp' : 'one-time-code'} />
  </View>;
}

export function OwnerContact({ navigation, isEmail, current, busy, sentTo, value, setValue, password, setPassword,
  code, setCode, error, clear, sendCode, verify, restart }) {
  const { s, c } = useOwnerStyle();
  const compact = useCompactForm();
  const label = isEmail ? 'email' : 'phone number';
  return <Page title={(sentTo ? 'Verify ' : 'Change ') + label} navigation={navigation} busy={busy}>
    {sentTo ? <>
      <View style={[s.dark, { alignSelf: 'center', padding: 25 }]}>
        <Ionicons name="chatbubble-ellipses-outline" color={c.gold} size={69} />
      </View>
      <Text style={s.question}>Enter your code</Text>
      <Text style={s.explain}>Enter the 6-digit code sent to {sentTo}.</Text>
      <VerificationCode value={code} busy={busy} update={v => { setCode(v); clear(); }} />
      <View style={s.rule} />
    </> : <>
      <View style={[s.banner, compact && s.stackedNotice]}>
        <View style={compact ? s.fullWidth : s.flex}><Text style={s.caption}>Current {label}</Text><Text style={s.tileText}>{current || 'Not added'}</Text></View>
        {!compact && <Image accessible={false} source={isEmail ? require('../../../assets/owner/envelope.png') : require('../../../assets/owner/phone.png')}
          style={s.illustration} resizeMode="contain" />}
      </View>
      <Entry label={'New ' + label} value={value} onChangeText={v => { setValue(v); clear(); }}
        busy={busy} keyboardType={isEmail ? 'email-address' : 'phone-pad'} />
      <Entry label="Current password" secret value={password} onChangeText={v => { setPassword(v); clear(); }} busy={busy} />
      <Note>You can change your {label} once every 15 days.</Note>
    </>}
    {!!error && <Text style={s.error} accessibilityLiveRegion="polite">{error}</Text>}
    <Button title={busy ? 'Please wait…' : sentTo ? 'Verify and update' : 'Send code'}
      disabled={busy} onPress={sentTo ? verify : sendCode} />
    {!!sentTo && <Button secondary title="Start again" disabled={busy} onPress={restart} />}
  </Page>;
}
