import { karachiDate, karachiTime, time12 } from './bookingUtils';

const days = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];

export function hoursLabel(hours, now = Date.now()) {
  const day = days[new Date(karachiDate(now)).getUTCDay()];
  const entry = hours?.find(row => row?.dayOfWeek === day);
  if (entry?.isClosed) return 'Closed today';
  if (!entry?.openTime || !entry.closeTime) return 'View hours';
  const time = karachiTime(now);
  const { openTime, closeTime } = entry;
  const short = value => time12(value).replace(':00 ', ' ');
  if (closeTime <= openTime) return short(openTime) + ' – ' + short(closeTime);
  if (time < openTime) return 'Opens at ' + short(openTime);
  return time < closeTime ? 'Open until ' + short(closeTime) : 'Closed now';
}
