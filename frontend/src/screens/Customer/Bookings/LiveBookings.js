import React, { useEffect, useRef, useState } from 'react';
import { Text, View, StyleSheet } from 'react-native';
import Colors from '../../../constants/Colors';
import { Button } from '../../../components/shared/Panel';
import bookingService from '../../../services/bookingService';
import useAuthStore from '../../../store/useAuthStore';
import useLiveRefresh from '../../../hooks/useLiveRefresh';
import { statusOf } from '../../../utils/responseUtils';
import { bookingDay, karachiDate, karachiTime, time12 } from '../../../utils/bookingUtils';
import QueueStatus from '../Explore/QueueStatus';

// Keeps My Bookings current: the queue place, a visit already under way today,
// and status changes made by the barber while this screen is open.
export default function LiveBookings({ token, onChange }) {
  const account = useAuthStore(state => state.user?._id || state.user?.id);
  const [queue, setQueue] = useState(null);
  const [today, setToday] = useState([]);
  const [open, setOpen] = useState(null);
  const signature = useRef(null);
  const version = useRef(0);

  useEffect(() => {
    version.current++;
    signature.current = null;
    setQueue(null);
    setToday([]);
    setOpen(null);
  }, [account]);

  useLiveRefresh(async () => {
    if (!token) return;
    const current = version.current;
    const [entry, list] = await Promise.allSettled([
      bookingService.getMyQueue(token),
      bookingService.getAllBookings(token),
    ]);
    if (current !== version.current) return;

    if (entry.status === 'fulfilled' && entry.value?.success === true) setQueue(entry.value.data || null);
    if (list.status !== 'fulfilled' || !Array.isArray(list.value?.bookings)) return;

    const rows = list.value.bookings;
    const now = karachiTime();
    setToday(rows.filter(row => ['CONFIRMED', 'IN_PROGRESS'].includes(statusOf(row)) &&
      bookingDay(row) === karachiDate() && row.startTime < now));
    const next = rows.map(row => row._id + ':' + statusOf(row)).join('|');
    if (signature.current !== null && signature.current !== next) onChange?.();
    signature.current = next;
  }, 10000);

  const waiting = queue && ['WAITING', 'NOTIFIED'].includes(queue.status);
  return <View>
    {waiting ? <View style={styles.card}>
      <Text style={styles.title}>Waiting in the queue</Text>
      <Text style={styles.text}>
        {String(queue.bookingDate || '').slice(0, 10)} {time12(queue.startTime)} · Position {queue.position}
      </Text>
      <Button title="View queue" onPress={() => setOpen(queue)} />
    </View> : null}
    {today.map(row => <View key={row._id} style={styles.card}>
      <Text style={styles.title}>Today · {statusOf(row).replace(/_/g, ' ')}</Text>
      <Text style={styles.text}>{time12(row.startTime)} · {row.branchId?.name || 'Salon'}</Text>
      {statusOf(row) === 'CONFIRMED' && row.appointmentCode
        ? <Text style={styles.title}>Code · {row.appointmentCode}</Text> : null}
    </View>)}
    {open ? <QueueStatus token={token} entry={open} close={() => setOpen(null)} /> : null}
  </View>;
}

const styles = StyleSheet.create({
  card: { backgroundColor: Colors.surfaceDark, borderRadius: 14, padding: 16, marginBottom: 12, gap: 6 },
  title: { color: Colors.textLight, fontSize: 15, fontWeight: '700' },
  text: { color: '#C3B8AB', fontSize: 13 },
});
