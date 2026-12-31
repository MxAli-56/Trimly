import { endedAt } from "../../utils/completedBooking.js";
import mongoose from "mongoose";
import Status from "../../model/statusModel.js";
import * as barberProfileRepository from "../../repository/barberProfileRepository.js";
import * as barberScheduleRepository from "../../repository/barberScheduleRepository.js";
import * as barberLeaveRepository from "../../repository/barberLeaveRepository.js";
import * as bookingRepository from "../../repository/bookingRepository.js";
import * as barberBreakRepository from "../../repository/barberBreakRepository.js";
import { calculateRisksForCustomers, attachRisk } from "../customer/riskStoreService.js";

export const getBarberDailyTimeline = async (barberUserId, dateString) => {
  const profile =
    await barberProfileRepository.findProfileByUserId(barberUserId);
  if (!profile) throw new Error("PROFILE_NOT_FOUND");

  if (profile.unavailableFrom && profile.unavailableTo) {
    const fromStr = new Date(profile.unavailableFrom)
      .toISOString()
      .slice(0, 10);
    const toStr = new Date(profile.unavailableTo).toISOString().slice(0, 10);

    if (dateString >= fromStr && dateString <= toStr) {
      return {
        date: dateString,
        isWorkingDay: false,
        isUnavailable: true,
        unavailableFrom: fromStr,
        unavailableTo: toStr,
        unavailabilityReason:
          profile.unavailabilityReason || "Marked unavailable by salon owner",
        timeline: [],
      };
    }
  }

  const [year, month, day] = dateString.split("-").map(Number);
  const dateObj = new Date(Date.UTC(year, month - 1, day));
  const days = [
    "SUNDAY",
    "MONDAY",
    "TUESDAY",
    "WEDNESDAY",
    "THURSDAY",
    "FRIDAY",
    "SATURDAY",
  ];
  const dayOfWeek = days[dateObj.getUTCDay()];

  const schedule = await barberScheduleRepository.findScheduleByDay(
    profile._id,
    dayOfWeek,
  );
  if (!schedule || !schedule.isWorkingDay) {
    return { date: dateString, isWorkingDay: false, timeline: [] };
  }

  const leaves = await barberLeaveRepository.findLeavesByProfileId(profile._id);
  const dayLeaves = leaves.filter(
    (l) => new Date(l.leaveDate).toISOString().split("T")[0] === dateString,
  );

  const breaks = await barberBreakRepository.findBreaksByDate(
    profile._id,
    dateString,
  );

  const bookings = await bookingRepository.findActiveBookingsForDay(
    barberUserId,
    dateString,
  );

  const risks = await calculateRisksForCustomers(
    bookings.map((b) => b.customerId?._id),
  );

  // --- NEW EVENT-BASED LOGIC STARTS HERE ---
  const parseTime = (timeStr) => {
    const [h, m] = timeStr.split(":").map(Number);
    return h * 60 + m;
  };

  const formatTime = (mins) => {
    return `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
  };

  const [startHour, startMin] = schedule.startTime.split(":").map(Number);
  const [endHour, endMin] = schedule.endTime.split(":").map(Number);
  const startLimit = startHour * 60 + startMin;
  const endLimit = endHour * 60 + endMin;

  const sortedBookings = [...bookings].sort(
    (a, b) => parseTime(a.startTime) - parseTime(b.startTime),
  );
  const sortedLeaves = [...dayLeaves].sort(
    (a, b) => parseTime(a.startTime) - parseTime(b.startTime),
  );

  // The weekly break of the schedule is as real as one the barber added today.
  const weeklyBreak =
    schedule.breakStart && schedule.breakEnd
      ? [{ startTime: schedule.breakStart, endTime: schedule.breakEnd, reason: "Scheduled break" }]
      : [];

  // Merge bookings + leaves into one sorted events list
  const events = [
    ...sortedBookings.map((b) => ({
      start: parseTime(b.startTime),
      // Finished early: the half hours after it are free again.
      end: Math.max(parseTime(endedAt(b)), parseTime(b.startTime) + 1),
      render: () => ({
        time: formatTime(parseTime(b.startTime)),
        status: b.statusId.name,
        bookingId: b._id,
        customerName: b.customerId?.name || "Customer",
        customerPhoto: b.customerId?.profilePhoto || null,
        services: b.services.map((s) => s.name).join(", "),
        endTime: b.endTime,
        riskScore: risks.get(String(b.customerId?._id))?.score ?? null,
        riskLevel: risks.get(String(b.customerId?._id))?.level ?? null,
        riskFactors: risks.get(String(b.customerId?._id))?.factors ?? null,
      }),
    })),
    ...sortedLeaves.map((l) => ({
      start: parseTime(l.startTime),
      end: parseTime(l.endTime),
      render: () => ({
        time: formatTime(parseTime(l.startTime)),
        status: "ON_LEAVE",
      }),
    })),
    ...[...weeklyBreak, ...breaks].map((brk) => ({
      start: parseTime(brk.startTime),
      end: parseTime(brk.endTime),
      render: () => ({
        time: formatTime(parseTime(brk.startTime)),
        status: "ON_BREAK",
        reason: brk.reason,
        endTime: brk.endTime,
      }),
    })),
  ];
  events.sort((a, b) => a.start - b.start);

  // The day in half hours. A booking, leave or break fills every half hour it covers.
  const STEP = 30;
  const timeline = [];
  let cursor = startLimit;
  let eventIdx = 0;

  // Loop through the day
  while (cursor < endLimit) {
    const nextEvent = events[eventIdx];

    // Skip events that have already ended
    if (nextEvent && cursor >= nextEvent.end) {
      eventIdx++;
      continue;
    }

    if (nextEvent && cursor >= nextEvent.start) {
      // Show the booking/leave at its actual start time
      const entry = nextEvent.render();
      timeline.push(entry);
      const until = Math.min(nextEvent.end, endLimit);
      for (let time = (Math.floor(nextEvent.start / STEP) + 1) * STEP; time < until; time += STEP) {
        // The risk note belongs to the booking once, not to each of its half hours.
        const { riskScore, riskLevel, riskFactors, ...rest } = entry;
        timeline.push({ ...rest, time: formatTime(time) });
      }
      cursor = nextEvent.end;
      eventIdx++;
    } else {
      const roundedCursor = Math.ceil(cursor / STEP) * STEP;

      if (nextEvent && roundedCursor >= nextEvent.start) {
        // Not enough room before the event, just move to it
        cursor = nextEvent.start;
        continue;
      }
      if (roundedCursor >= endLimit) break;

      timeline.push({ time: formatTime(roundedCursor), status: "AVAILABLE" });
      cursor = roundedCursor + STEP;
      if (nextEvent) cursor = Math.min(nextEvent.start, cursor);
    }
  }
  // --- NEW EVENT-BASED LOGIC ENDS HERE ---

  return {
    date: dateString,
    isWorkingDay: true,
    workingHours: { start: schedule.startTime, end: schedule.endTime },
    totalBookings: bookings.length,
    timeline,
  };
};

export const getBarberUpcomingBookings = async (barberUserId, query = {}) => {
  if (!mongoose.isValidObjectId(barberUserId))
    throw new Error("INVALID_BARBER_ID");

  const page = Number(query.page ?? 1);
  const limit = Number(query.limit ?? 10);

  if (
    !Number.isInteger(page) ||
    page < 1 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100
  ) {
    throw new Error("INVALID_PAGINATION");
  }

  const confirmedStatus = await Status.findOne({
    type: "BOOKING",
    name: "CONFIRMED",
    deletedAt: null,
  }).select("_id");

  if (!confirmedStatus) {
    throw new Error("CONFIRMED_STATUS_NOT_FOUND");
  }

  const statusIds = [confirmedStatus._id];

  const now = new Date();
  const karachiDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const currentTime = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Karachi",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(now);

  const result = await bookingRepository.findUpcomingBookingsByBarber(
    barberUserId,
    karachiDate,
    currentTime,
    statusIds,
    { page, limit },
  );

  // Inject Risk Scores into upcoming bookings
  const bookingsWithRisk = await attachRisk(result.bookings);

  return { ...result, bookings: bookingsWithRisk };
};

export const getCompletedBookings = async (barberUserId, query = {}) => {
  const page = Number(query.page ?? 1);
  const limit = Number(query.limit ?? 10);
  return await bookingRepository.findCompletedBookingsByBarber(barberUserId, {
    page,
    limit,
  });
};

export const getTodayAppointments = async (barberUserId) => {
  const now = new Date();
  const todayDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);

  const bookings = await bookingRepository.findTodayBookingsByBarber(
    barberUserId,
    todayDate,
  );

  // Inject Risk Scores into today's appointments
  const appointmentsWithRisk = await attachRisk(bookings);

  return {
    date: todayDate,
    total: bookings.length,
    appointments: appointmentsWithRisk,
  };
};