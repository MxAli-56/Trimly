import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import ownerStaffService from '../../../services/ownerStaffService';
import salonService from '../../../services/salonService';
export { hoursLabel } from '../../../utils/ownerHours';

export default function useProfileSummary(ownerId, branchId, token) {
  const scope = ownerId + '/' + branchId;
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion(n => n + 1), []);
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
    show({ teamLoading: true, servicesLoading: true });
    ownerStaffService.getBarbers({ ownerId, branchId })
      .then(result => show({ teamLoading: false, total: result.total })).catch(() => show({ teamLoading: false, total: null }));
    salonService.getSalonServices(branchId, token)
      .then(rows => show({ servicesLoading: false, services: Array.isArray(rows) ? rows.filter(row => row.isActive === true) : null }))
      .catch(() => show({ servicesLoading: false, services: null }));
    return () => { live = false; clearInterval(timer); };
  }, [ownerId, branchId, token, scope, version]));
  const summary = state.scope === scope ? state : {};
  const loading = !!(summary.teamLoading || summary.servicesLoading);
  const missing = [summary.total === null && 'team size', summary.services === null && 'services'].filter(Boolean);
  return { ...summary, now, reload, loading,
    error: !loading && missing.length ? 'Could not load ' + missing.join(' and ') + '.' : '' };
}
