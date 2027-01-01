import { Sheet, Avatar, Confirm, useStaffStyle } from './StaffUI';
import { BackHandler } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { ui, touch } from '../../../theme/luxury';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable,
  Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import staff, { staffDate } from '../../../services/ownerStaffService';
import useSalonForm from '../../../hooks/useSalonForm';
import { useStaffRead, useStaffWrite } from './useOwnerStaff';
import { toast } from '../../../utils/toast';
import { clock12 } from '../../../utils/bookingUtils';

export default function SubstituteModal({ scope, booking, close, exit, refresh }) {
  const { p, s, c, bronze } = useStaffStyle();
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
      {loading && <ActivityIndicator color={bronze} />}
      {!!error && <Text style={s.error}>{error}</Text>}
      {!!data && <>
        <Text style={p.text}>Barbers for this booking</Text>
        {!data.some(row => row.available === true) && <Text style={s.muted}>No other barber is free at this time.</Text>}
        {data.map(row => {
          const selected = row === option;
          const disabled = row.available !== true || locked;
          return (
            <Pressable key={row.barberProfileId} accessibilityRole="radio" accessibilityState={{ checked: selected, disabled }}
              disabled={disabled} style={touch([p.row, s.card, selected && { borderColor: bronze, borderWidth: 2 }])}
              onPress={() => { setSelectedId(row.barberProfileId); action.clearError(); }}>
              <Avatar name={row.name} />
              <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={20}
                color={disabled ? c.muted : c.bronze} />
              <View style={p.flex}>
                <Text style={p.text}>{row.name || 'Barber'}</Text>
                <Text style={s.muted}>{row.available === true
                  ? (Array.isArray(row.why) && row.why.join(' · ')) || 'Available'
                  : row.reason || 'Unavailable'}</Text>
              </View>
            </Pressable>
          );
        })}
        <Text style={p.text}>Reason for the customer</Text>
        <TextInput style={s.input} multiline maxLength={500} editable={!locked} value={reason}
          accessibilityLabel="Reason for the customer" placeholderTextColor={c.muted} placeholder="At least 3 characters" onChangeText={value => { setReason(value); action.clearError(); }} />
        <Text style={s.muted}>Reassigning keeps the time and deposit the same.</Text>
        {!Number.isFinite(booking.depositAmount) && <Text style={s.error}>Deposit unavailable. Refresh this booking.</Text>}
        {!!action.error && <Text style={s.error}>{action.error}</Text>}
        {!action.uncertain && <>
          <Pressable disabled={!ready || !option} style={touch([s.button, (!ready || !option) && { opacity: 0.5 }])}
            onPress={() => confirm(option)}>
            <Text style={ui.actionText}>{action.busy ? 'Checking.' : option ? 'Assign to ' + option.name : 'Assign barber'}</Text>
          </Pressable>
          <Pressable disabled={!ready} style={touch([ui.iconButton, !ready && { opacity: 0.5 }])} onPress={() => confirm(null)}>
            <Text style={s.error}>Cancel booking and refund deposit</Text>
          </Pressable>
        </>}
      </>}
      {!action.busy && (!!error || !!action.error) && <Pressable style={touch(s.button)} onPress={refresh}>
        <Text style={ui.actionText}>Refresh bookings</Text>
      </Pressable>}
      <Confirm dialog={dialog} dismiss={() => ask(null)} />
    </Sheet>
  );
}
