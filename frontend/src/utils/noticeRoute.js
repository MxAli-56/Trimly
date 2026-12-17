import { supports } from './featureFlags';

const bookingEvents = [
  'BOOKING_CONFIRMED', 'APPOINTMENT_REMINDER_1H', 'APPOINTMENT_REMINDER_2H',
  'APPOINTMENT_REMINDER_24H', 'QUEUE_PROMOTED',
  // A refused or lapsed request opens its current state, where rebooking is offered.
  'BOOKING_REJECTED', 'BOOKING_TIMEOUT', 'OFF_PEAK_REJECTED', 'OFF_PEAK_CANCELLED',
];
const barberRequests = ['BOOKING_REQUEST', 'NEW_BOOKING_REQUEST', 'BOOKING_PENDING', 'OFF_PEAK_REQUEST'];
// In the same order RootNavigator uses to choose a home screen.
const supportedRoles = ['SALON_OWNER', 'BARBER', 'CUSTOMER'];
export const roleRoots = { Owner: 'SALON_OWNER', Barber: 'BARBER', Customer: 'CUSTOMER' };

export const validId = id => typeof id === 'string' && /^[a-f0-9]{24}$/i.test(id);
export const accountId = user => user?._id || user?.id;

function readId(value) {
  return value?._id ?? value;
}

// null means ignore the event. A null role means the sender did not name one.
function checkRecipient(data, roles, account) {
  if (!data || !Array.isArray(roles)) return null;
  const extra = data.data;
  const named = [data.recipientRole, extra?.recipientRole].filter(role => role != null);
  const role = named[0] ?? null;
  if (named.some(value => value !== role || !roles.includes(value) ||
      !supportedRoles.includes(value))) return null;
  for (const id of [data.userId, data.recipientId, data.recipientUserId,
    extra?.userId, extra?.recipientId, extra?.recipientUserId]) {
    if (id != null && readId(id) !== account) return null;
  }
  return { role };
}

function inboxRoute(role) {
  if (role === 'SALON_OWNER') {
    return ['Owner', { screen: 'OwnerTabs', params: { screen: 'Hub', params: { m5Notice: { inbox: true } } } }];
  }
  return [role === 'BARBER' ? 'Barber' : 'Customer', { screen: 'Notifications' }];
}

// Inbox rows and Expo data carry the same event in different envelopes.
export function routeForNotice(data, roles, account, inboxOnly = false) {
  const recipient = checkRecipient(data, roles, account);
  if (!recipient) return null;
  const extra = data.data;
  const role = recipient.role ?? (roles.length === 1 ? roles[0] : null);
  if (!role) return null;

  // For BREAK_OVER and queue failures the backend puts a non-booking ID in bookingId.
  const bookingId = readId(data.bookingId ?? extra?.bookingId);
  const validBooking = !inboxOnly && validId(bookingId) &&
    (extra?.bookingId == null || readId(extra.bookingId) === bookingId) &&
    bookingId !== readId(data.queueId) && bookingId !== readId(extra?.queueId);
  const notificationId = data._id ?? data.notificationId;
  const target = { bookingId };
  if (validId(notificationId) && !data.isRead) target.notificationId = notificationId;
  const isBooking = validBooking && bookingEvents.includes(data.type);

  if (role === 'BARBER') {
    return validBooking && barberRequests.includes(data.type)
      ? ['Barber', { screen: 'BookingRequestDetails', params: { bookingId } }]
      : ['Barber', { screen: 'Notifications' }];
  }
  if (role === 'SALON_OWNER') {
    const m5Notice = isBooking && supports('ownerDetails') ? target : { inbox: true };
    return ['Owner', { screen: 'OwnerTabs', params: { screen: 'Hub', params: { m5Notice } } }];
  }
  if (role !== 'CUSTOMER') return null;
  if (!isBooking) return ['Customer', { screen: 'Notifications' }];
  return ['Customer', {
    screen: 'CustomerTabs', params: { screen: 'Bookings', params: { m5Notice: target } },
  }];
}

// An account with several roles and no named role can still open an inbox, never an appointment.
export function routeOrInbox(data, roles, account, { inboxOnly = false, currentRole } = {}) {
  const route = routeForNotice(data, roles, account, inboxOnly);
  if (route) return route;
  const recipient = checkRecipient(data, roles, account);
  if (!recipient || recipient.role !== null) return null;
  const role = supportedRoles.includes(currentRole) && roles.includes(currentRole)
    ? currentRole : supportedRoles.find(value => roles.includes(value));
  return role ? inboxRoute(role) : null;
}
