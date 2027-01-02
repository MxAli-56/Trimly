import { BarberCard, Sheet, Confirm, useStaffStyle } from './StaffUI';
import LeaveDate from './LeaveDate';
import { ui, touch } from '../../../theme/luxury';

import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  TextInput,
  Pressable,
  RefreshControl,
  Text,
  View,
  Switch,
} from 'react-native';
import { showDialog } from '../../../utils/dialog';
import { Ionicons } from '@expo/vector-icons';
import {
  useNavigation,
  useRoute,
} from '@react-navigation/native';
import useSalonForm from '../../../hooks/useSalonForm';
import { useStaffRead, useStaffScope, useStaffWrite } from './useOwnerStaff';
import ownerStaffService from '../../../services/ownerStaffService';
import { karachiDate, clock12 } from '../../../utils/bookingUtils';
import { toast } from '../../../utils/toast';

const formatDay = (day) => {
  if (!day) return 'Day';
  return day.charAt(0) + day.slice(1).toLowerCase();
};

const formatDate = (date) => {
  if (!date) return '-';

  const parsed = new Date(date);

  if (Number.isNaN(parsed.getTime())) return '-';

  return parsed.toLocaleDateString('en', {
    day: 'numeric',
    month: 'short',
    year: 'numeric', timeZone: 'Asia/Karachi',
  });
};

const OwnerBarberDetailsScreen = () => {
  const { p, s, c, bronze } = useStaffStyle();
  const navigation = useNavigation();
  const route = useRoute();

  const { barberProfileId, scope: expected } = route.params || {};
  const scope = useStaffScope(expected || {});
  const load = useCallback(() => ownerStaffService.getBarberDetails(scope, barberProfileId), [scope, barberProfileId]);
  const { data: barber, loading, error, reload } = useStaffRead(scope, load);
  const [dialog, confirm] = useState(null);
  const [more, expand] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [reason, setReason] = useState('');
  const removal = useStaffWrite(scope);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaveFrom, setLeaveFrom] = useState('');
  const [leaveTo, setLeaveTo] = useState('');
  const [leaveReason, setLeaveReason] = useState('');
  const toggle = useStaffWrite(scope);
  const away = useStaffWrite(scope);
  const back = useStaffWrite(scope);
  useSalonForm({
    open: removing || leaveOpen,
    dirty: (removing && !!reason) || (leaveOpen && !!(leaveFrom || leaveTo || leaveReason)),
    busy: removal.busy || toggle.busy || away.busy || back.busy,
    close: () => { setRemoving(false); setReason(''); setLeaveOpen(false); setLeaveFrom(''); setLeaveTo(''); setLeaveReason(''); },
  });
  const { name = 'Barber', phone, email, schedule = [], branch, employmentHistory: history = [] } = barber || {};
  const openBookings = () => navigation.navigate('OwnerBarberBookings', {
    scope, barberProfileId, barberName: name, barberUserId: barber.userId,
  });
  const setAvailable = value => toggle.prepare(
    () => ownerStaffService.setAvailability(scope, barberProfileId, value),
    () => { toast.success('Changes saved successfully.'); reload(); },
  )();
  // prepare() binds to the screen as it is when the button is pressed, so it is called then.
  const saveLeave = () => away.prepare(
    () => ownerStaffService.setUnavailability(scope, barberProfileId,
      { from: leaveFrom, to: leaveTo, reason: leaveReason }),
    result => {
      setLeaveOpen(false);
      setLeaveFrom('');
      setLeaveTo('');
      setLeaveReason('');
      reload();
      const count = result.affectedBookingsCount;
      if (count > 0) {
        navigation.navigate('OwnerBarberBookings', {
          scope, barberName: name, leaveBarberId: barber.userId, leaveFrom, leaveTo,
        });
      } else toast.success('Leave saved. No bookings fall in this period.');
    }
  )();
  const endLeave = () => confirm({
    title: 'End leave for ' + name + '?', message: 'This removes the leave set by the salon. The booking switch stays unchanged.',
    icon: 'person-outline', cancel: 'Keep leave', label: 'End leave',
    send: back.prepare(() => ownerStaffService.clearUnavailability(scope, barberProfileId), reload),
  });
  const remove = () => {
    const send = removal.prepare(
      () => ownerStaffService.removeBarber(scope, barberProfileId, reason),
      () => { navigation.goBack(); toast.success(name + ' has been removed from your salon.'); },
      count => {
        setRemoving(false);
        showDialog('Upcoming bookings', name + ' has ' + (count || 'some') +
          ' upcoming paid bookings. Reassign or cancel each one before removing this barber.',
        [{ text: 'Close' }, { text: 'View bookings', onPress: openBookings }]);
      }
    );
    confirm({ title: 'Remove ' + name + '?', message: 'This ends their employment at ' + branch.name + '.',
      icon: 'person-remove-outline', danger: true, cancel: 'Keep barber', label: 'Remove', send });
  };
  const awayNow = !!barber?.unavailableFrom && !!barber?.unavailableTo &&
    String(barber.unavailableTo).slice(0, 10) >= karachiDate();
  const busy = removal.busy || toggle.busy || away.busy || back.busy;
  const leaveLocked = away.busy || away.uncertain;
  const close = () => {
    if (busy) return;
    if (leaveOpen && !away.uncertain) { setLeaveOpen(false); away.clearError(); }
    else if (removing && !removal.uncertain) { setRemoving(false); removal.clearError(); }
    else navigation.goBack();
  };
  const row = (icon, label, onPress, danger = false) => (
    <Pressable style={touch([p.row, { minHeight: 48 }])} disabled={busy} onPress={onPress}>
      <Ionicons name={icon} size={22} color={danger ? c.danger : bronze} />
      <Text style={[p.text, p.flex, danger && s.error]}>{label}</Text>
      {!danger && <Ionicons name="chevron-forward" size={19} color={c.text} />}
    </Pressable>
  );
  return <Sheet key={leaveOpen ? 'leave' : removing ? 'remove' : 'profile'}
    title={leaveOpen ? 'Set leave' : removing ? 'Remove barber' : 'Barber details'}
    close={close} busy={busy} refreshControl={!removing && !leaveOpen ?
      <RefreshControl refreshing={false} enabled={!busy} onRefresh={reload} /> : undefined}>
    {loading ? <ActivityIndicator /> : error ? <>
      <Text style={s.error}>{error}</Text>
      <Pressable style={touch(s.button)} onPress={scope ? reload : close}><Text style={ui.actionText}>{scope ? 'Retry' : 'Go back'}</Text></Pressable>
    </> : barber && (leaveOpen ? <>
      <Text style={p.text}>{name}</Text>
      <LeaveDate label="First day" value={leaveFrom} min={karachiDate()} disabled={leaveLocked}
        change={date => { setLeaveFrom(date); if (leaveTo < date) setLeaveTo(date); away.clearError(); }} />
      <LeaveDate key={leaveFrom} label="Last day" value={leaveTo} min={leaveFrom || karachiDate()} disabled={leaveLocked}
        change={date => { setLeaveTo(date); away.clearError(); }} />
      <Text style={p.text}>Reason</Text>
      <TextInput style={s.input} value={leaveReason} onChangeText={text => { setLeaveReason(text); away.clearError(); }}
        editable={!leaveLocked} maxLength={300} multiline placeholderTextColor={c.muted} placeholder="At least 3 characters" accessibilityLabel="Reason for leave" />
      <Text style={[s.muted, { padding: 14, backgroundColor: c.neutral, borderRadius: 14 }]}>After saving, you’ll see any bookings that need another barber.</Text>
      {!!away.error && <Text style={s.error}>{away.error}</Text>}
      {!away.uncertain && <Pressable style={touch(s.button)} disabled={busy} onPress={saveLeave}>
        <Text style={ui.actionText}>{busy ? 'Saving…' : 'Save leave'}</Text></Pressable>}
      <Pressable style={touch(ui.iconButton)} onPress={close}><Text style={p.text}>{away.uncertain ? 'Return to Staff' : 'Cancel'}</Text></Pressable>
    </> : removing ? <>
      <Text style={p.text}>{name} · {branch.name}</Text>
      <TextInput style={s.input} value={reason} editable={!busy && !removal.uncertain}
        placeholderTextColor={c.muted} placeholder="Reason for removal" accessibilityLabel="Reason for removal" maxLength={500} multiline
        onChangeText={text => { setReason(text); removal.clearError(); }} />
      {!!removal.error && <Text style={s.error}>{removal.error}</Text>}
      {!removal.uncertain && <Pressable disabled={busy || reason.trim().length < 3}
        style={touch([s.button, { backgroundImage: c.destructiveFill }, (busy || reason.trim().length < 3) && { opacity: 0.5 }])} onPress={remove}>
        <Text style={ui.actionText}>{busy ? 'Removing…' : 'Confirm removal'}</Text></Pressable>}
      <Pressable style={touch(ui.iconButton)} onPress={close}><Text style={p.text}>{removal.uncertain ? 'Return to Staff' : 'Keep barber'}</Text></Pressable>
    </> : <>
      <BarberCard item={barber} dark />
      <View style={s.card}>
        <View style={p.row}>
          <View style={p.flex}>
            <Text style={p.text}>Available for bookings</Text>
            <Text style={s.muted}>Turning this off keeps existing bookings.</Text>
          </View>
          <Switch value={!!barber.isAvailable} onValueChange={setAvailable} trackColor={{ true: c.approved }}
            disabled={busy || toggle.uncertain} accessibilityLabel="Available for bookings" />
        </View>
        {!!toggle.error && <Text style={s.error}>{toggle.error}</Text>}
      </View>
      <View style={s.card}>
        {row('time-outline', 'Working hours', () => navigation.navigate('OwnerBarberSchedule', { scope, barberProfileId, barberName: name }))}
        {awayNow ? <>
          <Text style={p.text}>Leave · {formatDate(barber.unavailableFrom)} – {formatDate(barber.unavailableTo)}</Text>
          <Text style={s.muted}>{barber.unavailabilityReason}</Text>
          {!!back.error && <Text style={s.error}>{back.error}</Text>}
          {!back.uncertain && row('calendar-outline', 'End leave', endLeave)}
        </> : row('calendar-outline', 'Set leave', () => setLeaveOpen(true))}
        {row('ticket-outline', 'Upcoming paid bookings', openBookings)}
        {row('stats-chart-outline', 'View statistics', () => navigation.navigate('OwnerBarberStatistics',
          { barberProfileId, branchId: scope.branchId, barberName: name }))}
        {row('information-circle-outline', more ? 'Hide details' : 'Contact, schedule and history', () => expand(!more))}
        {more && <>
          <Text selectable style={s.muted}>{[phone, email, branch.name, branch.address].filter(Boolean).join('\n')}</Text>
          <Text style={p.text}>Current schedule</Text>
          {schedule.length ? schedule.map(day => <Text key={day.dayOfWeek} style={s.muted}>{formatDay(day.dayOfWeek)} · {day.isWorkingDay
            ? clock12(day.startTime) + ' – ' + clock12(day.endTime) : 'Day off'}</Text>) : <Text style={s.muted}>No schedule saved.</Text>}
          <Text style={p.text}>Employment history</Text>
          {history.length ? history.map((job, i) => <Text key={job._id || i} style={s.muted}>
            {job.branchId?.name || job.branchName || job.branch?.name || 'Salon'} · {formatDate(job.joinedAt || job.startDate)} – {job.leftAt || job.endDate
              ? formatDate(job.leftAt || job.endDate) : 'Present'}</Text>) : <Text style={s.muted}>No employment history available.</Text>}
        </>}
      </View>
      {row('person-remove-outline', 'Remove barber', () => setRemoving(true), true)}
    </>)}
    {!!scope && <Confirm dialog={dialog} dismiss={() => confirm(null)} />}
  </Sheet>;
};

export default OwnerBarberDetailsScreen;
