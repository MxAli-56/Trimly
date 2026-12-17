
import api from './api';

const getAuthConfig = (token) => ({
  headers: {
    Authorization: `Bearer ${token}`,
  },
});

// Normalize a single service ID or an array into an array.
const normalizeServiceIds = (serviceIds) => {
  const ids = Array.isArray(serviceIds) ? serviceIds : [serviceIds];

  return ids.filter(Boolean);
};

// Serialize service IDs as a comma-separated string.
const serializeServiceIds = (serviceIds) =>
  normalizeServiceIds(serviceIds).join(',');

// A held slot may take queue requests. A break or unknown state cannot.
export function slotOptions(data, barberId, date) {
  if (!Array.isArray(data?.availableSlots) ||
      (data.barberId != null && data.barberId !== barberId) ||
      (data.date != null && data.date !== date) ||
      (data.bookingFlow != null && !['TIMER', 'OFF_PEAK'].includes(data.bookingFlow))) {
    throw new Error('Refresh this date to check available times.');
  }
  return data.availableSlots.filter(slot => slot && typeof slot.startTime === 'string' &&
    typeof slot.endTime === 'string').map(slot => {
    const canJoinQueue = data.bookingFlow === 'TIMER' && slot.isAvailable === false &&
      slot.unavailableReason === 'SLOT_IN_PROGRESS' && slot.canJoinQueue === true;
    const isAvailable = slot.isAvailable === true && !slot.unavailableReason && !slot.canJoinQueue;
    return { ...slot, bookingFlow: data.bookingFlow, isAvailable, canJoinQueue };
  });
}

const bookingService = {
  // Get barbers for a salon branch
  getSalonBarbers: async (branchId, token) => {
    const response = await api.get(
      `/api/customer/salons/${branchId}/barbers`,
      getAuthConfig(token)
    );

    return response.data.data;
  },

  // Get available dates for multiple selected services
  getAvailableDates: async (barberId, serviceIds, token) => {
    const response = await api.get(
      `/api/customer/barbers/${barberId}/available-dates`,
      {
        params: {
          serviceIds: serializeServiceIds(serviceIds),
          days: 30,
        },
        ...getAuthConfig(token),
      }
    );

    return response.data.data;
  },

  // Recommended barbers grouped by availability; narrowed to one salon
  getRecommendedBarbers: async (branchId, token) => {
    const response = await api.get('/api/customer/me/recommended-barbers', {
      params: { branchId, limit: 20 },
      ...getAuthConfig(token),
    });

    return response.data.data;
  },

  // Ask to be told when a barber's current break ends
  remindWhenBreakEnds: async (barberProfileId, token) => {
    const response = await api.post(
      `/api/customer/barbers/${barberProfileId}/break-reminder`,
      {},
      getAuthConfig(token)
    );

    return response.data;
  },

  // All bookings, including a visit that has already started today
  getAllBookings: async (token, page = 1, limit = 20) => {
    const response = await api.get('/api/bookings', {
      params: { page, limit },
      ...getAuthConfig(token),
    });

    return response.data.data;
  },

  getBooking: async (bookingId, token) => {
    const response = await api.get(`/api/bookings/${bookingId}`, getAuthConfig(token));

    return response.data;
  },

  // The current queue place. data is null when the customer is not queued.
  getMyQueue: async (token) => {
    const response = await api.get('/api/bookings/queue', getAuthConfig(token));

    return response.data;
  },

  leaveQueue: async (queueId, token) => {
    const response = await api.delete(`/api/bookings/queue/${queueId}`, getAuthConfig(token));

    return response.data;
  },

  // Get available time slots for multiple selected services
  getAvailableSlots: async (barberId, date, serviceIds, token) => {
    const response = await api.get(
      `/api/customer/barbers/${barberId}/available-slots`,
      {
        params: {
          date,
          serviceIds: serializeServiceIds(serviceIds),
        },
        ...getAuthConfig(token),
      }
    );

    return response.data.data;
  },

  // Create a booking with multiple services
  createBooking: async (bookingData, token) => {
    const response = await api.post(
      '/api/bookings',
      bookingData,
      getAuthConfig(token)
    );

    return response.data;
  },

  // Get the current status of a booking
  getBookingStatus: async (bookingId, token) => {
    const response = await api.get(
      `/api/bookings/${bookingId}/status`,
      getAuthConfig(token)
    );

    return response.data.data;
  },

  // Get upcoming bookings
  getUpcomingBookings: async (token, page = 1, limit = 10) => {
    const response = await api.get('/api/bookings/upcoming', {
      params: { page, limit },
      ...getAuthConfig(token),
    });

    return response.data.data;
  },

  // Get past bookings
  getPastBookings: async (token, page = 1, limit = 10) => {
    const response = await api.get('/api/bookings/past', {
      params: { page, limit },
      ...getAuthConfig(token),
    });

    return response.data.data;
  },

  // Pay the booking deposit
  payForBooking: async (bookingId, token) => {
    const response = await api.patch(
      `/api/bookings/${bookingId}/pay`,
      {},
      getAuthConfig(token)
    );

    return response.data;
  },
};

export default bookingService;
