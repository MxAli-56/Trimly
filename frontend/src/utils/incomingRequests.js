import { serverNow } from './serverClock';

export const requestId = request => request?.bookingId || request?._id;

const expiry = request => (request?.holdExpiresAt ? new Date(request.holdExpiresAt).getTime() : Infinity);

// One request rings at a time, until it is answered or runs out. The others wait their turn,
// in the order given (soonest to end first).
export const ringingNext = (ringing, waiting) => (waiting.includes(ringing) ? ringing : waiting[0] ?? null);

// One entry per booking, only those still running, the one ending soonest first.
export function requestQueue(rows) {
  const byId = new Map();
  rows.filter(Boolean).forEach(row => byId.set(requestId(row), row));
  return [...byId.values()].filter(row => expiry(row) > serverNow()).sort((a, b) => expiry(a) - expiry(b));
}
