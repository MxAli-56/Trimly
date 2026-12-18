// Behaviour checks for owner salon registration. Run from the frontend folder:
//   node --test tests/salonOnboarding.test.cjs
// Real source files run against a synthetic server double; nothing touches a network.
// These are mock-backed checks. They are NOT a live integration pass.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const babel = require('@babel/core');

const SRC = path.join(__dirname, '..', 'src');

function loader(mocks = {}) {
  const cache = new Map();
  const load = file => {
    if (cache.has(file)) return cache.get(file).exports;
    const { code } = babel.transformSync(fs.readFileSync(file, 'utf8'), {
      babelrc: false, configFile: false, filename: file,
      plugins: [
        [require.resolve('@babel/plugin-transform-react-jsx'), { runtime: 'classic' }],
        require.resolve('@babel/plugin-transform-modules-commonjs'),
      ],
    });
    const module = { exports: {} };
    cache.set(file, module);
    const need = spec => {
      if (spec in mocks) return mocks[spec];
      if (!spec.startsWith('.')) return require(spec);
      const target = path.join(path.dirname(file), spec) + '.js';
      const key = path.relative(SRC, target).split(path.sep).join('/').replace(/\.js$/, '');
      return key in mocks ? mocks[key] : load(target);
    };
    new Function('require', 'module', 'exports', code)(need, module, module.exports);
    return module.exports;
  };
  return name => load(path.join(SRC, name + '.js'));
}

const tick = () => new Promise(resolve => setImmediate(resolve));
const OWNER = 'o'.repeat(24);
const APP = 'a'.repeat(24);
const BRANCH = 'b'.repeat(24);
const httpError = (status, message, code, extra = {}) => Object.assign(new Error(message),
  { response: { status, data: { success: false, message, error: { code, message, ...extra } } } });
const lost = () => Object.assign(new Error('timeout of 10000ms exceeded'), { isAxiosError: true });

// ---------- auth double with subscribers ----------
function authDouble(user = { _id: OWNER }) {
  let state = { token: 't', user };
  const listeners = new Set();
  const store = { getState: () => state,
    subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn); },
    switchTo: next => { const old = state; state = next; listeners.forEach(fn => fn(state, old)); } };
  return { __esModule: true, default: store };
}

// ---------- server double ----------
const KARACHI = { type: 'Point', coordinates: [67.0901, 24.9231] };
const HOURS = [{ dayOfWeek: 'MONDAY', openTime: '10:00', closeTime: '20:00', isClosed: false }, { dayOfWeek: 'SUNDAY', isClosed: true }];

function salonServer() {
  const server = { calls: [], apps: new Map(), keys: new Map(), next: 1, fail: null, hold: null };
  const view = a => ({ ...a, _id: a.id });
  server.add = (extra = {}) => {
    const id = extra.id || 'a'.repeat(23) + server.next++;
    const app = { branchId: BRANCH, approvalStatus: 'DRAFT', revision: 1, name: 'Studio', hasStorefrontPhoto: false,
      canEdit: true, canSubmit: true, rejectionReason: null, ...extra, id };
    server.apps.set(id, app);
    return app;
  };
  server.api = {
    async request({ method, url, headers, params, data }) {
      server.calls.push({ method, url, headers, params, data });
      if (server.hold) await server.hold();
      if (server.fail) { const f = server.fail; const out = f({ method, url, data, headers }); if (out) throw out; }
      const base = '/api/owner/salon-applications';
      const ok = payload => ({ data: { success: true, data: payload } });
      if (url === base && method === 'GET') return ok({ applications: [...server.apps.values()].map(view), page: 1, totalPages: 1 });
      if (url === base && method === 'POST') {
        const key = headers['Idempotency-Key'];
        if (server.keys.has(key)) return ok(view(server.apps.get(server.keys.get(key))));
        const app = server.add({ id: undefined, ...data, revision: 1, requestKey: key });
        server.keys.set(key, app.id);
        return ok(view(app));
      }
      const id = url.slice(base.length + 1).split('/')[0];
      const app = server.apps.get(id);
      if (!app) throw httpError(404, 'Not found', 'APPLICATION_NOT_FOUND');
      if (url.endsWith('/submit')) {
        if (data.revision !== app.revision) throw httpError(409, 'stale', 'STALE_REVISION');
        Object.assign(app, { approvalStatus: 'PENDING', revision: app.revision + 1, submittedAt: '2026-12-18T06:00:00.000Z', canEdit: false, canSubmit: false });
        return ok(view(app));
      }
      if (method === 'PATCH') {
        if (data.revision !== app.revision) throw httpError(409, 'stale', 'STALE_REVISION');
        const { revision, ...fields } = data;
        Object.assign(app, fields, { revision: app.revision + 1 });
        return ok(view(app));
      }
      return ok(view(app));
    },
    async post(url, form, config) {
      server.calls.push({ method: 'POST', url, form, headers: config.headers, upload: true });
      if (server.hold) await server.hold();
      if (server.fail) { const out = server.fail({ method: 'POST', url, upload: true }); if (out) throw out; }
      const id = url.split('/')[4];
      const app = server.apps.get(id);
      Object.assign(app, { hasStorefrontPhoto: true, revision: app.revision + 1 });
      return { data: { success: true, data: { assetId: 'asset-1', revision: app.revision } } };
    },
  };
  return server;
}

// FormData for the node test environment.
global.FormData = class { constructor() { this.parts = []; } append(k, v) { this.parts.push([k, v]); } };

function world(extra = {}) {
  const server = salonServer();
  const auth = authDouble();
  const mocks = { 'services/api': { __esModule: true, default: server.api }, 'store/useAuthStore': auth, ...extra };
  const get = loader(mocks);
  const store = get('store/useSalonApplicationStore').default;
  return { server, auth, store, get, service: get('services/salonApplicationService'), utils: get('utils/salonApplication') };
}
const writes = server => server.calls.filter(c => c.method !== 'GET');
const asset = { uri: 'file:///photo.jpg', mimeType: 'image/jpeg', fileName: 'front.jpg', fileSize: 1000 };

// ======================= flag and navigation =======================
test('flag defaults off and turns on from the comma-separated list', () => {
  const run = value => {
    const before = process.env.EXPO_PUBLIC_M5_FEATURES;
    if (value === undefined) delete process.env.EXPO_PUBLIC_M5_FEATURES; else process.env.EXPO_PUBLIC_M5_FEATURES = value;
    try { return loader()('utils/featureFlags').supports('salonOnboarding'); }
    finally { if (before === undefined) delete process.env.EXPO_PUBLIC_M5_FEATURES; else process.env.EXPO_PUBLIC_M5_FEATURES = before; }
  };
  assert.equal(run(undefined), false);
  assert.equal(run('chatSafety,cancel'), false);
  assert.equal(run('chatSafety, salonOnboarding ,cancel'), true);
});

function navigatorWith(flagOn) {
  const specs = [...fs.readFileSync(path.join(SRC, 'navigation/OwnerTabNavigator.js'), 'utf8')
    .matchAll(/from '(\.\.?\/[^']+)'/g)].map(m => m[1]);
  const mocks = {
    react: require('react'),
    '@react-navigation/bottom-tabs': { createBottomTabNavigator: () => ({ Navigator: 'Tab', Screen: 'TabScreen' }) },
    '@react-navigation/native-stack': { createNativeStackNavigator: () => ({ Navigator: 'Stack', Screen: 'StackScreen' }) },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ bottom: 0 }) },
    '@expo/vector-icons': { Ionicons: 'Icon' },
    'utils/featureFlags': { supports: name => flagOn && name === 'salonOnboarding' },
    'constants/Colors': { __esModule: true, default: {} },
  };
  specs.forEach(spec => {
    const key = path.relative(SRC, path.join(SRC, 'navigation', spec)).split(path.sep).join('/');
    if (!(key in mocks)) mocks[key] = { __esModule: true, default: function Stub() {} };
  });
  Object.defineProperty(mocks['screens/Owner/Onboarding/OwnerGate'].default, 'name', { value: 'OwnerGate' });
  return loader(mocks)('navigation/OwnerTabNavigator').default;
}
const treeNames = el => JSON.stringify(el, (k, v) => (typeof v === 'function' ? 'fn:' + v.name : v));

test('flag off keeps the existing owner stack and mounts no onboarding gate', () => {
  const element = navigatorWith(false)();
  assert.equal(element.type.name, 'OwnerStack');
  const names = [];
  const walk = node => { if (!node || typeof node !== 'object') return; if (node.props) { if (node.props.name) names.push(node.props.name); [].concat(node.props.children || []).forEach(walk); } };
  walk(element.type());
  assert.ok(names.includes('OwnerTabs'));
  assert.ok(!names.includes('OwnerApplications'), 'no application screens when the flag is off');
});

test('flag on routes owners through the gate; applications are reachable from the dashboard stack', () => {
  const element = navigatorWith(true)();
  assert.equal(element.type.name, 'OwnerGate');
  const names = [];
  const walk = node => { if (Array.isArray(node)) return node.forEach(walk); if (!node || typeof node !== 'object' || !node.props) return;
    if (node.props.name) names.push(node.props.name); walk(node.props.children); };
  walk(element.props.operating.type());
  walk(element.props.onboarding.type());
  assert.ok(names.includes('OwnerApplications') && names.includes('OwnerApplicationForm'));
  // the registration-only stack cannot reach operations
  const only = [];
  const collect = node => { if (Array.isArray(node)) return node.forEach(collect); if (!node || !node.props) return;
    if (node.props.name) only.push(node.props.name); collect(node.props.children); };
  collect(element.props.onboarding.type());
  assert.deepEqual(only.sort(), ['OwnerApplicationForm', 'OwnerApplications']);
});

// ---- OwnerGate rendered against a tiny hooks runtime ----
function gateWith({ salons, applications, onLoad = () => {}, logout = () => {} }) {
  const slots = [];
  let index = 0;
  const react = { ...require('react'),
    useRef: init => { const i = index++; slots[i] = slots[i] || { current: init }; return slots[i]; },
    useEffect: fn => { if (!slots.__ran) fn(); }, useCallback: fn => fn };
  const owner = () => salons; owner.getState = () => ({ load: onLoad });
  const apps = () => applications; apps.getState = () => ({ load: onLoad });
  const auth = authDouble();
  const authHook = selector => selector(auth.default.getState()); authHook.getState = auth.default.getState;
  const mocks = { react,
    'react-native': { ActivityIndicator: 'Spinner', Pressable: 'Pressable', StyleSheet: { create: x => x }, Text: 'Text', View: 'View' },
    'react-native-safe-area-context': { SafeAreaView: 'Safe' },
    'constants/Colors': { __esModule: true, default: {} },
    'store/useAuthStore': { __esModule: true, default: Object.assign(authHook, { getState: () => ({ ...auth.default.getState(), logout }) }) },
    'store/useOwnerSalonStore': { __esModule: true, default: owner },
    'store/useSalonApplicationStore': { __esModule: true, default: apps } };
  const Gate = loader(mocks)('screens/Owner/Onboarding/OwnerGate').default;
  return {
    render: () => { index = 0; return Gate({ operating: 'OPERATING', onboarding: 'ONBOARDING' }); },
    set: next => { if (next.salons) salons = next.salons; if (next.applications) applications = next.applications; },
  };
}
const S = (over = {}) => ({ salons: [], loaded: false, loading: false, error: '', ...over });
const A = (over = {}) => ({ items: [], loaded: false, loading: false, error: '', ...over });
const text = el => treeNames(el);

test('gate: waiting is a loader, never an empty dashboard or onboarding', () => {
  assert.match(text(gateWith({ salons: S(), applications: A() }).render()), /Spinner/);
  assert.match(text(gateWith({ salons: S({ loaded: true }), applications: A() }).render()), /Spinner/);
});

test('gate: a failed salons list is a retry screen, not "no salons"', () => {
  const out = gateWith({ salons: S({ error: 'boom' }), applications: A({ loaded: true }) }).render();
  assert.match(text(out), /could not load your salons/);
  assert.ok(!/ONBOARDING/.test(text(out)));
});

test('gate: salons known but applications failed with no approved salon is an error', () => {
  const out = gateWith({ salons: S({ loaded: true }), applications: A({ error: 'x' }) }).render();
  assert.match(text(out), /Retry/);
});

test('gate: verified zero salons and zero applications offers registration', () => {
  assert.equal(gateWith({ salons: S({ loaded: true }), applications: A({ loaded: true }) }).render(), 'ONBOARDING');
});

test('gate: an approved salon keeps the dashboard even when applications fail to load', () => {
  assert.equal(gateWith({ salons: S({ loaded: true, salons: [{ _id: BRANCH, approvalStatus: 'APPROVED' }] }), applications: A({ error: 'x' }) }).render(), 'OPERATING');
});

test('gate: once operating, a transient failed refresh does not lock the owner out', () => {
  const gate = gateWith({ salons: S({ loaded: true, salons: [{ _id: BRANCH, approvalStatus: 'APPROVED' }] }), applications: A({ loaded: true }) });
  assert.equal(gate.render(), 'OPERATING');
  gate.set({ salons: S({ error: 'offline', errorKind: 'transient' }) });
  assert.equal(gate.render(), 'OPERATING');
});

// ======================= utils =======================
test('map pin keeps [longitude, latitude] for Karachi and rejects bad numbers', () => {
  const { utils } = world();
  const point = utils.pointFromMapEvent({ nativeEvent: { lngLat: [67.0901, 24.9231] } });
  assert.deepEqual(point.coordinates, [67.0901, 24.9231]);
  assert.equal(utils.pinText(point), '24.92310, 67.09010'); // shown as latitude, longitude
  assert.notDeepEqual(utils.toPoint(24.9231, 67.0901).coordinates, point.coordinates); // reversal is detectable
  for (const bad of [[NaN, 1], [181, 0], [0, 91], ['', 5], [null, null], ['x', 1]]) assert.equal(utils.toPoint(...bad), null);
  assert.equal(utils.pointOf({ type: 'Point', coordinates: [67] }), null);
});

test('set hours need a closing time after opening; unset days are simply not sent', () => {
  const { utils } = world();
  const base = { ...utils.emptyValues(), name: 'Studio', salonType: 'UNISEX', area: 'A', address: 'B', location: KARACHI };
  const all = fn => Object.fromEntries(utils.DAYS.map(day => [day, fn(day)]));
  assert.equal(utils.validate(base, { hasPhoto: true }).hours, undefined);
  assert.match(utils.validate({ ...base, hours: all(() => ({ isClosed: false, openTime: '20:00', closeTime: '10:00' })) }, { hasPhoto: true }).hours, /after opening/);
  assert.match(utils.validate({ ...base, hours: all(() => ({ isClosed: false, openTime: '', closeTime: '' })) }, { hasPhoto: true }).hours, /after opening/);
  const good = all(day => (day === 'SUNDAY' ? { isClosed: true } : { isClosed: false, openTime: '10:00', closeTime: '20:00' }));
  assert.deepEqual(utils.validate({ ...base, hours: good }, { hasPhoto: true }), {});
  const list = utils.hoursToList(good);
  assert.deepEqual(list.find(d => d.dayOfWeek === 'SUNDAY'), { dayOfWeek: 'SUNDAY', isClosed: true });
  assert.equal(list.length, 7);
  assert.equal(utils.hoursToList({ MONDAY: { isClosed: false, openTime: '9:00', closeTime: '17:00' } })[0].openTime, '09:00');
});

test('validation: name length, phone digits (leading zero kept), photo; type is optional', () => {
  const { utils } = world();
  const errors = utils.validate({ ...utils.emptyValues(), name: 'ab', businessPhone: '3001234567' });
  assert.ok(errors.name && errors.businessPhone && errors.location && errors.photo);
  assert.equal(errors.salonType, undefined);
  assert.equal(utils.validate({ ...utils.emptyValues(), businessPhone: '03001234567' }).businessPhone, undefined);
  const body = utils.payloadOf({ ...utils.emptyValues(), name: ' Studio ', businessPhone: '03001234567' });
  assert.equal(body.businessPhone, '03001234567');
  assert.equal(typeof body.businessPhone, 'string');
  assert.equal(body.name, 'Studio');
});

test('requests carry only allow-listed fields and an incomplete draft is allowed', () => {
  const { utils } = world();
  const dirty = { ...utils.emptyValues(), name: 'Studio', cnic: '42101-1234567-8', ownerId: 'x', approvalStatus: 'APPROVED', branchId: 'b' };
  assert.deepEqual(Object.keys(utils.payloadOf(dirty)).sort(), ['city', 'name']);
  assert.deepEqual(utils.payloadOf(utils.emptyValues()), { city: 'Karachi' });
  assert.deepEqual(utils.changedKeys({ ...dirty, area: 'DHA' }, dirty), ['area']);
});

test('photos: type and size are checked before any upload', () => {
  const { utils } = world();
  assert.equal(utils.photoProblem(asset), '');
  assert.match(utils.photoProblem({ ...asset, mimeType: 'image/gif' }), /JPEG/);
  assert.match(utils.photoProblem({ ...asset, fileSize: 9 * 1024 * 1024 }), /too large/);
  assert.match(utils.photoProblem(null), /No photo/);
});

test('status actions: pending is read-only, rejected edits, approved opens', () => {
  const { utils } = world();
  assert.deepEqual([utils.nextAction({ status: 'DRAFT' }).kind, utils.nextAction({ status: 'PENDING' }).kind,
    utils.nextAction({ status: 'REJECTED' }).kind, utils.nextAction({ status: 'APPROVED' }).kind,
    utils.nextAction({ status: 'UNKNOWN' }).kind], ['continue', 'refresh', 'continue', 'open', 'retry']);
  assert.equal(utils.nextAction({ status: 'REJECTED' }).label, 'Edit & resubmit');
});

// ======================= service mapping =======================
test('an application id and its branch id stay separate; private photo URLs are dropped', () => {
  const { service } = world();
  const app = service.normalizeApplication({ _id: APP, branchId: BRANCH, approvalStatus: 'approved', revision: 4,
    storefrontPhoto: { url: 'https://private.example/x.jpg', assetId: 'a1' }, cnicMasked: '*****-*******-8', rejectionReason: '  ' });
  assert.equal(app.id, APP);
  assert.equal(app.branchId, BRANCH);
  assert.equal(app.status, 'APPROVED');
  assert.equal(app.hasStorefront, true);
  assert.equal(app.rejectionReason, '');
  assert.ok(!JSON.stringify(app).includes('private.example'));
  assert.equal(service.normalizeApplication({ _id: APP, approvalStatus: 'WEIRD' }).status, 'UNKNOWN');
  assert.throws(() => service.normalizeApplication({}), /Unexpected response/);
});

test('list: reads every page; a malformed list is an error, not an empty list', async () => {
  const w = world();
  const pages = [{ applications: [{ _id: APP, approvalStatus: 'DRAFT' }], totalPages: 2 }, { applications: [{ _id: 'c'.repeat(24), approvalStatus: 'PENDING' }], totalPages: 2 }];
  w.server.api.request = async ({ params }) => ({ data: { success: true, data: pages[params.page - 1] } });
  assert.equal((await w.service.default.list('t')).length, 2);
  w.server.api.request = async () => ({ data: { success: true, data: { oops: true } } });
  await assert.rejects(w.service.default.list('t'), /Unexpected response/);
});

test('errors are classified for the screens', () => {
  const { service } = world();
  assert.equal(service.classify(lost()), 'NETWORK');
  assert.equal(service.classify(httpError(409, 'x', 'STALE_REVISION')), 'CONFLICT');
  assert.equal(service.classify(httpError(403, 'x', 'PHONE_NOT_VERIFIED')), 'PHONE');
  assert.equal(service.classify(httpError(413, 'x')), 'TOO_LARGE');
  assert.equal(service.classify(httpError(415, 'x')), 'UNSUPPORTED');
  assert.equal(service.classify(httpError(404, 'x')), 'MISSING');
  assert.deepEqual(service.fieldErrorsOf(httpError(400, 'x', 'VALIDATION', { fields: [{ field: 'name', message: 'Too short' }] })), { name: 'Too short' });
});

// ======================= store flows =======================
test('loading the list never creates a draft', async () => {
  const w = world();
  await w.store.getState().load();
  assert.equal(writes(w.server).length, 0);
});

test('begin creates one draft with an idempotency key; fields stay allow-listed', async () => {
  const w = world();
  const app = await w.store.getState().begin({ name: 'Studio' });
  assert.equal(w.store.getState().current.id, app.id);
  const post = writes(w.server)[0];
  assert.ok(post.headers['Idempotency-Key']);
  assert.deepEqual(Object.keys(post.data), ['name']);
  assert.equal(w.server.apps.size, 1);
});

test('a timed-out creation is adopted only when the server bound our request key to the draft', async () => {
  const w = world();
  w.server.fail = ({ method, headers }) => { if (method === 'POST') { w.server.fail = null; w.server.add({ name: 'Studio', requestKey: headers['Idempotency-Key'] }); return lost(); } return null; };
  const app = await w.store.getState().begin({ name: 'Studio' });
  assert.equal(w.server.apps.size, 1);
  assert.equal(w.store.getState().current.id, app.id);
  assert.equal(writes(w.server).length, 1);
});

test('an unresolved timeout keeps the same key so a retry cannot duplicate', async () => {
  const w = world();
  w.server.fail = ({ method }) => (method === 'POST' ? lost() : null);
  await assert.rejects(w.store.getState().begin({ name: 'Studio' }), e => e.unconfirmed === true);
  const first = writes(w.server)[0].headers['Idempotency-Key'];
  w.server.fail = null;
  await w.store.getState().begin({ name: 'Studio' });
  const posts = writes(w.server);
  assert.equal(posts[posts.length - 1].headers['Idempotency-Key'], first);
  assert.equal(w.server.apps.size, 1);
});

test('rapid taps create one draft', async () => {
  const w = world();
  await Promise.all([w.store.getState().begin({ name: 'Studio' }), w.store.getState().begin({ name: 'Studio' })]);
  assert.equal(w.server.apps.size, 1);
  assert.equal(writes(w.server).length, 1);
});

test('partial saves send the saved revision and only the changed fields', async () => {
  const w = world();
  w.server.add({ id: APP, revision: 2 });
  await w.store.getState().open(APP);
  await w.store.getState().save({ location: KARACHI, openingHours: HOURS });
  const patch = writes(w.server)[0];
  assert.equal(patch.method, 'PATCH');
  assert.equal(patch.data.revision, 2);
  assert.deepEqual(Object.keys(patch.data).sort(), ['location', 'openingHours', 'revision']);
  assert.deepEqual(patch.data.location.coordinates, [67.0901, 24.9231]);
  assert.equal(w.store.getState().current.revision, 3);
});

test('overlapping saves run one after another, each on the newest revision', async () => {
  const w = world();
  w.server.add({ id: APP, revision: 1 });
  await w.store.getState().open(APP);
  await Promise.all([w.store.getState().save({ name: 'One' }), w.store.getState().save({ area: 'Two' })]);
  const patches = writes(w.server).map(c => c.data.revision);
  assert.deepEqual(patches, [1, 2]);
  assert.equal(w.server.apps.get(APP).revision, 3);
});

test('a stale revision surfaces the server copy and never overwrites it', async () => {
  const w = world();
  w.server.add({ id: APP, revision: 1, name: 'Mine' });
  await w.store.getState().open(APP);
  w.server.apps.get(APP).revision = 5;
  w.server.apps.get(APP).name = 'Elsewhere';
  await assert.rejects(w.store.getState().save({ name: 'Stale edit' }), e => w.service.classify(e) === 'CONFLICT');
  assert.equal(w.server.apps.get(APP).name, 'Elsewhere');
  assert.equal(w.store.getState().conflict.name, 'Elsewhere');
  w.store.getState().resolveConflict(true);
  assert.equal(w.store.getState().current.revision, 5);
  await w.store.getState().save({ name: 'Stale edit' });
  assert.equal(w.server.apps.get(APP).name, 'Stale edit');
});

test('a save answered for another application is not accepted', async () => {
  const w = world();
  w.server.add({ id: APP });
  await w.store.getState().open(APP);
  const real = w.server.api.request;
  w.server.api.request = async args => { const out = await real(args); if (args.method === 'PATCH') out.data.data._id = 'z'.repeat(24); return out; };
  await assert.rejects(w.store.getState().save({ name: 'X' }), /different application/);
});

test('submit goes out once for a double tap and succeeds only for the same application, PENDING', async () => {
  const w = world();
  w.server.add({ id: APP, revision: 3 });
  await w.store.getState().open(APP);
  const [a, b] = await Promise.all([w.store.getState().submit(), w.store.getState().submit()]);
  assert.equal(a.status, 'PENDING');
  assert.equal(a, b);
  assert.equal(writes(w.server).filter(c => c.url.endsWith('/submit')).length, 1);
  assert.equal(w.store.getState().current.status, 'PENDING');
  assert.equal(w.store.getState().current.canEdit, false);
});

test('a submit answer for a different state or id is not shown as success', async () => {
  const w = world();
  w.server.add({ id: APP, revision: 1 });
  await w.store.getState().open(APP);
  const real = w.server.api.request;
  // the server answers 'saved as draft' and holds no pending submission
  w.server.api.request = async args => args.url.endsWith('/submit')
    ? { data: { success: true, data: { _id: APP, approvalStatus: 'DRAFT', revision: 1 } } } : real(args);
  await assert.rejects(w.store.getState().submit(), e => e.unconfirmed === true);
  assert.notEqual(w.store.getState().current.status, 'PENDING');
});

test('a submit that times out is confirmed by reading the application', async () => {
  const w = world();
  w.server.add({ id: APP, revision: 1 });
  await w.store.getState().open(APP);
  const real = w.server.api.request;
  w.server.api.request = async args => {
    const out = await real(args);
    if (args.url.endsWith('/submit')) throw lost();   // the server did act; the reply was lost
    return out;
  };
  const app = await w.store.getState().submit();
  assert.equal(app.status, 'PENDING');
  assert.equal(writes(w.server).filter(c => c.url.endsWith('/submit')).length, 1);
});

test('resubmitting a rejected application reuses the same id', async () => {
  const w = world();
  w.server.add({ id: APP, approvalStatus: 'REJECTED', revision: 6, rejectionReason: 'Photo is blurry' });
  const opened = await w.store.getState().open(APP);
  assert.equal(opened.rejectionReason, 'Photo is blurry');
  const result = await w.store.getState().submit();
  assert.equal(result.id, APP);
  assert.equal(w.server.apps.size, 1);
});

test('upload sends a real multipart file; the server copy decides it worked', async () => {
  const w = world();
  w.server.add({ id: APP, revision: 2 });
  await w.store.getState().open(APP);
  const app = await w.store.getState().upload(asset, 'STOREFRONT');
  const call = w.server.calls.find(c => c.upload);
  const fields = Object.fromEntries(call.form.parts);
  assert.equal(fields.purpose, 'STOREFRONT');
  assert.equal(fields.revision, '2');
  assert.equal(fields.photo.uri, asset.uri);
  assert.equal(fields.photo.type, 'image/jpeg');
  assert.match(call.headers['Content-Type'], /multipart/);
  assert.equal(app.hasStorefront, true);
});

test('a failed replacement keeps the saved photo and can be retried', async () => {
  const w = world();
  w.server.add({ id: APP, revision: 2, hasStorefrontPhoto: true });
  await w.store.getState().open(APP);
  w.server.fail = ({ upload }) => (upload ? httpError(415, 'bad type') : null);
  await assert.rejects(w.store.getState().upload(asset));
  assert.equal(w.store.getState().current.hasStorefront, true);
  assert.equal(w.store.getState().busy, '');
  w.server.fail = null;
  await w.store.getState().upload(asset);
  assert.equal(w.store.getState().current.hasStorefront, true);
});

test('signing out or switching account mid-request drops the late result', async () => {
  const w = world();
  w.server.add({ id: APP });
  await w.store.getState().open(APP);
  let release;
  w.server.hold = () => new Promise(resolve => { release = resolve; });
  const pending = w.store.getState().save({ name: 'Late' }).catch(() => {});
  await tick();
  w.auth.default.switchTo({ token: 't2', user: { _id: 'q'.repeat(24) } });
  w.server.hold = null; release();
  await pending;
  assert.equal(w.store.getState().current, null);
  assert.deepEqual(w.store.getState().items, []);
});

test('a slow detail read for an old application cannot replace a newer one', async () => {
  const w = world();
  w.server.add({ id: APP, name: 'Old' });
  const other = w.server.add({ name: 'New' });
  let release;
  const real = w.server.api.request;
  w.server.api.request = async args => { if (args.url.endsWith('/' + APP)) await new Promise(r => { release = r; }); return real(args); };
  const slow = w.store.getState().open(APP);
  await tick();
  await w.store.getState().open(other.id);
  release(); await slow;
  assert.equal(w.store.getState().current.id, other.id);
});

test('actual outbound bodies exclude CNIC, owner, branch and approval fields', async () => {
  const w = world();
  const dirty = { name: 'Studio', cnic: '42101-1234567-8', ownerId: 'x', branchId: 'b', approvalStatus: 'APPROVED',
    status: 'APPROVED', reviewedBy: 'admin', location: KARACHI };
  await w.store.getState().begin(dirty);
  await w.store.getState().save({ ...dirty, area: 'DHA' });
  await w.store.getState().upload(asset, 'STOREFRONT').catch(() => {});
  await w.store.getState().submit().catch(() => {});
  const bodies = writes(w.server).filter(c => c.data).map(c => c.data);
  assert.ok(bodies.length >= 3);
  for (const body of bodies) {
    for (const key of ['cnic', 'ownerId', 'branchId', 'approvalStatus', 'status', 'reviewedBy']) assert.ok(!(key in body), key + ' leaked');
  }
  assert.ok(!JSON.stringify(bodies).includes('42101'));
  assert.ok(!JSON.stringify(writes(w.server).filter(c => c.form).map(c => c.form.parts)).includes('42101'));
});

// ======================= operating requests never use application ids =======================
test('only approved operating salons can be selected; application and branch-less ids are ignored', async () => {
  const auth = authDouble();
  const get = loader({ 'store/useAuthStore': auth,
    'services/statisticsService': { __esModule: true, default: { getOwnerSalons: async () => [{ _id: BRANCH, name: 'Approved' }] } } });
  const salons = get('store/useOwnerSalonStore').default;
  await salons.getState().load();
  salons.getState().select(APP); // a pending application id
  assert.equal(get('store/useOwnerSalonStore').activeSalonId(salons.getState()), BRANCH);
  assert.equal(salons.getState().selectedId, '');
});

test('changing account clears applications', async () => {
  const w = world();
  w.server.add({ id: APP });
  await w.store.getState().load();
  assert.equal(w.store.getState().items.length, 1);
  w.auth.default.switchTo({ token: 't2', user: { _id: 'q'.repeat(24) } });
  assert.equal(w.store.getState().items.length, 0);
  assert.equal(w.store.getState().loaded, false);
});

// ======================= review: five reproduction cases =======================
test('review: a lone PENDING branch cannot open the dashboard or be selected', async () => {
  const prev = process.env.EXPO_PUBLIC_M5_FEATURES;
  process.env.EXPO_PUBLIC_M5_FEATURES = 'salonOnboarding';
  try {
    const get = loader({ 'store/useAuthStore': authDouble(),
      'services/statisticsService': { __esModule: true, default: {
        getOwnerSalons: async () => [{ _id: BRANCH, approvalStatus: 'PENDING' }]
      } } });
    const mod = get('store/useOwnerSalonStore');
    await mod.default.getState().load();
    const state = mod.default.getState();
    assert.equal(mod.activeSalonId(state), '');
    assert.notEqual(get('utils/salonApplication').ownerAccess(state, A({ loaded: true })), 'operating');
  } finally {
    if (prev === undefined) delete process.env.EXPO_PUBLIC_M5_FEATURES;
    else process.env.EXPO_PUBLIC_M5_FEATURES = prev;
  }
});

test('review: successful removal of the last approved branch ends dashboard access', () => {
  const g = gateWith({ salons: S({ loaded: true, salons: [{ _id: BRANCH, approvalStatus: 'APPROVED' }] }),
    applications: A({ loaded: true }) });
  assert.equal(g.render(), 'OPERATING');
  g.set({ salons: S({ loaded: true, salons: [] }) });
  assert.equal(g.render(), 'ONBOARDING');
});

test('review: an edit queued for A never writes to B', async () => {
  const w = world();
  w.server.add({ id: APP });
  const other = w.server.add({ name: 'Second salon' });
  await w.store.getState().open(APP);
  const original = w.server.api.request;
  let release;
  const pause = new Promise(resolve => { release = resolve; });
  w.server.api.request = async args => {
    if (args.method === 'PATCH' && args.data.name === 'first') await pause;
    return original(args);
  };
  const first = w.store.getState().save({ name: 'first' });
  await tick();
  const second = w.store.getState().save({ name: 'intended for A' });
  const settled = Promise.allSettled([first, second]);
  try { await w.store.getState().open(other.id); } finally { release(); }
  await settled;
  assert.equal(other.name, 'Second salon');
  assert.equal(writes(w.server).some(c => c.url.endsWith('/' + other.id)), false);
});

test('review: wrong application in both submit and follow-up GET cannot confirm success', async () => {
  const w = world();
  w.server.add({ id: APP, canSubmit: true });
  await w.store.getState().open(APP);
  const wrong = 'c'.repeat(24);
  w.server.api.request = async () => ({ data: { success: true, data: {
    _id: wrong, approvalStatus: 'PENDING', revision: 5
  } } });
  await assert.rejects(w.store.getState().submit());
  assert.notEqual(w.store.getState().current?.id, wrong);
});

test('review: a lost create response cannot be resolved by an unrelated new draft', async () => {
  const w = world();
  w.server.fail = ({ method }) => {
    if (method !== 'POST') return null;
    w.server.fail = null;
    w.server.add({ name: 'Other location from a second device' });
    return lost();
  };
  await assert.rejects(w.store.getState().begin({ name: 'My location' }), e => e.unconfirmed === true);
  assert.equal(w.store.getState().current, null);
  assert.equal(writes(w.server).length, 1);
});

// ======================= review follow-up =======================
const flagOn = async fn => {
  const prev = process.env.EXPO_PUBLIC_M5_FEATURES;
  process.env.EXPO_PUBLIC_M5_FEATURES = 'salonOnboarding';
  try { return await fn(); } finally { if (prev === undefined) delete process.env.EXPO_PUBLIC_M5_FEATURES; else process.env.EXPO_PUBLIC_M5_FEATURES = prev; }
};
const salonStore = rows => {
  const get = loader({ 'store/useAuthStore': authDouble(),
    'services/statisticsService': { __esModule: true, default: { getOwnerSalons: async () => (typeof rows === 'function' ? rows() : rows) } } });
  return { mod: get('store/useOwnerSalonStore'), get };
};
const row = (id, status, extra = {}) => ({ _id: id, name: 'S' + id[0], approvalStatus: status, ...extra });
const B2 = 'd'.repeat(24);

test('operating store: only explicitly approved, undeleted rows are usable when the flag is on', () => flagOn(async () => {
  const { mod } = salonStore([row(BRANCH, 'APPROVED'), row('e'.repeat(24), 'PENDING'), row('f'.repeat(24), 'DRAFT'),
    row('g'.repeat(24), 'REJECTED'), row('h'.repeat(24), 'APPROVED', { isDeleted: true }), { _id: 'i'.repeat(24) },
    row('j'.repeat(24), 'SOMETHING'), { approvalStatus: 'APPROVED' }]);
  await mod.default.getState().load();
  assert.deepEqual(mod.default.getState().salons.map(s => s._id), [BRANCH]);
  assert.equal(mod.activeSalonId(mod.default.getState()), BRANCH);
  assert.equal(await mod.requireSalon(), BRANCH);
}));

test('operating store: pending only means requireSalon refuses and nothing is selectable', () => flagOn(async () => {
  const { mod } = salonStore([row(BRANCH, 'PENDING')]);
  await assert.rejects(mod.requireSalon(), /No salon is registered/);
  mod.default.getState().select(BRANCH);
  assert.equal(mod.default.getState().selectedId, '');
}));

test('operating store: two approved salons still need an explicit choice among approved ones only', () => flagOn(async () => {
  const { mod } = salonStore([row(BRANCH, 'APPROVED'), row(B2, 'APPROVED'), row('e'.repeat(24), 'PENDING')]);
  await mod.default.getState().load();
  assert.equal(mod.activeSalonId(mod.default.getState()), '');
  mod.default.getState().select('e'.repeat(24));
  assert.equal(mod.default.getState().selectedId, '');
  mod.default.getState().select(B2);
  assert.equal(mod.activeSalonId(mod.default.getState()), B2);
}));

test('operating store: a malformed list is an error, not zero salons', () => flagOn(async () => {
  const { mod } = salonStore({ salons: 'nope' });
  await mod.default.getState().load();
  assert.equal(mod.default.getState().loaded, false);
  assert.ok(mod.default.getState().error);
}));

test('operating store: a removed approval clears a now-invalid selection', () => flagOn(async () => {
  let rows = [row(BRANCH, 'APPROVED'), row(B2, 'APPROVED')];
  const { mod } = salonStore(() => rows);
  await mod.default.getState().load();
  mod.default.getState().select(B2);
  rows = [row(BRANCH, 'APPROVED'), row(B2, 'REJECTED')];
  await mod.default.getState().load();
  assert.equal(mod.default.getState().selectedId, '');
  assert.deepEqual(mod.default.getState().salons.map(s => s._id), [BRANCH]);
}));

test('operating store: flag off keeps the legacy behaviour (status-less rows still work)', async () => {
  const { mod } = salonStore([{ _id: BRANCH, name: 'Legacy' }]);
  await mod.default.getState().load();
  assert.equal(mod.activeSalonId(mod.default.getState()), BRANCH);
});

test('statistics salon list: a missing list is an error only when the flag is on', async () => {
  const api = { get: async () => ({ data: { success: true, data: {} } }) };
  const off = loader({ 'services/api': { __esModule: true, default: api } })('services/statisticsService').default;
  assert.deepEqual(await off.getOwnerSalons('t'), []);
  await flagOn(async () => {
    const on = loader({ 'services/api': { __esModule: true, default: api } })('services/statisticsService').default;
    await assert.rejects(on.getOwnerSalons('t'), /Unexpected response/);
  });
});

test('gate: a confirmed empty list ends access even after a transient failure earlier', () => {
  const gate = gateWith({ salons: S({ loaded: true, salons: [{ _id: BRANCH, approvalStatus: 'APPROVED' }] }), applications: A({ loaded: true }) });
  assert.equal(gate.render(), 'OPERATING');
  gate.set({ salons: S({ error: 'offline', errorKind: 'transient' }) });
  assert.equal(gate.render(), 'OPERATING');
  gate.set({ salons: S({ loaded: true, salons: [] }) });
  assert.equal(gate.render(), 'ONBOARDING');
});

test('gate: an explicit denial removes access', () => {
  const gate = gateWith({ salons: S({ loaded: true, salons: [{ _id: BRANCH, approvalStatus: 'APPROVED' }] }), applications: A({ loaded: true }) });
  assert.equal(gate.render(), 'OPERATING');
  gate.set({ salons: S({ error: 'forbidden', errorKind: 'denied' }) });
  assert.match(text(gate.render()), /Retry/);
});

test('gate: a failed refresh never unmounts onboarding (a dirty draft survives returning from the camera)', () => {
  const gate = gateWith({ salons: S({ loaded: true }), applications: A({ loaded: true }) });
  assert.equal(gate.render(), 'ONBOARDING');
  gate.set({ salons: S({ error: 'offline', errorKind: 'transient' }), applications: A({ error: 'offline' }) });
  assert.equal(gate.render(), 'ONBOARDING');
  gate.set({ salons: S({ loaded: true }), applications: A({ error: 'offline' }) });
  assert.equal(gate.render(), 'ONBOARDING');
});

test('gate: a pending-only list is onboarding, with retry and sign-out reachable on error', () => {
  const pendingOnly = gateWith({ salons: S({ loaded: true, salons: [{ _id: BRANCH, approvalStatus: 'PENDING' }] }), applications: A({ loaded: true }) });
  assert.equal(pendingOnly.render(), 'ONBOARDING');
  const err = text(gateWith({ salons: S({ error: 'x' }), applications: A() }).render());
  assert.match(err, /Retry/);
  assert.match(err, /Sign out/);
});

// ---- queued actions ----
test('a write queued behind another is dropped when the account changes first', async () => {
  const w = world();
  w.server.add({ id: APP });
  await w.store.getState().open(APP);
  let release;
  const real = w.server.api.request;
  w.server.api.request = async args => { if (args.method === 'PATCH' && args.data.name === 'first') await new Promise(r => { release = r; }); return real(args); };
  const first = w.store.getState().save({ name: 'first' }).catch(() => {});
  await tick();
  const second = w.store.getState().save({ area: 'queued' });
  w.auth.default.switchTo({ token: 't2', user: { _id: 'q'.repeat(24) } });
  release();
  await first;
  await assert.rejects(second, e => e.stale === true);
  assert.equal(writes(w.server).filter(c => c.data?.area).length, 0);
});

test('a queued submit and upload for A are dropped after the screen moves to B', async () => {
  const w = world();
  w.server.add({ id: APP });
  const other = w.server.add({ name: 'B' });
  await w.store.getState().open(APP);
  let release;
  const real = w.server.api.request;
  w.server.api.request = async args => { if (args.method === 'PATCH') await new Promise(r => { release = r; }); return real(args); };
  const first = w.store.getState().save({ name: 'x' }).catch(() => {});
  await tick();
  const submit = w.store.getState().submit();
  const upload = w.store.getState().upload(asset);
  await w.store.getState().open(other.id);
  release(); await first;
  await assert.rejects(submit, e => e.stale === true);
  await assert.rejects(upload, e => e.stale === true);
  assert.equal(writes(w.server).some(c => c.url.includes(other.id)), false);
  assert.equal(w.server.apps.get(other.id).approvalStatus, 'DRAFT');
});

// ---- server replies ----
test('a detail read for another application is rejected, not shown', async () => {
  const w = world();
  w.server.add({ id: APP });
  const real = w.server.api.request;
  w.server.api.request = async args => { const out = await real(args); out.data.data._id = 'c'.repeat(24); return out; };
  await assert.rejects(w.store.getState().open(APP), /different application/);
  assert.equal(w.store.getState().current, null);
});

test('a failed or wrong-id conflict read is reported, never silent', async () => {
  const w = world();
  w.server.add({ id: APP, revision: 1 });
  await w.store.getState().open(APP);
  w.server.apps.get(APP).revision = 4;
  const real = w.server.api.request;
  w.server.api.request = async args => { if (args.method === 'GET' && args.url.endsWith('/' + APP)) throw lost(); return real(args); };
  await assert.rejects(w.store.getState().save({ name: 'x' }), e => w.service.classify(e) === 'CONFLICT');
  assert.equal(w.store.getState().conflict, null);
  assert.equal(w.store.getState().conflictFailed, true);
  w.server.api.request = async args => { const out = await real(args); if (args.method === 'GET') out.data.data._id = 'c'.repeat(24); return out; };
  await w.store.getState().reloadConflict();
  assert.equal(w.store.getState().conflictFailed, true);
  w.server.api.request = real;
  await w.store.getState().reloadConflict();
  assert.equal(w.store.getState().conflict.revision, 4);
  assert.equal(w.store.getState().conflictFailed, false);
});

test('explicit server denial blocks writes; an absent permission does not', async () => {
  const w = world();
  w.server.add({ id: APP, canEdit: false });
  await w.store.getState().open(APP);
  await assert.rejects(w.store.getState().save({ name: 'x' }), e => e.denied === true);
  await assert.rejects(w.store.getState().upload(asset), e => e.denied === true);
  assert.equal(writes(w.server).length, 0);

  const v = world();
  v.server.add({ id: APP, canSubmit: false });
  await v.store.getState().open(APP);
  await assert.rejects(v.store.getState().submit(), e => e.denied === true);
  assert.equal(writes(v.server).length, 0);

  const u = world();
  const absent = u.server.add({ id: APP });
  delete absent.canEdit; delete absent.canSubmit;
  await u.store.getState().open(APP);
  assert.equal(u.store.getState().current.canSubmit, null);
  assert.equal((await u.store.getState().submit()).status, 'PENDING');
});

test('a pending application cannot be edited or have photos replaced', async () => {
  const w = world();
  w.server.add({ id: APP, approvalStatus: 'PENDING', canEdit: null });
  await w.store.getState().open(APP);
  await assert.rejects(w.store.getState().save({ name: 'x' }), e => e.denied === true);
  await assert.rejects(w.store.getState().upload(asset), e => e.denied === true);
  await assert.rejects(w.store.getState().submit(), e => e.denied === true);
  assert.equal(writes(w.server).length, 0);
});

test('an upload is accepted only when the server copy has the photo on a newer revision', async () => {
  const w = world();
  w.server.add({ id: APP, revision: 2 });
  await w.store.getState().open(APP);
  w.server.api.post = async () => ({ data: { success: true, data: { assetId: 'x' } } });   // saved nothing
  await assert.rejects(w.store.getState().upload(asset), e => e.unconfirmed === true);
  assert.equal(w.store.getState().current.hasStorefront, false);
  w.server.api.post = async () => ({ data: { success: true, data: { assetId: 'x', purpose: 'COVER' } } });
  await assert.rejects(w.store.getState().upload(asset), /different purpose/);
});

test('a save reply with no newer revision is confirmed by a fresh read', async () => {
  const w = world();
  w.server.add({ id: APP, revision: 2 });
  await w.store.getState().open(APP);
  const real = w.server.api.request;
  w.server.api.request = async args => { const out = await real(args); if (args.method === 'PATCH') out.data.data.revision = 2; return out; };
  const app = await w.store.getState().save({ name: 'ok' });
  assert.equal(app.revision, 3);
});

// ---- uncertain creation ----
test('an uncertain creation refuses a different body (no new key) and keeps local state', async () => {
  const w = world();
  w.server.fail = ({ method }) => (method === 'POST' ? lost() : null);
  await assert.rejects(w.store.getState().begin({ name: 'A' }), e => e.unconfirmed === true);
  const posts = () => writes(w.server).length;
  const before = posts();
  w.server.fail = null;
  await assert.rejects(w.store.getState().begin({ name: 'A changed' }), e => e.unconfirmed === true);
  assert.equal(posts(), before);
  assert.equal(w.store.getState().current, null);
});

test('an uncertain creation later confirmed by the bound key is adopted without a second request', async () => {
  const w = world();
  w.server.fail = ({ method, headers }) => { if (method === 'POST') { w.server.add({ name: 'A', requestKey: headers['Idempotency-Key'] }); return lost(); } return null; };
  const app = await w.store.getState().begin({ name: 'A' });
  assert.equal(w.store.getState().current.id, app.id);
  assert.equal(writes(w.server).length, 1);
});

// ---- form consistency ----
test('optional salon type and opening hours are not required; set days are still checked', () => {
  const { utils } = world();
  const base = { ...utils.emptyValues(), name: 'Studio', area: 'A', address: 'B', location: KARACHI };
  assert.deepEqual(utils.validate(base, { hasPhoto: true }), {});
  assert.match(utils.validate({ ...base, salonType: 'KIDS' }, { hasPhoto: true }).salonType, /Men, Women/);
  assert.match(utils.validate({ ...base, hours: { MONDAY: { isClosed: false, openTime: '10:00', closeTime: '09:00' } } }, { hasPhoto: true }).hours, /after opening/);
  assert.deepEqual(utils.validate({ ...base, hours: { MONDAY: { isClosed: true } } }, { hasPhoto: true }), {});
});

test('minutes such as 09:15 survive loading, editing and sending', () => {
  const { utils } = world();
  const list = [{ dayOfWeek: 'MONDAY', openTime: '09:15', closeTime: '17:45', isClosed: false }];
  const hours = utils.hoursFromList(list);
  assert.deepEqual(utils.hoursToList(hours), list);
  assert.ok(utils.TIME_SLOTS.includes('09:15') && utils.TIME_SLOTS.includes('17:45'));
  assert.equal(utils.time12('09:15'), '9:15 AM');
  assert.deepEqual(utils.validate({ ...utils.emptyValues(), name: 'Studio', area: 'A', address: 'B', location: KARACHI, hours }, { hasPhoto: true }), {});
});

test('a cleared saved field is detected so it is restored, never silently dropped', () => {
  const { utils } = world();
  const saved = { ...utils.emptyValues(), name: 'Studio', description: 'About us', salonType: 'MEN', businessPhone: '03001234567' };
  const now = { ...saved, description: '', salonType: '', businessPhone: '' };
  assert.deepEqual(utils.clearedKeys(now, saved).sort(), ['businessPhone', 'description', 'salonType']);
  assert.deepEqual(utils.changedKeys(now, saved), []);          // nothing is sent for them
  assert.deepEqual(utils.clearedKeys(saved, saved), []);
});

test('the service strips anything outside the allow-list from real requests', async () => {
  const w = world();
  const app = await w.store.getState().begin({ name: 'S', cnic: '1', ownerId: 'o', branchId: 'b', approvalStatus: 'APPROVED' });
  await w.store.getState().save({ area: 'X', status: 'APPROVED', revision: 99 });
  const bodies = writes(w.server).map(c => c.data);
  assert.deepEqual(Object.keys(bodies[0]), ['name']);
  assert.deepEqual(Object.keys(bodies[1]).sort(), ['area', 'revision']);
  assert.equal(bodies[1].revision, app.revision);
});

// ======================= final checks =======================
test('review: unchanged detail does not confirm an unsaved PATCH', async () => {
  const w = world();
  const original = w.server.add({ id: APP, revision: 2, name: 'Original' });
  await w.store.getState().open(APP);
  const real = w.server.api.request;
  w.server.api.request = args => args.method === 'PATCH'
    ? Promise.resolve({ data: { success: true, data: { ...original, _id: APP } } }) : real(args);
  await assert.rejects(w.store.getState().save({ name: 'New name' }));
  assert.equal(w.store.getState().current.name, 'Original');
});

test('review: an old storefront cannot confirm a replacement at the same revision', async () => {
  const w = world();
  w.server.add({ id: APP, revision: 2, hasStorefrontPhoto: true });
  await w.store.getState().open(APP);
  w.server.api.post = async () => ({ data: { success: true, data: { assetId: 'new-photo' } } });
  await assert.rejects(w.store.getState().upload(asset));
  assert.equal(w.store.getState().current.revision, 2);
});

test('review: a late create response after account switch cannot clear the new owner retry key', async () => {
  const w = world();
  let release;
  const wait = new Promise(resolve => { release = resolve; });
  const real = w.server.api.request;
  w.server.api.request = async args => {
    if (args.method === 'POST' && args.data.name === 'First') await wait;
    return real(args);
  };
  const previous = w.store.getState().begin({ name: 'First' }).catch(() => null);
  await tick();
  w.auth.default.switchTo({ token: 't2', user: { _id: 'q'.repeat(24) } });
  w.server.fail = ({ method, data }) => method === 'POST' && data.name === 'Second' ? lost() : null;
  await assert.rejects(w.store.getState().begin({ name: 'Second' }));
  const key = writes(w.server).find(c => c.data.name === 'Second').headers['Idempotency-Key'];
  release();
  await previous;
  w.server.fail = null;
  await w.store.getState().begin({ name: 'Second' });
  assert.equal(writes(w.server).at(-1).headers['Idempotency-Key'], key);
});

test('a late create reply for a signed-out owner never yields a usable draft', async () => {
  const w = world();
  let release;
  const real = w.server.api.request;
  w.server.api.request = async args => { if (args.method === 'POST') await new Promise(r => { release = r; }); return real(args); };
  const late = w.store.getState().begin({ name: 'First' });
  await tick();
  w.auth.default.switchTo({ token: 't2', user: { id: 'q'.repeat(24) } });
  release();
  await assert.rejects(late, e => e.stale === true);
  assert.equal(w.store.getState().current, null);
});

// ---- the form's account check, with the real login shapes ----
test('stillHere: id-only login, _id-only login, logout and account switch', () => {
  const { utils } = world();
  const state = user => ({ user });
  const mountedRef = { current: true };
  const check = (user, at) => utils.accountStillHere(() => state(user), mountedRef)(at);
  const acct = user => require('node:module') && loader()('utils/bookingUtils').accountOf(state(user));
  const idOnly = { id: 'u'.repeat(24) }; const underscore = { _id: 'v'.repeat(24) };
  assert.equal(acct(idOnly), idOnly.id);
  assert.equal(check(idOnly, acct(idOnly)), true);
  assert.equal(check(underscore, acct(underscore)), true);
  assert.equal(check(null, acct(idOnly)), false);            // logout
  assert.equal(check(underscore, acct(idOnly)), false);      // switch
  assert.equal(check(null, ''), false);                      // an empty account is never "here"
  assert.equal(check(undefined, undefined), false);
  mountedRef.current = false;
  assert.equal(check(idOnly, acct(idOnly)), false);          // form closed
});
