import api from './api';
import { request } from './apiRequest';
import { idOf } from '../utils/bookingUtils';
import { messageOf } from '../utils/responseUtils';
import { statusOfApplication, STATUS } from '../utils/salonApplication';

// The one place that knows the application API. Proposed contract:
//   GET/POST /api/owner/salon-applications, GET/PATCH /:id, POST /:id/photos, POST /:id/submit
// Differences found in the final backend are mapped here, once.
const BASE = 'owner/salon-applications';

// A server record becomes one stable shape. No photo URL is kept: private evidence is
// only ever reported as present or absent.
export function normalizeApplication(raw) {
  const id = idOf(raw);
  if (!raw || typeof raw !== 'object' || !id) throw new Error('Unexpected response. Please refresh.');
  const evidence = raw.storefrontPhoto ?? raw.storefront ?? raw.photos?.storefront;
  const revision = Number.isInteger(raw.revision) ? raw.revision : null;
  return {
    id,
    branchId: idOf(raw.branchId) || '',
    status: statusOfApplication(raw),
    revision,
    name: raw.name || '', businessPhone: raw.businessPhone == null ? '' : String(raw.businessPhone),
    salonType: String(raw.salonType || '').toUpperCase(), description: raw.description || '',
    address: raw.address || '', area: raw.area || '', city: raw.city || '',
    location: raw.location || null, openingHours: raw.openingHours || [],
    hasStorefront: raw.hasStorefrontPhoto === true || !!evidence,
    // Which stored photo is the accepted one, when the API says (never a URL).
    storefrontAssetId: String(evidence?.assetId ?? evidence?.id ?? (typeof evidence === 'string' ? evidence : '') ?? ''),
    cnicOnFile: raw.cnicOnFile === true || typeof raw.cnicMasked === 'string',
    cnicMasked: typeof raw.cnicMasked === 'string' ? raw.cnicMasked : '',
    rejectionReason: typeof raw.rejectionReason === 'string' && raw.rejectionReason.trim() ? raw.rejectionReason : '',
    missingFields: Array.isArray(raw.missingFields) ? raw.missingFields.map(String) : [],
    submittedAt: raw.submittedAt || '', updatedAt: raw.updatedAt || '',
    // true / false as the server says; null when the server did not say (absent is not a denial).
    canEdit: typeof raw.canEdit === 'boolean' ? raw.canEdit : null,
    canSubmit: typeof raw.canSubmit === 'boolean' ? raw.canSubmit : null,
    // The creation key the server bound to this record, if it echoes one.
    requestKey: String(raw.clientRequestKey ?? raw.requestKey ?? raw.idempotencyKey ?? ''),
  };
}

// Only these editable fields ever leave the app, whatever a caller passes in.
export const ALLOWED_FIELDS = ['name', 'businessPhone', 'salonType', 'description', 'address', 'area', 'city', 'location', 'openingHours'];
const pick = fields => Object.fromEntries(Object.entries(fields || {}).filter(([key]) => ALLOWED_FIELDS.includes(key)));

const listOf = data => {
  const rows = Array.isArray(data) ? data : data?.applications ?? data?.items;
  if (!Array.isArray(rows)) throw new Error('Unexpected response. Please refresh.');
  return rows;
};

// Field errors the server names, as { field: message }.
export function fieldErrorsOf(error) {
  const body = error?.response?.data?.error;
  const source = body?.fields ?? body?.details ?? body?.errors ?? error?.response?.data?.errors;
  const out = {};
  if (Array.isArray(source)) {
    source.forEach(item => {
      const key = item?.field || item?.path || item?.key;
      if (key && item?.message) out[String(key).split('.')[0]] = item.message;
    });
  } else if (source && typeof source === 'object') {
    Object.keys(source).forEach(key => { if (typeof source[key] === 'string') out[key] = source[key]; });
  }
  return out;
}

// What went wrong, so screens can react without reading raw errors.
export function classify(error) {
  const status = error?.response?.status;
  const code = String(error?.response?.data?.error?.code || '');
  if (!error?.response) return error?.isAxiosError || /timeout|network|abort/i.test(String(error?.message))
    ? 'NETWORK' : 'INVALID';
  if (status === 401) return 'SESSION';
  if (status === 403) return /PHONE|VERIF/.test(code) ? 'PHONE' : /SUSPEND|DISABLED|RESTRICT/.test(code) ? 'ACCOUNT' : 'FORBIDDEN';
  if (status === 404) return 'MISSING';
  if (status === 409 || status === 412 || /STALE|REVISION/.test(code)) return 'CONFLICT';
  if (status === 413) return 'TOO_LARGE';
  if (status === 415) return 'UNSUPPORTED';
  if (status === 400 || status === 422) return /CNIC/.test(code) ? 'CNIC' : 'VALIDATION';
  if (status >= 500) return 'SERVER';
  return 'INVALID';
}
// Writes with no answer: the server may or may not have acted.
export const isAmbiguous = error => classify(error) === 'NETWORK' || classify(error) === 'SERVER';

const MESSAGES = {
  NETWORK: 'No answer from the server. Your changes are kept here — check your connection and retry.',
  SESSION: 'Your session expired. Please sign in again.',
  PHONE: 'Your phone number must be verified before you can apply.',
  ACCOUNT: 'This account cannot register a salon right now. Contact support.',
  FORBIDDEN: 'You are not allowed to do this.',
  MISSING: 'This application could not be found.',
  CONFLICT: 'This application changed elsewhere.',
  TOO_LARGE: 'This photo is too large. Choose one under 8 MB.',
  UNSUPPORTED: 'Use a JPEG, PNG or WebP photo.',
  CNIC: 'The CNIC on your account needs correcting. Contact support.',
  SERVER: 'The server had a problem. Nothing was lost here; try again shortly.',
};
export const applicationMessage = (error, fallback) =>
  MESSAGES[classify(error)] && !['VALIDATION', 'INVALID'].includes(classify(error))
    ? (classify(error) === 'CNIC' ? messageOf(error, MESSAGES.CNIC) : MESSAGES[classify(error)])
    : messageOf(error, fallback || 'Something went wrong. Please try again.');

const service = {
  // Every page, so a missing page cannot hide an application. Capped to stay bounded.
  async list(token) {
    const rows = [];
    for (let page = 1; page <= 10; page += 1) {
      const data = await request(token, 'GET', BASE, { page, limit: 50 });
      rows.push(...listOf(data));
      const pages = Number(data?.totalPages ?? data?.pages ?? data?.pagination?.totalPages ?? 1);
      if (Array.isArray(data) || !(page < pages)) break;
    }
    return rows.map(normalizeApplication);
  },
  async create(token, fields, key) {
    return normalizeApplication(await request(token, 'POST', BASE, pick(fields), key));
  },
  async get(token, id) {
    const app = normalizeApplication(await request(token, 'GET', `${BASE}/${id}`));
    if (app.id !== id) throw new Error('The server answered for a different application.');
    return app;
  },
  async save(token, id, revision, fields) {
    return normalizeApplication(await request(token, 'PATCH', `${BASE}/${id}`, { revision, ...pick(fields) }));
  },
  async submit(token, id, revision) {
    return normalizeApplication(await request(token, 'POST', `${BASE}/${id}/submit`, { revision }));
  },
  // A real file through the authenticated client. The picker URI alone is never "uploaded".
  async uploadPhoto(token, id, { asset, purpose, revision }) {
    if (!token) throw new Error('Your session has expired.');
    const form = new FormData();
    form.append('photo', { uri: asset.uri, name: asset.fileName || 'storefront.jpg', type: asset.mimeType || 'image/jpeg' });
    form.append('purpose', purpose);
    form.append('revision', String(revision));
    const response = await api.post(`/api/${BASE}/${id}/photos`, form, {
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'multipart/form-data' },
    });
    const body = response.data;
    if (!body?.success) throw new Error(body?.error?.message || 'The server did not confirm the upload.');
    if (body.data?.purpose && String(body.data.purpose).toUpperCase() !== purpose) {
      throw new Error('The server saved the photo for a different purpose.');
    }
    return body.data;
  },
};

export { STATUS };
export default service;
