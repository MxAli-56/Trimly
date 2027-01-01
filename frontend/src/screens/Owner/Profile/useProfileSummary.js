import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import ownerStaffService from '../../../services/ownerStaffService';
import salonService from '../../../services/salonService';
export { hoursLabel } from '../../../utils/ownerHours';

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
