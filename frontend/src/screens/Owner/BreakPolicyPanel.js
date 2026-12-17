import React, { useCallback, useState } from 'react';
import { Text } from 'react-native';
import { Button, Panel, State, Field, useAction, useResource, ui } from '../../components/shared/Panel';
import statisticsService from '../../services/statisticsService';
import api from '../../services/api';
import { messageOf } from '../../utils/responseUtils';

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
  const salons = useResource(useCallback(async () => {
    try {
      return await statisticsService.getOwnerSalons(token);
    } catch (error) {
      throw new Error('Your salons could not be loaded, so break limits cannot be changed yet. ' +
        messageOf(error, ''));
    }
  }, [token]));
  const [picked, pick] = useState('');
  const [daily, setDaily] = useState('');
  const [shortest, setShortest] = useState('');
  const [saved, setSaved] = useState('');
  const action = useAction();
  const list = salons.data || [];
  const branchId = picked || (list.length === 1 ? list[0]._id : '');
  const problem = policyProblem(daily.trim(), shortest.trim());

  const save = () => action.run(async () => {
    setSaved('');
    await saveBreakPolicy(token, branchId, daily.trim(), shortest.trim());
    setSaved('Break limits saved.');
  });

  return (
    <Panel title="Barber break limits" onClose={onClose} busy={action.busy}>
      <State result={salons}>
        {salons.data && list.length === 0 ? <Text style={ui.muted}>No salon found for this account.</Text> : null}
        {list.length > 1 ? list.map(salon => (
          <Button key={salon._id} disabled={action.busy}
            title={(salon._id === branchId ? 'Selected: ' : '') + salon.name}
            onPress={() => { pick(salon._id); setSaved(''); }} />
        )) : null}
        {branchId ? <>
          <Text style={ui.muted}>The server does not show the current limits, so enter both values.</Text>
          <Field placeholder="Break minutes per barber per day" value={daily} onChangeText={setDaily}
            keyboardType="number-pad" maxLength={3} editable={!action.busy} />
          <Field placeholder="Shortest break in minutes" value={shortest} onChangeText={setShortest}
            keyboardType="number-pad" maxLength={2} editable={!action.busy} />
          {(daily || shortest) && problem ? <Text style={ui.muted}>{problem}</Text> : null}
          <Button title={action.busy ? 'Saving...' : 'Save limits'} disabled={action.busy || !!problem} onPress={save} />
        </> : null}
      </State>
      {action.error ? <Text style={ui.error}>{action.error}</Text> : null}
      {saved ? <Text style={ui.gold}>{saved}</Text> : null}
    </Panel>
  );
}
