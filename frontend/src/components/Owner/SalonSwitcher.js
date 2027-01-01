import React from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { touch } from '../../theme/luxury';
import { useOwnerStyle } from '../../screens/Owner/Profile/profileStyles';
import { initialsOf } from '../../utils/salonMap';
import { Panel, Button } from './OwnerSheet';

export default function SalonSwitcher({ visible, salons, activeId, onSelect, onClose }) {
  const { s, c } = useOwnerStyle();
  if (!visible) return null;
  return <Panel title="Switch salon" onClose={onClose}>
    <Text style={s.sub}>Choose the salon you want to manage.</Text>
    <View style={s.rule} />
    {salons.map(salon => {
      const checked = salon._id === activeId;
      return <Pressable key={salon._id} accessibilityRole="radio" accessibilityState={{ checked }}
        accessibilityLabel={[salon.name, salon.area, salon.city].filter(Boolean).join(', ')}
        style={touch([s.row, s.paper, { padding: 14 }, checked && s.selectedSalon])}
        onPress={() => { onSelect(salon._id); onClose(); }}>
        <View style={[s.badge, { width: 54, height: 54 }]}>
          {salon.logo ? <Image source={{ uri: salon.logo }} style={{ width: 54, height: 54 }} />
            : <Text style={[s.initials, { fontSize: 19 }]}>{initialsOf(salon.name)}</Text>}
        </View>
        <View style={[s.split, checked && { backgroundColor: c.glassRule }]} />
        <View style={s.flex}>
          <Text style={[s.text, checked && s.light]}>{salon.name}</Text>
          <Text style={[s.sub, checked && s.onSelectedSalon]}>{[salon.area, salon.city].filter(Boolean).join(', ') || salon.address}</Text>
        </View>
        <Ionicons name={checked ? 'checkmark-circle' : 'ellipse-outline'} size={28} color={checked ? c.gold : c.line} />
      </Pressable>;
    })}
    <Button title="Cancel" onPress={onClose} />
  </Panel>;
}
