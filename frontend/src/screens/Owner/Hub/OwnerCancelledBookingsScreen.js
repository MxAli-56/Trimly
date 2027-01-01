import React, { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { State, useResource } from '../../../components/shared/Panel';
import { useOwnerStyle } from '../Profile/profileStyles';
import { Page, Button, Pager } from './HubUI';
import SalonPicker from '../SalonPicker';
import ownerService from '../../../services/ownerService';
import { staffDate } from '../../../services/ownerStaffService';
import useAuthStore from '../../../store/useAuthStore';
import useOwnerSalonStore, { activeSalonId } from '../../../store/useOwnerSalonStore';
import { accountOf, clock12 } from '../../../utils/bookingUtils';

export default function OwnerCancelledBookingsScreen({ navigation }) {
  const { s, c } = useOwnerStyle();
  const token = useAuthStore(state => state.token);
  const account = useAuthStore(state => accountOf(state));
  const { salons, selectedId } = useOwnerSalonStore();
  const branchId = activeSalonId({ salons, selectedId });
  const [page, setPage] = useState(1);
  useEffect(() => { setPage(1); }, [branchId]);

  const load = useCallback(
    () => (branchId && token ? ownerService.getCancelledBookings(token, branchId, page) : Promise.resolve(null)),
    [branchId, token, account, page],
  );
  const result = useResource(load);
  const data = result.data?.branchId === branchId ? result.data : null;

  return <Page title="Cancelled bookings" navigation={navigation}>
    <SalonPicker />
    {!!branchId && <State result={result}>
      {!!data && <Text style={[s.heading, { fontSize: 21 }]}>{data.total} cancelled · Newest first</Text>}
      {!data?.bookings?.length ? <View style={[s.paper, { padding: 16, gap: 12 }]}>
        <Text style={s.text}>No cancelled bookings</Text>
        <Text style={s.sub}>When a booking at this salon is cancelled, it appears here.</Text>
        <Button title="Refresh" onPress={result.reload} />
      </View> : data.bookings.map(row => <View key={row.bookingId} style={[s.paper, { padding: 17, gap: 12 }]}>
        <View style={s.row}>
          <Text style={[s.heading, s.flex, { fontSize: 22 }]}>{row.customerName}</Text>
          {row.isLateCancel && <Text style={[s.text, { color: c.danger, backgroundColor: c.warning,
            paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, fontSize: 14 }]}>Late cancel</Text>}
        </View>
        <View style={s.row}>
          <Ionicons name="calendar-outline" color={c.bronze} size={22} />
          <Text style={[s.text, s.flex]}>{staffDate(row.bookingDate)} · {clock12(row.startTime)}</Text>
        </View>
        <View style={s.row}>
          <Ionicons name="cut-outline" color={c.bronze} size={22} />
          <Text style={[s.text, s.flex]}>{row.services.length ? row.services.join(', ') + ' with ' : 'With '}{row.barberName}</Text>
          {Number.isFinite(row.totalAmount) && <Text style={s.text}>Rs. {row.totalAmount.toLocaleString()}</Text>}
        </View>
        {!!row.customerPhone && <Text style={s.sub}>{row.customerPhone}</Text>}
        <View style={s.line}>
          <Text style={s.text}>Reason</Text>
          <Text style={s.sub}>{row.reason || 'No reason given'}</Text>
        </View>
        {!!row.appointmentCode && <Text style={s.sub}>{row.appointmentCode}</Text>}
      </View>)}
      {data?.totalPages > 1 && <Pager page={page} pages={data.totalPages} change={setPage} previous="Newer" next="Older" />}
    </State>}
  </Page>;
}
