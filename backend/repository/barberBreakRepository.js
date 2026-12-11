import BarberBreak from "../model/barberBreakModel.js";

export const createBreakRecord = async (data) => {
  return await BarberBreak.create(data);
};

export const findBreaksByDate = async (barberProfileId, dateString) => {
  const dateStart = new Date(`${dateString}T00:00:00.000Z`);
  const dateEnd = new Date(dateStart.getTime() + 24 * 60 * 60 * 1000);

  return await BarberBreak.find({
    barberProfileId,
    breakDate: { $gte: dateStart, $lt: dateEnd },
    deletedAt: null,
  }).lean();
};