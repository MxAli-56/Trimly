
import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Pressable,
  Alert,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';

import useBarberStore from '../../store/useBarberStore';
import useBarberAppointmentsStore from '../../store/useBarberAppointmentsStore';
import RejectPanel from '../../components/Barber/RejectPanel';
import useLiveRefresh from '../../hooks/useLiveRefresh';
import ProposeTimePanel from '../../components/Barber/ProposeTimePanel';
import formatDuration from '../../utils/formatDuration';
import { bookingIdOf, clockText, requestWindow, time12 } from '../../utils/bookingUtils';

const BookingRequestDetailsScreen = () => {
  const navigation = useNavigation();
  const route = useRoute();

  const { bookingId } = route.params || {};

  // Zustand store
  const fetchBookingRequestDetails = useBarberStore(
    (state) => state.fetchBookingRequestDetails
  );

  const bookingRequestDetails = useBarberStore(
    (state) => state.bookingRequestDetails
  );

  const bookingRequestLoading = useBarberStore(
    (state) => state.bookingRequestLoading
  );

  const bookingRequestError = useBarberStore(
    (state) => state.bookingRequestError
  );

  const clearBookingRequestDetails = useBarberStore(
    (state) => state.clearBookingRequestDetails
  );

  const runAction = useBarberAppointmentsStore((state) => state.runAction);
  const actionId = useBarberAppointmentsStore((state) => state.actionId);

  const [currentTime, setCurrentTime] = useState(Date.now());
  const [rejecting, setRejecting] = useState(false);
  const [proposing, setProposing] = useState(false);

  // Read the booking on focus and keep it current while it can still change.
  useLiveRefresh(
    () => bookingId && fetchBookingRequestDetails(bookingId),
    10000,
    bookingId
  );

  useEffect(() => () => clearBookingRequestDetails(), [bookingId]);

  // Update countdown every second
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(Date.now());
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  // Never show another request's details under this id
  const booking =
    bookingIdOf(bookingRequestDetails) === bookingId ? bookingRequestDetails : null;

  const answer = requestWindow(booking, currentTime);
  const isExpired =
    ['PENDING_BARBER', 'PENDING_BARBER_APPROVAL'].includes(booking?.status) && !answer.open && !answer.unknown;
  const actionLoading = actionId === bookingId;

  const formatDate = (date) => {
    if (!date) return 'N/A';

    const parsedDate = new Date(`${date}T00:00:00`);

    if (Number.isNaN(parsedDate.getTime())) return date;

    return parsedDate.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  };

  const formatTime = (time) => time12(time) || 'N/A';

  const isPending = answer.open;

  const close = () => {
    clearBookingRequestDetails();
    navigation.goBack();
  };

  const submit = async (action, reason) => {
    const result = await runAction(action, bookingId, reason);
    if (result.busy) return result;

    if (result.success) {
      setRejecting(false);
      setProposing(false);
      Alert.alert('Done', result.message, [{ text: 'OK', onPress: close }]);
    } else {
      if (result.stale) {
        setRejecting(false);
        setProposing(false);
      }
      Alert.alert('Not completed', result.message);
      fetchBookingRequestDetails(bookingId);
    }
    return result;
  };

  // Accept booking
  const handleAccept = () => {
    Alert.alert(
      'Accept Booking',
      'Are you sure you want to accept this booking request?',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Accept', onPress: () => submit('ACCEPT') },
      ]
    );
  };

  // Loading state
  if (bookingRequestLoading && !booking) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color="#262522" />
        <Text style={styles.loadingText}>
          Loading booking details...
        </Text>
      </View>
    );
  }

  // Error state
  if (bookingRequestError && !booking) {
    return (
      <View style={styles.centerContainer}>
        <Text style={styles.errorText}>{bookingRequestError}</Text>

        <Pressable
          style={styles.retryButton}
          onPress={() => fetchBookingRequestDetails(bookingId)}
        >
          <Text style={styles.retryButtonText}>Try Again</Text>
        </Pressable>
      </View>
    );
  }

  if (!booking) {
    return (
      <View style={styles.centerContainer}>
        <Text style={styles.errorText}>
          Booking details not available.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.heading}>Booking Request</Text>
          <Text style={styles.subtitle}>
            Review the customer's booking details
          </Text>
        </View>

        {/* Countdown: only timed requests have one */}
        {booking.status === 'PENDING_BARBER' && (
          <View style={styles.timerCard}>
            <Text style={styles.timerLabel}>
              {isExpired ? 'Request Expired' : 'Time Remaining'}
            </Text>

            <Text style={[styles.timerValue, isExpired && styles.expiredText]}>
              {clockText(answer.secondsLeft) || 'Unavailable'}
            </Text>

            <Text style={styles.timerHint}>
              Please review this request before the timer expires.
            </Text>
          </View>
        )}

        {answer.unknown && (
          <View style={styles.statusMessage}>
            <Text style={styles.statusMessageText}>
              The answering deadline could not be read, so actions are unavailable. Pull down to check again.
            </Text>
          </View>
        )}

        {booking.status === 'PENDING_BARBER_APPROVAL' && !answer.unknown && (
          <View style={styles.statusMessage}>
            <Text style={styles.statusMessageText}>
              {isExpired
                ? 'This off-peak request is less than 1 hour away and can no longer be accepted.'
                : 'Off-peak request. The customer has already paid the deposit, so accepting confirms the booking. Answer at least 1 hour before the start.'}
            </Text>
          </View>
        )}

        {booking.exceedsWorkingHours && (
          <View style={styles.statusMessage}>
            <Text style={styles.statusMessageText}>
              This service would finish after your working hours. Reject it if you cannot stay.
            </Text>
          </View>
        )}

        {/* Booking Information */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Booking Information</Text>

          <InfoRow
            label="Status"
            value={booking.status}
          />

          <InfoRow
            label="Date"
            value={formatDate(booking.date)}
          />

          <InfoRow
            label="Start Time"
            value={formatTime(booking.startTime)}
          />

          <InfoRow
            label="End Time"
            value={formatTime(booking.endTime)}
          />

          <InfoRow
            label="Duration"
            value={`${booking.totalDuration || 0} minutes`}
          />
        </View>

        {/* Customer Information */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Customer Information</Text>

          <InfoRow
            label="Customer Name"
            value={booking.customer?.name}
          />

          <InfoRow
            label="Phone Number"
            value={booking.customer?.phone}
          />
        </View>

        {/* Branch Information */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Salon Information</Text>

          <InfoRow
            label="Branch"
            value={booking.branch?.name}
          />

          <InfoRow
            label="Address"
            value={booking.branch?.address}
          />
        </View>

        {/* Services */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Selected Services</Text>

          {booking.services?.length > 0 ? (
            booking.services.map((service, index) => (
              <View
                key={service.serviceId || index}
                style={styles.serviceItem}
              >
                <View style={styles.serviceInfo}>
                  <Text style={styles.serviceName}>
                    {service.name}
                  </Text>

                  <Text style={styles.serviceDuration}>
                    {formatDuration(service.durationMinutes)}
                  </Text>
                </View>

                <Text style={styles.servicePrice}>
                  Rs. {service.price}
                </Text>
              </View>
            ))
          ) : (
            <Text style={styles.emptyText}>
              No services found.
            </Text>
          )}
        </View>

        {/* Payment Information */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Payment Summary</Text>

          <InfoRow
            label="Total Amount"
            value={`Rs. ${booking.totalAmount ?? 0}`}
          />

          <InfoRow
            label="Required Deposit"
            value={`Rs. ${booking.depositAmount ?? 0}`}
          />
        </View>

        {/* Action Buttons */}
        {isPending && (
          <View style={styles.actionContainer}>
            <Pressable
              style={[styles.acceptButton, actionLoading && styles.disabledButton]}
              onPress={handleAccept}
              disabled={actionLoading}
            >
              {actionLoading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.acceptButtonText}>
                  Accept Request
                </Text>
              )}
            </Pressable>

            <Pressable
              style={[styles.rejectButton, actionLoading && styles.disabledButton]}
              onPress={() => setRejecting(true)}
              disabled={actionLoading}
            >
              <Text style={styles.rejectButtonText}>
                Reject Request
              </Text>
            </Pressable>

            <Pressable
              style={[styles.rejectButton, actionLoading && styles.disabledButton]}
              onPress={() => setProposing(true)}
              disabled={actionLoading}
            >
              <Text style={styles.rejectButtonText}>Suggest Another Time</Text>
            </Pressable>
          </View>
        )}

        {!isPending && (
          <View style={styles.statusMessage}>
            <Text style={styles.statusMessageText}>
              This booking request is no longer pending.
            </Text>
          </View>
        )}
      </ScrollView>

      {proposing && (
        <ProposeTimePanel
          booking={booking}
          busy={actionLoading}
          onClose={() => setProposing(false)}
          onSubmit={(times) => submit('PROPOSE', times)}
        />
      )}

      {rejecting && (
        <RejectPanel
          busy={actionLoading}
          onClose={() => setRejecting(false)}
          onSubmit={(reason) => submit('REJECT', reason)}
        />
      )}
    </View>
  );
};

// Reusable information row
const InfoRow = ({ label, value }) => (
  <View style={styles.infoRow}>
    <Text style={styles.infoLabel}>{label}</Text>
    <Text style={styles.infoValue}>{value || 'N/A'}</Text>
  </View>
);

export default BookingRequestDetailsScreen;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F0EBE3',
  },

  scrollContent: {
    padding: 20,
    paddingBottom: 40,
  },

  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F0EBE3',
    padding: 20,
  },

  header: {
    marginBottom: 20,
  },

  heading: {
    fontSize: 25,
    fontWeight: '700',
    color: '#262522',
  },

  subtitle: {
    fontSize: 14,
    color: '#706A62',
    marginTop: 5,
  },

  timerCard: {
    backgroundColor: '#262522',
    padding: 22,
    borderRadius: 16,
    alignItems: 'center',
    marginBottom: 20,
  },

  timerLabel: {
    color: '#F0EBE3',
    fontSize: 15,
  },

  timerValue: {
    color: '#FFFFFF',
    fontSize: 36,
    fontWeight: '700',
    marginVertical: 8,
  },

  expiredText: {
    color: '#F28B82',
  },

  timerHint: {
    color: '#B7AA9A',
    fontSize: 12,
    textAlign: 'center',
  },

  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 18,
    marginBottom: 16,
  },

  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#262522',
    marginBottom: 15,
  },

  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: '#F0EBE3',
    gap: 12,
  },

  infoLabel: {
    flex: 1,
    fontSize: 13,
    color: '#706A62',
  },

  infoValue: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: '#262522',
    textAlign: 'right',
  },

  serviceItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F0EBE3',
    gap: 12,
  },

  serviceInfo: {
    flex: 1,
  },

  serviceName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#262522',
  },

  serviceDuration: {
    fontSize: 12,
    color: '#706A62',
    marginTop: 4,
  },

  servicePrice: {
    fontSize: 14,
    fontWeight: '700',
    color: '#262522',
  },

  emptyText: {
    color: '#706A62',
    fontSize: 13,
  },

  actionContainer: {
    marginTop: 5,
    gap: 12,
  },

  acceptButton: {
    backgroundColor: '#262522',
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
  },

  acceptButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },

  rejectButton: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#B7AA9A',
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
  },

  rejectButtonText: {
    color: '#262522',
    fontSize: 15,
    fontWeight: '700',
  },

  disabledButton: {
    opacity: 0.5,
  },

  statusMessage: {
    backgroundColor: '#FFFFFF',
    padding: 16,
    borderRadius: 12,
    marginTop: 5,
  },

  statusMessageText: {
    color: '#706A62',
    textAlign: 'center',
    fontSize: 14,
  },

  loadingText: {
    marginTop: 12,
    color: '#706A62',
  },

  errorText: {
    color: '#B42318',
    fontSize: 14,
    textAlign: 'center',
  },

  retryButton: {
    backgroundColor: '#262522',
    paddingHorizontal: 25,
    paddingVertical: 12,
    borderRadius: 8,
    marginTop: 15,
  },

  retryButtonText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
});
