// A visit that finished early gives the rest of its time back: its end becomes
// the minute it was completed. Times are Karachi wall-clock "HH:mm" strings.
const KARACHI_OFFSET_MS = 5 * 60 * 60 * 1000;

export const endedAt = (booking) => {
  const { actualEndTime, bookingDate, startTime, endTime, statusId } = booking;
  if (statusId?.name !== "COMPLETED" || !actualEndTime || !bookingDate) return endTime;

  const day = new Date(bookingDate).toISOString().slice(0, 10);
  const done = new Date(actualEndTime).getTime();
  if (done >= Date.parse(`${day}T${endTime}:00+05:00`)) return endTime;
  // Completed before it was due to start (an early arrival): nothing is left to hold.
  if (done <= Date.parse(`${day}T${startTime}:00+05:00`)) return startTime;

  return new Date(done + KARACHI_OFFSET_MS).toISOString().slice(11, 16);
};

// Bookings as they take up the barber's time; ones with nothing left are dropped.
export const freeCompletedTime = (bookings) =>
  bookings
    .map((booking) => ({ ...booking, endTime: endedAt(booking) }))
    .filter((booking) => booking.endTime > booking.startTime);
