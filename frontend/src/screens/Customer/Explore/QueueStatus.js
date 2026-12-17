import React, { useCallback } from 'react';
import { Text } from 'react-native';
import { Button, Panel, State, useResource, ui } from '../../../components/shared/Panel';
import { request } from '../../../services/apiRequest';
import { statusOf } from '../../../utils/responseUtils';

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
  return <Panel title="Booking queue" onClose={close}>
    {result.loading && entry.position != null && <Text style={ui.muted}>Initial position {entry.position}</Text>}
    <State result={result}>
      {booking ? <>
        <Text style={ui.label}>Appointment created</Text>
        <Text style={ui.gold}>{statusOf(booking).replace(/_/g, ' ')}</Text>
        <Text style={ui.text}>Continue in My Bookings.</Text>
      </> : queue && <>
        <Text style={ui.label}>{statusOf(queue).replace(/_/g, ' ')}</Text>
        {statusOf(queue) === 'WAITING' && <Text style={ui.text}>Position {queue.position}. Your booking is pending.</Text>}
        <Text style={ui.muted}>{String(queue.bookingDate || '').slice(0, 10)} {queue.startTime}</Text>
        <Button title="Refresh queue" onPress={result.reload} />
      </>}
    </State>
    <Button title="View my bookings" onPress={close} />
  </Panel>;
}
