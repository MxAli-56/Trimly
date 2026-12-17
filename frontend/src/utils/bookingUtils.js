// Shared booking identity and timing rules. The server decides every state change;
// these helpers only read what it sent. Pakistan is UTC+5 with no daylight saving.
const OFFSET = 5 * 60 * 60 * 1000;
export const TIME_ZONE = 'Asia/Karachi';

export const PENDING_BARBER_STATES = ['PENDING_BARBER', 'PENDING_BARBER_APPROVAL'];
export const TERMINAL_STATES = ['COMPLETED', 'CANCELLED', 'REJECTED', 'EXPIRED', 'NO_SHOW'];

// Populated documents, scalar ids and missing values.
export function idOf(value) {
  if (typeof value === 'string') return value;
  const id = value?._id ?? value?.id;
  return typeof id === 'string' ? id : '';
}
export const bookingIdOf = row => idOf(row?._id) || idOf(row?.bookingId) || idOf(row?.id);
export const accountOf = state => idOf(state?.user);
export const reference = id => (id ? 'REF ' + String(id).slice(-6).toUpperCase() : '');

export const karachiDate = (now = Date.now()) => new Date(now + OFFSET).toISOString().slice(0, 10);
export const karachiTime = (now = Date.now()) => new Date(now + OFFSET).toISOString().slice(11, 16);
export const dateOnly = value => (/^\d{4}-\d{2}-\d{2}/.test(String(value || '')) ? String(value).slice(0, 10) : '');
export const bookingDay = row => dateOnly(row?.bookingDate) || dateOnly(row?.date);

export function karachiInstant(date, time) {
  const day = dateOnly(date);
  const match = /^(\d{1,2}):(\d{2})/.exec(String(time || ''));
  if (!day || !match) return null;
  const value = new Date(`${day}T${match[1].padStart(2, '0')}:${match[2]}:00+05:00`);
  return Number.isNaN(value.getTime()) ? null : value;
}

export function time12(value) {
  const match = /^(\d{1,2}):(\d{2})/.exec(String(value || ''));
  if (!match) return '';
  const hour = Number(match[1]);
  return `${hour % 12 || 12}:${match[2]} ${hour >= 12 ? 'PM' : 'AM'}`;
}

// null when there is no deadline, otherwise whole seconds left (never negative).
export function secondsUntil(deadline, now = Date.now()) {
  const at = Date.parse(deadline);
  return Number.isFinite(at) ? Math.max(0, Math.ceil((at - now) / 1000)) : null;
}
export const clockText = seconds =>
  (seconds == null ? '' : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`);

// Whether the barber can still answer a request. Off-peak requests have no timer;
// they close one hour before the appointment. Missing timing is "unknown", which
// is never open: the request has to be read again before anything is sent.
export function requestWindow(row, now = Date.now()) {
  const status = row?.status;
  if (status === 'PENDING_BARBER') {
    const left = secondsUntil(row.holdExpiresAt, now);
    return { open: left > 0, unknown: left === null, secondsLeft: left, offPeak: false };
  }
  if (status === 'PENDING_BARBER_APPROVAL') {
    const start = karachiInstant(bookingDay(row), row.startTime);
    return { open: !!start && start.getTime() - now > 60 * 60 * 1000, unknown: !start,
      secondsLeft: null, offPeak: true };
  }
  return { open: false, secondsLeft: null, offPeak: false };
}

// Minutes the stored booking blocks, cleanup included. null when it cannot be read.
export function blockedMinutes(row) {
  const at = time => {
    const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(time || ''));
    return match ? Number(match[1]) * 60 + Number(match[2]) : null;
  };
  const from = at(row?.startTime);
  const to = at(row?.endTime);
  const service = Number(row?.totalDuration || 0);
  return from === null || to === null || !(service > 0) || to - from < service ? null : to - from;
}

// A lost or server-side failure leaves the result of a write unknown.
export const unknownOutcome = error => !error?.response || error.response.status >= 500;
