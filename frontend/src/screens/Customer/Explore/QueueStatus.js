import React, { useCallback, useState } from 'react';
import { Alert, Text } from 'react-native';
import { Button, Panel, State, useAction, useResource, ui } from '../../../components/shared/Panel';
import { request } from '../../../services/apiRequest';
import bookingService from '../../../services/bookingService';
import { statusOf } from '../../../utils/responseUtils';
import { openRebook } from '../../../utils/rebook';
import useLiveRefresh from '../../../hooks/useLiveRefresh';

export async function readQueue(token, id) {
  const queue = await request(token, 'GET', 'bookings/queue/' + encodeURIComponent(id));
  if (queue.queueId !== id || !queue.status) throw new Error('Queue details unavailable.');
  if (!queue.promotedBookingId) return { queue };
  const booking = await request(token, 'GET', 'bookings/' + encodeURIComponent(queue.promotedBookingId));
  if ((booking._id || booking.bookingId) !== queue.promotedBookingId) {
    throw new Error('Refresh My Bookings to see the new appointment.');
  }
  return { queue, booking };
}

export default function QueueStatus({ entry, token, close }) {
  const result = useResource(useCallback(() => readQueue(token, entry.queueId), [token, entry.queueId]));
  const { queue, booking } = result.data || {};
  const action = useAction();
  const [left, setLeft] = useState(null);
  // A waiting place can be promoted or taken at any time, so read it while open.
  const watching = !left && !!queue && statusOf(queue) === 'WAITING' && !action.busy;
  useLiveRefresh(() => (watching ? result.refresh() : null), 10000, watching);

  const leave = () => Alert.alert('Leave the queue?', 'You will lose your place.', [
    { text: 'Stay', style: 'cancel' },
    { text: 'Leave queue', style: 'destructive', onPress: () => action.run(async () => {
      try {
        const reply = await bookingService.leaveQueue(entry.queueId, token);
        if (reply?.success !== true || reply.data?.queueId !== entry.queueId) {
          throw new Error('Leaving was not confirmed. Check the queue again.');
        }
        setLeft(reply.data);
      } finally { await result.reload(); }
    }) },
  ]);

  const rebook = left?.rebook || (queue && statusOf(queue) !== 'WAITING' ? queue.rebook : null);

  return <Panel title="Booking queue" onClose={close} busy={action.busy}>
    {result.loading && entry.position != null && <Text style={ui.muted}>Initial position {entry.position}</Text>}
    <State result={result}>
      {booking ? <>
        <Text style={ui.label}>Appointment created</Text>
        <Text style={ui.gold}>{statusOf(booking).replace(/_/g, ' ')}</Text>
        <Text style={ui.text}>Continue in My Bookings.</Text>
      </> : queue && <>
        <Text style={ui.label}>{left ? 'You left the queue' : statusOf(queue).replace(/_/g, ' ')}</Text>
        {!left && statusOf(queue) === 'WAITING' && <Text style={ui.text}>Position {queue.position}. Your booking is pending.</Text>}
        <Text style={ui.muted}>{String(queue.bookingDate || '').slice(0, 10)} {queue.startTime}</Text>
        <Button title="Refresh queue" onPress={result.reload} />
        {!left && statusOf(queue) === 'WAITING' &&
          <Button title="Leave queue" danger disabled={action.busy} onPress={leave} />}
        {!!rebook && <Button title="Choose another time"
          onPress={async () => { if (await openRebook(rebook, token)) close(); }} />}
      </>}
    </State>
    {!!action.error && <Text style={ui.error}>{action.error}</Text>}
    <Button title="View my bookings" onPress={close} />
  </Panel>;
}
