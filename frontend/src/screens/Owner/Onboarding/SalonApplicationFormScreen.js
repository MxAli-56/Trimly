import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, BackHandler, FlatList, Image, KeyboardAvoidingView, Modal, Platform,
  Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useNavigation, useRoute } from '@react-navigation/native';

import Colors from '../../../constants/Colors';
import PinPickerModal from '../../../components/shared/PinPickerModal';
import useAuthStore from '../../../store/useAuthStore';
import { accountOf } from '../../../utils/bookingUtils';
import useSalonApplicationStore from '../../../store/useSalonApplicationStore';
import { applicationMessage, classify, fieldErrorsOf } from '../../../services/salonApplicationService';
import {
  DAYS, DAY_LABEL, SALON_TYPES, STATUS, STEPS, TIME_SLOTS, changedKeys, clearedKeys, accountStillHere, copyDay, emptyValues,
  fieldsOfStep, firstIncompleteStep, payloadOf, photoProblem, pinText, stepOfError, time12,
  validate, valuesFromApplication,
} from '../../../utils/salonApplication';

const COPY = [
  ['Build your brand', 'Tell customers who you are. This is what they will see once you are approved.'],
  ['Where are you located?', 'Customers use your pin and address to find you.'],
  ['Show your storefront', 'Admins use this photo to verify your salon. Customers never see it.'],
  ['Review and submit', 'Check everything. An admin reviews it before customers can find your salon.'],
];

export default function SalonApplicationFormScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const store = useSalonApplicationStore();
  const { current: app, busy, conflict, conflictFailed } = store;
  const routeId = route.params?.applicationId || '';
  const accountPhone = useAuthStore(state => state.user?.phone) || '';

  const [values, setValues] = useState(emptyValues);
  const [saved, setSaved] = useState(emptyValues);
  const [step, setStep] = useState(1);
  const [errors, setErrors] = useState({});
  const [banner, setBanner] = useState('');
  const [ready, setReady] = useState(!routeId);
  const [loadFailed, setLoadFailed] = useState('');
  const [mapOpen, setMapOpen] = useState(false);
  const [picker, setPicker] = useState(null); // { day, which }
  const [local, setLocal] = useState(null);   // { asset, state: 'uploading' | 'failed', message }
  const scroll = useRef(null);
  const spots = useRef({});
  const leaving = useRef(false);
  const initialised = useRef('');
  const mounted = useRef(true);
  const account = useAuthStore(accountOf);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  // A result that arrives after the owner left, or on another account, changes nothing here.
  const stillHere = accountStillHere(useAuthStore.getState, mounted);

  const dirty = changedKeys(values, saved).length > 0;
  const editable = !app || app.status === STATUS.DRAFT || app.status === STATUS.REJECTED;
  const working = !!busy;

  // ---- load and resume ----
  const load = useCallback(async () => {
    setLoadFailed('');
    try {
      const loaded = await useSalonApplicationStore.getState().open(routeId);
      const initial = valuesFromApplication(loaded);
      initialised.current = loaded.id;
      setValues(initial); setSaved(initial);
      setStep(firstIncompleteStep(initial, loaded.hasStorefront));
      setReady(true);
    } catch (error) {
      setLoadFailed(applicationMessage(error, 'The application could not be loaded.'));
    }
  }, [routeId]);
  useEffect(() => {
    if (routeId) load(); else useSalonApplicationStore.getState().close();
    return () => useSalonApplicationStore.getState().close();
  }, [routeId, load]);

  const set = (key, value) => {
    setValues(previous => ({ ...previous, [key]: value }));
    setErrors(previous => (previous[key] ? { ...previous, [key]: undefined } : previous));
  };

  // ---- saving ----
  const report = error => {
    const kind = classify(error);
    const named = fieldErrorsOf(error);
    if (Object.keys(named).length) setErrors(previous => ({ ...previous, ...named }));
    if (kind !== 'CONFLICT') setBanner(applicationMessage(error));
    return kind;
  };

  // Saves what changed since the server copy. True when the server holds the current values.
  // The API has no documented way to clear a field, so a cleared saved value is restored.
  const persist = async () => {
    let snapshot = values;
    const cleared = clearedKeys(snapshot, saved);
    if (cleared.length) {
      const kept = saved;
      const restore = {};
      const map = { openingHours: 'hours' };
      cleared.forEach(key => { restore[map[key] || key] = kept[map[key] || key]; });
      snapshot = { ...snapshot, ...restore };
      setValues(previous => ({ ...previous, ...restore }));
      setBanner('Clearing a saved detail is not supported yet, so the saved value was kept: ' + cleared.join(', ') + '.');
    } else setBanner('');
    const keys = changedKeys(snapshot, saved);
    if (!keys.length) return true;
    const at = account;
    try {
      const store = useSalonApplicationStore.getState();
      if (!store.current) {
        const made = await store.begin(payloadOf(snapshot));
        if (!made) return false;
        if (!stillHere(at)) return false;   // another owner or a closed form: no follow-up write
        const base = valuesFromApplication(made);
        if (stillHere(at)) setSaved(base);
        const rest = changedKeys(snapshot, base);
        if (rest.length) await useSalonApplicationStore.getState().save(payloadOf(snapshot, rest));
      } else {
        await store.save(payloadOf(snapshot, keys));
      }
      if (stillHere(at)) setSaved(snapshot);
      return true;
    } catch (error) {
      if (!stillHere(at) || error?.stale) return false;
      if (error?.unconfirmed) setBanner('We could not confirm the save. Your edits are kept here. Tap Continue to check again; the same request is reused, so no duplicate is made.');
      else report(error);
      return false;
    }
  };

  const goBackNow = () => { leaving.current = true; navigation.goBack(); };

  const saveAndExit = async () => {
    if (!values.name.trim() && !app && !dirty) return goBackNow();
    if (await persist()) goBackNow();
    else Alert.alert('Not saved', 'Your changes could not be saved. Stay here and retry, or leave without saving.', [
      { text: 'Stay', style: 'cancel' }, { text: 'Leave', style: 'destructive', onPress: goBackNow },
    ]);
  };

  // Leaving with unsaved edits always asks first.
  useEffect(() => navigation.addListener('beforeRemove', event => {
    if (leaving.current || !dirty || !editable) return;
    event.preventDefault();
    Alert.alert('Discard changes?', 'You have edits that are not saved.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => { leaving.current = true; navigation.dispatch(event.data.action); } },
    ]);
  }), [navigation, dirty, editable]);

  useEffect(() => {
    const handler = BackHandler.addEventListener('hardwareBackPress', () => {
      if (step > 1 && !working) { setStep(step - 1); return true; }
      return false;
    });
    return () => handler.remove();
  }, [step, working]);

  // ---- steps ----
  const stepErrors = number => {
    const all = validate(values, { hasPhoto: !!app?.hasStorefront });
    const mine = {};
    fieldsOfStep(number).forEach(field => { if (all[field]) mine[field] = all[field]; });
    return mine;
  };
  const showErrors = found => {
    setErrors(found);
    const first = ['name', 'businessPhone', 'salonType', 'description', 'city', 'area', 'address', 'location', 'hours', 'photo']
      .find(field => found[field]);
    if (first && spots.current[first] != null) scroll.current?.scrollTo({ y: Math.max(0, spots.current[first] - 12), animated: true });
  };

  const next = async () => {
    if (working) return;
    const found = stepErrors(step);
    if (Object.keys(found).length) return showErrors(found);
    setErrors({});
    if (!(await persist())) return;
    setStep(step + 1);
    scroll.current?.scrollTo({ y: 0, animated: false });
  };

  const submit = async () => {
    if (working) return;
    const found = validate(values, { hasPhoto: !!app?.hasStorefront });
    if (Object.keys(found).length) {
      const target = stepOfError(found);
      setStep(target); return showErrors(found);
    }
    if (!(await persist())) return;
    const at = account;
    try {
      await useSalonApplicationStore.getState().submit();
      if (!stillHere(at)) return;
      leaving.current = true;
      navigation.replace('OwnerApplications', { submitted: true });
    } catch (error) {
      if (!stillHere(at) || error?.stale) return;
      if (error?.denied) setBanner(error.message);
      else if (error?.unconfirmed) setBanner('We could not confirm the submission. Open My applications and refresh before trying again.');
      else if (report(error) === 'CONFLICT') setBanner('');
    }
  };

  // ---- photo ----
  const choosePhoto = async source => {
    if (working || !editable) return;
    const at = account;
    const appId = useSalonApplicationStore.getState().current?.id || '';
    try {
      const permission = source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setLocal({ state: 'failed', message: `Allow ${source === 'camera' ? 'camera' : 'photo'} access in Settings, or choose the other option.` });
        return;
      }
      const options = { mediaTypes: ['images'], allowsEditing: false, quality: 0.8 };
      const result = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      if (result.canceled || !result.assets?.length) return;
      if (!stillHere(at)) return;          // the owner or form changed while the picker was open
      await sendPhoto(result.assets[0], at, appId);
    } catch {
      setLocal({ state: 'failed', message: 'The photo could not be opened. Try again.' });
    }
  };
  const sendPhoto = async (asset, at = account, appId = useSalonApplicationStore.getState().current?.id || '') => {
    const problem = photoProblem(asset);
    if (problem) return setLocal(previous => ({ ...previous, state: 'failed', message: problem }));
    if (!(await persist())) return;           // revision must be current before an upload
    if (!stillHere(at) || (appId && useSalonApplicationStore.getState().current?.id !== appId)) return;
    setLocal({ asset, state: 'uploading', message: '' });
    try {
      await useSalonApplicationStore.getState().upload(asset, 'STOREFRONT');
      if (!stillHere(at)) return;
      setErrors(previous => ({ ...previous, photo: undefined }));
      setLocal({ asset, state: 'saved', message: '' });
    } catch (error) {
      if (!stillHere(at) || error?.stale) return;
      setLocal({ asset, state: 'failed', message: error?.denied ? error.message : error?.unconfirmed ? 'The server did not confirm the photo. Try again.' : classify(error) === 'CONFLICT'
        ? 'The application changed elsewhere. Reload it below, then add the photo again.' : applicationMessage(error, 'Upload failed.') });
    }
  };

  // ---- hours ----
  const setDay = (day, patch) => set('hours', { ...values.hours, [day]: { ...(values.hours[day] || { isClosed: false, openTime: '', closeTime: '' }), ...patch } });

  // ---- conflict ----
  const keepMine = () => { useSalonApplicationStore.getState().resolveConflict(true); setSaved(valuesFromApplication(conflict)); setBanner('Your edits are kept. Save again to apply them.'); };
  const useTheirs = () => { const v = valuesFromApplication(conflict); useSalonApplicationStore.getState().resolveConflict(false); setValues(v); setSaved(v); setBanner(''); };

  if (loadFailed) {
    return <Shell><Notice text={loadFailed} action="Retry" onAction={load} /><Link text="Back" onPress={goBackNow} /></Shell>;
  }
  if (!ready || (routeId && !app)) return <Shell><ActivityIndicator style={{ marginTop: 80 }} color={Colors.secondary} /></Shell>;
  if (!editable) {
    return <Shell><Notice text="This application is in review and cannot be edited right now." action="Back" onAction={goBackNow} /></Shell>;
  }

  const [title, hint] = COPY[step - 1];
  const spot = key => ({ onLayout: e => { spots.current[key] = e.nativeEvent.layout.y; } });

  return (
    <SafeAreaView style={styles.fill} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" style={styles.icon} disabled={working}
          onPress={() => (step > 1 ? setStep(step - 1) : navigation.goBack())}>
          <Ionicons name="arrow-back" size={24} color={Colors.primary} />
        </Pressable>
        <Text style={styles.barTitle} accessibilityRole="header">Step {step} of {STEPS.length}</Text>
        <Pressable accessibilityRole="button" style={styles.save} disabled={working} onPress={saveAndExit}>
          <Text style={styles.saveText}>Save & exit</Text>
        </Pressable>
      </View>
      <View style={styles.track} accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: 4, now: step }}>
        {STEPS.map((_, index) => <View key={index} style={[styles.dot, index < step && styles.dotOn]} />)}
      </View>

      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
          <Text style={styles.heading} accessibilityRole="header">{title}</Text>
          <Text style={styles.hint}>{hint}</Text>

          {app?.status === STATUS.REJECTED && !!app.rejectionReason && (
            <View style={styles.warn} accessibilityRole="alert">
              <Ionicons name="alert-circle-outline" size={20} color={Colors.error} />
              <Text style={styles.warnText}>Rejected: {app.rejectionReason}</Text>
            </View>
          )}
          {!!conflict && (
            <View style={styles.warn} accessibilityRole="alert">
              <Text style={styles.warnText}>This application changed on another device. Choose which version to keep.</Text>
              <Pressable accessibilityRole="button" style={styles.ghost} onPress={keepMine}><Text style={styles.ghostText}>Keep my edits</Text></Pressable>
              <Pressable accessibilityRole="button" style={styles.ghost} onPress={useTheirs}><Text style={styles.ghostText}>Use the saved version</Text></Pressable>
            </View>
          )}
          {conflictFailed && (
            <View style={styles.warn} accessibilityRole="alert">
              <Text style={styles.warnText}>This application changed elsewhere and the latest copy could not be loaded.</Text>
              <Pressable accessibilityRole="button" style={styles.ghost} onPress={() => useSalonApplicationStore.getState().reloadConflict()}><Text style={styles.ghostText}>Try again</Text></Pressable>
            </View>
          )}
          {!!banner && <View style={styles.warn} accessibilityRole="alert"><Text style={styles.warnText}>{banner}</Text></View>}

          {step === 1 && <>
            <Field label="Salon name" value={values.name} onChangeText={v => set('name', v)} error={errors.name}
              maxLength={100} placeholder="e.g. The Grooming House" {...spot('name')} />
            <Field label="Business phone (optional)" value={values.businessPhone} error={errors.businessPhone}
              onChangeText={v => set('businessPhone', v.replace(/\D/g, '').slice(0, 11))} keyboardType="phone-pad"
              placeholder="03001234567" {...spot('businessPhone')} />
            <UsePhone phone={accountPhone} current={values.businessPhone} onUse={v => set('businessPhone', v)} />
            <View {...spot('salonType')}>
              <Text style={styles.label}>Who do you serve? (optional)</Text>
              <View style={styles.row}>
                {SALON_TYPES.map(type => {
                  const on = values.salonType === type.value;
                  return (
                    <Pressable key={type.value} accessibilityRole="radio" accessibilityState={{ selected: on }}
                      onPress={() => set('salonType', type.value)} style={[styles.choice, on && styles.choiceOn]}>
                      <Ionicons name={type.icon} size={22} color={on ? Colors.textLight : Colors.primary} />
                      <Text style={[styles.choiceText, on && { color: Colors.textLight }]}>{type.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
              {!!errors.salonType && <Text style={styles.error}>{errors.salonType}</Text>}
            </View>
            <Field label="Description (optional)" value={values.description} onChangeText={v => set('description', v)}
              multiline maxLength={500} error={errors.description} placeholder="A line or two about your salon" {...spot('description')} />
          </>}

          {step === 2 && <>
            <Field label="City" value={values.city} onChangeText={v => set('city', v)} error={errors.city} {...spot('city')} />
            <Field label="Area" value={values.area} onChangeText={v => set('area', v)} error={errors.area}
              placeholder="e.g. DHA Phase 6" {...spot('area')} />
            <Field label="Full street address" value={values.address} onChangeText={v => set('address', v)} error={errors.address}
              placeholder="Shop, building, street" multiline {...spot('address')} />
            <View {...spot('location')}>
              <Text style={styles.label}>Map pin</Text>
              <Pressable accessibilityRole="button" style={[styles.pin, errors.location && styles.pinError]} onPress={() => setMapOpen(true)}>
                <Ionicons name={values.location ? 'location' : 'location-outline'} size={22} color={Colors.secondary} />
                <Text style={styles.pinText}>{values.location ? `Pin set · ${pinText(values.location)}` : 'Drop a pin on the map'}</Text>
                <Text style={styles.link}>{values.location ? 'Change' : 'Open map'}</Text>
              </Pressable>
              {!!errors.location && <Text style={styles.error}>{errors.location}</Text>}
            </View>
            <View {...spot('hours')}>
              <Text style={styles.label}>Opening hours (optional)</Text>
              {DAYS.map(day => {
                const entry = values.hours[day];
                return (
                  <View key={day} style={styles.day}>
                    <Text style={styles.dayName}>{DAY_LABEL[day]}</Text>
                    <View style={styles.dayCol}>
                      <View style={styles.row}>
                        <Seg label="Open" on={entry && !entry.isClosed} onPress={() => setDay(day, { isClosed: false })} />
                        <Seg label="Closed" on={!!entry?.isClosed} onPress={() => setDay(day, { isClosed: true })} />
                      </View>
                      {entry && !entry.isClosed && (
                        <View style={styles.row}>
                          <Pressable accessibilityRole="button" accessibilityLabel={`${DAY_LABEL[day]} opens at ${time12(entry.openTime)}`}
                            style={styles.time} onPress={() => setPicker({ day, which: 'openTime' })}>
                            <Text style={styles.timeText}>{time12(entry.openTime)}</Text>
                          </Pressable>
                          <Text style={styles.hint}>to</Text>
                          <Pressable accessibilityRole="button" accessibilityLabel={`${DAY_LABEL[day]} closes at ${time12(entry.closeTime)}`}
                            style={styles.time} onPress={() => setPicker({ day, which: 'closeTime' })}>
                            <Text style={styles.timeText}>{time12(entry.closeTime)}</Text>
                          </Pressable>
                        </View>
                      )}
                      {entry && !entry.isClosed && entry.openTime && entry.closeTime && (
                        <Pressable accessibilityRole="button" onPress={() => set('hours', copyDay(values.hours, day, DAYS.filter(d => d !== day)))}>
                          <Text style={styles.link}>Copy to all other days</Text>
                        </Pressable>
                      )}
                    </View>
                  </View>
                );
              })}
              {!!errors.hours && <Text style={styles.error}>{errors.hours}</Text>}
            </View>
          </>}

          {step === 3 && (
            <View {...spot('photo')}>
              <View style={styles.privacy}>
                <Ionicons name="lock-closed-outline" size={18} color={Colors.secondary} />
                <Text style={styles.privacyText}>Private verification photo. Show your entrance and business name. It is never used as your public cover.</Text>
              </View>
              <View style={[styles.photo, errors.photo && styles.pinError]}>
                {local?.asset && local.state !== 'failed' ? <Image source={{ uri: local.asset.uri }} style={StyleSheet.absoluteFill} accessibilityLabel="Selected storefront photo" />
                  : <Ionicons name={app?.hasStorefront ? 'checkmark-circle' : 'camera-outline'} size={40}
                    color={app?.hasStorefront ? Colors.success : Colors.textMuted} />}
                {local?.state === 'uploading' && <View style={styles.scrim}><ActivityIndicator color={Colors.white} /><Text style={styles.scrimText}>Uploading…</Text></View>}
              </View>
              <Text style={styles.status} accessibilityLiveRegion="polite">
                {local?.state === 'uploading' ? 'Uploading your photo…'
                  : app?.hasStorefront ? 'Storefront photo saved.' : 'No storefront photo yet.'}
              </Text>
              {local?.state === 'failed' && <Text style={styles.error}>{local.message}</Text>}
              {!!errors.photo && <Text style={styles.error}>{errors.photo}</Text>}
              <View style={styles.row}>
                <Pressable accessibilityRole="button" disabled={working} style={[styles.ghost, styles.grow]} onPress={() => choosePhoto('camera')}>
                  <Ionicons name="camera-outline" size={18} color={Colors.primary} /><Text style={styles.ghostText}>Camera</Text>
                </Pressable>
                <Pressable accessibilityRole="button" disabled={working} style={[styles.ghost, styles.grow]} onPress={() => choosePhoto('library')}>
                  <Ionicons name="images-outline" size={18} color={Colors.primary} /><Text style={styles.ghostText}>Gallery</Text>
                </Pressable>
              </View>
              {local?.state === 'failed' && local.asset && !photoProblem(local.asset) && (
                <Pressable accessibilityRole="button" disabled={working} style={styles.ghost} onPress={() => sendPhoto(local.asset)}>
                  <Text style={styles.ghostText}>Retry upload</Text>
                </Pressable>
              )}
              {!!app?.hasStorefront && <Text style={styles.hint}>To replace it, choose a new photo. The saved one stays until the new one uploads.</Text>}
            </View>
          )}

          {step === 4 && <>
            <Summary title="Brand" onEdit={() => setStep(1)} rows={[
              ['Name', values.name], ['Phone', values.businessPhone || 'Not added'],
              ['Type', SALON_TYPES.find(t => t.value === values.salonType)?.label || '—'],
              ['About', values.description || 'Not added']]} />
            <Summary title="Location" onEdit={() => setStep(2)} rows={[
              ['Address', [values.address, values.area, values.city].filter(Boolean).join(', ')],
              ['Pin', values.location ? pinText(values.location) : 'Not set'],
              ...DAYS.map(day => [DAY_LABEL[day], !values.hours[day] ? 'Not set' : values.hours[day].isClosed ? 'Closed'
                : `${time12(values.hours[day].openTime)} – ${time12(values.hours[day].closeTime)}`])]} />
            <Summary title="Verification" onEdit={() => setStep(3)} rows={[
              ['Storefront photo', app?.hasStorefront ? 'Saved (private)' : 'Missing'],
              ['CNIC', app?.cnicMasked ? `On file · ${app.cnicMasked}` : app?.cnicOnFile ? 'On file' : 'Checked when you submit']]} />
            <Text style={styles.hint}>An admin reviews your application manually before customers can find your salon. We cannot promise how long it takes.</Text>
            {Object.keys(errors).some(k => errors[k]) && <Text style={styles.error}>Fix the highlighted details first.</Text>}
          </>}
        </ScrollView>

        <View style={styles.footer}>
          <Pressable accessibilityRole="button" disabled={working} onPress={step === 4 ? submit : next}
            style={[styles.primary, working && { opacity: 0.6 }]}>
            {working ? <ActivityIndicator color={Colors.textLight} />
              : <Text style={styles.primaryText}>{step === 4 ? (app?.status === STATUS.REJECTED ? 'Resubmit for review' : 'Submit application') : 'Continue'}</Text>}
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      <PinPickerModal visible={mapOpen} initial={values.location} onClose={() => setMapOpen(false)}
        onConfirm={point => { set('location', point); setMapOpen(false); }} />
      <TimeModal picker={picker} values={values} onClose={() => setPicker(null)}
        onPick={time => { setDay(picker.day, { [picker.which]: time }); setPicker(null); }} />
    </SafeAreaView>
  );
}

// ---- small pieces ----
function Shell({ children }) { return <SafeAreaView style={styles.fill}><View style={styles.body}>{children}</View></SafeAreaView>; }
function Link({ text, onPress }) { return <Pressable accessibilityRole="button" style={styles.ghost} onPress={onPress}><Text style={styles.ghostText}>{text}</Text></Pressable>; }
function Notice({ text, action, onAction }) {
  return <View style={styles.warn} accessibilityRole="alert"><Text style={styles.warnText}>{text}</Text><Link text={action} onPress={onAction} /></View>;
}
function Seg({ label, on, onPress }) {
  return <Pressable accessibilityRole="radio" accessibilityState={{ selected: !!on }} onPress={onPress} style={[styles.seg, on && styles.segOn]}>
    <Text style={[styles.segText, on && { color: Colors.textLight }]}>{label}</Text></Pressable>;
}
function Field({ label, error, multiline, ...props }) {
  return (
    <View onLayout={props.onLayout}>
      <Text style={styles.label}>{label}</Text>
      <TextInput {...props} multiline={multiline} accessibilityLabel={label} placeholderTextColor={Colors.textMuted}
        style={[styles.input, multiline && { minHeight: 88, textAlignVertical: 'top' }, !!error && styles.inputError]} />
      {!!error && <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text>}
    </View>
  );
}
function UsePhone({ phone, current, onUse }) {
  const digits = String(phone || '').replace(/\D/g, '');
  const local = digits.startsWith('92') ? '0' + digits.slice(2) : digits;
  if (!/^[0-9]{11}$/.test(local) || local === current) return null;
  return <Pressable accessibilityRole="button" onPress={() => onUse(local)}><Text style={styles.link}>Use my verified number ({local})</Text></Pressable>;
}
function Summary({ title, rows, onEdit }) {
  return (
    <View style={styles.card}>
      <View style={styles.cardHead}><Text style={styles.label}>{title}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${title}`} hitSlop={10} onPress={onEdit}><Text style={styles.link}>Edit</Text></Pressable></View>
      {rows.map(([key, value]) => <View key={key} style={styles.sum}><Text style={styles.sumKey}>{key}</Text><Text style={styles.sumValue}>{value || '—'}</Text></View>)}
    </View>
  );
}
function TimeModal({ picker, values, onClose, onPick }) {
  const current = picker ? values.hours[picker.day]?.[picker.which] : '';
  const slots = useMemo(() => (current && !TIME_SLOTS.includes(current) ? [current, ...TIME_SLOTS] : TIME_SLOTS), [current]);
  return (
    <Modal visible={!!picker} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.sheetBack} onPress={onClose} accessibilityLabel="Close time picker" />
      <View style={styles.sheet}>
        <Text style={styles.label}>{picker ? `${DAY_LABEL[picker.day]} ${picker.which === 'openTime' ? 'opens' : 'closes'}` : ''}</Text>
        <FlatList data={slots} keyExtractor={item => item} initialNumToRender={20}
          renderItem={({ item }) => (
            <Pressable accessibilityRole="button" style={[styles.slot, item === current && styles.slotOn]} onPress={() => onPick(item)}>
              <Text style={[styles.slotText, item === current && { color: Colors.textLight }]}>{time12(item)}</Text>
            </Pressable>
          )} />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: Colors.background },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8 },
  icon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  barTitle: { fontSize: 14, fontWeight: '600', color: Colors.textSecondary },
  save: { minHeight: 48, paddingHorizontal: 12, justifyContent: 'center' },
  saveText: { color: Colors.secondary, fontWeight: '700' },
  track: { flexDirection: 'row', gap: 6, paddingHorizontal: 20, paddingBottom: 6 },
  dot: { flex: 1, height: 4, borderRadius: 2, backgroundColor: Colors.border },
  dotOn: { backgroundColor: Colors.secondary },
  body: { padding: 20, paddingBottom: 32, gap: 16 },
  heading: { fontSize: 26, fontWeight: '800', color: Colors.primary },
  hint: { color: Colors.textSecondary, lineHeight: 21 },
  label: { fontSize: 15, fontWeight: '600', color: Colors.primary, marginBottom: 6 },
  input: { minHeight: 52, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surface,
    paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: Colors.text },
  inputError: { borderColor: Colors.error },
  error: { color: Colors.error, marginTop: 6, lineHeight: 19 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center', flexWrap: 'wrap' },
  grow: { flex: 1 },
  choice: { flex: 1, minHeight: 76, borderRadius: 14, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surface,
    alignItems: 'center', justifyContent: 'center', gap: 4 },
  choiceOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  choiceText: { fontWeight: '600', color: Colors.primary },
  link: { color: Colors.secondary, fontWeight: '700', paddingVertical: 8 },
  pin: { minHeight: 56, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surface,
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14 },
  pinError: { borderColor: Colors.error },
  pinText: { flex: 1, color: Colors.text },
  day: { flexDirection: 'row', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderColor: Colors.border },
  dayName: { width: 40, fontWeight: '700', color: Colors.primary, paddingTop: 12 },
  dayCol: { flex: 1, gap: 8 },
  seg: { minHeight: 44, minWidth: 84, borderRadius: 10, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surface,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  segOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  segText: { fontWeight: '600', color: Colors.primary },
  time: { minHeight: 44, minWidth: 96, borderRadius: 10, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surface,
    alignItems: 'center', justifyContent: 'center' },
  timeText: { color: Colors.text, fontWeight: '600' },
  privacy: { flexDirection: 'row', gap: 10, padding: 12, borderRadius: 12, backgroundColor: Colors.surfaceSecondary, marginBottom: 12 },
  privacyText: { flex: 1, color: Colors.text, lineHeight: 20 },
  photo: { height: 200, borderRadius: 16, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surface,
    alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginBottom: 10 },
  scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(23,21,19,0.6)', alignItems: 'center', justifyContent: 'center', gap: 8 },
  scrimText: { color: Colors.white, fontWeight: '600' },
  status: { color: Colors.textSecondary, marginBottom: 10 },
  ghost: { minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surface,
    flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, marginTop: 6 },
  ghostText: { color: Colors.primary, fontWeight: '600' },
  warn: { padding: 14, borderRadius: 12, backgroundColor: '#FBEAE8', borderWidth: 1, borderColor: Colors.error, gap: 8, flexDirection: 'column' },
  warnText: { color: Colors.text, lineHeight: 20 },
  card: { backgroundColor: Colors.surface, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: Colors.border, gap: 6 },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sum: { flexDirection: 'row', gap: 12 },
  sumKey: { width: 104, color: Colors.textSecondary },
  sumValue: { flex: 1, color: Colors.text },
  footer: { padding: 16, paddingTop: 8, borderTopWidth: 1, borderColor: Colors.border, backgroundColor: Colors.background },
  primary: { minHeight: 54, borderRadius: 14, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: Colors.textLight, fontSize: 16, fontWeight: '700' },
  sheetBack: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { maxHeight: '55%', backgroundColor: Colors.background, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16 },
  slot: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 10 },
  slotOn: { backgroundColor: Colors.primary },
  slotText: { fontSize: 16, color: Colors.text },
});
