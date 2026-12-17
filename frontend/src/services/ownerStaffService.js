
import api from '../services/api';
import statisticsService from './statisticsService';

const authConfig = (token) => ({
  headers: {
    Authorization: `Bearer ${token}`,
  },
});

// The server needs branchId on barber reads. Add it only when the signed-in
// owner has exactly one salon; never guess between salons.
const withBranch = async (token, params) => {
  if (params.branchId) return params;
  try {
    const salons = await statisticsService.getOwnerSalons(token);
    if (salons.length === 1 && salons[0]._id) return { ...params, branchId: salons[0]._id };
  } catch { /* The server's own message explains what is missing. */ }
  return params;
};

const ownerStaffService = {
  getBarbers: async (token, params = {}) => {
    const response = await api.get('/api/owner/barbers', {
      ...authConfig(token),
      params: await withBranch(token, {
        page: 1,
        limit: 10,
        ...params,
      }),
    });

    return response.data;
  },

  addBarber: async (token, payload) => {
    const response = await api.post(
      '/api/owner/barbers/add',
      payload,
      authConfig(token)
    );

    return response.data;
  },

  removeBarber: async (token, barberProfileId, payload) => {
    const response = await api.patch(
      `/api/owner/barbers/${barberProfileId}/remove`,
      payload,
      authConfig(token)
    );

    return response.data;
  },

  getBarberDetails: async (token, barberProfileId) => {
    const response = await api.get(
      `/api/owner/barbers/${barberProfileId}`,
      { ...authConfig(token), params: await withBranch(token, {}) }
    );

    return response.data;
  },

  getBarberSchedule: async (token, barberProfileId) => {
    const response = await api.get(
      `/api/owner/barbers/${barberProfileId}/schedule`,
      authConfig(token)
    );

    return response.data;
  },

  setBarberSchedule: async (token, barberProfileId, payload, existing = false) => {
    const method = existing ? 'put' : 'post';
    const response = await api[method](
      `/api/owner/barbers/${barberProfileId}/schedule`,
      payload,
      authConfig(token)
    );

    return response.data;
  },

  reviewScheduleRequest: async (token, requestId, payload) => {
    const response = await api.patch(
      `/api/owner/schedule/approve-request/${requestId}`,
      payload,
      authConfig(token)
    );

    return response.data;
  },

  getBarberBookings: async (token, barberProfileId, params = {}) => {
    const response = await api.get(
      `/api/owner/barbers/${barberProfileId}/bookings`,
      {
        ...authConfig(token),
        params: await withBranch(token, {
          page: 1,
          limit: 10,
          ...params,
        }),
      }
    );

    return response.data;
  },
};

export default ownerStaffService;
