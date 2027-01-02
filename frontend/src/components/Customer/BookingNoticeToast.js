import React, { useCallback, useEffect, useState } from 'react';

import { getBarberSocket } from '../../services/barberSocket';
import bookingService from '../../services/bookingService';
import { reviewAction } from '../../services/reviewService';
import useAuthStore from '../../store/useAuthStore';
import useNotificationStore from '../../store/useNotificationStore';
import { accountOf } from '../../utils/bookingUtils';
import { toast } from '../../utils/toast';
import ReviewEditor from '../shared/ReviewEditor';

// The barber's answer is announced on whichever screen the customer is on.
const TONES = {
  BOOKING_ACCEPTED: 'success',
  BOOKING_CONFIRMED: 'success',
  BOOKING_REJECTED: 'warning',
  OFF_PEAK_REJECTED: 'warning',
  BOOKING_TIMEOUT: 'warning',
  BOOKING_EXPIRED: 'warning',
};

// A visit that ended while the app was closed is still asked about for this long.
const RECENT = 24 * 60 * 60 * 1000;

// Kept outside the component: paying a deposit rebuilds the customer screens, and that must not ask
// again about an older visit as if the app had just been opened.
const asked = new Set();
const openingChecked = new Set();

export default function BookingNoticeToast() {
  const account = useAuthStore(accountOf);
  // The completed visit the "Rate your visit" popup is about.
  const [visit, setVisit] = useState(null);

  // Asks once per visit. Only the server's own list says whether it can be reviewed.
  const askToRate = useCallback(async bookingId => {
    const { token } = useAuthStore.getState();
    if (!token) return;
    try {
      const reply = await bookingService.getPastBookings(token, 1, 10);
      if (accountOf(useAuthStore.getState()) !== account) return;
      const rows = reply?.bookings || [];
      const found = rows.find(row => reviewAction(row) === 'create' && !asked.has(row._id) &&
        (bookingId ? row._id === bookingId : Date.now() - Date.parse(row.completedAt) < RECENT));
      if (!found) return;
      asked.add(found._id);
      setVisit(found);
    } catch { /* The visit can still be rated from Bookings. */ }
  }, [account]);

  useEffect(() => {
    setVisit(null);
    if (openingChecked.has(account)) return;
    openingChecked.add(account);
    askToRate();
  }, [askToRate, account]);

  useEffect(() => {
    let socket = null;

    const onNotice = response => {
      const notice = response?.success === true && response.data;
      if (!notice) return;
      useNotificationStore.getState().fetchUnreadCount();
      if (notice.type === 'BOOKING_COMPLETED') askToRate(String(notice.bookingId || notice.data?.bookingId));
      const tone = TONES[notice.type];
      if (tone) toast[tone](notice.message || notice.title, 6000);
    };

    // The socket may not exist yet, or may be replaced after a reconnect.
    const sync = () => {
      const current = getBarberSocket();
      if (current === socket) return;
      socket?.off('new_notification', onNotice);
      socket = current;
      socket?.on('new_notification', onNotice);
    };

    sync();
    const timer = setInterval(sync, 2000);
    return () => {
      clearInterval(timer);
      socket?.off('new_notification', onNotice);
    };
  }, [askToRate]);

  if (!visit) return null;
  const close = () => setVisit(null);
  return <ReviewEditor key={visit._id} account={account} booking={visit} close={close} refresh={close} saved={close} />;
}
