import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { showDialog } from '../../utils/dialog';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';

import Colors from '../../constants/Colors';
import useBarberAction from '../../hooks/useBarberAction';
import { atSalon, barberDetail } from '../../services/appointmentActions';
import { serverNow } from '../../utils/serverClock';
import { t } from '../../utils/barberText';
import { toast } from '../../utils/toast';

// Match NO_SHOW_GRACE_MINUTES on the server.
const GRACE_MS = 10 * 60 * 1000;

// Appears at the start time, locked with a live countdown until the grace period is over.
export function NoShowButton({ startsAt, busy, onConfirm }) {
  const [now, setNow] = useState(serverNow());
  useEffect(() => {
    const timer = setInterval(() => setNow(serverNow()), 1000);
    return () => clearInterval(timer);
  }, []);

  // An unreadable start time (NaN) shows nothing.
  if (!(startsAt <= now)) return null;
  const left = Math.max(0, Math.ceil((startsAt + GRACE_MS - now) / 1000));
  const locked = busy || left > 0;

  const ask = () => showDialog(t('Mark as no-show?'), t('The customer forfeits the deposit.'), [
    { text: t('Back'), style: 'cancel' },
    { text: t('Mark no-show'), style: 'destructive', onPress: onConfirm },
  ]);

  return (
    <View>
      {left > 0 && (
        <Text style={styles.grace}>
          {t('No-show available in {time}', {
            time: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`,
          })}
        </Text>
      )}
      <TouchableOpacity style={[styles.button, locked && styles.locked]} onPress={ask}
        disabled={locked} accessibilityRole="button">
        <Ionicons name={left > 0 ? 'lock-closed' : 'person-remove'} size={17} color={Colors.error} />
        <Text style={styles.text}>{t("Customer didn't show")}</Text>
      </TouchableOpacity>
    </View>
  );
}

// For a screen that only knows the booking id: reads the start time from the server.
export default function BookingNoShow({ id }) {
  const navigation = useNavigation();
  const { run, owner, working, current } = useBarberAction(id);
  const [booking, setBooking] = useState(null);

  useEffect(() => {
    let active = true;
    barberDetail(id, owner).then(row => {
      if (active) setBooking(row);
    }).catch(() => { /* The service screen still offers the no-show. */ });
    return () => { active = false; };
  }, [id, owner]);

  if (booking?.status !== 'CONFIRMED') return null;
  return (
    <NoShowButton startsAt={atSalon(booking.date, booking.startTime)} busy={working}
      onConfirm={() => {
        if (!current()) return;
        run('NO_SHOW', null, () => {
          toast.success(t('Marked as no-show'));
          navigation.goBack();
        });
      }} />
  );
}

const styles = StyleSheet.create({
  grace: { textAlign: 'center', marginTop: 4, marginBottom: 8, fontSize: 13, fontWeight: '700',
    color: Colors.textSecondary, fontVariant: ['tabular-nums'] },
  button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48,
    borderRadius: 999, borderWidth: 1.5, borderColor: Colors.error },
  locked: { opacity: 0.5 },
  text: { color: Colors.error, fontSize: 14, fontWeight: '800' },
});
