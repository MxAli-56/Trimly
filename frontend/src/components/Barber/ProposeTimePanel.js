import React, { useState } from 'react';
import { Text } from 'react-native';
import { Panel, Button, Field, ui } from '../shared/Panel';
import { blockedMinutes, karachiDate, karachiTime } from '../../utils/bookingUtils';

const minutes = value => {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};

// The same day, keeping the whole stored interval: the service and its cleanup time.
export const proposalFor = (booking, start, now = Date.now()) => {
  const from = minutes(start);
  const length = blockedMinutes(booking);
  const to = from === null || length === null ? null : from + length;
  if (to === null || to >= 24 * 60 || start === booking.startTime) return null;
  if (booking.date === karachiDate(now) && start <= karachiTime(now)) return null;
  const pad = value => String(value).padStart(2, '0');
  return { newStartTime: start, newEndTime: pad(Math.floor(to / 60)) + ':' + pad(to % 60) };
};

export default function ProposeTimePanel({ booking, onClose, onSubmit, busy = false }) {
  const [start, setStart] = useState('');
  const [error, setError] = useState('');
  const times = proposalFor(booking, start.trim());

  const submit = async () => {
    setError('');
    const result = await onSubmit(times);
    if (result && !result.success && !result.busy) setError(result.message);
  };

  return (
    <Panel title="Suggest another time" onClose={onClose} busy={busy}>
      <Text style={ui.text}>Same day, same services. The customer can accept or reject it.</Text>
      {blockedMinutes(booking) === null ? <Text style={ui.error}>
        The booked time could not be read, so a new time cannot be suggested.
      </Text> : null}
      <Field placeholder="New start time, 24-hour HH:MM" value={start} onChangeText={setStart}
        maxLength={5} keyboardType="numbers-and-punctuation" editable={!busy} />
      {times ? <Text style={ui.muted}>
        Service {times.newStartTime}, {booking.totalDuration} min. Time blocked until {times.newEndTime}.
      </Text> : null}
      {error ? <Text style={ui.error}>{error}</Text> : null}
      <Button title={busy ? 'Sending...' : 'Send suggestion'} disabled={busy || !times} onPress={submit} />
    </Panel>
  );
}
