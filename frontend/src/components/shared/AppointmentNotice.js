import React, { useCallback, useState } from 'react';
import { Text, View, Alert } from 'react-native';
import useAuthStore from '../../store/useAuthStore';
import useNotificationStore from '../../store/useNotificationStore';
import notificationService from '../../services/notificationService';
import { request, requestId } from '../../services/apiRequest';
import { rowsOf, statusOf } from '../../utils/responseUtils';
import { supports } from '../../utils/featureFlags';
import { openRebook } from '../../utils/rebook';
import { Panel, State, Pager, Field, Button, ui, useAction, useResource } from './Panel';

// Notifications opened from a push may be absent from the cached page.
async function markRead(id, token) {
  if (!token || useAuthStore.getState().token !== token) return false;
  const cached = useNotificationStore.getState().notifications.find(item => item._id === id);
  if (!cached?.isRead) {
    const reply = await notificationService.markAsRead(id, token);
    if (useAuthStore.getState().token !== token) return false;
    if (reply?.success !== true || reply.data?._id !== id || reply.data.isRead !== true) {
      throw new Error('Could not verify read status. Refresh notifications.');
    }
    useNotificationStore.setState(state => ({
      notifications: state.notifications.map(item => item._id === id
        ? { ...item, isRead: true, readAt: reply.data.readAt || item.readAt } : item),
    }));
  }
  useNotificationStore.getState().fetchUnreadCount();
  return true;
}

export function AppointmentNotice({ bookingId, owner = false, close, notificationId }) {
  const token = useAuthStore(s => s.token);
  const [reason, setReason] = useState('');
  const action = useAction();
  const path = (owner ? 'owner/' : '') + 'bookings/' + bookingId;
  const result = useResource(useCallback(async () => {
    const row = await request(token, 'GET', path);
    if (String(row._id || row.bookingId) !== String(bookingId)) throw new Error('Appointment unavailable.');
    if (!owner && statusOf(row) === 'CONFIRMED' && !row.appointmentCode) {
      try {
        const code = await request(token, 'GET', path + '/appointment-code');
        if (code.bookingId === bookingId && statusOf(code) === 'CONFIRMED') return {...row, appointmentCode:code.appointmentCode};
      } catch (err) {
        const missingCode = err.response?.status === 404 &&
          err.response.data?.message === 'Appointment code not found';
        if (!missingCode && [401,403,404].includes(err.response?.status)) throw err;
      }
    }
    return row;
  }, [token, bookingId, path, owner]));
  React.useEffect(() => {
    if (!notificationId || !result.data) return;
    markRead(notificationId, token).catch(() => {
      // Keep the appointment available even if the read receipt failed.
      if (useAuthStore.getState().token === token) useNotificationStore.getState().fetchUnreadCount();
    });
  }, [notificationId, result.data, token]);
  const row = result.data;
  const status = statusOf(row);
  const barberName = row?.barberName?.trim?.() || row?.barberId?.name?.trim?.();
  const cancel = () => Alert.alert('Cancel this appointment?', 'The customer will be notified according to salon policy.', [
    {text:'Back', style:'cancel'}, {text:'Confirm', style:'destructive', onPress:() => action.run(async () => {
      try {
        await request(token, 'PATCH', 'bookings/' + bookingId + '/salon-cancel',
          {reason:reason.trim(), revision:row.revision}, requestId());
        setReason('');
      } finally { await result.reload(); }
    })},
  ]);
  return <Panel title="Appointment" onClose={close} busy={action.busy}>
    <State result={result}>
      {row && <View style={ui.card}>
        <Text style={ui.gold}>{status.replace(/_/g, ' ')}</Text>
        <Text style={ui.heading}>{String(row.bookingDate || row.date || '').slice(0,10)} · {row.startTime}</Text>
        {!!barberName && <Text style={ui.text}>{barberName}</Text>}
        {row.services?.map((item,i) => <Text key={item._id || i} style={ui.text}>{item.name} · Rs {item.price}</Text>)}
        {row.totalAmount != null && <Text style={ui.label}>Total Rs {row.totalAmount}</Text>}
        {!owner && status === 'CONFIRMED' && !!row.appointmentCode &&
          <Text style={ui.heading}>Code · {row.appointmentCode}</Text>}
        {!owner && status === 'CONFIRMED' && !row.appointmentCode &&
          <Button title="Code unavailable · Refresh appointment" onPress={result.reload} />}
        {!owner && ['REJECTED', 'EXPIRED', 'CANCELLED'].includes(status) &&
          <Button title="Book again" onPress={async () => {
            const opened = await openRebook({
              salonId: row.branchId?._id || row.branchId,
              date: String(row.bookingDate || row.date || ''),
              serviceIds: (row.services || []).map(item => item.serviceId?._id || item.serviceId),
            }, token);
            if (opened) close();
          }} />}
        {owner && supports('salonCancel') && status === 'CONFIRMED' && Number.isInteger(row.revision) && <>
          <Field placeholder="Salon cancellation reason" value={reason} onChangeText={setReason} maxLength={500} />
          <Button title="Cancel visit" danger disabled={action.busy || reason.trim().length < 3} onPress={cancel} />
        </>}
      </View>}
    </State>
    {!!action.error && <Text style={ui.error}>{action.error}</Text>}
  </Panel>;
}

export function OwnerInbox({ close }) {
  const token = useAuthStore(s => s.token);
  const [page, change] = useState(1);
  const [selected, select] = useState(null);
  const action = useAction();
  const result = useResource(useCallback(async () => {
    const data = await request(token, 'GET', 'notifications', {page,limit:10});
    const unique = new Map();
    for (const item of rowsOf(data, 'notifications')) {
      if (typeof item?._id !== 'string' || !item._id) throw new Error('Invalid notification.');
      unique.set(item._id, item);
    }
    return { rows: [...unique.values()], pages: data.pagination?.totalPages };
  }, [token,page]));
  const refresh = () => {
    result.reload();
    useNotificationStore.getState().fetchUnreadCount();
  };
  if (selected) return <AppointmentNotice owner bookingId={selected}
    close={() => {select(null); refresh();}} />;
  return <Panel title="Notifications" onClose={close}>
    <State result={result}>
      {result.data?.rows.length === 0 && <Text style={ui.muted}>No notifications yet.</Text>}
      {result.data?.rows.map(row => <View style={ui.card} key={row._id}>
        <Text style={row.isRead ? ui.label : ui.gold}>{row.title}</Text>
        <Text style={ui.text}>{row.message}</Text>
        <Text style={ui.muted}>{new Date(row.createdAt).toLocaleString()}</Text>
        <Button title={supports('ownerDetails') && row.bookingId ? 'View appointment' : 'Mark as read'}
          disabled={action.busy || (row.isRead && !(supports('ownerDetails') && row.bookingId))}
          onPress={() => action.run(async () => {
            if (!row.isRead && !(await markRead(row._id, token))) return;
            if (supports('ownerDetails') && row.bookingId) select(row.bookingId?._id || row.bookingId);
            await result.reload();
          })} />
      </View>)}
      <Pager page={page} pages={result.data?.pages} change={change} />
    </State>
    {!!action.error && <Text style={ui.error}>{action.error}</Text>}
  </Panel>;
}
