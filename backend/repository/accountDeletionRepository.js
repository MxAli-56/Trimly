// Soft delete of an account and what hangs off it. Nothing is removed from the database.
import User from "../model/userModel.js";
import Booking from "../model/bookingModel.js";
import Status from "../model/statusModel.js";
import Branch from "../model/branchModel.js";
import BarberProfile from "../model/barberProfileModel.js";
import BookingQueue from "../model/bookingQueueModel.js";

export const findUserWithPassword = (userId) =>
  User.findOne({ _id: userId, deletedAt: null }).select("+password roles");

export const findOwnedBranchIds = async (ownerId) =>
  Branch.distinct("_id", { ownerId, deletedAt: null });

// A barber still on the team of someone else's salon. An owner's own salons go
// with their account, so working there does not count.
export const worksAtAnotherSalon = async (userId, ownBranchIds) => {
  const profile = await BarberProfile.findOne({
    userId,
    deletedAt: null,
    currentBranchId: { $ne: null, $nin: ownBranchIds },
  }).select("currentBranchId");
  if (!profile) return false;
  return Boolean(await Branch.exists({ _id: profile.currentBranchId, deletedAt: null }));
};

// Appointments from today on that still expect this person or their salons.
export const countOpenBookings = async ({ userId, branchIds, statusNames, from }) => {
  const statuses = await Status.find({ type: "BOOKING", name: { $in: statusNames } }).select("_id");
  return Booking.countDocuments({
    $or: [{ customerId: userId }, { barberId: userId }, { branchId: { $in: branchIds } }],
    statusId: { $in: statuses.map((s) => s._id) },
    bookingDate: { $gte: from },
    deletedAt: null,
  });
};

export const closeQueueEntries = async ({ userId, branchIds }, now) => {
  const [waiting, expired] = await Promise.all(
    ["WAITING", "EXPIRED"].map((name) => Status.findOne({ type: "QUEUE", name })),
  );
  if (!waiting || !expired) return;
  await BookingQueue.updateMany(
    {
      $or: [{ customerId: userId }, { barberId: userId }, { branchId: { $in: branchIds } }],
      statusId: waiting._id,
      deletedAt: null,
    },
    { $set: { statusId: expired._id, deletedAt: now } },
  );
};

export const softDeleteSalons = async (branchIds, now) => {
  await Branch.updateMany({ _id: { $in: branchIds } }, { $set: { deletedAt: now, isOpen: false } });
  // The barbers who worked there are free to join another salon.
  await BarberProfile.updateMany(
    { currentBranchId: { $in: branchIds } },
    { $set: { currentBranchId: null } },
  );
};

export const softDeleteBarberProfile = (userId, now) =>
  BarberProfile.updateMany({ userId, deletedAt: null }, { $set: { deletedAt: now, isAvailable: false } });

export const softDeleteUser = (userId, now) =>
  User.updateOne({ _id: userId }, { $set: { deletedAt: now, pushTokens: [] } });
