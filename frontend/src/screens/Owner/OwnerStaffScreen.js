import React, { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { ui, touch } from '../../theme/luxury';
import { useStaffRead, useStaffScope } from './Staff/useOwnerStaff';
import useOwnerSalonStore from '../../store/useOwnerSalonStore';
import useAuthStore from '../../store/useAuthStore';
import { idOf } from '../../utils/bookingUtils';
import { publicPhotos, sizedPhoto } from '../../utils/salonMap';
import salonService from '../../services/salonService';
import staff from '../../services/ownerStaffService';
import { Avatar, BarberCard, Sheet, s, availableToday } from './Staff/StaffUI';
import p, { bronze, gold, useOwnerStyle } from './Profile/profileStyles';

const location = salon => [salon.area, salon.city].filter(Boolean).join(', ') || salon.address;

export default function OwnerStaffScreen() {
  const { s: pickerStyles, c } = useOwnerStyle();
  const scope = useStaffScope();
  const { salons, load, loaded, loading, error, select } = useOwnerSalonStore();
  useFocusEffect(useCallback(() => { load(); }, [load]));
  if (!salons.length) return <View style={[s.pearl, ui.center, p.flex, { padding: 24, gap: 18 }]}>
    {loading || (!loaded && !error) ? <ActivityIndicator /> : <>
      <Text style={s.muted}>{error || 'No approved salons yet.'}</Text>
      <Pressable style={touch(s.button)} onPress={() => load()}><Text style={ui.actionText}>Try again</Text></Pressable>
    </>}
  </View>;
  const picker = close => <>
    <Text style={s.muted}>Choose a salon to view its team.</Text>
    {salons.map(salon => {
      const checked = idOf(salon) === scope?.branchId;
      return <Pressable key={idOf(salon)} accessibilityRole="radio" accessibilityState={{ checked }}
        onPress={() => { select(idOf(salon)); close?.(); }}
        style={touch([s.card, p.row, pickerStyles.paper, checked && pickerStyles.selectedSalon])}>
        <Avatar name={salon.name} />
        <View style={p.flex}>
          <Text style={[pickerStyles.text, checked && pickerStyles.light]}>{salon.name}</Text>
          <Text style={[pickerStyles.sub, checked && pickerStyles.onSelectedSalon]}>{location(salon)}</Text>
        </View>
        <Ionicons name={checked ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={checked ? c.gold : c.line} />
      </Pressable>;
    })}
  </>;
  if (!scope) return <ScrollView style={s.pearl} contentContainerStyle={{ padding: 20, paddingTop: 45, gap: 16 }}>
    <Text style={p.heading}>Your team</Text>{picker()}
  </ScrollView>;
  return <Team key={scope.ownerId + scope.branchId} scope={scope} picker={picker}
    salon={salons.find(row => idOf(row) === scope.branchId)} />;
}

export async function roster(scope) {
  const first = await staff.getBarbers(scope);
  const rows = [...first.barbers];
  for (let page = 2; page <= first.totalPages; page++) {
    rows.push(...(await staff.getBarbers(scope, page)).barbers);
  }
  return [...new Map(rows.map(row => [row._id, row])).values()];
}

function Team({ scope, picker, salon }) {
  const navigation = useNavigation();
  const [panel, show] = useState('');
  const [query, search] = useState('');
  const [filter, choose] = useState(0);
  const [failed, fail] = useState(null);
  const close = () => { show(''); search(''); };
  const team = useStaffRead(scope, useCallback(() => roster(scope), [scope]));
  const visits = useStaffRead(scope, useCallback(() => staff.upcoming(scope), [scope]));
  const cover = useStaffRead(scope, useCallback(async () => {
    const details = await salonService.getSalonDetails(scope.branchId, useAuthStore.getState().token);
    return publicPhotos({ coverPhoto: details?.coverPhoto })[0];
  }, [scope]));
  const photo = cover.data && failed !== cover.data ? { uri: sizedPhoto(cover.data, 1000, 540) }
    : require('../../assets/owner/cover.jpg');
  const rows = team.data || [];
  const count = visits.data?.length;
  const available = rows.filter(row => availableToday(row)).length;
  const visible = filter ? rows.filter(row => availableToday(row) === (filter === 1)) : rows;
  const term = query.trim().toLowerCase().replace(/\s/g, '');
  const matches = rows.filter(row => [row.name, row.email, row.phone].some(value =>
    String(value || '').toLowerCase().replace(/\s/g, '').includes(term)));
  const renderItem = ({ item }) => <View style={{ marginHorizontal: 13, marginBottom: 13 }}>
    <BarberCard item={item} onPress={() => {
      close();
      navigation.navigate('OwnerBarberDetails', { barberProfileId: item._id, scope });
    }} />
  </View>;
  const empty = <View style={{ padding: 24, gap: 10 }}>
    {team.loading ? <ActivityIndicator /> : team.error ? <>
      <Text style={s.error}>{team.error}</Text>
      <Pressable style={touch(s.button)} onPress={team.reload}><Text style={ui.actionText}>Try again</Text></Pressable>
    </> : <Text style={s.muted}>{rows.length ? 'No matching barbers.' : 'Add your first barber to start building your team.'}</Text>}
  </View>;
  const header = <>
    <View style={{ padding: 18, paddingTop: 37, paddingBottom: 66, gap: 43, backgroundColor: '#111' }}>
      <Image source={photo} style={StyleSheet.absoluteFill} onError={() => fail(cover.data)} />
      <View style={p.shade} />
      <Pressable accessibilityRole="button" accessibilityLabel={'Switch salon, ' + salon.name}
        style={touch([p.row, { width: '79%', minHeight: 48 }])} onPress={() => show('salon')}>
        <Ionicons name="storefront-outline" size={30} color={gold} />
        <View style={{ flexShrink: 1 }}><Text style={[p.text, p.light]}>{salon.name}</Text>
          <Text style={{ color: '#ddd', fontSize: 14 }}>{location(salon)}</Text></View>
        <Ionicons name="chevron-down" color="white" size={20} />
      </Pressable>
      <View style={[p.row, { flexWrap: 'wrap', gap: 16 }]}>
        <Text style={[p.heading, p.light, { fontSize: 29 }]}>Your team</Text>
        <Pressable style={touch([p.row, s.circle, { paddingHorizontal: 13, gap: 3 }])}
          onPress={() => navigation.navigate('OwnerAddBarber', { scope })}>
          <Ionicons name="add" size={20} /><Text style={p.text}>Add barber</Text>
        </Pressable>
      </View>
    </View>
    <View style={[ui.sheet, { marginTop: -36, padding: 14, gap: 14, backgroundColor: '#dedfe6',
      backgroundImage: 'linear-gradient(115deg, #bec5d5, #ecedf2)' }]}>
      {!!(count || visits.error) && <Pressable style={touch([s.glass, p.row, { marginTop: -36 }])}
        onPress={() => navigation.navigate('OwnerBarberBookings', { scope })}>
        <View style={[p.flex, { gap: 5 }]}>
          <Text style={[p.text, p.light, { fontSize: 19 }]}>{count ? count + (count === 1 ? ' booking needs a barber' : ' bookings need a barber') : 'Check bookings'}</Text>
          <Text style={{ color: '#ddd', fontSize: 15 }}>{count ? 'Their barber is unavailable.' : 'Couldn’t load bookings.'}</Text>
          <Text style={[p.text, { color: gold, marginTop: 6 }]}>{count ? 'Choose a barber' : 'Try again'}  →</Text>
        </View>
        <Image source={require('../../assets/owner/calendar.png')} style={{ width: '26%', aspectRatio: 1 }} />
      </Pressable>}
      <View style={[p.row, { justifyContent: 'space-between' }]}>
        <Text style={[p.heading, { fontSize: 27 }]}>Barbers</Text>
        <Pressable accessibilityLabel="Find a barber" style={touch(s.circle)} onPress={() => show('search')}>
          <Ionicons name="search" size={24} /></Pressable>
      </View>
      {!!team.data && <View style={[p.row, { gap: 1, padding: 3, borderRadius: 26, backgroundColor: '#ffffffaa' }]}>
        {['All ' + rows.length, 'Available ' + available, 'Unavailable ' + (rows.length - available)].map((label, i) =>
          <Pressable key={i} accessibilityRole="button" accessibilityState={{ selected: i === filter }} onPress={() => choose(i)}
            style={touch([ui.center, { flex: [0.7, 1, 1.16][i], minHeight: 44, borderRadius: 24 }, i === filter && { backgroundColor: '#101010' }])}>
            <Text style={[p.text, { fontSize: 13, textAlign: 'center' }, i === filter && p.light]}>
              {i > 0 && <Text style={{ color: i === 1 ? '#168223' : '#888' }}>● </Text>}{label}</Text>
          </Pressable>)}
      </View>}
    </View>
  </>;
  return <View style={[p.flex, { backgroundColor: '#eeeef1',
    backgroundImage: 'linear-gradient(135deg, #bec5d5 18%, #e9e9ee 55%, #fffcf8)' }]}>
    <FlatList data={visible} ListHeaderComponent={header} renderItem={renderItem} keyExtractor={item => item._id}
      refreshing={!!team.loading} onRefresh={() => { team.reload(); visits.reload(); cover.reload(); }}
      ListEmptyComponent={empty} contentContainerStyle={{ paddingBottom: 40 }} />
    {!!panel && <Modal visible transparent animationType="slide" onRequestClose={close}>
      {panel === 'salon' ? <Sheet title="Switch salon" close={close}>
        {picker(close)}
        <Pressable style={touch(ui.iconButton)} onPress={close}><Text style={p.text}>Cancel</Text></Pressable>
      </Sheet> : <Sheet title="Find a barber" close={close} list>
        <View style={[s.input, p.row, { marginHorizontal: 14, paddingVertical: 0 }]}>
          <Ionicons name="search" size={21} color={bronze} />
          <TextInput autoFocus value={query} onChangeText={search} placeholder="Name, phone or email"
            style={{ flex: 1, fontSize: 16, color: '#111', minHeight: 48 }} />
          {!!query && <Pressable accessibilityLabel="Clear search" style={touch(ui.iconButton)} onPress={() => search('')}>
            <Ionicons name="close-circle" size={20} /></Pressable>}
        </View>
        <Text style={[s.muted, { margin: 14 }]}>{matches.length} {matches.length === 1 ? 'result' : 'results'}</Text>
        <FlatList keyboardShouldPersistTaps="handled" data={matches} renderItem={renderItem}
          keyExtractor={item => item._id} ListEmptyComponent={empty} />
      </Sheet>}
    </Modal>}
  </View>;
}
