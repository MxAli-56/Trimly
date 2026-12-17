import React, { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { Button, Panel, Field, useAction, ui } from '../../components/shared/Panel';
import api from '../../services/api';
import SalonPicker from './SalonPicker';
import useOwnerSalonStore, { activeSalonId } from '../../store/useOwnerSalonStore';

export const policyProblem = (daily, shortest) => {
  if (!/^\d+$/.test(daily) || !/^\d+$/.test(shortest)) return 'Enter whole minutes for both limits.';
  if (Number(daily) < 15 || Number(shortest) < 15) return 'Both limits must be at least 15 minutes.';
  if (Number(shortest) > 60) return 'The shortest break cannot be more than 60 minutes.';
  if (Number(shortest) > Number(daily)) return 'The shortest break cannot exceed the daily limit.';
  return '';
};

// Only these two fields are sent, so the salon's other policies are kept.
export async function saveBreakPolicy(token, branchId, daily, shortest) {
  const { data } = await api.put('/api/owner/salon/' + branchId + '/policy',
    { maxBreakMinutesPerDay: Number(daily), minBreakDuration: Number(shortest) },
    { headers: { Authorization: 'Bearer ' + token } });
  const saved = data?.data;
  if (data?.success !== true || String(saved?.branchId) !== String(branchId) ||
      saved.policy?.maxBreakMinutesPerDay !== Number(daily) ||
      saved.policy?.minBreakDuration !== Number(shortest)) {
    throw new Error('The new limits were not confirmed.');
  }
  return saved;
}

export default function BreakPolicyPanel({ token, onClose }) {
  const branchId = useOwnerSalonStore(activeSalonId);
  const [daily, setDaily] = useState('');
  const [shortest, setShortest] = useState('');
  const [saved, setSaved] = useState('');
  const action = useAction();
  // Values typed for one salon are never saved to another.
  useEffect(() => { setDaily(''); setShortest(''); setSaved(''); }, [branchId]);
  const problem = policyProblem(daily.trim(), shortest.trim());

  const save = () => action.run(async () => {
    setSaved('');
    await saveBreakPolicy(token, branchId, daily.trim(), shortest.trim());
    setSaved('Break limits saved.');
  });

  return (
    <Panel title="Barber break limits" onClose={onClose} busy={action.busy}>
        <SalonPicker />
        {branchId ? <>
          <Text style={ui.muted}>The server does not show the current limits, so enter both values.</Text>
          <Field placeholder="Break minutes per barber per day" value={daily} onChangeText={setDaily}
            keyboardType="number-pad" maxLength={3} editable={!action.busy} />
          <Field placeholder="Shortest break in minutes" value={shortest} onChangeText={setShortest}
            keyboardType="number-pad" maxLength={2} editable={!action.busy} />
          {(daily || shortest) && problem ? <Text style={ui.muted}>{problem}</Text> : null}
          <Button title={action.busy ? 'Saving...' : 'Save limits'} disabled={action.busy || !!problem} onPress={save} />
        </> : null}
      {action.error ? <Text style={ui.error}>{action.error}</Text> : null}
      {saved ? <Text style={ui.gold}>{saved}</Text> : null}
    </Panel>
  );
}
