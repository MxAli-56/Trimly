import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import ownerStaffService from '../../../services/ownerStaffService';
import salonService from '../../../services/salonService';
import { karachiDate, karachiTime, time12 } from '../../../utils/bookingUtils';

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

export default function useProfileSummary(ownerId, branchId, token) {
  const scope = ownerId + '/' + branchId;
  const [state, setState] = useState({});
  const [now, setNow] = useState(Date.now);
  useFocusEffect(useCallback(() => {
    if (!ownerId || !branchId || !token) return;
    let live = true;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 60000);
    // Optional counts must never block the profile or appear under another salon.
    const show = patch => {
      if (live) setState(old => ({ ...(old.scope === scope ? old : { scope }), ...patch }));
    };
    ownerStaffService.getBarbers({ ownerId, branchId })
      .then(result => show({ total: result.total })).catch(() => show({ total: null }));
    salonService.getSalonServices(branchId, token)
      .then(rows => show({ services: Array.isArray(rows) ? rows.filter(row => row.isActive === true) : null }))
      .catch(() => show({ services: null }));
    return () => { live = false; clearInterval(timer); };
  }, [ownerId, branchId, token, scope]));
  return { ...(state.scope === scope ? state : {}), now };
}
