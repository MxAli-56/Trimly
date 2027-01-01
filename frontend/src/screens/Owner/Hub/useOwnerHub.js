import { useCallback, useEffect, useRef, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { AppState } from 'react-native';
import useAuthStore from '../../../store/useAuthStore';
import useReviewPage, { useReviewSalon } from '../../../hooks/useReviewPage';
import { teamDay, dailyEarnings } from '../../../services/ownerHubService';
import salonService from '../../../services/salonService';
import { accountOf, karachiDate, karachiTime } from '../../../utils/bookingUtils';
import { serverNow } from '../../../utils/serverClock';
import { publicPhotos } from '../../../utils/salonMap';

export default function useOwnerHub() {
  const account = useAuthStore(accountOf);
  const salon = useReviewSalon();
  const { branchId } = salon;
  const feedback = useReviewPage('owner', branchId, 3);
  const focused = useIsFocused();
  const [now, setNow] = useState(serverNow);
  const day = karachiDate(now);
  const scope = [account, branchId, day].join('/');
  const [state, setState] = useState({});
  const [refreshing, setRefreshing] = useState(false);
  const reading = useRef(0);

  const load = useCallback(async () => {
    if (!account || !branchId || !focused) return;
    const number = ++reading.current;
    const current = () => number === reading.current && accountOf(useAuthStore.getState()) === account;
    const token = useAuthStore.getState().token;
    const show = patch => {
      if (current()) setState(old => ({ ...(old.scope === scope ? old : { scope }), ...patch }));
    };
    show({ scheduleLoading: true, scheduleError: '', earningsError: false });
    await Promise.all([
      teamDay({ ownerId: account, branchId }, day, current)
        .then(data => show({ ...data, scheduleLoading: false }))
        .catch(() => show({ scheduleLoading: false, schedule: [], bookings: null, available: null,
          cancelled: null, scheduleError: 'Could not load today’s bookings.' })),
      dailyEarnings(token, branchId, day)
        .then(earnings => show({ earnings })).catch(() => show({ earnings: null, earningsError: true })),
      salonService.getSalonDetails(branchId, token)
        .then(data => show({ cover: publicPhotos({ coverPhoto: data?.coverPhoto })[0] }))
        .catch(() => show({ cover: null })),
    ]);
  }, [account, branchId, day, focused, scope]);

  useEffect(() => {
    if (!focused) return;
    setNow(serverNow());
    load();
    const timer = setInterval(() => setNow(serverNow()), 30000);
    const listener = AppState?.addEventListener('change', status => {
      if (status === 'active') {
        setNow(serverNow());
        load();
      }
    });
    return () => { clearInterval(timer); listener?.remove(); reading.current++; };
  }, [focused, load]);

  const refresh = async () => {
    setRefreshing(true);
    setNow(serverNow());
    try { await Promise.all([load(), feedback.reload(), salon.load()]); }
    finally { setRefreshing(false); }
  };

  const active = salon.salons.find(row => row._id === branchId);
  const data = state.scope === scope ? state : {};
  return {
    ...data, ownerId: account, schedule: data.schedule || [], time: karachiTime(now),
    scheduleLoading: !!branchId && data.scheduleLoading !== false,
    reviews: feedback.reviews, reviewSalon: active?.name,
    salons: salon.salons, activeId: branchId, activeName: active?.name || '',
    salonsLoading: salon.loading, salonsError: salon.error,
    selectSalon: salon.select, reloadSalons: salon.load,
    reviewsLoading: salon.loading || feedback.loading, reviewsConfigured: !!branchId,
    reviewsError: salon.error || feedback.error, retryReviews: salon.error ? salon.load : feedback.reload,
    refreshing, refresh, retrySchedule: load,
  };
}
