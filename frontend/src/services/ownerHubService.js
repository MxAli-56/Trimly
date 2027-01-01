import staff from './ownerStaffService';
import statistics from './statisticsService';
import { karachiDate } from '../utils/bookingUtils';

// Weekly bars run from six days ago to today in Pakistan time. The summary spans the whole week.
export async function dailyEarnings(token, branchId, day) {
  const report = await statistics.getSalonStatistics(token, branchId, 'week');
  const bars = report?.revenueTrend;
  const today = bars?.[6];
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(day).getUTCDay()];
  if (report?.chartIssue || report?.period !== 'week' || (report.branchId && report.branchId !== branchId) ||
      bars?.length !== 7 || today?.label !== weekday || !Number.isFinite(today?.revenue)) {
    throw new Error('Daily earnings unavailable.');
  }
  return today.revenue;
}

// The owner API lists each barber's bookings newest first. Stop at the first older date.
async function readDay(scope, barber, day, current) {
  const rows = [];
  for (let page = 1; current(); page++) {
    const result = await staff.getBookingPage(scope, barber._id, page);
    for (const entry of result.bookings) {
      if (!entry._id || !entry.status?.name || !/^\d{1,2}:\d{2}$/.test(entry.startTime)) {
        throw new Error('Invalid booking data.');
      }
      const date = karachiDate(Date.parse(entry.bookingDate));
      if (date < day) return rows;
      if (date !== day) continue;
      rows.push({
        _id: entry._id, barberProfileId: barber._id, bookingDate: entry.bookingDate,
        totalAmount: entry.totalAmount, startTime: entry.startTime.padStart(5, '0'),
        status: entry.status?.name, customerName: entry.customer?.name,
        barberName: barber.name, services: entry.services,
      });
    }
    if (page >= result.totalPages) break;
  }
  return rows;
}

export async function teamDay(scope, day, current) {
  const team = [];
  for (let page = 1; current(); page++) {
    const result = await staff.getBarbers(scope, page);
    team.push(...result.barbers);
    if (page >= result.totalPages) break;
  }

  const visits = new Map();
  let next = 0;
  // Bound simultaneous requests even for a large team.
  async function worker() {
    while (current() && next < team.length) {
      const rows = await readDay(scope, team[next++], day, current);
      for (const row of rows) visits.set(row._id, row);
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, team.length) }, worker));
  const schedule = [...visits.values()].sort((a, b) => a.startTime.localeCompare(b.startTime));
  const available = team.filter(b => b.isAvailable &&
    !(b.unavailableFrom && b.unavailableTo && b.unavailableFrom.slice(0, 10) <= day && b.unavailableTo.slice(0, 10) >= day));
  return {
    schedule, available: available.length + '/' + team.length,
    cancelled: schedule.filter(row => row.status === 'CANCELLED').length,
    bookings: schedule.filter(row => !['REJECTED', 'EXPIRED', 'CANCELLED'].includes(row.status)).length,
  };
}

// The summary is not authority to cancel. Check the salon's live, future-only
// bookings for the selected barber before showing any refund controls.
export async function upcomingVisit(scope, visit) {
  if (!visit?.barberProfileId || !visit.bookingId || !visit.bookingDate || !visit.startTime) {
    throw new Error('Reopen this booking from the Hub.');
  }
  const rows = await staff.upcoming(scope, visit.barberProfileId);
  const row = rows.find(item => item.bookingId === visit.bookingId);
  if (!row || Date.parse(row.bookingDate) !== Date.parse(visit.bookingDate) ||
      row.startTime.padStart(5, '0') !== visit.startTime || !row.barberId ||
      !Number.isFinite(row.depositAmount) || row.depositAmount < 0) {
    throw new Error('This booking changed or can no longer be cancelled. Return to the Hub to refresh.');
  }
  return row;
}
