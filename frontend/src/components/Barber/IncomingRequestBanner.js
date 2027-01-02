import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import Colors from '../../constants/Colors';
import useBarberStore from '../../store/useBarberStore';
import useActiveIncomingRequest from '../../hooks/useActiveIncomingRequest';
import { serverNow } from '../../utils/serverClock';
import navigationRef from '../../navigation/navigationRef';
import useRequestAlert from '../../hooks/useRequestAlert';
import useRespondToRequest from '../../hooks/useRespondToRequest';
import { ringingNext } from '../../utils/incomingRequests';
import { showDialog } from '../../utils/dialog';
import IncomingRequestSheet from './IncomingRequestSheet';
import { t } from '../../utils/barberText';
import { time12 } from '../../utils/bookingUtils';

// Where the request is already on screen with its own buttons, nothing is added on top.
const DETAILS = 'BookingRequestDetails';
// The dashboard has its own card, so the small banner is not repeated there.
const NO_BANNER = ['Dashboard', DETAILS];

const formatTimer = (seconds) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

// A new request on any barber screen: first a large sheet that rings, and a small
// banner once the barber chooses to answer later.
export default function IncomingRequestBanner() {
  const insets = useSafeAreaInsets();
  const { request, secondsLeft } = useActiveIncomingRequest();
  const waiting = useBarberStore((state) => state.waitingRequests);
  const { respond, working } = useRespondToRequest();
  // Requests the barber chose to answer later. A new one opens the sheet again.
  const [later, setLater] = useState([]);
  const [selectedId, setSelectedId] = useState(null);

  const [routeName, setRouteName] = useState(null);
  const [dismissedId, setDismissedId] = useState(null);

  // Track the screen the barber is currently on
  useEffect(() => {
    const update = () =>
      setRouteName(navigationRef.getCurrentRoute()?.name || null);

    update();

    return navigationRef.addListener('state', update);
  }, []);

  const idOf = (row) => row?.bookingId || row?._id;
  const requests = request ? [request, ...(waiting || [])] : [];
  const fresh = requests.filter((row) => !later.includes(idOf(row)));
  // The one the barber tapped, otherwise the soonest to run out.
  const shown = requests.find((row) => idOf(row) === selectedId) || fresh[0] || request;
  const bookingId = idOf(shown);
  const left = shown === request ? secondsLeft
    : Math.max(0, Math.ceil((Date.parse(shown?.holdExpiresAt) - serverNow()) / 1000));

  const open = !!request && !!bookingId && fresh.length > 0 && routeName !== DETAILS;
  const answerLater = () => {
    setLater(requests.map(idOf));
    setSelectedId(null);
  };
  // Looking at another request does not change which one is ringing.
  const ringing = useRef(null);
  ringing.current = open ? ringingNext(ringing.current, fresh.map(idOf)) : null;
  useRequestAlert(ringing.current);

  if (!request || !bookingId) return null;

  const services = (shown.services || [])
    .map((service) => service.name)
    .filter(Boolean)
    .join(', ');

  // The request stays in the queue until it is answered or runs out.
  const handleReview = () => {
    // Only the one being read stops ringing; the others ring afterwards.
    setLater((ids) => [...ids, bookingId]);
    setSelectedId(null);

    navigationRef.navigate('Barber', {
      screen: 'BookingRequestDetails',
      params: { bookingId },
    });
  };

  // One tap on the sheet never answers by itself: the barber confirms first.
  const confirm = (action, reason) => {
    const reject = action === 'REJECT';
    showDialog(reject ? 'Reject booking?' : 'Accept booking?',
      reject ? reason : 'The customer will be asked to pay the deposit.', [
        { text: 'Back', style: 'cancel' },
        { text: reject ? 'Reject' : 'Accept', style: reject ? 'destructive' : 'default',
          onPress: () => respond(bookingId, action, reason) },
      ]);
  };

  if (open) {
    return (
      <IncomingRequestSheet request={shown} requests={requests} working={working} onSelect={setSelectedId}
        time={Number.isFinite(left) ? formatTimer(left) : ''}
        onAccept={() => confirm('ACCEPT')} onReject={reason => confirm('REJECT', reason)}
        onLater={answerLater} onDetails={handleReview} />
    );
  }
  if (dismissedId === bookingId || NO_BANNER.includes(routeName)) return null;

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrapper, { top: insets.top + 8 }]}
    >
      <View style={styles.banner}>
        <View style={styles.iconTile}>
          <Ionicons name="notifications" size={20} color={Colors.primary} />
        </View>

        <View style={styles.texts}>
          <Text style={styles.title} numberOfLines={1}>
            {t('New booking request')}
            {Number.isFinite(left) ? ` · ${formatTimer(left)}` : ''}
            {requests.length > 1 ? ` · ${requests.length} waiting` : ''}
          </Text>

          <Text style={styles.subtitle} numberOfLines={1}>
            {shown.customer?.name || t('Customer')}
            {services ? ` · ${services}` : ''}
          </Text>

          <Text style={styles.meta} numberOfLines={1}>
            {shown.date}, {time12(shown.startTime) || shown.startTime} - {time12(shown.endTime) || shown.endTime}
          </Text>
        </View>

        <Pressable style={styles.reviewButton} onPress={handleReview}>
          <Text style={styles.reviewText}>Review</Text>
        </Pressable>

        <Pressable
          style={styles.closeButton}
          onPress={() => setDismissedId(bookingId)}
          hitSlop={8}
        >
          <Ionicons name="close" size={18} color={Colors.textMuted} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 12,
    right: 12,
    zIndex: 1000,
    elevation: 1000,
  },

  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.primary,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.accent,
    padding: 12,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },

  iconTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },

  texts: {
    flex: 1,
    marginHorizontal: 10,
  },

  title: {
    color: Colors.accent,
    fontSize: 13,
    fontWeight: '800',
  },

  subtitle: {
    color: Colors.textLight,
    fontSize: 13,
    fontWeight: '600',
    marginTop: 2,
  },

  meta: {
    color: Colors.textMuted,
    fontSize: 11,
    marginTop: 2,
  },

  reviewButton: {
    backgroundColor: Colors.accent,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },

  reviewText: {
    color: Colors.primary,
    fontSize: 12,
    fontWeight: '800',
  },

  closeButton: {
    marginLeft: 8,
  },
});
