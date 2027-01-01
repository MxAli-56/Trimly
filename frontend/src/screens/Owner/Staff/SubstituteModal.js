import { Sheet, Avatar, Confirm, s } from './StaffUI';
import p, { bronze } from '../Profile/profileStyles';
import { BackHandler } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { ui, touch } from '../../../theme/luxury';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable,
  StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Colors from '../../../constants/Colors';
import staff, { staffDate } from '../../../services/ownerStaffService';
import useSalonForm from '../../../hooks/useSalonForm';
import { useStaffRead, useStaffWrite } from './useOwnerStaff';
import { toast } from '../../../utils/toast';
import { clock12 } from '../../../utils/bookingUtils';

export default function SubstituteModal({ scope, booking, close, exit, refresh }) {
  const [dialog, ask] = useState(null);
  const load = useCallback(() => staff.options(scope, booking), [scope, booking]);
  const { data, error, loading } = useStaffRead(scope, load);
  const [selectedId, setSelectedId] = useState('');
  const [reason, setReason] = useState('');
  const action = useStaffWrite(scope);
  const option = data?.find(row => row.barberProfileId === selectedId && row.available === true);
  const locked = action.busy || action.uncertain;
  const ready = !!data && !locked && reason.trim().length >= 3 && Number.isFinite(booking.depositAmount);
  const dismiss = () => {
    if (!action.busy) (action.uncertain || error ? refresh : close)();
  };
  useSalonForm({ dirty: !!(selectedId || reason), busy: action.busy, close: dismiss });
  useFocusEffect(useCallback(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { dismiss(); return true; });
    return () => subscription.remove();
  }, [action.busy, action.uncertain, error, close, refresh]));
  const confirm = choice => {
    if (!ready || choice === undefined) return;
    const label = choice ? 'Assign to ' + choice.name : 'Cancel booking';
    const terms = choice ? 'The time and deposit stay the same.' :
      'The salon will cancel this visit and record a full deposit refund of Rs ' + booking.depositAmount + '.';
    const send = action.prepare(current => staff.resolve(scope, booking, choice, reason, current), result => {
      refresh();
      if (choice) toast.success(choice.name + ' will take this booking.');
      else toast.success('Booking cancelled. Refund recorded: Rs ' + result.refundedAmount, 4000);
    });
    ask({ title: label + '?', icon: choice ? 'person-outline' : 'calendar-outline',
      danger: !choice, cancel: 'Go back', label: choice ? 'Confirm' : label, send,
      message: (booking.customerName || 'Customer') + ' · ' + staffDate(booking.bookingDate) +
        ' at ' + clock12(booking.startTime) + '\n' + terms });
  };
  return (
    <Sheet title="Choose a barber" back={dismiss} close={exit || dismiss} busy={action.busy}>
      <View style={s.glass}>
        <Text style={[p.heading, p.light]}>{booking.customerName || 'Customer'}</Text>
        <Text style={p.light}>{booking.services} · {staffDate(booking.bookingDate)} · {clock12(booking.startTime)} – {clock12(booking.endTime)}</Text>
        {Number.isFinite(booking.depositAmount) && <Text style={[p.text, p.light]}>Deposit Rs {booking.depositAmount}</Text>}
      </View>
      {loading && <ActivityIndicator color={Colors.secondary} />}
      {!!error && <Text style={styles.danger}>{error}</Text>}
      {!!data && <>
        <Text style={styles.label}>Barbers for this booking</Text>
        {!data.some(row => row.available === true) && <Text style={styles.muted}>No other barber is free at this time.</Text>}
        {data.map(row => {
          const selected = row === option;
          const disabled = row.available !== true || locked;
          return (
            <Pressable key={row.barberProfileId} accessibilityRole="radio" accessibilityState={{ checked: selected, disabled }}
              disabled={disabled} style={touch([styles.row, styles.person, selected && styles.selected])}
              onPress={() => { setSelectedId(row.barberProfileId); action.clearError(); }}>
              <Avatar name={row.name} />
              <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={20}
                color={disabled ? Colors.textMuted : Colors.primary} />
              <View style={styles.grow}>
                <Text style={styles.label}>{row.name || 'Barber'}</Text>
                <Text style={styles.muted}>{row.available === true
                  ? (Array.isArray(row.why) && row.why.join(' · ')) || 'Available'
                  : row.reason || 'Unavailable'}</Text>
              </View>
            </Pressable>
          );
        })}
        <Text style={styles.label}>Reason for the customer</Text>
        <TextInput style={styles.input} multiline maxLength={500} editable={!locked} value={reason}
          accessibilityLabel="Reason for the customer" placeholder="At least 3 characters" onChangeText={value => { setReason(value); action.clearError(); }} />
        <Text style={s.muted}>Reassigning keeps the time and deposit the same.</Text>
        {!Number.isFinite(booking.depositAmount) && <Text style={styles.danger}>Deposit unavailable. Refresh this booking.</Text>}
        {!!action.error && <Text style={styles.danger}>{action.error}</Text>}
        {!action.uncertain && <>
          <Pressable disabled={!ready || !option} style={touch([styles.primary, (!ready || !option) && styles.dim])}
            onPress={() => confirm(option)}>
            <Text style={styles.white}>{action.busy ? 'Checking.' : option ? 'Assign to ' + option.name : 'Assign barber'}</Text>
          </Pressable>
          <Pressable disabled={!ready} style={touch([styles.cancel, !ready && styles.dim])} onPress={() => confirm(null)}>
            <Text style={styles.danger}>Cancel booking and refund deposit</Text>
          </Pressable>
        </>}
      </>}
      {!action.busy && (!!error || !!action.error) && <Pressable style={touch(styles.primary)} onPress={refresh}>
        <Text style={styles.white}>Refresh bookings</Text>
      </Pressable>}
      <Confirm dialog={dialog} dismiss={() => ask(null)} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: p.row, grow: p.flex, label: p.text, muted: s.muted,
  person: s.card, selected: { borderColor: bronze, borderWidth: 2 },
  input: s.input, primary: s.button, cancel: ui.iconButton,
  danger: s.error, white: ui.actionText, dim: { opacity: 0.5 },
});
