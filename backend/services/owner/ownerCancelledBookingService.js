import * as bookingRepository from "../../repository/bookingRepository.js";
import { verifyBranchOwnership } from "./ownerSalonBarberService.js";

const LATE = /^LATE_CANCEL:\s*/;

export const getCancelledBookings = async (ownerId, branchId, { page, limit }) => {
  const branch = await verifyBranchOwnership(ownerId, branchId);
  const { bookings, total } = await bookingRepository.findCancelledBookingsByBranch(
    branch._id,
    { page, limit },
  );

  return {
    branchId: String(branch._id),
    page,
    total,
    totalPages: Math.ceil(total / limit),
    bookings: bookings.map((b) => ({
      bookingId: b._id,
      appointmentCode: b.appointmentCode || null,
      customerName: b.customerId?.name || "Customer",
      customerPhone: b.customerId?.phone || null,
      barberName: b.barberId?.name || "Barber",
      services: (b.services || []).map((s) => s.name),
      bookingDate: new Date(b.bookingDate).toISOString().slice(0, 10),
      startTime: b.startTime,
      totalAmount: b.totalAmount,
      reason: (b.cancelReason || "").replace(LATE, ""),
      isLateCancel: LATE.test(b.cancelReason || ""),
      cancelledAt: b.updatedAt,
    })),
  };
};
