
import api from '../services/api';
import { requireSalon } from '../store/useOwnerSalonStore';

const authConfig = (token) => ({
  headers: {
    Authorization: `Bearer ${token}`,
  },
});

// Staff requests name the salon the owner chose. Without a verified id nothing is sent.
const withBranch = async (params) => ({ ...params, branchId: params.branchId || await requireSalon() });

const ownerStaffService = {
  getBarbers: async (token, params = {}) => {
    const response = await api.get('/api/owner/barbers', {
      ...authConfig(token),
      params: await withBranch({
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
      await withBranch(payload),
      authConfig(token)
    );

    return response.data;
  },

  removeBarber: async (token, barberProfileId, payload) => {
    const response = await api.patch(
      `/api/owner/barbers/${barberProfileId}/remove`,
      await withBranch(payload),
      authConfig(token)
    );

    return response.data;
  },

  getBarberDetails: async (token, barberProfileId) => {
    const response = await api.get(
      `/api/owner/barbers/${barberProfileId}`,
      { ...authConfig(token), params: await withBranch({}) }
    );

    return response.data;
  },

  getBarberSchedule: async (token, barberProfileId) => {
    const response = await api.get(
      `/api/owner/barbers/${barberProfileId}/schedule`,
      { ...authConfig(token), params: await withBranch({}) }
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
        params: await withBranch({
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
