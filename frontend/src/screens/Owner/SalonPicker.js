import React, { useEffect } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import useOwnerSalonStore, { activeSalonId } from '../../store/useOwnerSalonStore';
import { Button, SalonChoice } from './Hub/HubUI';
import { useOwnerStyle } from './Profile/profileStyles';

export default function SalonPicker({ disabled }) {
  const { salons, selectedId, loading, loaded, error, load, select } = useOwnerSalonStore();
  const { s, c } = useOwnerStyle();
  useEffect(() => { if (!loaded) load(); }, [loaded, load]);
  if (loading) return <ActivityIndicator color={c.bronze} />;
  if (error || !salons.length) return <View style={[s.paper, { padding: 16, gap: 12 }]}>
    <Text style={s.text}>{error || 'No salon is registered to this account.'}</Text>
    <Button title={error ? 'Retry' : 'Check again'} onPress={load} />
  </View>;
  return <SalonChoice salons={salons} activeId={activeSalonId({ salons, selectedId })} select={select} disabled={disabled} />;
}
