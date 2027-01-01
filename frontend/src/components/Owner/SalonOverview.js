import React from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useOwnerStyle } from '../../theme/ownerStyles';
import { pkr } from '../../utils/ownerAnalytics';

export default function SalonOverview({ analytics, legacy = false }) {
  const { s, c } = useOwnerStyle();
  const { totalRevenue, totalAppointments, completedAppointments, rating } = analytics;
  const hidden = !legacy && analytics.chartIssue === 'MISMATCH';
  const number = value => value == null ? '-' : value.toLocaleString('en-PK');
  const value = legacy ? (totalRevenue == null ? '-' : 'Rs. ' + number(Number(totalRevenue))) : hidden ? 'Unavailable' : pkr(totalRevenue);
  const stars = legacy ? analytics.averageRating ?? '-' : !rating ? 'Unavailable'
    : rating.count === 0 ? 'No ratings yet' : rating.average.toFixed(1) + ' / 5';
  const figure = (label, amount, note, star) => <View style={[s.flex, s.center, { gap: 4 }]} accessible>
    <View style={[s.row, { gap: 4 }]}>
      <Text style={[s.heading, s.light, { fontSize: 23, textAlign: 'center' }]}>{amount}</Text>
      {star && <Ionicons name="star" color={c.gold} size={20} />}
    </View>
    <Text style={[s.sub, { color: c.onGlass, textAlign: 'center' }]}>{label}</Text>
    {!!note && <Text style={{ color: c.glassMuted, textAlign: 'center', fontSize: 13 }}>{note}</Text>}
  </View>;
  const split = <View style={[s.split, { backgroundColor: c.glassRule }]} />;
  return <View style={[s.dark, { padding: 16, gap: 15 }]}>
    <View style={s.row}>
      {figure(legacy ? 'Total Revenue' : 'Completed booking value (PKR)', value)}
      {split}
      {figure('Total appointments', number(totalAppointments), !legacy && 'Every status, up to tomorrow')}
    </View>
    <View style={[s.rule, { backgroundColor: c.glassRule }]} />
    <View style={s.row}>
      {figure('Completed visits', hidden ? 'Unavailable' : number(completedAppointments))}
      {split}
      {figure('Average rating', stars, !legacy && rating?.count > 0 && rating.count + (rating.count === 1 ? ' rating' : ' ratings') + ', all time', true)}
    </View>
    {!legacy && <Text style={{ color: c.glassMuted, lineHeight: 19 }}>After discounts, including balances customers have not paid yet. This is not cash received.</Text>}
  </View>;
}
