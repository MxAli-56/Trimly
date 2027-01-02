import React, { useCallback, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { barberDetail, proposalBody, actionError, canReschedule, newTimeAllowed } from '../../services/appointmentActions';
import useBarberAction from '../../hooks/useBarberAction';
import Colors from '../../constants/Colors';
import { ui, touch } from '../../theme/luxury';
import { karachiDate, time12 } from '../../utils/bookingUtils';
import { toast } from '../../utils/toast';
import ToastHost from '../shared/ToastHost';

// The same booking window the customer has.
const DAYS = 16;
// Every half hour. The server refuses a time outside working hours or already taken.
const TIMES = Array.from({ length: 31 }, (_, i) =>
  `${String(8 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);

const dayLabel = date => new Date(date + 'T00:00:00Z').toLocaleDateString('en-GB', {
  weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC',
});

// A field that is chosen from a list, never typed.
function Select({ icon, label, value, placeholder, open, onToggle, options, selected, text, onPick, empty }) {
  return (
    <View>
      <Text style={styles.label}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open }}
        style={touch([styles.field, open && styles.fieldOpen])} onPress={onToggle}>
        <Ionicons name={icon} size={18} color={Colors.secondary} />
        <Text style={[styles.value, !value && styles.placeholder]}>{value || placeholder}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={Colors.textMuted} />
      </Pressable>
      {open && (options.length ? (
        <ScrollView nestedScrollEnabled style={styles.list} contentContainerStyle={styles.chips}>
          {options.map(option => (
            <Pressable key={option} accessibilityRole="button" accessibilityState={{ selected: option === selected }}
              style={touch([styles.chip, option === selected && styles.chipOn])} onPress={() => onPick(option)}>
              <Text style={[styles.chipText, option === selected && styles.chipTextOn]}>{text(option)}</Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : <Text style={styles.note}>{empty}</Text>)}
    </View>
  );
}

export default function AppointmentOptions({ id }) {
  const navigation = useNavigation();
  const { run, owner, working } = useBarberAction(id);
  const [booking, setBooking] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [picking, setPicking] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [reason, setReason] = useState('');
  const [now, setNow] = useState(Date.now());
  const mounted = useRef(true);
  const load = useCallback(() => barberDetail(id, owner).then(row => {
    if (mounted.current) setBooking(row);
  }).catch(e => { if (mounted.current) setError(actionError(e)); }), [id, owner]);
  useEffect(() => {
    mounted.current = true;
    load();
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => { mounted.current = false; clearInterval(timer); };
  }, [load]);

  if (error) return <Text>{error}</Text>;
  if (booking?.status !== 'CONFIRMED' || !canReschedule(booking, now)) return null;

  const dates = Array.from({ length: DAYS }, (_, day) => karachiDate(now + day * 86400000));
  const times = date ? TIMES.filter(option => newTimeAllowed(date, option, now) &&
    (date !== booking.date || option !== booking.startTime)) : [];
  const body = proposalBody(date, time, reason);
  const valid = body && times.includes(time);
  const close = () => {
    if (working) return;
    setEditing(false); setPicking(''); setDate(''); setTime(''); setReason('');
  };
  const send = async () => {
    await run('PROPOSE', body, () => {
      toast.success('Reschedule request sent to the customer.');
      navigation.goBack();
    });
    // A refusal such as TOO_LATE_TO_RESCHEDULE means this screen's copy is stale.
    if (mounted.current) load();
  };

  return (
    <View style={{ marginVertical: 16 }}>
      <Pressable accessibilityRole="button" style={touch([styles.outline, working && styles.off])}
        onPress={() => setEditing(true)} disabled={working}>
        <Text style={styles.outlineText}>Reschedule</Text>
      </Pressable>
      {editing && (
        <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={close}>
          <KeyboardAvoidingView behavior="padding" style={styles.overlay}>
            <View style={styles.card}>
              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.form}>
                <View style={styles.head}>
                  <Text style={styles.title} accessibilityRole="header">Reschedule</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={close} hitSlop={10}>
                    <Ionicons name="close" size={24} color={Colors.textSecondary} />
                  </Pressable>
                </View>
                <Text style={styles.note}>The customer has to accept the new time.</Text>
                <Select icon="calendar-outline" label="Date" placeholder="Select a new date"
                  value={date && dayLabel(date)} open={picking === 'date'}
                  onToggle={() => setPicking(picking === 'date' ? '' : 'date')}
                  options={dates} selected={date} text={dayLabel}
                  onPick={option => { setDate(option); setTime(''); setPicking('time'); }} />
                <Select icon="time-outline" label="Time" placeholder="Select a new time"
                  value={time12(time)} open={picking === 'time'}
                  onToggle={() => setPicking(picking === 'time' ? '' : 'time')}
                  options={times} selected={time} text={time12}
                  onPick={option => { setTime(option); setPicking(''); }}
                  empty={date ? 'No time left on this day. Choose another date.' : 'Choose a date first.'} />
                <View>
                  <Text style={styles.label}>Reason</Text>
                  <TextInput style={styles.input} value={reason} onChangeText={setReason} multiline maxLength={500}
                    onFocus={() => setPicking('')} accessibilityLabel="Reason"
                    placeholder="Why are you changing the time?" placeholderTextColor={Colors.textMuted} />
                </View>
                <Pressable accessibilityRole="button" style={touch([styles.solid, (working || !valid) && styles.off])}
                  disabled={working || !valid} onPress={send}>
                  <Text style={styles.solidText}>{working ? 'Sending…' : 'Send request'}</Text>
                </Pressable>
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
          <ToastHost />
        </Modal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  outline: { ...ui.action, backgroundColor: 'transparent', borderWidth: 1.5, borderColor: Colors.secondary },
  outlineText: { ...ui.actionText, color: ui.c.onCard },
  solid: ui.action,
  solidText: ui.actionText,
  off: { opacity: 0.5 },
  overlay: { flex: 1, justifyContent: 'center', padding: 22, backgroundColor: 'rgba(0,0,0,0.55)' },
  card: { ...ui.card, borderWidth: 1, borderColor: Colors.secondary, maxHeight: '90%' },
  form: { padding: 20, gap: 14 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { ...ui.heading, fontSize: 20 },
  note: { color: Colors.textSecondary, fontSize: 13, lineHeight: 19 },
  label: { ...ui.label, marginBottom: 7 },
  field: { ...ui.field, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12 },
  fieldOpen: { borderColor: Colors.secondary },
  value: { flex: 1, color: ui.c.onCard, fontSize: 14 },
  placeholder: { color: Colors.textMuted },
  list: { maxHeight: 180, marginTop: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 999, borderWidth: 1,
    borderColor: ui.c.cardDivider },
  chipOn: { backgroundColor: Colors.secondary, borderColor: Colors.secondary },
  chipText: { color: ui.c.onCard, fontSize: 13 },
  chipTextOn: { color: Colors.primary, fontWeight: '800' },
  input: { ...ui.field, minHeight: 76, padding: 12, textAlignVertical: 'top', color: ui.c.onCard, fontSize: 14 },
});
