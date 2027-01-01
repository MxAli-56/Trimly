import { Sheet, useStaffStyle } from './StaffUI';
import { ui, touch } from '../../../theme/luxury';

import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';

import useSalonForm from '../../../hooks/useSalonForm';
import staff from '../../../services/ownerStaffService';
import { useStaffScope, useStaffWrite } from './useOwnerStaff';
import { toast } from '../../../utils/toast';

const AddBarberModal = ({ route }) => {
  const { p, s, c, bronze } = useStaffStyle();
  const navigation = useNavigation();
  const scope = useStaffScope(route?.params?.scope || {});
  const [phoneNumber, setPhoneNumber] = useState('');
  const { busy, error, uncertain, prepare, clearError } = useStaffWrite(scope);
  const actionLoading = busy || !scope || uncertain;
  useEffect(() => {
    if (error) toast.error("Couldn't add barber. Please try again.");
  }, [error]);
  useSalonForm({ open: !!phoneNumber.trim(), dirty: true, busy, close: () => navigation.goBack() });
  const handleAddBarber = () => prepare(
    () => staff.addBarber(scope, phoneNumber),
    () => {
      navigation.goBack();
      toast.success('Barber added successfully!');
    }
  )();

  return <Sheet title="Add barber" icon="person-add-outline" close={() => navigation.goBack()} busy={busy}>
    <Text style={s.muted}>Enter the phone number the barber uses on Trimly.</Text>
    <Text style={p.text}>Phone number</Text>
    <View style={[s.input, p.row, { paddingVertical: 0 }]}>
      <Ionicons name="call-outline" size={21} color={bronze} />
      <TextInput style={{ flex: 1, fontSize: 17, minHeight: 50, color: c.text }} accessibilityLabel="Phone number"
        value={scope ? phoneNumber : ''} onChangeText={value => { setPhoneNumber(value); clearError(); }}
        placeholderTextColor={c.muted} placeholder="+92 300 1234567" keyboardType="phone-pad" editable={!actionLoading} />
    </View>
    {(!scope || error) && <Text style={s.error}>{scope ? error : 'Return to Staff and choose your salon again.'}</Text>}
    <View style={p.row}>
      <Ionicons name="information-circle-outline" size={21} color={bronze} />
      <Text style={s.muted}>They need a Trimly barber account.</Text>
    </View>
    <Pressable style={touch([s.button, p.row, actionLoading && { opacity: 0.6 }])} onPress={handleAddBarber} disabled={actionLoading}>
      {busy ? <ActivityIndicator color={c.onGlass} /> : <><Text style={ui.actionText}>Add to team</Text>
        <Ionicons name="arrow-forward" size={19} color={c.onGlass} /></>}
    </Pressable>
  </Sheet>;
};

export default AddBarberModal;
