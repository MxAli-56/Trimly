const test = require('node:test');
const assert = require('node:assert/strict');
const { loader } = require('./support/ui.cjs');

const day = '2027-01-01';
const scope = { ownerId: 'owner', branchId: 'salon' };
const service = (staff, report) => loader({
  'services/ownerStaffService': staff,
  'services/statisticsService': { getSalonStatistics: async () => report },
})('services/ownerHubService');

test('Hub uses the final Pakistan day, never weekly totals or a different salon', async () => {
  const report = {
    branchId: 'salon', period: 'week', summary: { totalRevenue: 8750 },
    revenueTrend: Array(7).fill({ label: 'Fri', revenue: 1250 }),
  };
  const { dailyEarnings } = service({}, report);
  assert.equal(await dailyEarnings('token', 'salon', day), 1250);
  await assert.rejects(dailyEarnings('token', 'other', day));
  await assert.rejects(dailyEarnings('token', 'salon', '2027-01-02'));
  report.chartIssue = 'MISMATCH';
  await assert.rejects(dailyEarnings('token', 'salon', day));
});

test('Hub combines paged staff bookings in Karachi order and stops at yesterday', async () => {
  const requests = [];
  const visit = (_id, startTime, name = 'CONFIRMED', bookingDate = '2026-12-31T19:00:00Z') =>
    ({ _id, startTime, status: { name }, bookingDate });
  const { teamDay } = service({
    getBarbers: async (s, page) => {
      assert.deepEqual(s, scope);
      return { barbers: [{ _id: page, name: 'Barber ' + page, isAvailable: page === 1 }], totalPages: 2 };
    },
    getBookingPage: async (s, id, page) => {
      requests.push([id, page]);
      if (id === 2) return { totalPages: 1, bookings: [visit('b', '9:00'), visit('c', '8:30', 'CANCELLED')] };
      if (page === 1) return { totalPages: 3, bookings: [visit('tomorrow', '11:00', 'CONFIRMED', '2027-01-01T19:00:00Z')] };
      return { totalPages: 3, bookings: [visit('a', '10:00'), visit('old', '12:00', 'COMPLETED', '2026-12-31T18:59:00Z')] };
    },
  });
  const data = await teamDay(scope, day, () => true);
  assert.equal(requests.length, 3);
  assert.deepEqual(data.schedule.map(b => b._id), ['c', 'b', 'a']);
  assert.equal(data.schedule[2].barberName, 'Barber 1');
  assert.equal(data.schedule[2].barberProfileId, 1);
  assert.equal(data.schedule[2].bookingDate, '2026-12-31T19:00:00Z');
  assert.equal(data.available, '1/2');
  assert.equal(data.bookings, 2);
  assert.equal(data.cancelled, 1);
});

test('a missing barber response cannot produce a partial daily total', async () => {
  const { teamDay } = service({
    getBarbers: async () => ({ barbers: [{ _id: 'x' }], totalPages: 1 }),
    getBookingPage: async () => { throw new Error('offline'); },
  });
  await assert.rejects(teamDay(scope, day, () => true), /offline/);
});
