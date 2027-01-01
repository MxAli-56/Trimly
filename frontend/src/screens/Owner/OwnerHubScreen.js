import React, { useState } from 'react';
import {
  ActivityIndicator, Image, Pressable, RefreshControl, ScrollView, StatusBar,
  StyleSheet, Text, View, useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons as Icon } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';

import { ui, touch } from '../../theme/luxury';
import { clock12 } from '../../utils/bookingUtils';
import { initialsOf, sizedPhoto } from '../../utils/salonMap';
import useAuthStore from '../../store/useAuthStore';
import useOwnerHub from './Hub/useOwnerHub';
import SalonSwitcher from '../../components/Owner/SalonSwitcher';
import { useOwnerStyle } from './Profile/profileStyles';

const actions = [
  ['Salon stats', 'OwnerAnalytics', require('../../assets/owner/stats.png')],
  ['Discounts', 'OwnerDiscountSuggestions', require('../../assets/owner/discount.png')],
];
const tools = [
  ['calendar-outline', 'Schedule requests', 'Review changes to staff hours', 'OwnerScheduleRequests'],
  ['close-circle-outline', 'Cancelled bookings', 'See cancelled visits and their reasons', 'OwnerCancelledBookings'],
];
const statuses = {
  PENDING_BARBER: 'Awaiting barber', PENDING_BARBER_APPROVAL: 'Awaiting barber',
  PENDING_CUSTOMER_RESCHEDULE: 'Awaiting customer response', PENDING_CUSTOMER: 'Awaiting customer', IN_PROGRESS: 'In progress', CONFIRMED: 'Confirmed',
  CANCELLED: 'Cancelled', REJECTED: 'Rejected', NO_SHOW: 'No show', COMPLETED: 'Completed', EXPIRED: 'Expired',
};

export default function OwnerHubScreen() {
  const { s: profile, c, gold, bronze } = useOwnerStyle();
  const s = React.useMemo(() => hubStyles(profile, c), [profile, c]);
  const user = useAuthStore(state => state.user);
  const navigation = useNavigation();
  const hub = useOwnerHub();
  const { width, fontScale } = useWindowDimensions();
  const narrow = width / fontScale < 345;
  const [switching, setSwitching] = useState(false);
  const [expandedSalon, setExpandedSalon] = useState(null);
  const [failedCover, setFailedCover] = useState(null);
  const [failedAvatar, setFailedAvatar] = useState(null);
  const { salons, activeId, activeName, salonsError, salonsLoading, schedule, reviews } = hub;
  const several = salons.length > 1;
  const owner = user?.name?.trim() || user?.firstName || 'Owner';
  const name = activeName || (salonsLoading ? 'Loading your salon' : salonsError ? 'Try loading salons again'
    : several ? 'Choose a salon' : 'No approved salon yet');
  const expanded = !!activeId && expandedSalon === activeId;
  const upcoming = schedule.filter(b => b.status === 'IN_PROGRESS' ||
    (['CONFIRMED', 'PENDING_BARBER_APPROVAL', 'PENDING_BARBER', 'PENDING_CUSTOMER', 'PENDING_CUSTOMER_RESCHEDULE'].includes(b.status)
      && (!hub.time || b.startTime >= hub.time)));
  const visible = expanded ? schedule : upcoming.slice(0, 3);
  const stats = [['Bookings', hub.bookings], ['Available', hub.available], ['Cancelled', hub.cancelled]];
  const photo = hub.cover && failedCover !== hub.cover ? { uri: sizedPhoto(hub.cover, 1000, 540) } : require('../../assets/owner/cover.jpg');
  const go = route => navigation.navigate(route);
  const retry = (message, onPress) => (
    <View style={[s.paper, s.row]}>
      <Text style={[s.body, s.flex]}>{message}</Text>
      <Pressable style={touch(s.link)} accessibilityRole="button" onPress={onPress}><Text style={s.bold}>Retry</Text></Pressable>
    </View>
  );
  return (
    <SafeAreaView style={s.root} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="light-content" />
      <ScrollView showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={hub.refreshing} onRefresh={hub.refresh} tintColor={gold} />}>
        <View style={s.hero}>
          <Image source={photo} style={StyleSheet.absoluteFill} onError={() => setFailedCover(hub.cover)} />
          <View style={s.shade} />
          <View style={s.row}>
            <Text style={[s.brand, s.flex]}>Trimly</Text>
            <Pressable style={touch(s.icon)} accessibilityLabel="Notifications" accessibilityRole="button"
              onPress={() => go('Notifications')}><Icon name="notifications-outline" color={c.onGlass} size={26} /></Pressable>
            <Pressable style={touch(s.avatar)} accessibilityLabel="Open profile" accessibilityRole="button"
              onPress={() => go('Profile')}>
              {user?.profilePhoto && failedAvatar !== user.profilePhoto
                ? <Image source={{ uri: user.profilePhoto }} style={StyleSheet.absoluteFill} onError={() => setFailedAvatar(user.profilePhoto)} />
                : <Text style={s.bold} allowFontScaling={false}>{initialsOf(owner)}</Text>}
            </Pressable>
          </View>
          <Text style={s.hello}>Hello, {owner.split(/\s+/)[0]}</Text>
          <Pressable style={touch(s.salon)} disabled={!several && !salonsError}
            accessibilityRole={several || salonsError ? 'button' : 'text'}
            accessibilityLabel={several ? 'Change salon. Now: ' + name : name}
            onPress={salonsError ? hub.reloadSalons : () => setSwitching(true)}>
            <Icon name="storefront-outline" color={gold} size={22} />
            <Text style={[s.bold, s.white, s.shrink]}>{name}</Text>
            {(several || !!salonsError) && <Icon name={salonsError ? 'refresh' : 'chevron-down'} size={19} color={c.onGlass} />}
          </Pressable>
        </View>
        <View style={[profile.sheet, s.sheet]}>
          {!!activeId && <>
            <View style={[s.glass, s.summary]}>
              <View style={s.row}>
                <Icon name="wallet-outline" color={gold} size={40} />
                <View style={s.flex}>
                  <Text style={[s.bold, s.white]}>Today’s earnings</Text>
                  <Text style={s.amount} adjustsFontSizeToFit numberOfLines={1}>
                    {hub.earnings != null ? 'Rs. ' + hub.earnings.toLocaleString('en-PK') : '—'}
                  </Text>
                </View>
              </View>
              <View style={[s.stats, narrow && s.stack]}>
                {stats.map(([label, value]) => (
                  <View key={label} style={narrow ? s.spread : [s.flex, ui.center]}>
                    <Text style={s.value}>{value ?? '—'}</Text>
                    <Text style={s.caption}>{label}</Text>
                  </View>
                ))}
              </View>
            </View>
            {hub.earningsError && retry('Earnings unavailable.', hub.retrySchedule)}
            <View style={s.group}>
              <View style={s.spread}>
                <Text accessibilityRole="header" style={s.heading}>{expanded ? 'Today’s bookings' : 'Upcoming bookings'}</Text>
                {schedule.length > 0 && <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
                  style={touch(s.link)} onPress={() => setExpandedSalon(expanded ? null : activeId)}>
                  <Text style={s.bold}>{expanded ? 'Show less' : 'View all'}</Text>
                  <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={16} color={c.text} />
                </Pressable>}
              </View>
              {hub.scheduleLoading ? <ActivityIndicator color={bronze} /> :
                hub.scheduleError ? retry(hub.scheduleError, hub.retrySchedule) :
                !visible.length ? <Text style={[s.paper, s.body]}>No more bookings today.</Text> :
                visible.map((b, i) => {
                  const manageable = ['CONFIRMED', 'PENDING_BARBER_APPROVAL'].includes(b.status) &&
                    b.barberProfileId && hub.time && b.startTime > hub.time;
                  const next = !expanded && i === 0;
                  const services = b.services?.map(item => item.name || item.title).filter(Boolean).join(', ');
                  const detail = [services || b.serviceName, b.barberName || b.barber?.name].filter(Boolean).join(' with ');
                  const status = expanded || b.status !== 'CONFIRMED' ? statuses[b.status] : '';
                  const meta = [detail, b.chair?.name || b.chairName, status].filter(Boolean).join(' · ');
                  return (
                    <Pressable key={b._id} disabled={!manageable} accessibilityRole={manageable ? 'button' : undefined}
                      accessibilityHint={manageable ? 'Open appointment details and cancellation options' : undefined}
                      onPress={() => navigation.navigate('OwnerAppointmentDetails', {
                        scope: { ownerId: hub.ownerId, branchId: activeId },
                        visit: { bookingId: b._id, barberProfileId: b.barberProfileId, bookingDate: b.bookingDate,
                          startTime: b.startTime, totalAmount: b.totalAmount },
                      })}
                      style={touch([s.paper, next && s.glass, s.row, narrow && s.stack])}>
                      <View style={[s.row, !narrow && { width: '38%' }]}>
                        <Icon name="time-outline" size={22} color={next ? gold : bronze} />
                        <Text style={[s.bold, s.shrink, next && s.white]}>{clock12(b.startTime)}</Text>
                      </View>
                      <View style={!narrow && s.flex}>
                        <Text style={[s.bold, next && s.white]}>{b.customerName || b.customer?.name || 'Customer'}</Text>
                        {!!meta && <Text style={[s.body, next && s.white]}>{meta}</Text>}
                      </View>
                      {!!manageable && <Icon name="chevron-forward" size={19} color={next ? gold : bronze} />}
                    </Pressable>
                  );
                })}
            </View>
          </>}
          <View style={s.group}>
            <Text accessibilityRole="header" style={s.heading}>Quick actions</Text>
            <View style={[s.row, { alignItems: 'stretch' }, narrow && s.stack]}>
              {actions.map(([title, route, image]) => (
                <Pressable key={route} style={touch([s.glass, s.action, !narrow && s.flex])} accessibilityRole="button"
                  accessibilityHint={route === 'OwnerDiscountSuggestions' ? 'See quiet days and suggested discounts' : 'Open salon statistics'}
                  onPress={() => go(route)}>
                  <Image source={image} resizeMode="contain" style={s.art} />
                  <Text style={[s.bold, s.white, s.shrink]}>{title}</Text>
                </Pressable>
              ))}
            </View>
            {tools.map(([icon, title, hint, route]) => (
              <Pressable key={route} accessibilityRole="button" style={touch([s.paper, s.row])} onPress={() => go(route)}>
                <Icon name={icon} size={25} color={bronze} />
                <View style={s.flex}><Text style={s.bold}>{title}</Text><Text style={s.body}>{hint}</Text></View>
                <Icon name="chevron-forward" size={18} color={c.text} />
              </Pressable>
            ))}
          </View>
          <View style={s.group}>
            <View style={s.spread}>
              <Text style={s.heading} accessibilityRole="header">Recent reviews</Text>
              <Pressable accessibilityRole="button" style={touch(s.link)} onPress={() => go('OwnerReviews')}>
                <Text style={s.bold}>{hub.reviewsConfigured ? 'View all' : 'Select salon'}</Text>
                <Icon name="chevron-forward" size={16} color={c.text} />
              </Pressable>
            </View>
            {!!hub.reviewSalon && <Text style={s.body}>{hub.reviewSalon}</Text>}
            {hub.reviewsLoading ? <ActivityIndicator color={bronze} /> :
              hub.reviewsError ? retry(hub.reviewsError, hub.retryReviews) :
              !reviews.length ? <Text style={[s.paper, s.body]}>{activeId ? 'No reviews yet.' : 'Choose a salon to see reviews.'}</Text> :
              reviews.map(review => (
                <View key={review._id || review.id} style={[s.paper, s.group]}>
                  <View style={s.row}>
                    <View style={s.flex}>
                      <Text style={s.bold}>{review.customer?.name || review.customerName || 'Customer'}</Text>
                      {!!review.createdAt && <Text style={s.body}>{new Date(review.createdAt).toLocaleDateString()}</Text>}
                    </View>
                    <Icon name="star" color={bronze} size={18} /><Text style={s.bold}>{review.rating ?? '—'}</Text>
                  </View>
                  <Text style={s.body}>{review.comment || review.review || 'No written feedback.'}</Text>
                  {!!(review.barber?.name || review.barberName) && <Text style={s.body}>For {review.barber?.name || review.barberName}</Text>}
                </View>
              ))}
          </View>
        </View>
      </ScrollView>
      <SalonSwitcher visible={switching} salons={salons} activeId={activeId} onSelect={hub.selectSalon} onClose={() => setSwitching(false)} />
    </SafeAreaView>
  );
}

const row = { flexDirection: 'row', gap: 10, alignItems: 'center' };
const hubStyles = (profile, c) => StyleSheet.create({
  root: { flex: 1, backgroundColor: ui.c.chrome },
  flex: { flex: 1 }, shrink: { flexShrink: 1 }, row,
  stack: { flexDirection: 'column', alignItems: 'stretch' },
  spread: { ...row, justifyContent: 'space-between' },
  group: { gap: 11 },
  hero: { padding: 18, paddingBottom: 56, gap: 15, minHeight: 218 },
  shade: { ...StyleSheet.absoluteFill, backgroundImage: c.shade },
  brand: { color: c.onGlass, fontSize: 26, fontWeight: '900' },
  hello: { color: c.onGlass, fontWeight: '800', fontSize: 29, textShadowColor: c.black, textShadowRadius: 5 },
  icon: { ...ui.center, width: 44, height: 44, backgroundColor: c.overlay, borderRadius: 22 },
  avatar: { ...ui.center, width: 44, height: 44, borderRadius: 22, overflow: 'hidden', backgroundColor: c.paper },
  salon: { ...row, maxWidth: '90%', alignSelf: 'flex-start', backgroundColor: c.tint, borderRadius: 15,
    borderWidth: 1, borderColor: c.line, paddingHorizontal: 12, paddingVertical: 10, minHeight: 46 },
  sheet: { gap: 22, paddingBottom: 36 },
  glass: { ...ui.glass, borderWidth: 1, borderColor: c.gold, borderRadius: 18 },
  summary: { padding: 18, gap: 15 },
  amount: { fontSize: 35, fontWeight: '900', color: c.onGlass },
  stats: { ...row, gap: 5, borderTopColor: c.glassRule, borderTopWidth: 1, paddingTop: 13 },
  value: { fontWeight: '800', fontSize: 25, color: c.onGlass },
  caption: { color: c.onGlass, fontSize: 14, fontWeight: '600' },
  heading: { ...profile.heading, fontSize: 23 },
  link: { ...row, gap: 2, minHeight: 44 },
  bold: { ...profile.text, fontSize: 16 },
  white: { color: c.onGlass },
  body: { color: c.muted, fontSize: 15, lineHeight: 21 },
  paper: { ...profile.paper, padding: 14 },
  action: { ...row, minHeight: 74, padding: 10, gap: 6 },
  art: { filter: c.artFilter, width: 46, height: 46 },
});
