import bcrypt from "bcrypt";
import * as repo from "../../repository/accountDeletionRepository.js";
import { revokeAllByUserId } from "../../repository/authTokenRepository.js";
import { CUSTOMER_ACTIVE_STATUSES } from "../../config/bookingRules.js";
import { ROLES } from "../../config/role.js";
import { karachiDateString } from "../../utils/karachiTime.js";

export const deleteAccount = async (userId, password) => {
  const user = await repo.findUserWithPassword(userId);
  if (!user) throw new Error("USER_NOT_FOUND");
  if (user.roles?.includes(ROLES.ADMIN)) throw new Error("ADMIN_NOT_ALLOWED");
  if (!(await bcrypt.compare(password, user.password))) throw new Error("INVALID_PASSWORD");

  const branchIds = await repo.findOwnedBranchIds(user._id);
  // A registered barber leaves the team first; the owner removes them.
  if (await repo.worksAtAnotherSalon(user._id, branchIds)) throw new Error("BARBER_IN_SALON");
  // Nobody is left waiting for someone who is gone: open appointments come first.
  const open = await repo.countOpenBookings({
    userId: user._id,
    branchIds,
    statusNames: CUSTOMER_ACTIVE_STATUSES,
    from: new Date(`${karachiDateString(new Date())}T00:00:00.000Z`),
  });
  if (open) throw new Error("ACTIVE_BOOKINGS");

  const now = new Date();
  await repo.closeQueueEntries({ userId: user._id, branchIds }, now);
  if (branchIds.length) await repo.softDeleteSalons(branchIds, now);
  await repo.softDeleteBarberProfile(user._id, now);
  await repo.softDeleteUser(user._id, now);
  await revokeAllByUserId(user._id);
};
