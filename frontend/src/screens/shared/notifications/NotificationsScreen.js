import React, { useEffect, useState } from 'react';
import { View, Text, FlatList, TouchableOpacity, ActivityIndicator, RefreshControl, StyleSheet, StatusBar } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { accountId, routeForNotice, routeOrInbox, validId } from '../../../utils/noticeRoute';
import { AppointmentNotice } from '../../../components/shared/AppointmentNotice';
import useAuthStore from '../../../store/useAuthStore';
import useNotificationStore from '../../../store/useNotificationStore';
import { openRebook } from '../../../utils/rebook';
import Colors from '../../../constants/Colors';

const INITIAL_VISIBLE_COUNT = 5;

// Time for today's items, date for older ones
const formatWhen = (value) => {
  const date = new Date(value);
  if (date.toDateString() === new Date().toDateString()) {
    return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }
  return date.toLocaleDateString('en-US', { day: 'numeric', month: 'short' });
};

// The store lowers the unread count after its request, so send one request per item at a time.
const marking = new Set();

const NotificationsScreen = ({ navigation }) => {
  const [appointment, setAppointment] = useState(null);
  const account = useAuthStore(s => accountId(s.user));
  const [showAll, setShowAll] = useState(false);
  const {
    notifications: rows, unreadCount, notificationsLoading, notificationsRefreshing, loadingMore,
    notificationError, fetchNotifications, fetchUnreadCount, refreshNotifications,
    loadMoreNotifications, markAsRead, markAllAsRead,
  } = useNotificationStore();

  const notifications = rows.filter(row => !row.userId || (row.userId._id || row.userId) === account);

  useEffect(() => {
    setAppointment(null);
    if (!account) return;
    fetchNotifications(1, false);
    fetchUnreadCount();
  }, [account]);

  const openItem = item => {
    const auth = useAuthStore.getState();
    if (!account || !auth.isAuthenticated || !auth.token || account !== accountId(auth.user)) return;
    if (!routeOrInbox(item, auth.user.roles, account)) return;
    const route = routeForNotice(item, auth.user.roles, account);
    const target = route?.[0] === 'Customer' && route[1].params?.params?.m5Notice;
    if (target) {
      // AppointmentNotice verifies the live booking before acknowledging an unread notification.
      setAppointment({ ...target, account });
      return;
    }
    if (route?.[1]?.screen === 'BookingRequestDetails') {
      navigation?.navigate?.('BookingRequestDetails', route[1].params);
    } else if (route?.[0] === 'Customer' &&
        ['QUEUE_SLOT_TAKEN', 'QUEUE_EXPIRED'].includes(item.type) && item.data?.rebook) {
      // Only a tap that resolved to the customer role may leave the inbox.
      openRebook?.(item.data.rebook, auth.token);
    }
    if (!item.isRead && validId(item._id)) {
      const key = account + ':' + item._id;
      if (marking.has(key)) return;
      marking.add(key);
      Promise.resolve(markAsRead(item._id)).finally(() => marking.delete(key));
    }
  };

  const renderNotification = ({ item }) => (
    <TouchableOpacity
      style={[styles.card, !item.isRead && styles.unreadCard]}
      activeOpacity={0.8}
      onPress={() => openItem(item)}
    >
      <View style={[styles.icon, !item.isRead && styles.unreadIcon]}>
        <Ionicons
          name={item.type === 'BOOKING_CONFIRMED' ? 'checkmark-circle-outline' : 'notifications-outline'}
          size={21}
          color={item.isRead ? Colors.textMuted : Colors.primary}
        />
      </View>

      <View style={styles.flex}>
        <View style={styles.titleRow}>
          <Text style={[styles.title, !item.isRead && styles.unreadTitle]}>{item.title}</Text>
          <Text style={styles.when}>{formatWhen(item.createdAt)}</Text>
        </View>
        <Text style={styles.message}>{item.message}</Text>
        {!item.isRead && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>New</Text>
          </View>
        )}
      </View>
    </TouchableOpacity>
  );

  const renderFooter = () => (
    <View>
      {loadingMore && <ActivityIndicator color={Colors.secondary} style={styles.footerLoader} />}
      {notifications.length > INITIAL_VISIBLE_COUNT && (
        <TouchableOpacity style={styles.more} onPress={() => setShowAll((prev) => !prev)}>
          <Text style={styles.link}>{showAll ? 'See less' : 'See more'}</Text>
          <Ionicons name={showAll ? 'chevron-up' : 'chevron-down'} size={16} color={Colors.textGold} />
        </TouchableOpacity>
      )}
    </View>
  );

  const renderBody = () => {
    if (notificationsLoading && notifications.length === 0) {
      return <ActivityIndicator size="large" color={Colors.secondary} style={styles.flex} />;
    }

    if (notificationError && notifications.length === 0) {
      return (
        <View style={styles.center}>
          <Text style={styles.error}>{notificationError}</Text>
          <TouchableOpacity onPress={() => fetchNotifications(1, false)}>
            <Text style={styles.link}>Try again</Text>
          </TouchableOpacity>
        </View>
      );
    }

    return (
      <FlatList
        data={showAll ? notifications : notifications.slice(0, INITIAL_VISIBLE_COUNT)}
        keyExtractor={(item) => item._id}
        renderItem={renderNotification}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={notificationsRefreshing}
            onRefresh={refreshNotifications}
            tintColor={Colors.secondary}
            colors={[Colors.secondary]}
          />
        }
        onEndReached={showAll ? loadMoreNotifications : undefined}
        onEndReachedThreshold={0.4}
        ListEmptyComponent={
          <View style={styles.center}>
            <Ionicons name="notifications-off-outline" size={40} color={Colors.textMuted} />
            <Text style={styles.emptyTitle}>No notifications yet</Text>
          </View>
        }
        ListFooterComponent={renderFooter}
      />
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <StatusBar barStyle="light-content" backgroundColor={Colors.primary} />

      <View style={styles.header}>
        <TouchableOpacity style={styles.back} onPress={() => navigation.goBack()} hitSlop={10}>
          <Ionicons name="arrow-back" size={23} color={Colors.white} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Notifications</Text>
        {unreadCount > 0 && (
          <TouchableOpacity onPress={() => markAllAsRead()} hitSlop={10}>
            <Text style={styles.readAll}>Read all</Text>
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.body}>{renderBody()}</View>
      {!!appointment && appointment.account === account && (
        <AppointmentNotice key={appointment.bookingId} bookingId={appointment.bookingId}
          notificationId={appointment.notificationId} close={() => setAppointment(null)} />
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.primary },
  body: { flex: 1, backgroundColor: Colors.background },
  flex: { flex: 1 },

  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 16 },
  back: { marginRight: 14 },
  headerTitle: { flex: 1, color: Colors.white, fontSize: 21, fontWeight: '700', fontFamily: 'serif' },
  readAll: { color: Colors.accent, fontSize: 13, fontWeight: '700' },

  list: { flexGrow: 1, padding: 16 },
  card: { flexDirection: 'row', backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, borderRadius: 14, padding: 14, marginBottom: 10 },
  unreadCard: { backgroundColor: '#FBEBCB', borderColor: Colors.accent, borderWidth: 1.5 },
  unreadIcon: { backgroundColor: Colors.accent },
  badge: { alignSelf: 'flex-start', backgroundColor: Colors.primary, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3, marginTop: 8 },
  badgeText: { color: Colors.accent, fontSize: 11, fontWeight: '700' },
  icon: { width: 40, height: 40, borderRadius: 12, backgroundColor: Colors.surfaceSecondary, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  title: { flex: 1, color: Colors.text, fontSize: 14, fontWeight: '500' },
  unreadTitle: { fontWeight: '800' },
  when: { color: Colors.textMuted, fontSize: 11 },
  message: { color: Colors.textSecondary, fontSize: 13, lineHeight: 19, marginTop: 4 },

  more: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 14 },
  link: { color: Colors.textGold, fontSize: 13, fontWeight: '700' },
  footerLoader: { paddingVertical: 15 },

  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
  emptyTitle: { color: Colors.text, fontSize: 16, fontWeight: '700', marginTop: 12 },
  error: { color: '#B33A3A', fontSize: 13, textAlign: 'center', marginBottom: 12 },
});

export default NotificationsScreen;
