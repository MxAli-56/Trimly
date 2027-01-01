import { ui, touch } from '../../../theme/luxury';
import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  Image,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { useOwnerStyle } from '../Profile/profileStyles';
import { hoursLabel } from '../../../utils/ownerHours';
import { karachiDate, clock12 } from '../../../utils/bookingUtils';
import SalonSwitcher from '../../../components/Owner/SalonSwitcher';
import useOwnerSalonInfo from '../../../hooks/useOwnerSalonInfo';
import { useReviewSalon } from '../../../hooks/useReviewPage';

const DAYS = [
  ['MONDAY', 'Monday'],
  ['TUESDAY', 'Tuesday'],
  ['WEDNESDAY', 'Wednesday'],
  ['THURSDAY', 'Thursday'],
  ['FRIDAY', 'Friday'],
  ['SATURDAY', 'Saturday'],
  ['SUNDAY', 'Sunday'],
];

// What a day shows, from the hours the salon has saved.
const dayLabel = (entry) => {
  if (!entry) return { text: 'Not set', open: false };
  if (entry.isClosed) return { text: 'Closed', open: false };
  if (entry.openTime && entry.closeTime) return { text: [entry.openTime, entry.closeTime].map(t => clock12(t).replace(':00 ', ' ')).join(' – '), open: true };
  return { text: 'Not set', open: false };
};

// Read only: the app has no way to change a salon's opening hours yet.
const OwnerStoreHoursScreen = ({ navigation }) => {
  const salon = useReviewSalon();
  const [switching, setSwitching] = useState(false);
  const { hours, notSet, loading, error, reload } = useOwnerSalonInfo(salon.branchId);
  const active = salon.salons.find((row) => row._id === salon.branchId);
  const several = salon.salons.length > 1;

  const { s, c, bronze } = useOwnerStyle();
  const [now, tick] = useState(Date.now());
  React.useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const today = (new Date(karachiDate(now)).getUTCDay() + 6) % 7;
  const status = hoursLabel(hours, now);
  return <SafeAreaView style={s.root} edges={['top']}>
    <View style={s.header}>
      <Pressable style={touch(ui.iconButton)} onPress={() => navigation.goBack()} accessibilityLabel="Go back">
        <Ionicons name="chevron-back" size={24} color={c.onGlass} /></Pressable>
      <Text style={[s.title, s.flex]}>Opening hours</Text>
    </View>
    <ScrollView style={s.page} contentContainerStyle={s.body}>
      <Pressable style={touch([s.row, s.paper, { padding: 14 }])} disabled={!several}
        onPress={() => setSwitching(true)} accessibilityLabel={several ? 'Change salon' : undefined}>
        <Ionicons name="location-outline" size={25} color={bronze} />
        <View style={s.flex}><Text style={s.text}>{active?.name || 'Choose a salon'}</Text>
          {!!active && <Text style={s.sub}>{[active.area, active.city].filter(Boolean).join(', ') || active.address}</Text>}</View>
        {several && <Ionicons name="chevron-down" size={21} color={c.text} />}
      </Pressable>
      {loading || salon.loading ? <ActivityIndicator color={bronze} /> : error || salon.error ?
        <><Text style={s.error}>{error || salon.error}</Text>
          <Pressable style={touch(s.button)} onPress={salon.error ? salon.load : reload}><Text style={s.buttonText}>Try again</Text></Pressable></>
        : !active ? <Text style={s.sub}>{several ? 'Choose a salon to see its hours.' : 'No approved salon is registered to this account.'}</Text>
        : notSet || !hours ? <Text style={s.sub}>{notSet ? 'Opening hours have not been set for this salon.' : 'Hours unavailable.'}</Text>
        : <>
          <View style={s.banner}>
            <Text style={[s.title, s.flex]}>{status === 'View hours' ? 'Hours not set today' : status}</Text>
            <Image source={require('../../../assets/owner/clock.png')} style={s.illustration} resizeMode="contain" />
          </View>
          <View style={[s.paper, { padding: 12 }]}>
            {DAYS.map(([key, name], i) => {
              const day = dayLabel(hours.find(entry => entry?.dayOfWeek === key));
              return <View key={key} style={[s.row, { padding: 12, minHeight: 53 }, i > 0 && s.line,
                today === i && { backgroundColor: c.soft, borderRadius: 10 }]}>
                <Text style={[s.text, s.flex]}>{name}</Text>
                <Text style={[day.open ? s.text : s.sub, { flexShrink: 1 }]}>{day.text}</Text>
              </View>;
            })}
            <View style={[s.row, s.line]}>
              <Ionicons name="information-circle-outline" size={24} color={bronze} />
              <Text style={s.sub}>These are the hours customers see. Opening hours are view-only.</Text>
            </View>
          </View>
        </>}
    </ScrollView>
    <SalonSwitcher visible={switching} salons={salon.salons} activeId={salon.branchId} onSelect={salon.select}
      onClose={() => setSwitching(false)} />
  </SafeAreaView>;
};

export default OwnerStoreHoursScreen;
