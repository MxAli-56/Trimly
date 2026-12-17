import React, { useState, useCallback } from 'react';
import { Alert, Text, View } from 'react-native';
import { supports } from '../../../utils/featureFlags';
import { request, requestId } from '../../../services/apiRequest';
import { rowsOf } from '../../../utils/responseUtils';
import { Button, Field, Panel, Pager, State, ui, useResource, useAction } from '../../../components/shared/Panel';

export function leaveBody(from, to, reason) {
  const valid = value => /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
  if (!valid(from) || !valid(to) || to < from || !reason.trim()) {
    throw new Error('Check both calendar dates and enter a reason.');
  }
  return { isUnavailable:true, unavailableFrom:from, unavailableTo:to, reason:reason.trim() };
}

function Substitutes({ token, id, bookingId, done }) {
  const [page, change] = useState(1);
  const action = useAction();
  const result = useResource(useCallback(async () => {
    const data = await request(token,'GET','owner/barbers',{page,limit:10});
    return { rows:rowsOf(data,'barbers').filter(row => row._id && row._id !== id && row.isAvailable === true),
      pages:data.totalPages };
  },[id,token,page]));
  const assign = person => Alert.alert('Assign ' + person.name + '?',
    'Confirm the customer agreed. The salon must verify the schedule and services.', [
      { text:'Back', style:'cancel' },
      { text:'Confirm', onPress:() => action.run(async () => {
        const data = await request(token,'PATCH','owner/bookings/substitute',
          { bookingId, substituteBarberProfileId:person._id },requestId());
        if (data.booking?._id !== bookingId || data.booking.barberProfileId !== person._id) {
          throw new Error('Check the assigned barber before trying again.');
        }
        done();
      }) },
    ]);
  return <State result={result}>
    {result.data?.rows.map(row => <Button key={row._id} title={row.name} disabled={action.busy}
      onPress={() => assign(row)} />)}
    {result.data?.rows.length === 0 && <Text style={ui.muted}>No available substitutes on this page.</Text>}
    <Pager page={page} change={change} pages={result.data?.pages} />
    {!!action.error && <Text style={ui.error}>{action.error}</Text>}
  </State>;
}

function Leave({ id, token, refresh, close }) {
  const [from, start] = useState('');
  const [to, end] = useState('');
  const [reason, explain] = useState('');
  const [conflicts, setConflicts] = useState([]);
  const [selected, select] = useState(null);
  const [notice, setNotice] = useState('');
  const action = useAction();
  const save = clear => action.run(async () => {
    setNotice('');
    const body = clear ? {isUnavailable:false} : leaveBody(from, to, reason);
    const show = list => {
      select(null);
      setConflicts(Array.isArray(list) ? list.filter(Boolean) : []);
    };
    try {
      const data = await request(token,'PATCH','owner/barbers/' + id + '/unavailability',body,requestId());
      show(data.affectedBookings);
      setNotice(clear ? 'Leave cleared.' : 'Leave saved. Affected bookings ' + (data.affectedBookingsCount ?? data.affectedBookings?.length ?? 0));
      refresh();
    } catch (error) {
      const details = error.response?.data?.error?.details;
      show(details?.affectedBookings || details?.affectedBookingIds);
      throw error;
    }
  });
  return <Panel title="Staff availability" onClose={close} busy={action.busy}>
    <Text style={ui.muted}>Enter the first and last days away in salon time.</Text>
    <Field placeholder="From YYYY-MM-DD" value={from} onChangeText={start} maxLength={10} />
    <Field placeholder="Through YYYY-MM-DD" value={to} onChangeText={end} maxLength={10} />
    <Field placeholder="Reason" value={reason} onChangeText={explain} maxLength={500} />
    <Button title="Save leave" disabled={action.busy || !!selected} onPress={() => save(false)} />
    <Button title="Clear leave" disabled={action.busy || !!selected} onPress={() => Alert.alert('Clear existing leave?', '', [
      {text:'Back',style:'cancel'}, {text:'Clear',onPress:() => save(true)},
    ])} />
    {!!notice && <Text style={ui.text}>{notice}</Text>}
    {!!action.error && <Text style={ui.error}>{action.error}</Text>}
    {conflicts.map(row => {
      const bookingId = typeof row === 'string' ? row : row._id || row.bookingId;
      if (!bookingId) return null;
      return <View style={ui.card} key={bookingId}>
        <Text style={ui.text}>{row.bookingDate?.slice(0,10)} {row.startTime} · Booking {bookingId.slice(-6)}</Text>
        {supports('substitution') && <Button title={selected === bookingId ? 'Back' : 'Choose substitute'}
          disabled={action.busy} onPress={() => select(selected === bookingId ? null : bookingId)} />}
        {selected === bookingId && <Substitutes {...{token,id,bookingId}} done={() => {
          select(null);
          setConflicts(old => old.filter(value => value !== row));
          setNotice('Booking reassigned. Verify any pending leave changes.');
          refresh();
        }} />}
      </View>;
    })}
  </Panel>;
}

export default function AvailabilityTools(props) {
  const [open, setOpen] = useState(false);
  if (!supports('staffLeave') || !props.id || !props.token) return null;
  return <>
    <Button title="Staff availability" onPress={() => setOpen(true)} />
    {open && <Leave {...props} close={() => setOpen(false)} />}
  </>;
}
