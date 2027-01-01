import React, { useState } from 'react';
import { Text, TextInput, View, Pressable } from 'react-native';
import { Button, Panel, Note } from '../../components/Owner/OwnerSheet';
import { Ionicons } from '@expo/vector-icons';
import { touch } from '../../theme/luxury';
import { useOwnerStyle } from './Profile/profileStyles';
import { useAction } from '../../components/shared/Panel';
import useSalonForm from '../../hooks/useSalonForm';
import { policyProblem, saveBreakPolicy } from '../../services/breakPolicyService';

import useOwnerSalonStore, { activeSalonId } from '../../store/useOwnerSalonStore';

export { policyProblem, saveBreakPolicy };

export default function BreakPolicyPanel({ token, onClose }) {
  const branchId = useOwnerSalonStore(activeSalonId);
  const ready = useOwnerSalonStore(state => state.loaded && !state.loading);
  return <BreakLimits key={branchId} branchId={branchId} token={token} ready={ready} onClose={onClose} />;
}

function BreakLimits({ branchId, token, ready, onClose }) {
  const { s, c, gold } = useOwnerStyle();
  const { salons, select } = useOwnerSalonStore();
  const salon = salons.find(row => row._id === branchId);
  const [choosing, choose] = useState(false);
  const initial = String(salon?.maxBreakMinutesPerDay ?? '');
  const minimum = String(salon?.minBreakDuration ?? '');
  const [daily, setDaily] = useState(initial);
  const [shortest, setShortest] = useState(minimum);
  const [saved, setSaved] = useState('');
  const action = useAction();
  const problem = policyProblem(daily.trim(), shortest.trim());

  useSalonForm({ dirty: (daily !== initial || shortest !== minimum) && !saved, busy: action.busy, close: onClose });

  const save = () => action.run(async () => {
    setSaved('');
    const result = await saveBreakPolicy(token, branchId, daily.trim(), shortest.trim());
    useOwnerSalonStore.setState(state => ({
      salons: state.salons.map(row => row._id === branchId
        ? { ...row, maxBreakMinutesPerDay: result.policy.maxBreakMinutesPerDay,
          minBreakDuration: result.policy.minBreakDuration } : row),
    }));
    setSaved('Break limits saved.');
  });

  const field = (label, value, update, placeholder, maxLength) => <>
    <Text style={s.text}>{label}</Text>
    <View style={[s.row, s.paper, { paddingHorizontal: 14 }]}>
      <TextInput style={[s.text, s.flex, { minHeight: 52 }]} accessibilityLabel={label} value={value}
        onChangeText={v => { update(v); setSaved(''); action.setError(''); }} placeholder={placeholder}
        placeholderTextColor={c.muted} keyboardType="number-pad" maxLength={maxLength} editable={!action.busy} />
      <Text style={s.sub}>minutes</Text>
    </View>
  </>;
  return <Panel title="Daily break limit" onClose={onClose} busy={action.busy}>
    <View style={s.row}>
      <View style={[s.dark, { padding: 12 }]}><Ionicons name="cafe-outline" size={30} color={gold} /></View>
      <Pressable style={touch([s.row, s.flex, s.paper, { padding: 13 }])} disabled={action.busy || salons.length < 2}
        onPress={() => choose(!choosing)}>
        <Text style={[s.text, s.flex]}>{salon?.name || 'Choose a salon'}</Text>
        {salons.length > 1 && <Ionicons name="chevron-down" size={20} color={c.text} />}
      </Pressable>
    </View>
    {choosing && salons.map(row => <Button key={row._id} title={[row.name, row.area, row.city].filter(Boolean).join(', ')} icon="storefront-outline"
      disabled={action.busy} onPress={() => { choose(false); select(row._id); }} />)}
    {branchId && ready && <>
      {field('Daily limit per barber', daily, setDaily, 'Break minutes per barber per day', 3)}
      {field('Minimum break length', shortest, setShortest, 'Shortest break in minutes', 2)}
      <Note>Each break can last up to 60 minutes.</Note>
      {!!(daily && shortest && problem) && <Text style={s.error}>{problem}</Text>}
      {!!action.error && <Text style={s.error}>{action.error}</Text>}
      {!!saved && <Text style={s.text}>{saved}</Text>}
      <Button title={action.busy ? 'Saving…' : 'Save limits'} disabled={action.busy || !!problem} onPress={save} />
    </>}
  </Panel>;
}
