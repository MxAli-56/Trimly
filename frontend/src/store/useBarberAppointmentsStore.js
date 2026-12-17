
import { create } from 'zustand';
import useAuthStore from './useAuthStore';
import useBarberStore from './useBarberStore';
import barberService from '../services/BarberService';
import { barberAction } from '../services/barberBookingActions';
import { messageOf } from '../utils/responseUtils';
import {
  accountOf, bookingDay, karachiInstant, PENDING_BARBER_STATES,
} from '../utils/bookingUtils';

// Extract bookings from API response
const extractBookings = (response) => {
  const payload = response?.data ?? response;

  if (Array.isArray(payload)) return payload;

  const data = payload?.data ?? payload;

  if (Array.isArray(data)) return data;

  return (
    data?.bookings ||
    data?.appointments ||
    data?.items ||
    data?.results ||
    []
  );
};

// Convert booking date + HH:mm (Pakistan time) into an instant
const getBookingStartTime = (booking) => {
  const time = booking.startTime || booking.startAt;

  if (!time) return '';

  // Already a complete date/time
  if (time.includes('T')) {
    return time;
  }

  return karachiInstant(bookingDay(booking), time)?.toISOString() || '';
};

// Normalize backend booking for the existing UI
const normalizeBooking = (booking, fallbackStatus = '') => {
  const services = Array.isArray(booking.services)
    ? booking.services
    : [];

  const customer = booking.customerId || booking.customer || {};

  const status =
    booking.statusId?.name ||
    booking.status?.name ||
    (typeof booking.status === 'string' ? booking.status : '') ||
    fallbackStatus;

  const serviceName =
    services.map((service) => service.name).filter(Boolean).join(', ') ||
    booking.service?.name ||
    booking.serviceName ||
    'Service';

  const durationMinutes =
    booking.totalDuration ||
    services.reduce(
      (total, service) => total + (service.durationMinutes || 0),
      0
    ) ||
    booking.durationMinutes ||
    30;

  // Barbers never hold the customer's appointment code.
  const { appointmentCode, ...safe } = booking;

  return {
    ...safe,

    _id: booking._id || booking.id || booking.bookingId,

    startTime: getBookingStartTime(booking),

    durationMinutes,

    status: String(status).toUpperCase(),

    customer: {
      name: customer.name || 'Customer',
      profilePhoto:
        customer.profilePhoto ||
        customer.profileImage ||
        null,
    },

    service: {
      name: serviceName,
    },

    price:
      booking.totalAmount ??
      booking.totalPrice ??
      booking.price ??
      0,
  };
};

const getErrorMessage = (error) =>
  messageOf(error, 'Something went wrong');

let listRead = 0;

const useBarberAppointmentsStore = create((set, get) => ({
  appointments: [],
  loading: false,
  actionId: null,

  // GET upcoming and completed appointments
  fetchAppointments: async () => {
    const token = useAuthStore.getState().token;

    if (!token) {
      return {
        success: false,
        message: 'Authentication required',
      };
    }

    const read = ++listRead;
    const account = accountOf(useAuthStore.getState());
    const current = () =>
      read === listRead && accountOf(useAuthStore.getState()) === account;

    set({ loading: true });

    try {
      const [upcomingResponse, completedResponse] =
        await Promise.all([
          barberService.getUpcomingBookings(
            { page: 1, limit: 50 },
            token
          ),
          barberService.getCompletedBookings(
            { page: 1, limit: 50 },
            token
          ),
        ]);

      const upcoming = extractBookings(upcomingResponse);
      const completed = extractBookings(completedResponse);

      const normalized = [
        ...upcoming.map((booking) =>
          normalizeBooking(booking)
        ),
        ...completed.map((booking) =>
          normalizeBooking(booking, 'COMPLETED')
        ),
      ].filter((booking) => booking._id);

      // Remove duplicate bookings
      const uniqueAppointments = [
        ...new Map(
          normalized.map((booking) => [
            booking._id,
            booking,
          ])
        ).values(),
      ];

      uniqueAppointments.sort(
        (a, b) =>
          new Date(a.startTime) - new Date(b.startTime)
      );

      if (!current()) return { success: false, stale: true };

      set({
        appointments: uniqueAppointments,
        loading: false,
        error: null,
      });

      return { success: true };
    } catch (error) {
      if (!current()) return { success: false, stale: true };

      set({ loading: false, error: getErrorMessage(error) });

      return {
        success: false,
        message: getErrorMessage(error),
      };
    }
  },

  // Update booking status locally
  _setStatus: (id, status, updatedBooking = null) =>
    set((state) => ({
      appointments: state.appointments.map((appointment) =>
        appointment._id === id
          ? {
            ...appointment,
            ...(updatedBooking || {}),
            status,
          }
          : appointment
      ),
    })),

  // One server-confirmed change at a time; then every barber view is re-read.
  runAction: async (action, id, reason) => {
    const token = useAuthStore.getState().token;
    const account = accountOf(useAuthStore.getState());

    set({ actionId: id });

    const result = await barberAction(action, id, token, reason);

    if (result.busy) return result;
    set({ actionId: null });
    if (accountOf(useAuthStore.getState()) !== account) return result;

    if (result.status) {
      get()._setStatus(id, result.status);
      if (!PENDING_BARBER_STATES.includes(result.status)) {
        useBarberStore.getState().removePendingRequest?.(id);
      }
    }

    const barber = useBarberStore.getState();
    await Promise.allSettled([
      get().fetchAppointments(),
      barber.fetchDashboard?.(),
      barber.fetchDailyTimeline?.(),
    ]);
    barber.syncPendingRequests?.()?.catch?.(() => {});

    return result;
  },

  // Accept booking
  confirmAppointment: (id) => get().runAction('ACCEPT', id),

  rejectAppointment: (id, reason) => get().runAction('REJECT', id, reason),

  startService: (id) => get().runAction('START', id),

  completeService: (id) => get().runAction('COMPLETE', id),

  markNoShow: (id) => get().runAction('NO_SHOW', id),

  reset: () =>
    set({
      appointments: [],
      loading: false,
      actionId: null,
      error: null,
    }),
}));

useAuthStore.subscribe?.((state, previous) => {
  if (accountOf(state) !== accountOf(previous)) {
    listRead++;
    useBarberAppointmentsStore.getState().reset();
  }
});

export default useBarberAppointmentsStore;
