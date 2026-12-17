import React, { useState } from 'react';
import { Text } from 'react-native';
import { Panel, Button, Field, ui } from '../shared/Panel';

// Asks for the rejection reason the server requires, then submits once.
export default function RejectPanel({ onClose, onSubmit, busy = false }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const short = reason.trim().length < 3;

  const submit = async () => {
    setError('');
    const result = await onSubmit(reason.trim());
    if (result && !result.success && !result.busy) setError(result.message);
  };

  return (
    <Panel title="Reject booking" onClose={onClose} busy={busy}>
      <Text style={ui.text}>The customer is told the request was rejected and can choose another time or barber.</Text>
      <Field placeholder="Reason for rejecting" value={reason} onChangeText={setReason}
        maxLength={200} multiline editable={!busy} />
      {short ? <Text style={ui.muted}>Enter at least 3 characters.</Text> : null}
      {error ? <Text style={ui.error}>{error}</Text> : null}
      <Button danger title={busy ? 'Sending...' : 'Reject booking'} disabled={busy || short} onPress={submit} />
    </Panel>
  );
}
