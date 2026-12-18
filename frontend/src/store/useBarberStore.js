
import { create } from 'zustand';

import useAuthStore from './useAuthStore';
import barberService from '../services/BarberService';
import { readRequest } from '../services/barberBookingActions';
import {
  accountOf, bookingDay, bookingIdOf, karachiDate, karachiInstant,
  PENDING_BARBER_STATES, requestWindow,
} from '../utils/bookingUtils';

// Helpers
const getError = (error, fallback) =>
  error.response?.data?.error?.message ||
  error.response?.data?.message ||
  error.message ||
  fallback;

// True while the same account is still signed in.
const sameAccount = (account) => accountOf(useAuthStore.getState()) === account;

// Newer reads win over slower, older ones.
let timelineRead = 0;
let requestRead = 0;
let pendingSync = null;
// Booking ids worth reading again, those already answered, and whether the older
// notification pages have been read for this sign-in.
const candidates = new Set();
const settled = new Set();
let scannedOlder = false;
const NOTICE_PAGES = 5;
const NOTICE_SIZE = 50;
const MAX_READS = 60;
const READ_BATCH = 10;

const byAppointment = (a, b) =>
  `${bookingDay(a)} ${a.startTime}`.localeCompare(`${bookingDay(b)} ${b.startTime}`);

export const sortedRequests = (requests) => Object.values(requests || {}).sort(byAppointment);

// Build Date from booking date + time or ISO string
const toDateTime = (date, time) => {
  if (!time) return null;

  if (/^\d{1,2}:\d{2}$/.test(time)) {
    return karachiInstant(date || karachiDate(), time);
  }

  const parsed = new Date(time);

  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

// Normalize backend booking data for dashboard UI
const normalizeBooking = (b, requestedDate) => {
  const date = b.date || bookingDay(b) || requestedDate;

  const start = toDateTime(date, b.startTime);
  const end = toDateTime(date, b.endTime);

  const services = Array.isArray(b.services) ? b.services : [];

  const serviceName =
    b.service?.name ||
    b.serviceName ||
    (services.length
      ? services.map((s) => s.name).filter(Boolean).join(' & ')
      : '') ||
    'Service';

  const duration =
    b.durationMinutes ||
    b.totalDuration ||
    (start && end
      ? Math.round((end - start) / 60000)
      : 30);

  return {
    _id: b._id || b.id || b.bookingId,
    startTime: start ? start.toISOString() : null,
    holdExpiresAt: b.holdExpiresAt || null,
    exceedsWorkingHours: Boolean(b.exceedsWorkingHours),
    durationMinutes: duration,

    status: String(
      b.status?.name ||
      b.statusId?.name ||
      b.status ||
      ''
    ).toUpperCase(),

    customer: {
      name:
        b.customer?.name ||
        b.customerName ||
        b.customerId?.name ||
        'Customer',

      profilePhoto:
        b.customer?.profilePhoto ||
        b.customerId?.profilePhoto ||
        null,
    },

    service: {
      name: serviceName,
    },

    price: Number(
      b.totalPrice ?? b.totalAmount ?? b.price ?? 0
    ),
  };
};

const EMPTY_STATS = {
  total: 0,
  completed: 0,
  earnings: 0,
  weekly: [],
};

// Zustand Store
const useBarberStore = create((set, get) => ({
  // Dashboard state
  appointments: [],
  stats: EMPTY_STATS,
  isAvailable: true,
  dashboardLoading: false,
  activeBreak: null,
  breakLoading: false,

  barberProfile: null,
  barberProfileLoading: false,
  barberProfileError: null,
  // Incoming Booking Request Details
  bookingRequestDetails: null,
  bookingRequestLoading: false,
  bookingRequestError: null,
  // Reviews state
  reviews: [],
  reviewsStats: null,
  reviewsTotal: 0,
  reviewsPage: 1,
  reviewsLimit: 10,
  reviewsTotalPages: 1,
  reviewsLoading: false,
  reviewsLoadingMore: false,
  reviewsError: null,
  // Incoming Booking Notification
  incomingBookingRequest: null,
  // Requests still waiting for an answer, keyed by booking id
  pendingRequests: {},
  // Incoming Booking Notification Actions
  setIncomingBookingRequest: (booking) => {
    const bookingId = bookingIdOf(booking);
    set((state) => ({
      incomingBookingRequest: booking,
      pendingRequests: bookingId && PENDING_BARBER_STATES.includes(booking.status)
        ? { ...state.pendingRequests, [bookingId]: { ...state.pendingRequests[bookingId], ...booking, bookingId } }
        : state.pendingRequests,
    }));
  },

  clearIncomingBookingRequest: () =>
    set({ incomingBookingRequest: null }),

  removePendingRequest: (bookingId) =>
    set((state) => {
      const pendingRequests = { ...state.pendingRequests };
      delete pendingRequests[bookingId];
      return {
        pendingRequests,
        incomingBookingRequest:
          bookingIdOf(state.incomingBookingRequest) === bookingId
            ? null
            : state.incomingBookingRequest,
      };
    }),

  // There is no "all pending requests" endpoint. Collect ids from today's list and
  // timeline, saved notifications and requests already seen, then read each one.
  syncPendingRequests: () => {
    const { token, user } = useAuthStore.getState();
    if (!token) return Promise.resolve();
    if (pendingSync?.account === accountOf({ user })) return pendingSync.run;

    const account = accountOf({ user });
    const notices = async () => {
      const found = [];
      // Older pages are read once per sign-in; later rounds only need the newest.
      const last = scannedOlder ? 1 : NOTICE_PAGES;
      for (let page = 1; page <= last; page++) {
        const reply = await barberService.getNotifications({ page, limit: NOTICE_SIZE }, token);
        found.push(...(reply?.data?.notifications || []));
        if (page >= (reply?.data?.pagination?.totalPages || 1)) break;
      }
      if (sameAccount(account)) scannedOlder = true;
      return found;
    };
    const collect = async () => {
      const [today, saved] = await Promise.allSettled([
        barberService.getTodayAppointments(token),
        notices(),
      ]);
      if (!sameAccount(account)) return;

      Object.keys(get().pendingRequests).forEach((id) => candidates.add(id));
      (today.value?.data?.appointments || []).forEach((row) => {
        const status = row.statusId?.name || row.status;
        if (PENDING_BARBER_STATES.includes(status)) candidates.add(bookingIdOf(row));
      });
      (get().dailyTimeline?.timeline || []).forEach((slot) => {
        if (PENDING_BARBER_STATES.includes(slot.status)) {
          candidates.add(bookingIdOf({ bookingId: slot.bookingId }));
        }
      });
      (saved.value || []).forEach((notice) => {
        if (['OFF_PEAK_REQUEST', 'BOOKING_REQUEST'].includes(notice.type)) {
          candidates.add(bookingIdOf({ bookingId: notice.bookingId }) ||
            bookingIdOf({ bookingId: notice.data?.bookingId }));
        }
      });
      candidates.delete('');

      // Known requests first, so a long history can never push them out.
      const known = get().pendingRequests;
      const wanted = [...candidates].filter((id) => !settled.has(id))
        .sort((a, b) => Number(!!known[b]) - Number(!!known[a]))
        .slice(0, MAX_READS);
      const reads = [];
      for (let at = 0; at < wanted.length; at += READ_BATCH) {
        reads.push(...await Promise.allSettled(
          wanted.slice(at, at + READ_BATCH).map((id) => readRequest(id, token))));
        if (!sameAccount(account)) return;
      }

      set((state) => {
        const pendingRequests = { ...state.pendingRequests };
        reads.forEach((read, index) => {
          const id = wanted[index];
          if (read.status !== 'fulfilled') {
            // keep what was already known; a missing booking is not asked for again
            if (read.reason?.response?.status === 404) settled.add(id);
            return;
          }
          const row = read.value;
          // Incomplete timing keeps the request listed so it can be read again.
          const answer = requestWindow(row);
          if (answer.open || answer.unknown) pendingRequests[id] = row;
          else delete pendingRequests[id];
          // An answered request never goes back to waiting for the barber.
          if (!PENDING_BARBER_STATES.includes(row.status)) settled.add(id);
        });
        const incomingId = bookingIdOf(state.incomingBookingRequest);
        return {
          pendingRequests,
          incomingBookingRequest:
            incomingId && wanted.includes(incomingId) && !pendingRequests[incomingId]
              ? null
              : state.incomingBookingRequest,
        };
      });
    };

    const run = collect().finally(() => {
      if (pendingSync?.run === run) pendingSync = null;
    });
    pendingSync = { account, run };
    return run;
  },
  // Daily Timeline state
  dailyTimeline: null,
  timelineLoading: false,
  timelineError: null,

  // Schedule state
  schedule: [],
  scheduleLoading: false,
  scheduleError: null,

  // Schedule request state
  scheduleRequests: [],
  scheduleRequestsLoading: false,
  scheduleRequestSubmitting: false,
  scheduleRequestError: null,
  // Temporary Leave state
  leaves: [],
  leavesLoading: false,
  leaveSubmitting: false,
  leaveDeletingId: null,
  leaveError: null,
  // Set availability from logged-in barber profile
  setAvailable: (value) => {
    if (typeof value === 'boolean') {
      set({ isAvailable: value });
    }
  },

  // GET /api/barber/appointments/today
  fetchDashboard: async () => {
    const token = useAuthStore.getState().token;
    const account = accountOf(useAuthStore.getState());

    if (!token) {
      return {
        success: false,
        error: 'Authentication token not found.',
      };
    }

    set({ dashboardLoading: true });

    try {
      const res = await barberService.getTodayAppointments(token);

      if (!sameAccount(account)) return { success: false, error: 'Account changed.' };

      const date = res.data?.date || karachiDate();

      const appointments = (res.data?.appointments || [])
        .map((booking) => normalizeBooking(booking, date))
        .filter(
          (appointment) =>
            appointment._id && appointment.startTime
        );

      set({
        appointments,
        stats: computeStats(appointments),
      });

      return { success: true };
    } catch (error) {
      return {
        success: false,
        error: getError(error, 'Unable to load dashboard.'),
      };
    } finally {
      set({ dashboardLoading: false });
    }
  },

  // GET /api/barber/booking-requests/:bookingId
  fetchBookingRequestDetails: async (bookingId) => {
    const token = useAuthStore.getState().token;

    if (!token) {
      return {
        success: false,
        error: 'Authentication token not found.',
      };
    }

    const read = ++requestRead;
    const account = accountOf(useAuthStore.getState());
    const current = () => read === requestRead && sameAccount(account);

    // A background refresh keeps the booking on screen.
    const shown = bookingIdOf(get().bookingRequestDetails) === bookingId;

    set({
      bookingRequestLoading: !shown,
      bookingRequestError: null,
      ...(shown ? {} : { bookingRequestDetails: null }),
    });

    try {
      const booking = await readRequest(bookingId, token);

      if (!current()) return { success: false, stale: true };

      set({
        bookingRequestDetails: booking,
      });

      return {
        success: true,
        data: booking,
      };
    } catch (error) {
      const message = getError(
        error,
        'Unable to load booking request details.'
      );

      if (!current()) return { success: false, stale: true };

      set({
        bookingRequestError: message,
      });

      return {
        success: false,
        error: message,
      };
    } finally {
      if (read === requestRead) set({ bookingRequestLoading: false });
    }
  },

  clearBookingRequestDetails: () => {
    requestRead++;
    set({
      bookingRequestDetails: null,
      bookingRequestError: null,
      bookingRequestLoading: false,
    });
  },
  fetchMyProfile: async () => {
    const token = useAuthStore.getState().token;

    if (!token) {
      return {
        success: false,
        error: 'Authentication token not found.',
      };
    }

    set({
      barberProfileLoading: true,
      barberProfileError: null,
    });

    try {
      const res = await barberService.getMyProfile(token);

      const profile = res.data;

      set({
        barberProfile: profile,
      });

      return {
        success: true,
        data: profile,
      };
    } catch (error) {
      const message = getError(
        error,
        'Unable to load barber profile.'
      );

      set({
        barberProfileError: message,
      });

      return {
        success: false,
        error: message,
        code: error.response?.data?.error?.code || null,
      };
    } finally {
      set({
        barberProfileLoading: false,
      });
    }
  },
  // GET /api/barber/dashboard/timeline?date=YYYY-MM-DD
  fetchDailyTimeline: async (date = karachiDate()) => {
    const token = useAuthStore.getState().token;
    const account = accountOf(useAuthStore.getState());

    if (!token) {
      return {
        success: false,
        error: 'Authentication token not found.',
      };
    }

    const read = ++timelineRead;
    const current = () => read === timelineRead && sameAccount(account);

    set({
      timelineLoading: true,
      timelineError: null,
    });

    try {
      const res = await barberService.getDailyTimeline(
        date,
        token
      );

      const timelineData = res.data;

      if (!current()) return { success: false, stale: true };

      set({
        dailyTimeline: timelineData,
      });

      return {
        success: true,
        data: timelineData,
      };
    } catch (error) {
      const message = getError(
        error,
        'Unable to load daily timeline.'
      );

      if (!current()) return { success: false, stale: true };

      set({
        timelineError: message,
      });

      return {
        success: false,
        error: message,
      };
    } finally {
      if (read === timelineRead) set({ timelineLoading: false });
    }
  },

  startBreak: async (durationMinutes, reason, startTime) => {
    const token = useAuthStore.getState().token;

    if (!token) {
      return { success: false, error: 'Authentication token not found.' };
    }

    set({ breakLoading: true });

    try {
      const res = await barberService.startBreak(durationMinutes, reason, token, startTime);
      if (res?.success !== true) throw new Error(res?.message || 'The break was not confirmed.');

      set({ breakLoading: false });

      // Read totals, the active break and today's slots back from the server
      get().refreshBreaks();

      return { success: true, message: res.message, data: res.data };
    } catch (error) {
      const errorMessage =
        error.response?.data?.error?.message ||
        error.response?.data?.message ||
        error.message ||
        'Could not start break.';

      set({ breakLoading: false });

      // The break may have been saved even if the reply was lost
      get().refreshBreaks();

      return { success: false, error: errorMessage };
    }
  },

  // GET /api/barber/break/today
  todayBreaks: null,
  todayBreaksError: null,
  fetchTodayBreaks: async () => {
    const token = useAuthStore.getState().token;
    const account = accountOf(useAuthStore.getState());
    if (!token) return;

    try {
      const res = await barberService.getTodayBreaks(token);
      if (!sameAccount(account)) return;
      if (res?.success !== true || !Array.isArray(res.data?.breaks)) throw new Error('Unable to load today\'s breaks.');
      set({ todayBreaks: res.data, todayBreaksError: null });
    } catch (error) {
      if (sameAccount(account)) set({ todayBreaksError: getError(error, 'Unable to load today\'s breaks.') });
    }
  },

  refreshBreaks: () =>
    Promise.all([get().fetchActiveBreak(), get().fetchTodayBreaks(), get().fetchDailyTimeline()]),

  // DELETE /api/barber/break/active ends it; /break/:breakId cancels a future one
  removeBreak: async (breakId) => {
    const token = useAuthStore.getState().token;
    if (!token) return { success: false, error: 'Authentication token not found.' };
    if (get().breakLoading) return { success: false, error: 'Please wait for the current break change.' };

    set({ breakLoading: true });
    try {
      const res = breakId
        ? await barberService.cancelBreak(breakId, token)
        : await barberService.endBreak(token);
      if (res?.success !== true) throw new Error(res?.message || 'The change was not confirmed.');
      return { success: true, message: res.message };
    } catch (error) {
      return { success: false, error: getError(error, 'Could not update the break.') };
    } finally {
      set({ breakLoading: false });
      await get().refreshBreaks();
    }
  },

    fetchActiveBreak: async () => {
    const token = useAuthStore.getState().token;
    const account = accountOf(useAuthStore.getState());
    if (!token) return;

    try {
      const res = await barberService.getActiveBreak(token);
      if (!sameAccount(account)) return;
      set({ activeBreak: res.data || null });
    } catch (error) {
      // keep the current value if the request fails
    }
  },

  // GET /api/barber/schedule
  fetchSchedule: async () => {
    const token = useAuthStore.getState().token;

    if (!token) {
      return {
        success: false,
        error: 'Authentication token not found.',
      };
    }

    set({
      scheduleLoading: true,
      scheduleError: null,
    });

    try {
      const res = await barberService.getSchedule(token);

      const schedule = Array.isArray(res.data)
        ? res.data
        : [];

      set({ schedule });

      return {
        success: true,
        data: schedule,
      };
    } catch (error) {
      const message = getError(
        error,
        'Unable to load barber schedule.'
      );

      set({ scheduleError: message });

      return {
        success: false,
        error: message,
      };
    } finally {
      set({ scheduleLoading: false });
    }
  },

  // POST /api/barber/schedule/send-request
  submitScheduleRequest: async (scheduleData) => {
    const token = useAuthStore.getState().token;

    if (!token) {
      return {
        success: false,
        error: 'Authentication token not found.',
      };
    }

    set({
      scheduleRequestSubmitting: true,
      scheduleRequestError: null,
    });

    try {
      const res = await barberService.submitScheduleRequest(
        scheduleData,
        token
      );

      // Refresh request history
      await get().fetchScheduleRequests();

      return {
        success: true,
        message: res.message,
        data: res.data,
      };
    } catch (error) {
      const message = getError(
        error,
        'Unable to submit schedule request.'
      );

      set({ scheduleRequestError: message });

      return {
        success: false,
        error: message,
      };
    } finally {
      set({ scheduleRequestSubmitting: false });
    }
  },

  // GET /api/barber/schedule/my-requests
  fetchScheduleRequests: async () => {
    const token = useAuthStore.getState().token;

    if (!token) {
      return {
        success: false,
        error: 'Authentication token not found.',
      };
    }

    set({
      scheduleRequestsLoading: true,
      scheduleRequestError: null,
    });

    try {
      const res = await barberService.getScheduleRequests(token);

      const requests = Array.isArray(res.data)
        ? res.data
        : Array.isArray(res.data?.requests)
          ? res.data.requests
          : [];

      set({ scheduleRequests: requests });

      return {
        success: true,
        data: requests,
      };
    } catch (error) {
      const message = getError(
        error,
        'Unable to load schedule request history.'
      );

      set({ scheduleRequestError: message });

      return {
        success: false,
        error: message,
      };
    } finally {
      set({ scheduleRequestsLoading: false });
    }
  },

  // GET /api/barber/leaves
  fetchLeaves: async () => {
    const token = useAuthStore.getState().token;

    if (!token) {
      return {
        success: false,
        error: 'Authentication token not found.',
      };
    }

    set({
      leavesLoading: true,
      leaveError: null,
    });

    try {
      const res = await barberService.getLeaves(token);

      const leaves = Array.isArray(res.data)
        ? res.data
        : [];

      set({ leaves });

      return {
        success: true,
        data: leaves,
      };
    } catch (error) {
      const message = getError(
        error,
        'Unable to load leaves.'
      );

      set({ leaveError: message });

      return {
        success: false,
        error: message,
      };
    } finally {
      set({ leavesLoading: false });
    }
  },

  // POST /api/barber/leaves
  addLeave: async (leaveData) => {
    const token = useAuthStore.getState().token;

    if (!token) {
      return {
        success: false,
        error: 'Authentication token not found.',
      };
    }

    set({
      leaveSubmitting: true,
      leaveError: null,
    });

    try {
      const res = await barberService.addLeave(
        leaveData,
        token
      );

      // Refresh leaves after successful creation
      await get().fetchLeaves();

      return {
        success: true,
        message: res.message,
        data: res.data,
      };
    } catch (error) {
      const message = getError(
        error,
        'Unable to add leave.'
      );

      set({ leaveError: message });

      return {
        success: false,
        error: message,
      };
    } finally {
      set({ leaveSubmitting: false });
    }
  },

  // DELETE /api/barber/leaves/:leaveId
  deleteLeave: async (leaveId) => {
    const token = useAuthStore.getState().token;

    if (!token) {
      return {
        success: false,
        error: 'Authentication token not found.',
      };
    }

    set({
      leaveDeletingId: leaveId,
      leaveError: null,
    });

    try {
      const res = await barberService.deleteLeave(
        leaveId,
        token
      );

      set((state) => ({
        leaves: state.leaves.filter(
          (leave) => leave._id !== leaveId
        ),
      }));

      return {
        success: true,
        message: res.message,
      };
    } catch (error) {
      const message = getError(
        error,
        'Unable to remove leave.'
      );

      set({ leaveError: message });

      return {
        success: false,
        error: message,
      };
    } finally {
      set({ leaveDeletingId: null });
    }
  },

  // Clear leave error
  clearLeaveError: () => {
    set({ leaveError: null });
  },

  // Clear schedule errors
  clearScheduleError: () => {
    set({ scheduleError: null });
  },

  clearScheduleRequestError: () => {
    set({ scheduleRequestError: null });
  },

  // GET /api/reviews/barber?page=1&limit=10

  fetchBarberReviews: async (page = 1, append = false) => {
    const token = useAuthStore.getState().token;

    if (!token) {
      return {
        success: false,
        error: 'Authentication token not found.',
      };
    }

    set({
      ...(append
        ? { reviewsLoadingMore: true }
        : { reviewsLoading: true }),

      reviewsError: null,
    });

    try {
      const res = await barberService.getBarberReviews(
        {
          page,
          limit: get().reviewsLimit,
        },
        token
      );

      const data = res.data;

      set((state) => ({
        reviews: append
          ? [...state.reviews, ...(data?.reviews || [])]
          : data?.reviews || [],

        reviewsStats: data?.stats || null,
        reviewsTotal: data?.total || 0,
        reviewsPage: data?.page || page,
        reviewsTotalPages: data?.totalPages || 1,
      }));

      return {
        success: true,
        data,
      };
    } catch (error) {
      const message = getError(
        error,
        'Unable to load reviews.'
      );

      set({
        reviewsError: message,
      });

      return {
        success: false,
        error: message,
      };
    } finally {
      set({
        reviewsLoading: false,
        reviewsLoadingMore: false,
      });
    }
  },

  // Reset store
  reset: () =>
    set({
      appointments: [],
      stats: EMPTY_STATS,
      isAvailable: true,
      dashboardLoading: false,
      activeBreak: null,
      breakLoading: false,
      incomingBookingRequest: null,
      pendingRequests: {},
      todayBreaks: null,
      todayBreaksError: null,
      barberProfile: null,
      barberProfileError: null,

      bookingRequestDetails: null,
      bookingRequestLoading: false,
      bookingRequestError: null,

      dailyTimeline: null,
      timelineLoading: false,
      timelineError: null,

      schedule: [],
      scheduleLoading: false,
      scheduleError: null,

      scheduleRequests: [],
      scheduleRequestsLoading: false,
      scheduleRequestSubmitting: false,
      scheduleRequestError: null,

      leaves: [],
      leavesLoading: false,
      leaveSubmitting: false,
      leaveDeletingId: null,
      leaveError: null,

      reviews: [],
      reviewsStats: null,
      reviewsTotal: 0,
      reviewsPage: 1,
      reviewsLimit: 10,
      reviewsTotalPages: 1,
      reviewsLoading: false,
      reviewsLoadingMore: false,
      reviewsError: null,
    }),
}));

// Calculate dashboard stats
const computeStats = (appointments) => {
  const completed = appointments.filter(
    (a) => a.status === 'COMPLETED'
  );

  return {
    total: appointments.length,
    completed: completed.length,
    earnings: completed.reduce(
      (sum, a) => sum + (a.price || 0),
      0
    ),
    weekly: [],
  };
};

// One account never sees another's bookings.
useAuthStore.subscribe?.((state, previous) => {
  if (accountOf(state) !== accountOf(previous)) {
    pendingSync = null;
    candidates.clear();
    settled.clear();
    scannedOlder = false;
    useBarberStore.getState().reset();
  }
});

export default useBarberStore;
