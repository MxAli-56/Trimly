// The one place a barber changes a booking. Every screen and store goes through
// here, so a result is reported only when the server has confirmed it.
import barberService from './BarberService';
import useAuthStore from '../store/useAuthStore';
import { messageOf } from '../utils/responseUtils';
import { blockedMinutes, bookingIdOf, requestWindow, unknownOutcome } from '../utils/bookingUtils';

const busy = new Set();

// Who is signed in, or null after sign-out.
function session() {
  const auth = useAuthStore?.getState?.();
  if (!auth) return '';
  return auth.token ? auth.user?._id || auth.user?.id || auth.token : null;
}
const signedOut = () => failure('The signed-in account changed. Nothing was sent.', { stale: true });

export async function readRequest(bookingId, token) {
  const response = await barberService.getBookingRequestDetails(bookingId, token);
  const row = response?.data;
  if (response?.success !== true || bookingIdOf(row) !== bookingId || !row.status) {
    throw new Error('Booking details are unavailable.');
  }
  // Barbers never see the customer's appointment code.
  const { appointmentCode, ...safe } = row;
  return safe;
}

const failure = (message, extra) => ({ success: false, message, ...extra });
const done = (status, message, extra) => ({ success: true, status, message, ...extra });

const ACTIONS = {
  ACCEPT: {
    reached: ['PENDING_CUSTOMER', 'CONFIRMED'],
    write: (id, token) => barberService.acceptBooking(id, token),
    message: status => (status === 'CONFIRMED'
      ? 'Booking confirmed. The deposit was already recorded.'
      : 'Booking accepted. Waiting for the customer to pay the deposit.'),
  },
  REJECT: {
    reached: ['REJECTED'],
    write: (id, token, reason) => barberService.rejectBooking(id, reason, token),
    message: () => 'Booking rejected.',
  },
  // Offered only for unanswered requests. A timed one is paid once after the customer
  // accepts; an off-peak one stays paid, or is refunded if the customer says no.
  PROPOSE: {
    from: ['PENDING_BARBER', 'PENDING_BARBER_APPROVAL'],
    reached: ['PENDING_CUSTOMER_RESCHEDULE'],
    // The new interval must be as long as the one stored now, cleanup included.
    matches: (row, times) => blockedMinutes(row) !== null &&
      blockedMinutes({ ...row, startTime: times?.newStartTime, endTime: times?.newEndTime }) ===
        blockedMinutes(row),
    write: (id, token, times) => barberService.proposeTime(id, times, token),
    message: () => 'New time sent. Waiting for the customer to answer.',
  },
  START: {
    from: 'CONFIRMED',
    reached: ['IN_PROGRESS'],
    write: (id, token) => barberService.startBooking(id, token),
    message: () => 'The service has started.',
  },
  COMPLETE: {
    from: 'IN_PROGRESS',
    reached: ['COMPLETED'],
    write: (id, token) => barberService.completeBooking(id, token),
    message: () => 'The booking has been completed.',
  },
  NO_SHOW: {
    from: 'CONFIRMED',
    reached: ['NO_SHOW'],
    write: (id, token) => barberService.markNoShow(id, token),
    message: () => 'Marked as no-show.',
  },
};

async function perform(name, bookingId, token, reason) {
  const action = ACTIONS[name];
  const account = session();
  if (account === null) return signedOut();
  let before;
  try {
    before = await readRequest(bookingId, token);
  } catch (error) {
    return failure(messageOf(error, 'Unable to check this booking. Nothing was sent.'));
  }
  if ((name === 'ACCEPT' || name === 'REJECT') && requestWindow(before).unknown) {
    try { before = await readRequest(bookingId, token); } catch { /* the first copy still blocks the write */ }
  }
  if (session() !== account) return signedOut();
  // A timed request goes on to payment; an off-peak one is already paid.
  const reached = name !== 'ACCEPT' ? action.reached
    : [before.status === 'PENDING_BARBER_APPROVAL' ? 'CONFIRMED' : 'PENDING_CUSTOMER'];
  const answering = name === 'ACCEPT' || name === 'REJECT';
  const allowed = answering ? requestWindow(before).open
    : [].concat(action.from).includes(before.status) &&
      (name !== 'PROPOSE' || requestWindow(before).open);
  if (!allowed) {
    if (answering && requestWindow(before).unknown) {
      return failure('The answering deadline could not be read. Nothing was sent. Refresh and try again.',
        { status: before.status, stale: true });
    }
    return failure('This booking has changed. It is now ' + before.status.replace(/_/g, ' ').toLowerCase() + '.',
      { status: before.status, stale: true });
  }

  if (action.matches && !action.matches(before, reason)) {
    return failure('The booked time changed or could not be read. Nothing was sent. Open the panel again.',
      { status: before.status, stale: true });
  }

  let response;
  let problem;
  try {
    response = await action.write(bookingId, token, reason);
  } catch (error) {
    problem = error;
  }

  const data = response?.data;
  if (!problem && response?.success === true) {
    if (bookingIdOf(data) === bookingId && reached.includes(data.status)) {
      return done(data.status, action.message(data.status),
        { holdExpiresAt: data.holdExpiresAt, pointsAwarded: data.pointsAwarded });
    }
  }

  // Missing details, a refusal or a lost reply: read the booking again. Never resend.
  let after = null;
  try { after = await readRequest(bookingId, token); } catch { /* handled below */ }
  const confirmed = !problem ? response?.success === true : unknownOutcome(problem);
  if (confirmed && after && reached.includes(after.status)) {
    return done(after.status, action.message(after.status), { holdExpiresAt: after.holdExpiresAt });
  }
  // The booking moved somewhere else in the meantime: show it, claim nothing.
  if (confirmed && after && after.status !== before.status) {
    return failure('This booking is now ' + after.status.replace(/_/g, ' ').toLowerCase() + '. Refresh to check it.',
      { status: after.status, stale: true });
  }
  const message = problem && !unknownOutcome(problem)
    ? messageOf(problem, 'The server refused this action.')
    : response?.success === false
      ? messageOf({ response: { data: response } }, 'The server refused this action.')
      : 'The server did not confirm this action. Check the booking before trying again.';
  return failure(message, {
    status: after?.status,
    code: problem?.response?.data?.error?.code,
    uncertain: !after,
  });
}

export async function barberAction(name, bookingId, token, reason) {
  if (!token) return failure('Authentication required.');
  if (!bookingId) return failure('This booking could not be identified.');
  if (name === 'REJECT' && String(reason || '').trim().length < 3) {
    return failure('Enter a reason of at least 3 characters.');
  }
  if (busy.has(bookingId)) return failure('This booking is already being updated.', { busy: true });
  busy.add(bookingId);
  try {
    return await perform(name, bookingId, token, typeof reason === 'string' ? reason.trim() : reason);
  } finally {
    busy.delete(bookingId);
  }
}
