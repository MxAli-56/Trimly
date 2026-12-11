import * as barberBreakRepository from "../../repository/barberBreakRepository.js";
import * as barberProfileRepository from "../../repository/barberProfileRepository.js";
import * as bookingRepository from "../../repository/bookingRepository.js";

export const takeBreak = async (barberUserId, payload) => {
  const profile =
    await barberProfileRepository.findProfileByUserId(barberUserId);
  if (!profile) throw new Error("PROFILE_NOT_FOUND");

  const { durationMinutes, reason } = payload;

  // 1. Check today's breaks total
  const now = new Date();
  const todayDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);

  const todayBreaks = await barberBreakRepository.findBreaksByDate(
    profile._id,
    todayDate,
  );
  const usedMinutes = todayBreaks.reduce(
    (sum, b) => sum + b.durationMinutes,
    0,
  );
  const dailyBudget = profile.dailyBreakMinutes || 60;

  if (usedMinutes + durationMinutes > dailyBudget) {
    throw new Error("BREAK_LIMIT_EXCEEDED");
  }

  // 2. Check active booking
  const currentTimeStr = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Karachi",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(now);

  const activeBooking = await bookingRepository.findCurrentBooking(
    barberUserId,
    now,
  );
  if (activeBooking) throw new Error("ACTIVE_BOOKING_EXISTS");

  // 3. Calculate end time
  const [h, m] = currentTimeStr.split(":").map(Number);
  const endTotalMin = h * 60 + m + durationMinutes;
  const endTime = `${String(Math.floor(endTotalMin / 60)).padStart(2, "0")}:${String(endTotalMin % 60).padStart(2, "0")}`;

  // 4. Save break
  const newBreak = await barberBreakRepository.createBreakRecord({
    barberProfileId: profile._id,
    breakDate: new Date(`${todayDate}T00:00:00.000Z`),
    startTime: currentTimeStr,
    endTime: endTime,
    durationMinutes: durationMinutes,
    reason: reason,
  });

  return {
    _id: newBreak._id,
    startTime: newBreak.startTime,
    endTime: newBreak.endTime,
    durationMinutes: newBreak.durationMinutes,
    reason: newBreak.reason,
    message: `Break started. You are on break until ${endTime}.`,
  };
};