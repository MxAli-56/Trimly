import React, { useState } from 'react';
import { Text } from 'react-native';
import { Panel, Button, Field, ui } from '../shared/Panel';

const minutes = value => {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};

// The same day, with the same length of service.
export const proposalFor = (booking, start) => {
  const from = minutes(start);
  const to = from === null ? null : from + Number(booking?.totalDuration || 0);
  if (from === null || !(booking?.totalDuration > 0) || to >= 24 * 60 || start === booking.startTime) return null;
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
      <Field placeholder="New start time, 24-hour HH:MM" value={start} onChangeText={setStart}
        maxLength={5} keyboardType="numbers-and-punctuation" editable={!busy} />
      {times ? <Text style={ui.muted}>{times.newStartTime} to {times.newEndTime}</Text> : null}
      {error ? <Text style={ui.error}>{error}</Text> : null}
      <Button title={busy ? 'Sending...' : 'Send suggestion'} disabled={busy || !times} onPress={submit} />
    </Panel>
  );
}
