import { useEffect } from 'react';

import { getBarberSocket } from '../../services/barberSocket';
import useNotificationStore from '../../store/useNotificationStore';
import { toast } from '../../utils/toast';

// The barber's answer is announced on whichever screen the customer is on.
const TONES = {
  BOOKING_ACCEPTED: 'success',
  BOOKING_CONFIRMED: 'success',
  BOOKING_REJECTED: 'warning',
  OFF_PEAK_REJECTED: 'warning',
  BOOKING_TIMEOUT: 'warning',
  BOOKING_EXPIRED: 'warning',
};

export default function BookingNoticeToast() {
  useEffect(() => {
    let socket = null;

    const onNotice = response => {
      const notice = response?.success === true && response.data;
      if (!notice) return;
      useNotificationStore.getState().fetchUnreadCount();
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
  }, []);

  return null;
}
