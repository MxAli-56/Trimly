import { useTheme } from '../../../theme/useTheme';
import { ui } from '../../../theme/luxury';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, View, Text, FlatList, TouchableOpacity, ActivityIndicator, RefreshControl, StyleSheet, StatusBar } from 'react-native';
import { showDialog } from '../../../utils/dialog';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import useNotificationStore from '../../../store/useNotificationStore';
import { accountId, closesForms, isFeedbackAlert, isLoyaltyNotice, isReviewRequest, routeOrInbox, validId } from '../../../utils/noticeRoute';
import { askToLeave } from '../../../utils/unsavedEdits';
import navigationRef from '../../../navigation/navigationRef';
import { serverNow } from '../../../utils/serverClock';
import { readAppointment, readAppointmentCode } from '../../../services/bookingReads';
import useAuthStore from '../../../store/useAuthStore';
import Colors from '../../../constants/Colors';

import { actionError, customerAction, paymentOpen, proposalOf } from '../../../services/appointmentActions';
import CancelBooking from '../../Customer/Bookings/CancelBooking';
import { statusOf } from '../../../utils/responseUtils';
import staff from '../../../services/ownerStaffService';
import useOwnerSalonStore, { activeSalonId } from '../../../store/useOwnerSalonStore';
import { toast } from '../../../utils/toast';
import { clock12 } from '../../../utils/bookingUtils';

// Push destinations already started. A remounted inbox must not replay one.
const startedTargets = new WeakSet();

function AppointmentActions({ booking, account, navigation, refresh }) {
  const [now, setNow] = useState(serverNow());
  const [busy, setBusy] = useState(false);
  const live = useRef(true);
  const lock = useRef(false);
  const proposal = proposalOf(booking, now);
  const canPay = paymentOpen(booking, now);
  useEffect(() => {
    live.current = true;
    const timer = setInterval(() => setNow(serverNow()), 1000);
    return () => { live.current = false; clearInterval(timer); };
  }, []);
  const current = () => live.current && navigation.isFocused() &&
    accountId(useAuthStore.getState().user) === account;
  const respond = action => {
    const accept = action === 'ACCEPT';
    showDialog(accept ? 'Accept this new time?' : 'Reject and cancel this booking?',
      accept ? proposal.date + ' at ' + clock12(proposal.start) + ' PKT. Your deposit carries over.'
        : 'Rejecting cancels the appointment and requests a full deposit refund. No response keeps the original time.', [
        { text: 'Back', style: 'cancel' },
        { text: accept ? 'Accept' : 'Reject and cancel', onPress: async () => {
          if (lock.current || !current()) return;
          lock.current = true;
          setBusy(true);
          try {
            const result = await customerAction(booking, account, action, current);
            if (current()) toast.success(accept ? 'New time accepted.' : 'Booking cancelled.');
          } catch (error) {
            if (current()) toast.error(actionError(error), 5000);
          } finally {
            if (current()) refresh();
          }
        } },
      ]);
  };

  if (canPay) return (
    <TouchableOpacity style={styles.action} onPress={() => {
      if (!current()) return;
      if (!paymentOpen(booking)) return refresh();
      navigation.navigate('Payment', { booking, account });
    }}>
      <Text style={styles.actionText}>Pay PKR {booking.depositAmount} deposit ({Math.ceil((Date.parse(booking.holdExpiresAt) - now) / 1000)}s left)</Text>
    </TouchableOpacity>
  );
  // A paid, waiting appointment can be cancelled here. The server preview says whether
  // the deposit is kept or refunded, including after the salon changed the barber.
  if (!proposal && statusOf(booking) === 'CONFIRMED') return (
    <View>
      {!!booking.substitutedAt && (
        <Text style={styles.message}>Your salon changed your barber. Review the cancellation terms to check whether your deposit qualifies for a refund.</Text>
      )}
      <CancelBooking bookingId={booking._id || booking.bookingId} account={account} onChanged={refresh} />
    </View>
  );
  if (!proposal) return <TouchableOpacity onPress={refresh} style={{ paddingVertical: 10 }}>
    <Text style={styles.link}>Refresh appointment</Text>
  </TouchableOpacity>;
  const left = Math.max(0, Math.ceil((proposal.expires - now) / 1000));
  return (
    <View style={styles.proposal}>
      <View style={styles.newTime}>
        <Text style={styles.newTimeLabel}>New time proposed</Text>
        <Text style={styles.newTimeValue}>{clock12(proposal.start)} - {clock12(proposal.end)}</Text>
        <Text style={styles.newTimeDate}>{dayText(proposal.date)}</Text>
      </View>
      <View style={styles.infoRow}>
        <Ionicons name="chatbox-ellipses-outline" size={16} color={Colors.textSecondary} />
        <Text style={[styles.info, styles.flex]}>Reason: {proposal.reason}</Text>
      </View>
      <View style={styles.infoRow}>
        <Ionicons name="timer-outline" size={16} color={Colors.secondary} />
        <Text style={[styles.info, styles.flex]}>
          Answer within {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}. No answer keeps your original time.
        </Text>
      </View>
      <TouchableOpacity accessibilityRole="button" disabled={busy} style={styles.action} onPress={() => respond('ACCEPT')}>
        <Text style={styles.actionText}>{busy ? 'Checking...' : 'Accept new time'}</Text>
      </TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" disabled={busy} style={styles.reject} onPress={() => respond('REJECT')}>
        <Text style={styles.rejectText}>Reject and cancel booking</Text>
      </TouchableOpacity>
    </View>
  );
}

const dayText = (date) => {
  const value = new Date(String(date).slice(0, 10) + 'T00:00:00Z');
  return Number.isNaN(value.getTime()) ? '' : value.toLocaleDateString('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC',
  });
};

const words = (status) => {
  const text = String(status).replace(/_/g, ' ').toLowerCase();
  return text[0].toUpperCase() + text.slice(1);
};

const STATUS_LABELS = { PENDING_CUSTOMER_RESCHEDULE: 'Needs your answer', PENDING_CUSTOMER: 'Pay deposit' };

// The appointment a notice is about, one fact per line.
function AppointmentSummary({ detail }) {
  return (
    <View style={styles.summaryBox}>
      <View style={styles.pill}><Text style={styles.pillText}>{STATUS_LABELS[detail.status] || words(detail.status)}</Text></View>
      {!!detail.salon && <Text style={styles.salon}>{detail.salon}</Text>}
      {!!detail.barber && <Text style={styles.info}>with {detail.barber}</Text>}
      <View style={styles.infoRow}>
        <Ionicons name="calendar-outline" size={16} color={Colors.textSecondary} />
        <Text style={styles.info}>{[dayText(detail.date), detail.time].filter(Boolean).join(', ')}</Text>
      </View>
      {!!detail.code && <Text selectable style={styles.code}>Appointment code {detail.code}</Text>}
    </View>
  );
}

const INITIAL_VISIBLE_COUNT = 5;

// Time for today's items, date for older ones
const formatWhen = (value) => {
  const date = new Date(value);
  if (date.toDateString() === new Date().toDateString()) {
    return date.toLocaleTimeString('en-US', { timeZone: 'Asia/Karachi', hour: 'numeric', minute: '2-digit' });
  }
  return date.toLocaleDateString('en-US', { day: 'numeric', month: 'short' });
};

const iconOf = (item) => {
  if (item.type === 'REFUND_INITIATED') return 'cash-outline';
  if (item.type === 'SUBSTITUTE_NEEDED') return 'people-outline';
  if (String(item.type).startsWith('SCHEDULE_')) return 'calendar-outline';
  if (item.type === 'BOOKING_CONFIRMED') return 'checkmark-circle-outline';
  if (isLoyaltyNotice(item)) return 'gift-outline';
  if (isReviewRequest(item)) return 'star-outline';
  if (isFeedbackAlert(item)) return 'chatbubble-ellipses-outline';
  if (CANCELLED_TYPES.includes(item.type)) return 'close-circle-outline';
  if (String(item.type).startsWith('RESCHEDULE')) return 'calendar-outline';
  if (REQUEST_TYPES.includes(item.type)) return 'time-outline';
  return 'notifications-outline';
};

const CANCELLED_TYPES = ['BOOKING_CANCELLED', 'BOOKING_CANCELLED_BY_SALON', 'BOOKING_REJECTED', 'BOOKING_TIMEOUT',
  'OFF_PEAK_REJECTED', 'OFF_PEAK_CANCELLED', 'BOOKING_EXPIRED', 'BOOKING_NO_SHOW'];
const REQUEST_TYPES = ['BOOKING_REQUEST', 'OFF_PEAK_REQUEST', 'NEW_BOOKING_REQUEST', 'BOOKING_PENDING'];

// The colour says what kind of news it is before the title is read.
const toneOf = (type) => {
  if (type === 'BOOKING_CONFIRMED' || type === 'BOOKING_COMPLETED') return 'good';
  return CANCELLED_TYPES.includes(type) ? 'bad' : 'plain';
};

// The day a notice arrived, for the heading above the first one of that day group.
const dayGroup = (item) => {
  const date = new Date(item?.sentAt || item?.createdAt);
  const today = new Date();
  if (date.toDateString() === today.toDateString()) return 'Today';
  today.setDate(today.getDate() - 1);
  return date.toDateString() === today.toDateString() ? 'Yesterday' : 'Earlier';
};

const NotificationsScreen = ({ navigation, route }) => {
  const { owner: c } = useTheme();
  const [showAll, setShowAll] = useState(false);
  const {
    notifications, unreadCount, notificationsLoading, notificationsRefreshing, loadingMore,
    notificationError, fetchNotifications, fetchUnreadCount, refreshNotifications,
    loadMoreNotifications, markAsRead, markAllAsRead,
  } = useNotificationStore();

  useEffect(() => {
    fetchNotifications(1, false);
    fetchUnreadCount();
  }, []);

  const account = useAuthStore(state => accountId(state.user));
  const [target, setTarget] = useState(null);
  const [detail, setDetail] = useState(null);
  const [booking, setBooking] = useState(null);
  const fromPush = route?.params?.appointment;
  const ownerTarget = route?.params?.ownerBooking;
  const [ownerNote, setOwnerNote] = useState(null);
  const [handledNotice, setHandledNotice] = useState(null);
  const ownerRun = useRef(null);

  const stopOwnerSearch = useCallback(() => {
    ownerRun.current = null;
    setOwnerNote(null);
  }, []);

  // A substitute notice names the booking only. Find its salon, select it, then open the list.
  // The newest notice wins; leaving the screen, Close or another account abandons the search.
  const openOwnerBooking = async target => {
    const signedIn = () => {
      const state = useAuthStore.getState();
      return Boolean(state.isAuthenticated && state.token && accountId(state.user) === target.account &&
        state.user.roles?.includes('SALON_OWNER'));
    };
    if (!target || !validId(target.bookingId) || !signedIn()) return;
    const key = JSON.stringify([target.bookingId, target.notificationId, target.sentAt]);
    if (ownerRun.current?.key === key) return;
    const run = { key };
    ownerRun.current = run;
    const live = () => ownerRun.current === run && signedIn();
    setTarget(null);
    setOwnerNote({ text: 'Finding the booking...' });
    try {
      const branchId = await staff.locateSubstitute(target.bookingId, live, target.branchId);
      if (!live() || !navigation.isFocused()) return;
      if (branchId) {
        useOwnerSalonStore.getState().select(branchId);
        if (activeSalonId(useOwnerSalonStore.getState()) !== branchId) throw new Error('Salon unavailable');
        setOwnerNote(null);
        navigation.navigate('OwnerBarberBookings', { scope: { ownerId: target.account, branchId }, focus: target.bookingId });
        if (navigation.isFocused()) throw new Error('Booking screen unavailable');
      } else {
        setOwnerNote({ text: 'This booking is no longer listed as needing a substitute.' });
      }
      setHandledNotice(target);
    } catch {
      if (live()) {
        setOwnerNote({ text: 'We could not confirm whether this booking still needs a substitute. Check your connection and try again.', retry: target });
      }
    } finally {
      if (ownerRun.current === run) {
        ownerRun.current = null;
        if (!signedIn()) setOwnerNote(null);
      }
    }
  };

  useEffect(() => navigation.addListener('blur', stopOwnerSearch), [navigation, stopOwnerSearch]);
  useEffect(() => stopOwnerSearch, [account, stopOwnerSearch]);

  useEffect(() => {
    if (!ownerTarget || startedTargets.has(ownerTarget)) return;
    startedTargets.add(ownerTarget);
    navigation.setParams({ ownerBooking: undefined });
    openOwnerBooking(ownerTarget);
  }, [ownerTarget]);

  // Only the exact notice that was opened is marked. A push can be handled before its row loads.
  useEffect(() => {
    if (!handledNotice || handledNotice.account !== account || !validId(handledNotice.notificationId)) return;
    const row = notifications.find(item => item._id === handledNotice.notificationId);
    if (!row || row.userId !== account || row.type !== handledNotice.type ||
        (row.bookingId?._id || row.bookingId) !== handledNotice.bookingId ||
        (handledNotice.sentAt && Date.parse(row.sentAt) !== Date.parse(handledNotice.sentAt))) return;
    setHandledNotice(null);
    if (!row.isRead) markAsRead(row._id);
  }, [handledNotice, account, notifications, markAsRead]);

  useEffect(() => {
    if (!fromPush) return;
    navigation.setParams({ appointment: undefined });
    if (fromPush.account === account && validId(fromPush.bookingId)) {
      setDetail(null);
      setTarget(fromPush);
    }
  }, [account, fromPush, navigation]);

  useEffect(() => {
    setDetail(null);
    setBooking(null);
    if (!target || target.account !== account) return;
    let active = true;
    const current = () => {
      const state = useAuthStore.getState();
      return active && state.isAuthenticated && accountId(state.user) === account &&
        state.user?.roles?.includes('CUSTOMER');
    };
    const open = async () => {
      if (!current()) return;
      const row = await readAppointment(useAuthStore.getState().token, target.bookingId);
      if (!current()) return;
      if ((row._id || row.bookingId) !== target.bookingId) throw new Error('Unexpected appointment');
      const status = row.statusId?.name || row.status?.name || row.status;
      if (typeof status !== 'string') throw new Error('Missing status');
      let code;
      if (status === 'CONFIRMED') {
        code = row.appointmentCode;
        if (!code) {
          try {
            const reply = await readAppointmentCode(useAuthStore.getState().token, target.bookingId);
            if (reply.bookingId === target.bookingId && reply.status === 'CONFIRMED') {
              code = reply.appointmentCode;
            }
          } catch (error) {
            if ([401, 403].includes(error.response?.status)) throw error;
          }
        }
      }
      if (!current()) return;
      setBooking({ row, target });
      setDetail({
        salon: row.branchName, barber: row.barberName || row.barberId?.name,
        date: String(row.bookingDate || '').slice(0, 10), time: clock12(row.startTime), status,
        code: ['string', 'number'].includes(typeof code) ? code : '',
      });
    };
    open().catch(() => {
      if (current()) setDetail('Appointment unavailable. Check My Bookings for the latest status.');
    });
    const unsubscribe = navigation.addListener('blur', () => {
      active = false;
      setTarget(null);
      setDetail(null);
    });
    return () => { active = false; unsubscribe(); };
  }, [target, account, navigation]);

  // On cold start either the appointment or the inbox may finish first.
  useEffect(() => {
    if (!target || target.account !== account || booking?.target !== target ||
        !validId(target.notificationId) || !navigation.isFocused()) return;
    const row = notifications.find(item => item._id === target.notificationId);
    if (row && !row.isRead && row.userId === account && (row.bookingId?._id || row.bookingId) === target.bookingId &&
        (row.sentAt === target.sentAt || Date.parse(row.sentAt) === Date.parse(target.sentAt))) {
      markAsRead(target.notificationId);
    }
  }, [target, booking, account, notifications, markAsRead, navigation]);

  const openItem = item => {
    const { user } = useAuthStore.getState();
    const destination = routeOrInbox(item, user?.roles, accountId(user));
    if (!destination) return;
    const [root, params] = destination;
    if (params.params?.ownerBooking) {
      openOwnerBooking(params.params.ownerBooking);
      return;
    }
    stopOwnerSearch();
    const opening = closesForms(destination);
    if (opening) {
      // The screen that opens marks the notice itself. This inbox may be on another role's side.
      askToLeave(() => {
        // The session may have changed while a question was open.
        const now = useAuthStore.getState().user;
        const route = routeOrInbox(item, now?.roles, accountId(now));
        if (closesForms(route) === opening) navigationRef.navigate(...route);
      }, opening);
      return;
    }
    if (params.params?.appointment) {
      setDetail(null);
      setTarget(params.params.appointment);
      return;
    }
    if (root === 'Barber' && params.screen === 'BookingRequestDetails') {
      // An owner-barber may be reading this on the owner side, where the barber screens are not.
      if (user?.roles?.includes('SALON_OWNER')) navigationRef.navigate(root, params);
      else navigation.navigate('BookingRequestDetails', params.params);
      return;
    }
    // A loyalty notice, review request or feedback alert that could not be verified stays unread.
    if (!item.isRead && !isLoyaltyNotice(item) && !isReviewRequest(item) && !isFeedbackAlert(item)) markAsRead(item._id);
  };

  const visible = showAll ? notifications : notifications.slice(0, INITIAL_VISIBLE_COUNT);
  const renderRow = (item, index) => {
    const first = !index || dayGroup(visible[index - 1]) !== dayGroup(item);
    const last = index == null || !visible[index + 1] || dayGroup(visible[index + 1]) !== dayGroup(item);
    const tone = toneOf(item.type);
    const unread = !item.isRead;
    const primary = unread ? c.onGlass : c.text;
    const secondary = unread ? c.glassMuted : c.muted;
    return (
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={[unread && 'Unread', item.title, item.message, formatWhen(item.sentAt || item.createdAt)].filter(Boolean).join(', ')}
        style={[styles.row, { backgroundColor: c.paper, borderColor: c.soft, borderTopWidth: first ? 1 : 0,
          borderTopLeftRadius: first ? 16 : 0, borderTopRightRadius: first ? 16 : 0,
          borderBottomLeftRadius: last ? 16 : 0, borderBottomRightRadius: last ? 16 : 0 },
          unread && { backgroundColor: c.ink, backgroundImage: c.action, borderLeftWidth: 4, borderLeftColor: c.gold, borderColor: c.glassRule, paddingLeft: 11 }]}
        activeOpacity={0.8}
        onPress={() => openItem(item)}
      >
        <View style={[styles.icon, { backgroundColor: unread ? c.ink : c.paper, boxShadow: c.shadow }, tone === 'good' && styles.iconGood, tone === 'bad' && styles.iconBad]}>
          <Ionicons
            name={iconOf(item)}
            size={20}
            color={tone === 'good' ? ui.c.onSuccess : tone === 'bad' ? ui.c.onError : unread ? c.gold : c.bronze}
          />
        </View>

        <View style={styles.flex}>
          <View style={styles.titleRow}>
            <Text style={[styles.title, { color: primary }, unread && styles.unreadTitle]}>{item.title}</Text>
            <Text style={[styles.when, { color: secondary }]}>{formatWhen(item.sentAt || item.createdAt)}</Text>
          </View>
          <View style={styles.titleRow}>
            <Text style={[styles.message, styles.flex, { color: secondary }]}>{item.message}</Text>
            {unread && <View style={[styles.dot, { backgroundColor: c.gold }]} />}
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const renderNotification = ({ item, index }) => {
    const group = index === undefined ? null : dayGroup(item);
    if (!group || (index > 0 && dayGroup(notifications[index - 1]) === group)) return renderRow(item, index);
    return (
      <View>
        <Text style={[styles.group, { color: c.text }]} accessibilityRole="header">{group}</Text>
        {renderRow(item, index)}
      </View>
    );
  };

  const renderFooter = () => (
    <View>
      {loadingMore && <ActivityIndicator color={c.bronze} style={styles.footerLoader} />}
      {notifications.length > INITIAL_VISIBLE_COUNT && (
        <TouchableOpacity style={styles.more} onPress={() => setShowAll((prev) => !prev)}>
          <Text style={[styles.link, { color: c.bronze }]}>{showAll ? 'See less' : 'See more'}</Text>
          <Ionicons name={showAll ? 'chevron-up' : 'chevron-down'} size={16} color={c.bronze} />
        </TouchableOpacity>
      )}
    </View>
  );

  const renderBody = () => {
    if (notificationsLoading && notifications.length === 0) {
      return <ActivityIndicator size="large" color={c.bronze} style={styles.flex} />;
    }

    if (notificationError && notifications.length === 0) {
      return (
        <View style={styles.center}>
          <Text style={[styles.error, { color: c.danger }]}>{notificationError}</Text>
          <TouchableOpacity onPress={() => fetchNotifications(1, false)}>
            <Text style={[styles.link, { color: c.bronze }]}>Try again</Text>
          </TouchableOpacity>
        </View>
      );
    }

    return (
      <FlatList
        data={visible}
        keyExtractor={(item) => item._id}
        renderItem={renderNotification}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={notificationsRefreshing}
            onRefresh={refreshNotifications}
            tintColor={c.bronze}
            colors={[c.bronze]}
          />
        }
        onEndReached={showAll ? loadMoreNotifications : undefined}
        onEndReachedThreshold={0.4}
        ListEmptyComponent={
          <View style={styles.center}>
            <Ionicons name="notifications-off-outline" size={40} color={Colors.textMuted} />
            <Text style={[styles.emptyTitle, { color: c.text }]}>No notifications yet</Text>
          </View>
        }
        ListFooterComponent={renderFooter}
      />
    );
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: c.ink }]} edges={['top']}>
      <StatusBar barStyle="light-content" backgroundColor={c.ink} />

      <View style={[styles.header, { backgroundImage: c.action }]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" style={styles.back} onPress={() => navigation.goBack()} hitSlop={10}>
          <Ionicons name="chevron-back" size={26} color={c.onGlass} />
        </TouchableOpacity>
        <Text accessibilityRole="header" style={[styles.headerTitle, { color: c.onGlass }]}>Notifications</Text>
      </View>
      <View style={[styles.body, { backgroundColor: c.canvas, backgroundImage: c.wash }]}>
        <View style={styles.summary}>
          <Text accessibilityLiveRegion="polite" style={[styles.headerNote, { color: c.text }]}>{unreadCount || 0} unread</Text>
          {unreadCount > 0 && <TouchableOpacity accessibilityRole="button" onPress={() => markAllAsRead()}
            style={[ui.center, { minHeight: 44, borderRadius: 23, paddingHorizontal: 19, backgroundColor: c.ink, backgroundImage: c.action }]}>
            <Text style={[styles.readAll, { color: c.onGlass }]}>Read all</Text>
          </TouchableOpacity>}
        </View>
        {!!ownerNote && (
          <View style={[styles.card, { backgroundImage: c.action, backgroundColor: c.ink, alignItems: 'center', gap: 10 }]}>
            <View style={styles.flex}>
              <Text style={[styles.message, { color: c.onGlass }]}>{ownerNote.text}</Text>
              {!!ownerNote.retry && (
                <TouchableOpacity onPress={() => openOwnerBooking(ownerNote.retry)} style={{ paddingVertical: 10 }}>
                  <Text style={[styles.link, { color: c.gold }]}>Try again</Text>
                </TouchableOpacity>
              )}
            </View>
            <TouchableOpacity onPress={stopOwnerSearch} hitSlop={10}>
              <Text style={[styles.link, { color: c.onGlass }]}>Close</Text>
            </TouchableOpacity>
          </View>
        )}
        {target && target.account === account && (
          <View style={styles.panel}>
            <View style={styles.panelHead}>
              <Text style={styles.panelTitle} accessibilityRole="header">Appointment</Text>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" onPress={() => setTarget(null)} hitSlop={12}>
                <Ionicons name="close" size={22} color={Colors.textSecondary} />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: 400 }} nestedScrollEnabled>
              {detail?.status ? <AppointmentSummary detail={detail} />
                : <Text style={styles.message}>{detail || 'Checking appointment...'}</Text>}
              {booking?.target === target && (
                <AppointmentActions booking={booking.row} account={account} navigation={navigation}
                  refresh={() => setTarget({ ...target })} />
              )}
            </ScrollView>
          </View>
        )}
        {renderBody()}
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.primary },
  body: { flex: 1, ...ui.canvas },
  flex: { flex: 1 },

  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 8, ...ui.hero },
  back: { marginRight: 8, ...ui.iconButton },
  headerTitle: { fontSize: 22, fontWeight: '800', flexShrink: 1 },
  summary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 12 },
  headerNote: { fontSize: 18, fontWeight: '800' },
  readAll: { fontSize: 15, fontWeight: '700' },

  list: { flexGrow: 1, paddingBottom: 24 },
  group: { fontSize: 20, fontWeight: '800', paddingHorizontal: 16, paddingTop: 16,
    paddingBottom: 12 },
  row: { flexDirection: 'row', gap: 12, marginHorizontal: 14, padding: 14,
    borderWidth: 1 },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center',
    justifyContent: 'center' },
  iconGood: { backgroundColor: ui.c.success },
  iconBad: { backgroundColor: ui.c.error },
  dot: { width: 8, height: 8, borderRadius: 4, alignSelf: 'center' },

  action: { padding: 12, marginTop: 8, ...ui.action },
  actionText: ui.actionText,
  // The appointment and salon-search panels that open above the list.
  card: { flexDirection: 'row', borderWidth: 1, borderColor: Colors.border, padding: 14, marginHorizontal: 12,
    marginTop: 12, ...ui.card },
  panel: { ...ui.card, marginHorizontal: 12, marginTop: 12, padding: 16, borderWidth: 1.5, borderColor: Colors.secondary },
  panelHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  panelTitle: { ...ui.heading, fontSize: 17 },
  summaryBox: { gap: 5 },
  pill: { alignSelf: 'flex-start', borderWidth: 1, borderColor: Colors.secondary, borderRadius: 999,
    paddingHorizontal: 10, paddingVertical: 3, marginBottom: 4 },
  pillText: { fontSize: 12, fontWeight: '700', color: ui.c.goldOnCard },
  salon: { fontSize: 16, fontWeight: '800', color: ui.c.onCard },
  info: { fontSize: 13, lineHeight: 19, color: ui.c.onCardMuted },
  infoRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  code: { fontSize: 14, fontWeight: '700', color: ui.c.onCard, marginTop: 2 },
  proposal: { gap: 10, marginTop: 12 },
  newTime: { borderWidth: 1, borderColor: Colors.secondary, borderRadius: 14, padding: 12, alignItems: 'center' },
  newTimeLabel: { fontSize: 12, color: ui.c.onCardMuted },
  newTimeValue: { fontSize: 20, fontWeight: '800', color: ui.c.goldOnCard, marginVertical: 2 },
  newTimeDate: { fontSize: 13, color: ui.c.onCard },
  reject: { minHeight: 46, borderRadius: 999, borderWidth: 1, borderColor: Colors.error,
    alignItems: 'center', justifyContent: 'center' },
  rejectText: { fontSize: 14, fontWeight: '700', color: Colors.error },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  title: { flex: 1, color: Colors.text, fontSize: 16, fontWeight: '600' },
  unreadTitle: { fontWeight: '800' },
  when: { fontSize: 12 },
  message: { fontSize: 14, lineHeight: 20, marginTop: 3, color: ui.c.onCardMuted },

  more: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 14 },
  link: { fontSize: 13, fontWeight: '700', color: ui.c.goldOnCard },
  footerLoader: { paddingVertical: 15 },

  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
  emptyTitle: { color: Colors.text, fontSize: 16, fontWeight: '700', marginTop: 12 },
  error: { fontSize: 13, textAlign: 'center', marginBottom: 12 },
});

export default NotificationsScreen;
