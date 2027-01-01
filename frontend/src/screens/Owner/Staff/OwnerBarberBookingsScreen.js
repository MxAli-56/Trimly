import { Sheet, s } from './StaffUI';
import p, { bronze } from '../Profile/profileStyles';
import { ui, touch } from '../../../theme/luxury';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Colors from '../../../constants/Colors';
import staff, { staffDate } from '../../../services/ownerStaffService';
import { useStaffRead, useStaffScope } from './useOwnerStaff';
import SubstituteModal from './SubstituteModal';
import { Alert } from 'react-native';
import { usePreventRemove } from '@react-navigation/native';
import { clock12, karachiDate } from '../../../utils/bookingUtils';

export function affectedByLeave(rows, { leaveBarberId, leaveFrom, leaveTo }) {
  if (!leaveBarberId) return rows;
  return rows.filter(row => {
    const day = karachiDate(Date.parse(row.bookingDate));
    return row.barberId === leaveBarberId && day >= leaveFrom && day <= leaveTo;
  });
}

function LeaveGuard({ blocked, onBack }) {
  usePreventRemove(blocked, onBack);
  return null;
}

const filters = [
  ['ALL', 'All'],
  ['CONFIRMED', 'Confirmed'],
  ['PENDING_BARBER_APPROVAL', 'Awaiting barber'],
];

const OwnerBarberBookingsScreen = ({ navigation, route }) => {
  const { barberProfileId, barberName, barberUserId, scope: expected, focus } = route.params || {};
  const scope = useStaffScope(expected || {});
  const [status, setStatus] = useState('ALL');
  const [selected, setSelected] = useState(null);
  const load = useCallback(async () => {
    const rows = await staff.upcoming(scope, barberProfileId);
    if (barberProfileId && (!barberUserId || rows.some(b => b.barberId !== barberUserId))) {
      throw new Error('Barber assignment changed. Reopen this barber from Staff.');
    }
    return affectedByLeave(rows, route.params || {});
  }, [scope, barberProfileId, barberUserId, route.params]);
  const { data, loading, error, reload } = useStaffRead(scope, load);
  const [gone, setGone] = useState(false);
  const opens = useRef(0);
  const open = row => setSelected({ row, scope, key: ++opens.current });
  const close = useCallback(() => setSelected(null), []);
  const bookings = (data || []).filter(row => status === 'ALL' || row.status === status);
  // A booking chosen in one salon, or left behind, is never shown again by itself.
  useEffect(() => navigation.addListener?.('blur', close), [navigation, close]);
  useEffect(() => () => { setSelected(null); setGone(false); }, [scope?.ownerId, scope?.branchId]);

  // Opened from a substitute notice. Every navigation has its own params object, so each one
  // opens its booking once, judged on a list read after the request.
  const request = focus && !barberProfileId ? route.params : null;
  const focusRun = useRef(null);
  useEffect(() => {
    let run = focusRun.current;
    if (!run || run.request !== request) {
      run = { request, seen: run ? data : undefined, done: !request };
      focusRun.current = run;
      setSelected(null);
      setGone(false);
      if (request && run.seen) reload();
    }
    if (run.done || !Array.isArray(data) || data === run.seen) return;
    run.done = true;
    const row = data.find(item => item.bookingId === focus);
    if (row) open(row);
    else setGone(true);
  }, [request, data]);
  const shown = selected && scope && selected.scope?.ownerId === scope.ownerId &&
    selected.scope.branchId === scope.branchId ? selected : null;

  const renderBooking = ({ item }) => (
    <View style={[s.card, { marginBottom: 14 }]}>
      <View style={p.row}>
        <Ionicons name="time-outline" size={23} color={bronze} />
        <Text style={[p.text, p.flex]}>{staffDate(item.bookingDate)} · {clock12(item.startTime)} – {clock12(item.endTime)}</Text>
      </View>
      <View style={p.row}>
        <Text style={[p.text, p.flex, { fontSize: 19 }]}>{item.customerName || 'Customer'}</Text>
        <Text style={s.muted}>Deposit {Number.isFinite(item.depositAmount) ? 'Rs ' + item.depositAmount : 'unavailable'}</Text>
      </View>
      <Text style={s.muted}>{[item.services, item.barberName || 'Unassigned', item.issue].filter(Boolean).join(' · ')}</Text>
      <Text style={s.muted}>{filters.find(([id]) => id === item.status)?.[1]} · Ref {item.bookingId.slice(-8)}</Text>
      {!!item.autoCancelAt && <Text style={s.error}>Auto-cancellation on {staffDate(item.autoCancelAt, true)} (Karachi)</Text>}
      <Pressable style={touch(s.button)} onPress={() => open(item)}><Text style={ui.actionText}>Choose a barber  →</Text></Pressable>
    </View>
  );

  const leave = !!route.params?.leaveBarberId && !!scope;
  const blocked = leave && (loading || data?.length > 0);
  const remind = () => {
    setStatus('ALL');
    Alert.alert('Bookings need a barber', 'Reassign or cancel the affected bookings before leaving.',
      [{ text: 'Refresh', onPress: reload }, { text: 'Stay' }]);
  };
  const guard = leave && <LeaveGuard blocked={!!blocked} onBack={shown ? close : remind} />;
  if (shown) return <>{guard}<SubstituteModal key={shown.key} scope={scope} booking={shown.row}
    close={close} exit={leave ? undefined : () => navigation.goBack()} refresh={() => { close(); reload(); }} /></>;
  return (
    <>{guard}<Sheet list title={barberProfileId ? 'Upcoming paid bookings' : 'Bookings to reassign'} close={blocked ? remind : () => navigation.goBack()}>
      <FlatList data={bookings} keyExtractor={item => item.bookingId} renderItem={renderBooking}
        contentContainerStyle={{ padding: 16, paddingTop: 0 }}
        refreshControl={<RefreshControl refreshing={!!loading} onRefresh={reload} tintColor={Colors.secondary} />}
        ListHeaderComponent={
          <View style={{ gap: 12, marginBottom: 16 }}>
            {!!scope && !!barberName && <Text style={p.text}>{barberName}</Text>}
            {leave && <Text style={s.muted}>{error ? 'Leave saved. Refresh to check the affected bookings.' :
              loading ? 'Checking affected bookings…' : data?.length ? 'Leave saved. Choose another barber or cancel each booking.' :
                'No bookings left to reassign for this leave.'}</Text>}
            {gone && <Text style={s.muted}>This booking is no longer listed as needing a substitute.</Text>}
            <View style={[p.row, { flexWrap: 'wrap', gap: 5 }]}>
              {filters.map(([id, label]) => (
                <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: status === id }}
                  onPress={() => setStatus(id)} style={touch([s.button, { minHeight: 44, backgroundColor: status === id ? '#111' : '#fff' }])}>
                  <Text style={[p.text, { fontSize: 13 }, status === id && p.light]}>{label}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        }
        ListEmptyComponent={
          <View style={s.card}>
            {loading ? <ActivityIndicator color={Colors.secondary} /> : error ? <>
              <Text style={s.error}>{error}</Text>
              {!!scope && <Pressable style={touch(s.button)} onPress={reload}>
                <Text style={ui.actionText}>Try again</Text>
              </Pressable>}
            </> : <>
              <Text style={p.text}>{status !== 'ALL' ? 'No matching bookings' :
                barberProfileId ? 'No upcoming paid bookings' : leave ? 'All clear' : 'No bookings need a substitute'}</Text>
              {barberProfileId && !data?.length && <Text style={s.muted}>
                Return to the barber's profile to remove them if needed.
              </Text>}
            </>}
          </View>
        } />
    </Sheet></>
  );
};

export default OwnerBarberBookingsScreen;
