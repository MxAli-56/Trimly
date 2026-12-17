import { useEffect } from 'react';
import { AppState, Vibration } from 'react-native';

import { getBarberSocket } from '../services/barberSocket';
import useBarberStore from '../store/useBarberStore';

// Listens for new customer booking requests for the whole barber app,
// not just the dashboard. It keeps trying until the socket exists and
// re-attaches if the socket is replaced after a reconnect or re-login.
export default function useBarberIncomingRequests() {
  useEffect(() => {
    let socket = null;

    // Saved notifications and reconnects recover requests missed while away.
    const recover = () => {
      useBarberStore.getState().syncPendingRequests?.()?.catch?.(() => {});
    };

    const onRequest = (booking) => {
      useBarberStore.getState().setIncomingBookingRequest(booking);
      Vibration.vibrate([0, 300, 150, 300]);
    };

    const events = {
      'booking:new-request': onRequest,
      new_notification: recover,
      connect: recover,
    };

    const detach = () => {
      Object.entries(events).forEach(([name, handler]) => socket?.off(name, handler));
      socket = null;
    };

    const sync = () => {
      const current = getBarberSocket();

      if (current === socket) return;

      detach();

      if (current) {
        socket = current;
        Object.entries(events).forEach(([name, handler]) => socket.on(name, handler));
      }
    };

    sync();
    recover();
    const timer = setInterval(sync, 2000);
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') recover();
    });

    return () => {
      clearInterval(timer);
      appState?.remove?.();
      detach();
    };
  }, []);
}
