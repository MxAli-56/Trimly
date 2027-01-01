import React, { useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Header, Button } from './HubUI';
import { useOwnerStyle } from '../Profile/profileStyles';
import SalonOverview from '../../../components/Owner/SalonOverview';
import SalonSwitcher from '../../../components/Owner/SalonSwitcher';
import SalonTrends from '../../../components/Owner/SalonTrends';
import { PERIODS, pkr } from '../../../utils/ownerAnalytics';

const formatCurrency = (value) => {
  if (value === null || value === undefined) return '—';

  return `Rs. ${Number(value).toLocaleString('en-PK')}`;
};

const appointmentsText = (count, charts) => `${count ?? '—'} ${charts && count === 1 ? 'appointment' : 'appointments'}`;

const OwnerAnalyticsScreen = ({
  analytics = null,
  loading = false,
  error = null,
  onBack,
  onRetry,
  onPeriodChange,
  selectedPeriod = 'week',
  salons = [],
  activeId = '',
  onSelectSalon,
  // P4-45, only passed when m7Charts is on.
  charts = false,
  errorTitle = 'Couldn\'t load analytics',
  denied = false,
  notice = '',
  refreshing = false,
  onRefresh,
}) => {
  const [switching, setSwitching] = useState(false);
  const canChoose = charts && salons.length > 1 && (denied || !activeId);
  const activeName = salons.find((row) => row._id === activeId)?.name;
  const revenueTrend = (!charts && analytics?.revenueTrend) || [];
  const peakHours = analytics?.peakHours ?? [];
  const topBarbers = analytics?.topBarbers ?? [];

  const maxRevenue = Math.max(
    ...revenueTrend.map((item) => Number(item.revenue) || 0),
    0
  );

  const hasData =
    analytics &&
    (revenueTrend.length > 0 ||
      peakHours.length > 0 ||
      topBarbers.length > 0 ||
      analytics.totalRevenue !== undefined);

  const { s, c } = useOwnerStyle();
  const heading = [s.heading, { fontSize: 22 }];
  const retry = () => setSwitching(true);
  return <SafeAreaView style={s.root} edges={['top']}>
    <Header title="Salon stats" back={onBack} />
    <ScrollView style={s.page} contentContainerStyle={s.body}
      refreshControl={charts && analytics ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh}
        tintColor={c.bronze} colors={[c.bronze]} /> : undefined}>
      {!!activeName && <Pressable accessibilityRole={salons.length > 1 ? 'button' : 'text'}
        disabled={salons.length < 2} onPress={retry} style={[s.row, s.paper, { minHeight: 54, padding: 12 }]}>
        <Ionicons name="location-outline" color={c.bronze} size={25} />
        <Text style={[s.text, s.flex]}>{activeName}</Text>
        {salons.length > 1 && <Ionicons name="chevron-down" size={22} color={c.text} />}
      </Pressable>}
      {!activeName && !canChoose && salons.length > 1 && <Button title="Choose a salon" onPress={retry} />}
      <View style={[s.row, s.paper, { padding: 4, gap: 4 }]}>
        {['Week', 'Month', 'Year'].map(label => {
          const value = label.toLowerCase();
          const active = value === selectedPeriod;
          return <Pressable key={label} accessibilityRole="button" accessibilityState={{ selected: active }}
            onPress={() => onPeriodChange?.(value)}
            style={[s.center, s.flex, { minHeight: 44, borderRadius: 14 }, active && s.selectedSalon]}>
            <Text style={[s.text, active && s.light]}>{label}</Text>
          </Pressable>;
        })}
      </View>
      {loading ? <><ActivityIndicator color={c.bronze} /><Text style={s.sub}>Loading analytics...</Text></>
        : error ? <View style={[s.paper, { padding: 16, gap: 12 }]}>
          <Text style={heading}>{errorTitle}</Text><Text style={s.sub}>{error}</Text>
          {canChoose && <Button title={activeId ? 'Choose another salon' : 'Choose a salon'} onPress={retry} />}
          {!!onRetry && <Button title={denied || canChoose ? 'Check again' : 'Try again'} onPress={onRetry} />}
        </View> : !hasData ? <><Text style={heading}>No analytics available</Text>
          <Text style={s.sub}>Performance data will appear here once it is available.</Text></> : <>
          {!!notice && <Text style={s.sub} accessibilityLiveRegion="polite">{notice}</Text>}
          <Text style={heading} accessibilityRole="header">Performance overview</Text>
          {charts && <Text style={s.sub}>{PERIODS[selectedPeriod].title}</Text>}
          <SalonOverview analytics={analytics} legacy={!charts} />
          {charts ? <SalonTrends key={activeId + selectedPeriod} trend={analytics.revenueTrend}
            issue={analytics.chartIssue} period={selectedPeriod} onRetry={onRetry} /> : <>
            <Text style={heading}>Revenue trend</Text>
            {!revenueTrend.length ? <Text style={s.sub}>No revenue trend data available.</Text> :
              <View style={[s.paper, { padding: 14 }]}>
                <ScrollView horizontal contentContainerStyle={{ flexGrow: 1, gap: 7 }}>
                  {revenueTrend.map((item, i) => {
                    const amount = Number(item.revenue) || 0;
                    return <View key={i} style={{ alignItems: 'center', flexGrow: 1, justifyContent: 'flex-end', gap: 5 }}>
                      <Text style={[s.text, { fontSize: 12 }]}>{amount.toLocaleString('en-PK')}</Text>
                      <View style={{ backgroundColor: amount === maxRevenue ? c.bronze : c.text,
                        height: maxRevenue ? Math.max(0, amount / maxRevenue * 135) : 0, width: 28,
                        borderTopLeftRadius: 6, borderTopRightRadius: 6 }} />
                      <Text style={[s.sub, { fontSize: 12 }]}>{item.label ?? '-'}</Text>
                    </View>;
                  })}
                </ScrollView>
              </View>}
          </>}
          <Text style={heading}>Peak hours</Text>
          <View style={[s.paper, { padding: 16, gap: 14 }]}>
            {!peakHours.length && <Text style={s.sub}>{charts && !analytics.peakHours ? 'Peak hours could not be read.' : 'No peak-hour data available.'}</Text>}
            {peakHours.map((item, index) => <View key={index} style={[s.row, index > 0 && s.line]}>
              <Ionicons name="time-outline" color={c.bronze} size={23} />
              <Text style={[s.text, s.flex]}>{item.label ?? '-'}</Text>
              <View style={s.split} />
              <Text style={[s.sub, { flex: 1.4 }]}>{appointmentsText(item.appointments, charts)}</Text>
            </View>)}
          </View>
          <Text style={heading}>Top performing barbers</Text>
          <View style={[s.paper, { padding: 16, gap: 14 }]}>
            {!topBarbers.length && <Text style={s.sub}>{charts && !analytics.topBarbers ? 'Barber performance could not be read.' : 'No barber performance data available.'}</Text>}
            {topBarbers.map((barber, i) => <View key={barber.id ?? barber._id ?? i} style={[s.row, i > 0 && s.line]}>
              <View style={[s.center, s.selectedSalon, { minWidth: 32, minHeight: 32, borderRadius: 18 }]}>
                <Text style={[s.text, s.light]}>{i + 1}</Text>
              </View>
              <View style={s.flex}>
                <Text style={s.text}>{barber.name ?? 'Unnamed barber'}</Text>
                <Text style={s.sub}>{appointmentsText(barber.appointments, charts)}</Text>
              </View>
              <View style={s.split} />
              <Text style={[s.text, { maxWidth: '42%', textAlign: 'right' }]}>{charts ? pkr(barber.revenue) : formatCurrency(barber.revenue)}</Text>
            </View>)}
          </View>
        </>}
    </ScrollView>
    <SalonSwitcher visible={switching} salons={salons} activeId={activeId} onSelect={onSelectSalon}
      onClose={() => setSwitching(false)} />
  </SafeAreaView>;
};

export default OwnerAnalyticsScreen;
