import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import Colors from '../../../constants/Colors';
import { Button, State, ui, useResource } from '../../../components/shared/Panel';
import SalonPicker from '../SalonPicker';
import ownerService from '../../../services/ownerService';
import { staffDate } from '../../../services/ownerStaffService';
import useAuthStore from '../../../store/useAuthStore';
import useOwnerSalonStore, { activeSalonId } from '../../../store/useOwnerSalonStore';
import { accountOf, idOf, clock12 } from '../../../utils/bookingUtils';

export default function OwnerCancelledBookingsScreen({ navigation }) {
  const token = useAuthStore(state => state.token);
  const account = useAuthStore(state => accountOf(state));
  const { salons, selectedId } = useOwnerSalonStore();
  const branchId = activeSalonId({ salons, selectedId });
  const salonName = salons.find(salon => idOf(salon) === branchId)?.name;
  const [page, setPage] = useState(1);
  useEffect(() => { setPage(1); }, [branchId]);

  const load = useCallback(
    () => (branchId && token ? ownerService.getCancelledBookings(token, branchId, page) : Promise.resolve(null)),
    [branchId, token, account, page],
  );
  const result = useResource(load);
  const data = result.data?.branchId === branchId ? result.data : null;

  return (
    <SafeAreaView style={ui.fill} edges={['top']}>
      <View style={ui.bar}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" hitSlop={10} onPress={() => navigation.goBack()}>
          <Ionicons name="chevron-back" size={24} color={Colors.textLight} />
        </Pressable>
        <Text style={[ui.barTitle, styles.title]} numberOfLines={1}>Cancelled bookings</Text>
        <View style={styles.side} />
      </View>

      <ScrollView contentContainerStyle={ui.body}>
        <SalonPicker />
        {!!branchId && (
          <State result={result}>
            {!!data && (
              <Text style={ui.muted}>
                {data.total} cancelled{salons.length > 1 && salonName ? ` at ${salonName}` : ''}, newest first
              </Text>
            )}
            {(data?.bookings || []).length === 0 ? (
              <View style={ui.card}>
                <Text style={ui.label}>No cancelled bookings</Text>
                <Text style={ui.muted}>When a booking at this salon is cancelled, it appears here.</Text>
                <Button title="Refresh" onPress={result.reload} />
              </View>
            ) : data.bookings.map(row => (
              <View key={row.bookingId} style={[ui.card, styles.card]}>
                <View style={styles.head}>
                  <Text style={[ui.label, styles.flex]} numberOfLines={1}>{row.customerName}</Text>
                  {row.isLateCancel && <Text style={styles.late}>Late cancel</Text>}
                </View>
                <Text style={ui.text}>{staffDate(row.bookingDate)} · {clock12(row.startTime)}</Text>
                <Text style={ui.muted}>With {row.barberName}{row.services.length ? ` · ${row.services.join(', ')}` : ''}</Text>
                {Number.isFinite(row.totalAmount) && <Text style={ui.muted}>Rs. {row.totalAmount.toLocaleString()}</Text>}
                {!!row.customerPhone && <Text style={ui.muted}>{row.customerPhone}</Text>}
                <View style={styles.reason}>
                  <Text style={ui.muted}>Reason</Text>
                  <Text style={ui.text}>{row.reason || 'No reason given'}</Text>
                </View>
                {!!row.appointmentCode && <Text style={ui.muted}>{row.appointmentCode}</Text>}
              </View>
            ))}
            {data?.totalPages > 1 && (
              <View style={styles.pages}>
                <Button title="Newer" disabled={page <= 1} onPress={() => setPage(page - 1)} />
                <Text style={ui.muted}>{page} of {data.totalPages}</Text>
                <Button title="Older" disabled={page >= data.totalPages} onPress={() => setPage(page + 1)} />
              </View>
            )}
          </State>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  title: { flex: 1, textAlign: 'center', marginHorizontal: 12 },
  side: { width: 24 },
  flex: { flex: 1 },
  card: { borderWidth: 1.5, borderColor: '#C5BDB2', gap: 4 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  late: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10, overflow: 'hidden', fontSize: 12,
    fontWeight: '700', color: Colors.white, backgroundColor: '#942D20' },
  reason: { marginTop: 6, paddingTop: 8, borderTopWidth: 1, borderColor: '#C5BDB2' },
  pages: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
});
