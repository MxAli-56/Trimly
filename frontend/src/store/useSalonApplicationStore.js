import { create } from 'zustand';

import useAuthStore from './useAuthStore';
import service, { classify, isAmbiguous } from '../services/salonApplicationService';
import { requestId } from '../services/apiRequest';
import { accountOf } from '../utils/bookingUtils';
import { messageOf } from '../utils/responseUtils';
import { STATUS } from '../utils/salonApplication';

// The owner's salon applications. Nothing here runs on mount: a draft is created only by
// begin(), which a deliberate tap calls. Writes (save, upload, submit) run one at a time.
// Each one remembers the account, session and application it was requested for, checks
// again before it runs and after every await, and is dropped if any of them changed.
let listPending = null;
let chain = Promise.resolve();
let creation = null;      // { key, body, uncertain } kept until a creation attempt is settled
let submitting = null;    // { id, run }
let opened = 0;
let generation = 0;       // bumps on sign-out or account change

const empty = { items: [], loaded: false, loading: false, error: '',
  current: null, currentError: '', busy: '', conflict: null, conflictFailed: false };

const session = () => ({ token: useAuthStore.getState().token, account: accountOf(useAuthStore.getState()) });
const enqueue = task => { const run = chain.then(task, task); chain = run.catch(() => {}); return run; };
const stale = () => Object.assign(new Error('This action was cancelled because the application or account changed.'), { stale: true });
const denied = message => Object.assign(new Error(message), { denied: true });
const EDITABLE = [STATUS.DRAFT, STATUS.REJECTED];
const newer = (next, base) => Number.isInteger(next.revision) && Number.isInteger(base.revision) && next.revision > base.revision;

const useSalonApplicationStore = create((set, get) => {
  const mine = account => accountOf(useAuthStore.getState()) === account;
  // Captured when the action is requested.
  const intent = () => ({ ...session(), gen: generation, id: get().current?.id || '' });
  const alive = ctx => mine(ctx.account) && generation === ctx.gen && !!ctx.id && get().current?.id === ctx.id;
  const guard = ctx => { if (!alive(ctx)) throw stale(); };

  const upsert = app => set(state => ({
    items: state.items.some(item => item.id === app.id)
      ? state.items.map(item => (item.id === app.id ? app : item)) : [app, ...state.items],
  }));
  const adopt = app => { upsert(app); set({ current: app, conflict: null, conflictFailed: false, currentError: '' }); return app; };
  const editableNow = base => {
    if (!Number.isInteger(base.revision)) throw denied('The application version is unknown. Reload it first.');
    if (!EDITABLE.includes(base.status) || base.canEdit === false) throw denied('The server does not allow edits to this application right now.');
  };

  // The server copy of one application, for a conflict. A wrong or failed read is shown as such.
  const readConflict = async ctx => {
    try {
      const server = await service.get(session().token, ctx.id);
      if (alive(ctx)) set({ conflict: server, conflictFailed: false });
    } catch {
      if (alive(ctx)) set({ conflict: null, conflictFailed: true });
    }
  };

  return {
    ...empty,

    load: () => {
      const { token, account } = session();
      if (!token) return Promise.resolve();
      if (listPending?.account === account && listPending.gen === generation) return listPending.run;
      const gen = generation;
      const fresh = () => mine(account) && generation === gen;
      set({ loading: true, error: '' });
      const run = service.list(token)
        .then(items => { if (fresh()) set({ items, loading: false, loaded: true }); return fresh() ? items : null; })
        .catch(error => {
          if (fresh()) set({ loading: false, loaded: false, error: messageOf(error, 'Your applications could not be loaded.') });
          return null;
        })
        .finally(() => { if (listPending?.run === run) listPending = null; });
      listPending = { account, gen, run };
      return run;
    },

    open: async id => {
      const { token, account } = session();
      const gen = generation;
      const mark = ++opened;
      const fresh = () => mine(account) && generation === gen && mark === opened;
      set({ currentError: '', conflict: null, conflictFailed: false, ...(get().current?.id === id ? {} : { current: null }) });
      try {
        const app = await service.get(token, id);
        if (fresh()) adopt(app);
        return app;
      } catch (error) {
        if (fresh()) set({ currentError: messageOf(error, 'The application could not be loaded.') });
        throw error;
      }
    },

    close: () => { opened += 1; set({ current: null, currentError: '', conflict: null, conflictFailed: false }); },

    // Creates the one draft for a deliberate start. After a lost reply the outcome stays
    // uncertain: the same request key is the only thing that may confirm or repeat it.
    // Every step re-checks that this exact attempt, in this session, is still the live one.
    begin: async fields => {
      if (get().busy) return null;
      const { token, account } = session();
      const gen = generation;
      const fresh = () => mine(account) && generation === gen;
      const body = JSON.stringify(fields);
      const unresolved = () => Object.assign(new Error('The earlier save could not be confirmed.'), { unconfirmed: true });

      // A listed draft counts only if the server bound our key to it.
      const keyed = async attempt => {
        const items = await get().load();
        if (!fresh() || creation !== attempt) return null;
        const hit = (items || []).find(item => item.requestKey === attempt.key);
        if (!hit) return null;
        creation = null;
        return adopt(hit);
      };

      set({ busy: 'creating' });   // also stops a parallel reconciliation
      let attempt = null;
      try {
        if (creation?.uncertain) {
          const hit = await keyed(creation);
          if (hit) return hit;
          if (!fresh()) throw stale();
          if (creation.body !== body) throw unresolved();   // never a new key for the same action
        }
        if (!creation || creation.body !== body) creation = { key: requestId(), body, uncertain: false };
        attempt = creation;
        const app = await service.create(token, fields, attempt.key);
        if (!fresh() || creation !== attempt) throw stale();
        creation = null;
        return adopt(app);
      } catch (error) {
        if (error.stale || error.unconfirmed && !attempt) throw error;
        if (!fresh() || creation !== attempt) throw stale();   // a stale attempt never touches newer state
        if (isAmbiguous(error)) {
          attempt.uncertain = true;
          const hit = await keyed(attempt);
          if (hit) return hit;
          if (!fresh() || creation !== attempt) throw stale();
          error.unconfirmed = true;
        } else creation = null;
        throw error;
      } finally {
        if (fresh()) set({ busy: '' });
      }
    },

    save: fields => {
      const ctx = intent();
      if (!ctx.id) return Promise.reject(new Error('Open an application first.'));
      return enqueue(async () => {
        guard(ctx);
        const base = get().current;
        editableNow(base);
        if (!Object.keys(fields).length) return base;
        set({ busy: 'saving' });
        try {
          let app = await service.save(session().token, ctx.id, base.revision, fields);
          if (app.id !== ctx.id) throw new Error('The server answered for a different application.');
          if (!newer(app, base)) {   // no proof of a newer revision: trust only a fresh read
            guard(ctx);
            app = await service.get(session().token, ctx.id);
            if (!newer(app, base)) throw Object.assign(new Error('The server did not confirm the save.'), { unconfirmed: true });
          }
          guard(ctx);
          return adopt(app);
        } catch (error) {
          if (classify(error) === 'CONFLICT' && alive(ctx)) await readConflict(ctx);
          throw error;
        } finally {
          if (mine(ctx.account) && generation === ctx.gen) set({ busy: '' });
        }
      });
    },

    upload: (asset, purpose = 'STOREFRONT') => {
      const ctx = intent();
      if (!ctx.id) return Promise.reject(new Error('Open an application first.'));
      return enqueue(async () => {
        guard(ctx);
        const base = get().current;
        editableNow(base);
        set({ busy: 'uploading' });
        try {
          const sent = await service.uploadPhoto(session().token, ctx.id, { asset, purpose, revision: base.revision });
          guard(ctx);
          const app = await service.get(session().token, ctx.id);      // the server copy decides
          guard(ctx);
          // An unchanged copy proves nothing, and a named asset must be the one now on file.
          const named = sent?.assetId ? String(sent.assetId) : '';
          const wrongAsset = named && app.storefrontAssetId && app.storefrontAssetId !== named;
          if (!app.hasStorefront || !newer(app, base) || wrongAsset) {
            throw Object.assign(new Error('The server did not confirm the photo.'), { unconfirmed: true });
          }
          return adopt(app);
        } catch (error) {
          if (classify(error) === 'CONFLICT' && alive(ctx)) await readConflict(ctx);
          throw error;
        } finally {
          if (mine(ctx.account) && generation === ctx.gen) set({ busy: '' });
        }
      });
    },

    // Success means the same application is now PENDING on a newer revision.
    submit: () => {
      const ctx = intent();
      if (!ctx.id) return Promise.reject(new Error('Open an application first.'));
      if (submitting?.id === ctx.id) return submitting.run;
      const confirmed = (app, base) => app.id === base.id && app.status === STATUS.PENDING && newer(app, base);
      const run = enqueue(async () => {
        guard(ctx);
        const base = get().current;
        editableNow(base);
        if (base.canSubmit === false) throw denied('The server says this application cannot be submitted yet. Check what is missing.');
        set({ busy: 'submitting' });
        try {
          const app = await service.submit(session().token, ctx.id, base.revision);
          if (confirmed(app, base)) { guard(ctx); return adopt(app); }
          throw Object.assign(new Error('The server did not confirm the submission.'), { unconfirmed: true });
        } catch (error) {
          if (error.stale || error.denied) throw error;
          if (isAmbiguous(error) || error.unconfirmed) {
            try {   // a recovery read counts only for this application, PENDING, on a newer revision
              guard(ctx);
              const app = await service.get(session().token, ctx.id);
              if (confirmed(app, base) && alive(ctx)) return adopt(app);
            } catch { /* still unknown */ }
            error.unconfirmed = true;
          }
          throw error;
        } finally {
          if (mine(ctx.account) && generation === ctx.gen) set({ busy: '' });
        }
      }).finally(() => { if (submitting?.run === run) submitting = null; });
      submitting = { id: ctx.id, run };
      return run;
    },

    // Keep my edits on top of the newer server copy, or drop them for it.
    resolveConflict: keepMine => {
      const server = get().conflict;
      if (server) adopt(server);
      return keepMine;
    },
    reloadConflict: async () => { const ctx = intent(); if (ctx.id) await readConflict(ctx); },

    reset: () => {
      generation += 1; opened += 1;
      listPending = null; chain = Promise.resolve(); creation = null; submitting = null;
      set(empty);
    },
  };
});

useAuthStore.subscribe?.((state, previous) => {
  if (accountOf(state) !== accountOf(previous)) useSalonApplicationStore.getState().reset();
});

export default useSalonApplicationStore;
