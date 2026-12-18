// Pure helpers for the owner salon application: statuses, validation, map pin,
// weekly hours and the allow-listed request body. No network, no storage.

export const STATUS = {
  DRAFT: 'DRAFT', PENDING: 'PENDING', REJECTED: 'REJECTED', APPROVED: 'APPROVED', UNKNOWN: 'UNKNOWN',
};
export const statusOfApplication = raw => {
  const value = String(raw?.approvalStatus ?? raw?.status ?? '').toUpperCase();
  return STATUS[value] && value !== 'UNKNOWN' ? value : STATUS.UNKNOWN;
};

export const SALON_TYPES = [
  { value: 'MEN', label: 'Men', icon: 'man-outline' },
  { value: 'WOMEN', label: 'Women', icon: 'woman-outline' },
  { value: 'UNISEX', label: 'Unisex', icon: 'people-outline' },
];
export const DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
export const DAY_LABEL = { MONDAY: 'Mon', TUESDAY: 'Tue', WEDNESDAY: 'Wed', THURSDAY: 'Thu',
  FRIDAY: 'Fri', SATURDAY: 'Sat', SUNDAY: 'Sun' };
export const DEFAULT_CITY = 'Karachi';
export const STEPS = ['Brand', 'Location', 'Photo', 'Review'];

const TIME = /^([01]?\d|2[0-3]):[0-5]\d$/;
export const pad = value => (/^\d:/.test(value) ? '0' + value : value);
export const minutes = value => {
  const match = TIME.test(String(value || '')) ? String(value).split(':') : null;
  return match ? Number(match[0]) * 60 + Number(match[1]) : null;
};

import { accountOf } from './bookingUtils';

// ---- map pin: GeoJSON order is [longitude, latitude] ----
export const toPoint = (longitude, latitude) => {
  const lng = Number(longitude);
  const lat = Number(latitude);
  if (longitude === '' || latitude === '' || longitude == null || latitude == null) return null;
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
  if (lng < -180 || lng > 180 || lat < -90 || lat > 90) return null;
  return { type: 'Point', coordinates: [lng, lat] };
};
export const pointOf = value =>
  value?.type === 'Point' && Array.isArray(value.coordinates) && value.coordinates.length === 2
    ? toPoint(value.coordinates[0], value.coordinates[1]) : null;
export const pinText = point => point ? `${point.coordinates[1].toFixed(5)}, ${point.coordinates[0].toFixed(5)}` : '';

// ---- weekly hours: one entry per day the owner has decided ----
// values.hours = { MONDAY: { isClosed, openTime, closeTime } | undefined, ... }
export const hoursToList = hours => DAYS.filter(day => hours?.[day]).map(day => {
  const entry = hours[day];
  return entry.isClosed ? { dayOfWeek: day, isClosed: true }
    : { dayOfWeek: day, openTime: pad(entry.openTime), closeTime: pad(entry.closeTime), isClosed: false };
});
export const hoursFromList = list => {
  const hours = {};
  (Array.isArray(list) ? list : []).forEach(item => {
    if (!DAYS.includes(item?.dayOfWeek) || hours[item.dayOfWeek]) return;
    hours[item.dayOfWeek] = item.isClosed ? { isClosed: true }
      : { isClosed: false, openTime: item.openTime || '', closeTime: item.closeTime || '' };
  });
  return hours;
};
export const copyDay = (hours, from, targets) => {
  const source = hours?.[from];
  if (!source) return hours;
  const next = { ...hours };
  targets.forEach(day => { next[day] = { ...source }; });
  return next;
};

// ---- form values ----
export const emptyValues = () => ({
  name: '', businessPhone: '', salonType: '', description: '',
  city: DEFAULT_CITY, area: '', address: '', location: null, hours: {},
});

export const valuesFromApplication = app => ({
  ...emptyValues(),
  name: app?.name || '',
  businessPhone: app?.businessPhone || '',
  salonType: app?.salonType || '',
  description: app?.description || '',
  city: app?.city || DEFAULT_CITY,
  area: app?.area || '',
  address: app?.address || '',
  location: pointOf(app?.location),
  hours: hoursFromList(app?.openingHours),
});

// Same rule as signup: an 11-digit string, never converted to a number.
export const PHONE = /^[0-9]{11}$/;

const STEP_FIELDS = { 1: ['name', 'businessPhone', 'salonType', 'description'],
  2: ['city', 'area', 'address', 'location', 'hours'], 3: ['photo'] };
export const fieldsOfStep = step => STEP_FIELDS[step] || [];

export function validate(values, { hasPhoto = false } = {}) {
  const errors = {};
  const name = (values.name || '').trim();
  if (name.length < 3 || name.length > 100) errors.name = 'Enter the salon name (3–100 characters).';
  const phone = (values.businessPhone || '').trim();
  if (phone && !PHONE.test(phone)) errors.businessPhone = 'Use an 11-digit number, for example 03001234567.';
  if (values.salonType && !SALON_TYPES.some(type => type.value === values.salonType)) errors.salonType = 'Choose Men, Women or Unisex.';
  if ((values.description || '').length > 500) errors.description = 'Keep the description under 500 characters.';

  if (!(values.city || '').trim()) errors.city = 'Enter the city.';
  if (!(values.area || '').trim()) errors.area = 'Enter the area.';
  if (!(values.address || '').trim()) errors.address = 'Enter the full street address.';
  if (!pointOf(values.location)) errors.location = 'Drop a pin on the map at your salon.';

  const hours = values.hours || {};
  // The backend treats opening hours as optional; only the days that are set are checked.
  const decided = DAYS.filter(day => hours[day]);
  const bad = decided.find(day => {
    const entry = hours[day];
    if (entry.isClosed) return false;
    const open = minutes(entry.openTime);
    const close = minutes(entry.closeTime);
    return open == null || close == null || close <= open;
  });
  if (bad) errors.hours = `${DAY_LABEL[bad]}: closing time must be after opening time.`;

  if (!hasPhoto) errors.photo = 'Add a storefront photo.';
  return errors;
}

export const stepOfError = errors => {
  for (const step of [1, 2, 3]) if (fieldsOfStep(step).some(field => errors[field])) return step;
  return 0;
};

// Only supported, allow-listed fields ever leave the app. Empty optional text is omitted
// rather than sent blank, and a draft may be incomplete.
export function payloadOf(values, only) {
  const body = {};
  const put = (key, value) => { if (!only || only.includes(key)) body[key] = value; };
  const text = key => { const value = (values[key] || '').trim(); if (value) put(key, value); };
  ['name', 'businessPhone', 'description', 'city', 'area', 'address'].forEach(text);
  if (SALON_TYPES.some(type => type.value === values.salonType)) put('salonType', values.salonType);
  const point = pointOf(values.location);
  if (point) put('location', point);
  const list = hoursToList(values.hours);
  if (list.length) put('openingHours', list);
  return body;
}

// Keys whose value differs from the last confirmed server copy.
export function changedKeys(values, saved) {
  const now = payloadOf(values);
  const before = payloadOf(saved || emptyValues());
  return Object.keys(now).filter(key => JSON.stringify(now[key]) !== JSON.stringify(before[key]));
}

// Keys that had a saved value and are now empty. The API has no documented way to clear a
// field, so these are never sent and the screen restores the saved value instead.
export function clearedKeys(values, saved) {
  const now = payloadOf(values);
  const before = payloadOf(saved || emptyValues());
  return Object.keys(before).filter(key => !(key in now) && key !== 'city');
}

export function firstIncompleteStep(values, hasPhoto) {
  const errors = validate(values, { hasPhoto });
  return stepOfError(errors) || 4;
}

export const time12 = value => {
  const total = minutes(value);
  if (total == null) return 'Set time';
  const hour = Math.floor(total / 60);
  return `${hour % 12 || 12}:${String(total % 60).padStart(2, '0')} ${hour >= 12 ? 'PM' : 'AM'}`;
};
export const TIME_SLOTS = Array.from({ length: 96 }, (_, index) =>
  `${String(Math.floor(index / 4)).padStart(2, '0')}:${String((index % 4) * 15).padStart(2, '0')}`);

// ---- photo ----
export const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export function photoProblem(asset) {
  if (!asset?.uri) return 'No photo was selected.';
  const type = String(asset.mimeType || '').toLowerCase();
  if (type && !PHOTO_TYPES.includes(type)) return 'Use a JPEG, PNG or WebP photo.';
  if (Number(asset.fileSize) > MAX_PHOTO_BYTES) return 'This photo is too large. Choose one under 8 MB.';
  return '';
}

// A row of GET /api/owner/salons may run branch-scoped requests only when it explicitly says
// APPROVED. Rows with no status are not trusted until that endpoint is verified approved-only.
export const isOperatingSalon = row => {
  const id = typeof row?._id === 'string' ? row._id : '';
  const status = String(row?.approvalStatus ?? '').toUpperCase();
  return !!id && status === 'APPROVED' && row.isDeleted !== true && !row.deletedAt;
};

// Which owner experience to show: 'loading' | 'operating' | 'onboarding' | 'error'.
// A failed or unfinished answer is never "no salons". `previous` is the last confirmed mode:
// it survives a transient failure, but never a successful answer or an explicit denial.
export function ownerAccess(salons, applications, previous = '') {
  const rows = Array.isArray(salons.salons) ? salons.salons.filter(isOperatingSalon) : [];
  if (salons.loaded) {
    if (rows.length > 0) return 'operating';                 // even if applications failed
    if (applications.loaded) return 'onboarding';            // a successful, confirmed empty list
    if (previous === 'onboarding') return 'onboarding';
    return applications.error ? 'error' : 'loading';
  }
  if (salons.error) return salons.errorKind === 'denied' ? 'error' : previous || 'error';
  return previous || 'loading';
}

// What the owner can do with an application from the list.
export function nextAction(app) {
  switch (app?.status) {
    case STATUS.DRAFT: return { kind: 'continue', label: 'Continue registration' };
    case STATUS.REJECTED: return { kind: 'continue', label: 'Edit & resubmit' };
    case STATUS.PENDING: return { kind: 'refresh', label: 'Refresh status' };
    case STATUS.APPROVED: return { kind: 'open', label: 'Open salon' };
    default: return { kind: 'retry', label: 'Retry' };
  }
}

// True only while the form is open and the same signed-in owner who started the action is
// still signed in. Works for logins that expose id or _id; an empty account is never "here".
export const accountStillHere = (getAuthState, mountedRef) => at =>
  !!at && !!mountedRef?.current && accountOf(getAuthState()) === at;

// A MapLibre press event carries lngLat as [longitude, latitude].
export function pointFromMapEvent(event) {
  const at = event?.nativeEvent?.lngLat ?? event?.lngLat;
  if (Array.isArray(at)) return toPoint(at[0], at[1]);
  return toPoint(at?.lng ?? at?.longitude, at?.lat ?? at?.latitude);
}
