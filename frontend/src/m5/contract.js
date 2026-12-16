import api from '../services/api';

// Opt in to a proposed contract only after the backend team has verified it.
const enabled = (process.env.EXPO_PUBLIC_M5_FEATURES || '').split(',').map(v => v.trim());
export const supports = name => enabled.includes(name);

export function messageOf(error, fallback = 'Unable to load data. Please try again.') {
  const body = error?.response?.data;
  if (body?.error?.code === 'OWNER_CONTEXT_REQUIRED') {
    return 'Your salon could not be identified. Contact the salon administrator.';
  }
  if (error?.response?.status === 501) return 'This feature is not available yet.';
  return [body?.error?.message, body?.message, error?.message].find(
    value => typeof value === 'string' && value.trim()
  ) || fallback;
}

export const statusOf = row =>
  String(row?.status?.name || (typeof row?.status === 'string' && row.status) ||
    row?.statusId?.name || 'PENDING').toUpperCase();

export function rowsOf(value, key) {
  const rows = Array.isArray(value) ? value : value?.[key];
  if (!Array.isArray(rows)) throw new Error('Unexpected response. Please refresh.');
  return rows;
}

// Uses the existing Axios client and refresh interceptor. Returns the inner data once.
export async function request(token, method, path, input, key) {
  if (!token) throw new Error('Your session has expired.');
  const headers = { Authorization: 'Bearer ' + token };
  if (key) headers['Idempotency-Key'] = key;
  const response = await api.request({
    method, url: '/api/' + path, headers,
    ...(method === 'GET' ? { params: input } : { data: input }),
  });
  const body = response.data;
  if (!body?.success || body.data == null) {
    throw new Error(body?.error?.message || body?.message || 'The server did not confirm this action.');
  }
  return body.data;
}

export const requestId = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
