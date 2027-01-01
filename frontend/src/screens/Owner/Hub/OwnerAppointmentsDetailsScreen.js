import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Text, TextInput, View } from 'react-native';
import { Button, Confirmation, Page } from './HubUI';
import { useOwnerStyle } from '../../../theme/ownerStyles';
import { useStaffRead, useStaffScope, useStaffWrite } from '../Staff/useOwnerStaff';
import { upcomingVisit } from '../../../services/ownerHubService';
import staff, { staffDate } from '../../../services/ownerStaffService';
import { clock12 } from '../../../utils/bookingUtils';
import { getCustomerName, getBarberName, getServiceName, formatTime } from '../../../utils/ownerAppointments';
import useSalonForm from '../../../hooks/useSalonForm';
import { toast } from '../../../utils/toast';

const money = amount => 'Rs. ' + amount.toLocaleString('en-PK');

function Summary({ booking, total }) {
  const { s, c } = useOwnerStyle();
  const time = booking.startTime ? clock12(booking.startTime) : formatTime(booking.dateTime || booking.startAt);
  const services = typeof booking.services === 'string' ? booking.services : getServiceName(booking);
  const rows = [
    ['Reference', booking.appointmentCode || booking.bookingCode || booking._id || booking.id],
    ['Date', staffDate(booking.bookingDate || booking.date || booking.dateTime || booking.startAt)],
    ['Time', time + (booking.endTime ? ' – ' + clock12(booking.endTime) : '')],
    ['Barber', getBarberName(booking)],
    ['Chair', booking.chair?.name || booking.chairName],
    ['Phone', booking.customerPhone || booking.customer?.phone],
    ['Total', Number.isFinite(total) ? money(total) : null],
    ['Deposit', Number.isFinite(booking.depositAmount) ? money(booking.depositAmount) : null],
    ['Payment', booking.paymentStatus],
  ];
  return <>
    <View style={[s.dark, { padding: 18, gap: 7 }]}>
      <Text style={[s.heading, s.light]}>{getCustomerName(booking)}</Text>
      {!!services && <Text style={[s.text, s.light]}>{services}</Text>}
      {!!booking.status && <Text style={[s.sub, { color: c.gold }]}>
        {booking.status === 'PENDING_BARBER_APPROVAL' ? 'Awaiting barber approval' : String(booking.status.name || booking.status).replace(/_/g, ' ')}
      </Text>}
    </View>
    <View style={[s.paper, { padding: 16, gap: 12 }]}>
      {rows.filter(([, value]) => value).map(([label, value], index) =>
        <View key={label} style={[s.row, index > 0 && s.line]}>
          <Text style={s.sub}>{label}</Text>
          <Text selectable style={[s.text, s.flex, { textAlign: 'right' }]}>{value}</Text>
        </View>)}
    </View>
  </>;
}

export function VisitDetails({ scope, visit, navigation }) {
  const { s, c } = useOwnerStyle();
  const [reason, setReason] = useState('');
  const [prompt, setPrompt] = useState(null);
  const load = useCallback(() => upcomingVisit(scope, visit), [scope, visit]);
  const { data, error, loading, reload } = useStaffRead(scope, load);
  const action = useStaffWrite(scope);
  const locked = action.busy || action.uncertain;
  const explanation = reason.trim();
  const ready = data && !locked && explanation.length >= 3 && explanation.length <= 500;
  useSalonForm({ open: !!reason, dirty: true, busy: action.busy, close: () => {
    setPrompt(null);
    setReason('');
  } });

  if (loading) return <ActivityIndicator color={c.bronze} />;
  if (error || !data) return <>
    <Text accessibilityLiveRegion="polite" style={s.text}>{error || 'Booking unavailable.'}</Text>
    <Button title="Try again" onPress={reload} />
  </>;

  const ask = () => {
    if (!ready) return;
    const confirm = action.prepare(current => staff.resolve(scope, data, null, explanation, current), result => {
      navigation.goBack();
      toast.success('Booking cancelled. Refund pending: ' + money(result.refundedAmount));
    });
    setPrompt({
      title: 'Cancel booking?', summary: [getCustomerName(data), staffDate(data.bookingDate), clock12(data.startTime)].join(' · '),
      message: 'The customer will be notified and a full deposit refund of ' + money(data.depositAmount) + ' will be recorded as pending.',
      art: require('../../../assets/owner/calendar.png'), back: 'Keep booking', action: 'Cancel booking', danger: true, confirm,
    });
  };
  return <>
    <Summary booking={data} total={visit.totalAmount} />
    <Text style={s.text}>Reason for cancellation</Text>
    <TextInput accessibilityLabel="Reason for cancellation" multiline maxLength={500} editable={!locked}
      placeholder="Explain the reason to the customer" placeholderTextColor={c.muted}
      style={[s.field, { minHeight: 88, textAlignVertical: 'top' }]} value={reason}
      onChangeText={value => { setReason(value); action.clearError(); }} />
    <Text style={s.sub}>Enter 3–500 characters. Cancelling starts a full deposit refund of {money(data.depositAmount)}.</Text>
    {!!action.error && <Text accessibilityLiveRegion="polite" style={{ color: c.danger }}>{action.error}</Text>}
    {action.uncertain ? <Button title="Return to Hub" onPress={() => navigation.goBack()} /> :
      <Button danger title={action.busy ? 'Cancelling…' : 'Cancel booking'} disabled={!ready} onPress={ask} />}
    <Confirmation prompt={prompt} close={() => setPrompt(null)} />
  </>;
}

export default function OwnerAppointmentsDetailsScreen({ navigation, route }) {
  const { visit, appointment, scope: expected } = route.params || {};
  const scope = useStaffScope(expected || {});
  const { s } = useOwnerStyle();
  return <Page title="Appointment details" navigation={navigation}>
    {visit && scope ? <VisitDetails key={visit.bookingId} scope={scope} visit={visit} navigation={navigation} />
      : !visit && appointment ? <Summary booking={appointment} total={appointment.totalAmount ?? appointment.amount} />
        : <Text style={s.text}>Appointment unavailable. Return to the Hub and select your salon again.</Text>}
  </Page>;
}
