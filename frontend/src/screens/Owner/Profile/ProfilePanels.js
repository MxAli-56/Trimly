import React from 'react';
import { Image, Text, View } from 'react-native';
import { Panel, Button, ui } from '../../../components/shared/Panel';
import { publicPhotos } from '../../../utils/salonMap';
import { clock12 } from '../../../utils/bookingUtils';

export default function ProfilePanels({ mode, close, open, salon, name, address, category, services, hours, photos }) {
  if (!mode) return null;
  if (mode === 'edit') return (
    <Panel title="Edit salon" onClose={close}>
      <Text style={ui.heading}>{name}</Text>
      <Button title="Cover photo and salon logo" onPress={() => open('images')} />
      <Button title="Services and prices" onPress={() => open('OwnerServices')} />
      <Button title="Manage team" onPress={() => open('Staff')} />
      <Button title="Daily break limit" onPress={() => open('break')} />
      <Text style={ui.muted}>Approved registration details and verification photos are locked. Opening hours are read-only.</Text>
    </Panel>
  );
  const gallery = mode === 'gallery';
  return (
    <Panel title={gallery ? 'Gallery' : 'Customer preview'} onClose={close}>
      <Text style={ui.heading}>{name}</Text>
      {!gallery && <>
        <Text style={ui.text}>{address}</Text>
        {!!salon.logo && <Image source={{ uri: salon.logo }} accessibilityLabel="Salon logo"
          style={{ width: 72, height: 72, borderRadius: 36 }} />}
        <Text style={ui.text}>{[category, salon.businessPhone].filter(Boolean).join(' · ')}</Text>
        {!!salon.description && <Text style={ui.text}>{salon.description}</Text>}
        {!!salon.amenities?.length && <Text style={ui.text}>{salon.amenities.join(' · ')}</Text>}
        <Text style={ui.heading}>Opening hours</Text>
        {hours?.length ? hours.map(day => (
          <Text key={day.dayOfWeek} style={ui.text}>{day.dayOfWeek}  {day.isClosed ? 'Closed' :
            [clock12(day.openTime), clock12(day.closeTime)].join(' – ')}</Text>
        )) : <Text style={ui.muted}>Hours unavailable</Text>}
        <Text style={ui.heading}>Services</Text>
        {services?.length ? services.map(service => (
          <View key={service._id || service.name} style={ui.card}>
            <Text style={ui.text}>{service.name} · Rs. {service.price}</Text>
            {!!service.durationMinutes && <Text style={ui.muted}>{service.durationMinutes} min</Text>}
          </View>
        )) : <Text style={ui.muted}>{services ? 'No services listed' : 'Services unavailable'}</Text>}
      </>}
      {(gallery ? photos : publicPhotos(salon)).map((uri, index) => (
        <Image key={uri} source={{ uri }} resizeMode="contain" accessibilityLabel={name + ' photo ' + (index + 1)}
          style={{ width: '100%', aspectRatio: 1, borderRadius: 14, backgroundColor: '#161616' }} />
      ))}
    </Panel>
  );
}
