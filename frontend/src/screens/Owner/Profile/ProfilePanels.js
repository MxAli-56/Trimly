import React from 'react';
import { Image, Text, View } from 'react-native';
import { Panel, Button, Note } from '../../../components/Owner/OwnerSheet';
import { Ionicons } from '@expo/vector-icons';
import { useOwnerStyle } from './profileStyles';
import { publicPhotos } from '../../../utils/salonMap';
import { clock12 } from '../../../utils/bookingUtils';

export default function ProfilePanels({ mode, close, open, salon, name, address, category, services, hours, photos }) {
  const { s, c, bronze } = useOwnerStyle();
  if (!mode) return null;
  if (mode === 'edit') return (
    <Panel title="Edit salon" onClose={close}>
      <View style={s.row}><Ionicons name="storefront-outline" size={26} color={bronze} />
        <View style={s.split} /><Text style={[s.text, s.flex]}>{name}</Text></View>
      <View style={s.rule} />
      <Button icon="camera-outline" title="Cover photo and salon logo" onPress={() => open('images')} />
      <Button icon="cut-outline" title="Services and prices" onPress={() => open('OwnerServices')} />
      <Button icon="people-outline" title="Manage team" onPress={() => open('Staff')} />
      <Button icon="cafe-outline" title="Daily break limit" onPress={() => open('break')} />
      <Note icon="lock-closed-outline">Approved registration details and verification photos are locked. Opening hours are read-only.</Note>
    </Panel>
  );
  const gallery = mode === 'gallery';
  return (
    <Panel title={gallery ? 'Gallery' : 'Customer preview'} onClose={close}>
      <Text style={s.heading}>{name}</Text>
      {!gallery && <>
        <Text style={s.text}>{address}</Text>
        {!!salon.logo && <Image source={{ uri: salon.logo }} accessibilityLabel="Salon logo"
          style={{ width: 72, height: 72, borderRadius: 36 }} />}
        <Text style={s.text}>{[category, salon.businessPhone].filter(Boolean).join(' · ')}</Text>
        {!!salon.description && <Text style={s.text}>{salon.description}</Text>}
        {!!salon.amenities?.length && <Text style={s.text}>{salon.amenities.join(' · ')}</Text>}
        <Text style={s.heading}>Opening hours</Text>
        {hours?.length ? hours.map(day => (
          <Text key={day.dayOfWeek} style={s.text}>{day.dayOfWeek}  {day.isClosed ? 'Closed' :
            [clock12(day.openTime), clock12(day.closeTime)].join(' – ')}</Text>
        )) : <Text style={s.sub}>Hours unavailable</Text>}
        <Text style={s.heading}>Services</Text>
        {services?.length ? services.map(service => (
          <View key={service._id || service.name} style={s.details}>
            <Text style={s.text}>{service.name} · Rs. {service.price}</Text>
            {!!service.durationMinutes && <Text style={s.sub}>{service.durationMinutes} min</Text>}
          </View>
        )) : <Text style={s.sub}>{services ? 'No services listed' : 'Services unavailable'}</Text>}
      </>}
      {(gallery ? photos : publicPhotos(salon)).map((uri, index) => (
        <Image key={uri} source={{ uri }} resizeMode="contain" accessibilityLabel={name + ' photo ' + (index + 1)}
          style={{ width: '100%', aspectRatio: 1, borderRadius: 14, backgroundColor: c.ink }} />
      ))}
    </Panel>
  );
}
