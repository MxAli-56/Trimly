import { create } from 'zustand';

import useAuthStore from './useAuthStore';
import statisticsService from '../services/statisticsService';
import { accountOf, idOf } from '../utils/bookingUtils';
import { messageOf } from '../utils/responseUtils';
import { supports } from '../utils/featureFlags';
import { isOperatingSalon } from '../utils/salonApplication';

// The signed-in owner's salons and the one chosen, shared by every owner screen.
// Salon ids come only from GET /api/owner/salons; none is guessed or borrowed.
let pending = null;

const empty = { salons: [], selectedId: '', loading: false, loaded: false, error: '', errorKind: '' };

export const activeSalonId = ({ salons, selectedId }) => {
  if (salons.length === 1) return idOf(salons[0]);
  return salons.some((salon) => idOf(salon) === selectedId) ? selectedId : '';
};

const useOwnerSalonStore = create((set, get) => ({
  ...empty,

  load: () => {
    const { token } = useAuthStore.getState();
    if (!token) return Promise.resolve();
    const account = accountOf(useAuthStore.getState());
    if (pending?.account === account) return pending.run;

    const current = () => accountOf(useAuthStore.getState()) === account;
    set({ loading: true, error: '' });

    const run = statisticsService.getOwnerSalons(token)
      .then((salons) => {
        if (!current()) return;
        // With salon registration on, only explicitly approved rows may operate; anything
        // else (pending, draft, rejected, deleted, no status) is never selectable.
        if (!Array.isArray(salons)) throw new Error('Unexpected response. Please refresh.');
        const usable = salons.filter((salon) => idOf(salon) && (!supports('salonOnboarding') || isOperatingSalon(salon)));
        const keep = usable.some((salon) => idOf(salon) === get().selectedId);
        set({ salons: usable, selectedId: keep ? get().selectedId : '', loading: false, loaded: true, error: '', errorKind: '' });
      })
      .catch((error) => {
        if (!current()) return;
        const status = error?.response?.status;
        set({ salons: [], selectedId: '', loading: false, loaded: false,
          errorKind: status === 401 || status === 403 ? 'denied' : 'transient',
          error: messageOf(error, 'Your salons could not be loaded.') });
      })
      .finally(() => {
        if (pending?.run === run) pending = null;
      });
    pending = { account, run };
    return run;
  },

  select: (salonId) => {
    if (get().salons.some((salon) => idOf(salon) === salonId)) set({ selectedId: salonId });
  },

  reset: () => {
    pending = null;
    set(empty);
  },
}));

// The salon id for a request, or an explanation of why there is none.
export async function requireSalon() {
  const store = useOwnerSalonStore;
  if (!store.getState().loaded) await store.getState().load();
  const state = store.getState();
  const id = activeSalonId(state);
  if (id) return id;
  if (state.error) throw new Error('Your salons could not be loaded. ' + state.error);
  throw new Error(state.salons.length ? 'Choose a salon first.' : 'No salon is registered to this account.');
}

// One account never sees another's salons.
useAuthStore.subscribe?.((state, previous) => {
  if (accountOf(state) !== accountOf(previous)) useOwnerSalonStore.getState().reset();
});

export default useOwnerSalonStore;
