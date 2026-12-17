// Behaviour checks for the booking lifecycle. Run from the frontend folder:
//   node --test tests/bookingLifecycle.test.cjs
// Real source files run against synthetic server replies; nothing touches a network.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const babel = require('@babel/core');

const SRC = path.join(__dirname, '..', 'src');

// ---------- loader ----------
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
const ID = 'a'.repeat(24);
const OTHER = 'b'.repeat(24);
const httpError = (status, message, code) => Object.assign(new Error(message),
  { response: { status, data: { success: false, message, error: { code, message } } } });
const lost = () => new Error('timeout of 10000ms exceeded');

// ---------- a barber server double ----------
function barberServer(status = 'PENDING_BARBER', extra = {}) {
  const server = {
    status, calls: [], extra,
    row: id => ({ bookingId: id, status: server.status, date: '2099-01-05', startTime: '10:00',
      endTime: '10:45', totalDuration: 30, appointmentCode: 'SECRET-1',
      holdExpiresAt: new Date(Date.now() + 60000).toISOString(), ...server.extra }),
  };
  const write = (name, next) => async (id, ...rest) => {
    server.calls.push([name, id, ...rest]);
    if (server.fail) return server.fail(next);
    server.status = next;
    return { success: true, data: { bookingId: id, status: next } };
  };
  server.api = {
    getBookingRequestDetails: async id => ({ success: true, data: server.row(id) }),
    acceptBooking: write('accept', 'PENDING_CUSTOMER'),
    rejectBooking: write('reject', 'REJECTED'),
    startBooking: write('start', 'IN_PROGRESS'),
    completeBooking: write('complete', 'COMPLETED'),
    markNoShow: write('noShow', 'NO_SHOW'),
    proposeTime: write('propose', 'PENDING_CUSTOMER_RESCHEDULE'),
  };
  return server;
}
const signedIn = { __esModule: true, default: { getState: () => ({ token: 't', user: { _id: 'me' } }) } };
const actions = server => loader({ 'services/BarberService': { __esModule: true, default: server.api },
  'store/useAuthStore': signedIn })(
  'services/barberBookingActions');
const writes = server => server.calls.length;

// ---------- barber actions ----------
test('accept reports success only for the same booking in an expected state', async () => {
  const server = barberServer();
  const result = await actions(server).barberAction('ACCEPT', ID, 't');
  assert.equal(result.success, true);
  assert.equal(result.status, 'PENDING_CUSTOMER');
  assert.equal(writes(server), 1);
});

test('a reply for another booking is not reported as success', async () => {
  const server = barberServer();
  server.fail = () => ({ success: true, data: { bookingId: OTHER, status: 'PENDING_CUSTOMER' } });
  const result = await actions(server).barberAction('ACCEPT', ID, 't');
  assert.equal(result.success, false);
  assert.equal(writes(server), 1);
});

test('HTTP 200 with success:false is a refusal', async () => {
  const server = barberServer();
  server.fail = () => ({ success: false, message: 'Booking is not in PENDING state' });
  const result = await actions(server).barberAction('ACCEPT', ID, 't');
  assert.equal(result.success, false);
  assert.match(result.message, /not in PENDING/);
});

test('a lost reply is reconciled by reading, never by resending', async () => {
  const applied = barberServer();
  applied.fail = next => { applied.status = next; throw lost(); };
  assert.equal((await actions(applied).barberAction('ACCEPT', ID, 't')).success, true);
  assert.equal(writes(applied), 1);

  const dropped = barberServer();
  dropped.fail = () => { throw lost(); };
  const result = await actions(dropped).barberAction('ACCEPT', ID, 't');
  assert.equal(result.success, false);
  assert.match(result.message, /did not confirm/);
  assert.equal(writes(dropped), 1);
});

test('the server message is shown for a 409 on start', async () => {
  const server = barberServer('CONFIRMED');
  server.fail = () => { throw httpError(409, 'Please complete your current service first.', 'ANOTHER_SERVICE_IN_PROGRESS'); };
  const result = await actions(server).barberAction('START', ID, 't');
  assert.equal(result.message, 'Please complete your current service first.');
  assert.equal(result.code, 'ANOTHER_SERVICE_IN_PROGRESS');
});

test('double tap sends one write', async () => {
  const server = barberServer();
  const { barberAction } = actions(server);
  const [first, second] = await Promise.all([barberAction('ACCEPT', ID, 't'), barberAction('ACCEPT', ID, 't')]);
  assert.equal(first.success, true);
  assert.equal(second.busy, true);
  assert.equal(writes(server), 1);
});

test('reject needs a reason and sends the barber\'s own words', async () => {
  const server = barberServer();
  const { barberAction } = actions(server);
  assert.equal((await barberAction('REJECT', ID, 't', ' x ')).success, false);
  assert.equal(writes(server), 0);
  assert.equal((await barberAction('REJECT', ID, 't', '  Fully booked  ')).success, true);
  assert.equal(server.calls[0][2], 'Fully booked');
});

test('an expired or already answered request is not written to', async () => {
  for (const [status, extra] of [['PENDING_BARBER', { holdExpiresAt: new Date(Date.now() - 1000).toISOString() }],
    ['CANCELLED', {}]]) {
    const server = barberServer(status, extra);
    const result = await actions(server).barberAction('ACCEPT', ID, 't');
    assert.equal(result.success, false);
    assert.equal(writes(server), 0);
  }
});

test('off-peak accept confirms directly and has no timer', async () => {
  const server = barberServer('PENDING_BARBER_APPROVAL', { holdExpiresAt: null });
  server.fail = () => { server.status = 'CONFIRMED';
    return { success: true, data: { bookingId: ID, status: 'CONFIRMED' } }; };
  const result = await actions(server).barberAction('ACCEPT', ID, 't');
  assert.equal(result.status, 'CONFIRMED');
});

test('no-show and time proposals answer without data and are verified by reading', async () => {
  for (const [name, from, to] of [['NO_SHOW', 'CONFIRMED', 'NO_SHOW'],
    ['PROPOSE', 'PENDING_BARBER', 'PENDING_CUSTOMER_RESCHEDULE']]) {
    const server = barberServer(from);
    server.fail = next => { server.status = next; return { success: true, message: 'ok' }; };
    const result = await actions(server).barberAction(name, ID, 't', { newStartTime: '11:00', newEndTime: '11:45' });
    assert.equal(result.status, to);
    assert.equal(result.success, true);
  }
});

test('a time proposal is refused for a paid booking', async () => {
  const server = barberServer('CONFIRMED');
  const result = await actions(server).barberAction('PROPOSE', ID, 't', {});
  assert.equal(result.success, false);
  assert.equal(writes(server), 0);
});

test('barbers never receive the appointment code', async () => {
  const server = barberServer('CONFIRMED');
  assert.equal((await actions(server).readRequest(ID, 't')).appointmentCode, undefined);
});

// ---------- barber state ----------
function barberStores(server, extra = {}) {
  const zustand = require('zustand');
  const auth = zustand.create(() => ({ token: 't', user: { _id: 'barber-a' } }));
  const api = { ...server.api,
    getTodayAppointments: async () => ({ success: true, data: { date: '2099-01-05', appointments: [] } }),
    getUpcomingBookings: async () => ({ success: true, data: { bookings: [] } }),
    getCompletedBookings: async () => ({ success: true, data: { bookings: [] } }),
    getDailyTimeline: async () => ({ success: true, data: {} }),
    getNotifications: async () => ({ success: true, data: { notifications: [] } }),
    ...extra };
  const load = loader({
    'store/useAuthStore': { __esModule: true, default: auth },
    'services/BarberService': { __esModule: true, default: api },
  });
  return { auth, list: load('store/useBarberAppointmentsStore').default, barber: load('store/useBarberStore').default };
}

test('a failed reject leaves the listed status unchanged', async () => {
  const server = barberServer();
  server.fail = () => { throw httpError(400, 'Timer expired.'); };
  const { list } = barberStores(server);
  list.setState({ appointments: [{ _id: ID, status: 'PENDING_BARBER' }] });
  const result = await list.getState().rejectAppointment(ID, 'Not available');
  assert.equal(result.success, false);
  assert.equal(server.calls[0][0], 'reject');
});

test('pending requests of both kinds are recovered and kept apart by id', async () => {
  const server = barberServer('PENDING_BARBER_APPROVAL', { holdExpiresAt: null });
  const { barber } = barberStores(server, {
    getNotifications: async () => ({ success: true, data: { notifications: [
      { type: 'OFF_PEAK_REQUEST', bookingId: ID },
      { type: 'BOOKING_REQUEST', bookingId: OTHER },
      { type: 'BOOKING_REQUEST', bookingId: OTHER },
      { type: 'BREAK_OVER', bookingId: 'c'.repeat(24) },
    ] } }),
  });
  await barber.getState().syncPendingRequests();
  assert.deepEqual(Object.keys(barber.getState().pendingRequests).sort(), [ID, OTHER]);
});

test('switching account clears barber data and drops late replies', async () => {
  let release;
  const server = barberServer();
  const { auth, barber } = barberStores(server, {
    getTodayAppointments: () => new Promise(resolve => { release = resolve; }),
  });
  barber.getState().setIncomingBookingRequest({ bookingId: ID, status: 'PENDING_BARBER' });
  const pending = barber.getState().fetchDashboard();
  auth.setState({ token: 'u', user: { _id: 'barber-b' } });
  release({ success: true, data: { date: '2099-01-05', appointments: [{ _id: ID, startTime: '10:00' }] } });
  await pending;
  assert.deepEqual(barber.getState().pendingRequests, {});
  assert.deepEqual(barber.getState().appointments, []);
});

test('times are Pakistan time whatever the device zone is', () => {
  const utils = loader()('utils/bookingUtils');
  assert.equal(utils.karachiInstant('2099-01-05', '00:30').toISOString(), '2099-01-04T19:30:00.000Z');
  assert.equal(utils.karachiDate(Date.parse('2099-01-04T20:00:00Z')), '2099-01-05');
});

// ---------- customer changes ----------
function customerActions({ patch, detail }) {
  const calls = [];
  const load = loader({
    'store/useAuthStore': signedIn,
    'services/api': { __esModule: true, default: {
      patch: async (url, body) => { calls.push([url, body]); return patch(); } } },
    'services/apiRequest': { request: async () => detail() },
    'utils/rebook': { openRebook: async () => true },
    'components/shared/Panel': { ui: {} },
    react: require('react'),
    'react-native': {},
  });
  return { calls, mod: load('screens/Customer/Bookings/CurrentBookingActions') };
}

test('cancel is confirmed by the saved booking and sent once', async () => {
  const ok = customerActions({ patch: () => { throw lost(); }, detail: () => ({ _id: ID, status: 'CANCELLED' }) });
  await ok.mod.cancelBooking('t', ID, 'Busy');
  assert.equal(ok.calls.length, 1);
  assert.deepEqual(ok.calls[0][1], { reason: 'Busy' });

  const no = customerActions({ patch: () => ({ data: { success: true } }), detail: () => ({ _id: ID, status: 'CONFIRMED' }) });
  await assert.rejects(no.mod.cancelBooking('t', ID, 'Busy'), /not confirmed/);
  assert.equal(no.calls.length, 1);

  const refused = customerActions({ patch: () => ({ data: { success: false, message: 'Too late' } }), detail: () => ({}) });
  await assert.rejects(refused.mod.cancelBooking('t', ID, 'Busy'), /Too late/);
});

test('accepting a new time requires the saved time to match', async () => {
  const open = { _id: ID, status: 'PENDING_CUSTOMER_RESCHEDULE', bookingDate: '2099-01-05', startTime: '10:00',
    endTime: '10:30', rescheduleProposedStartTime: '11:00', rescheduleProposedEndTime: '11:30',
    holdExpiresAt: new Date(Date.now() + 240000).toISOString() };
  const answer = saved => {
    let reads = 0;
    return customerActions({ patch: () => ({ data: { success: true } }),
      detail: () => (reads++ ? { ...open, status: 'PENDING_CUSTOMER', ...saved } : open) });
  };
  const moved = answer({ startTime: '11:00', endTime: '11:30' });
  assert.equal((await moved.mod.respondToProposal('t', ID, 'ACCEPT', open)).startTime, '11:00');
  await assert.rejects(answer({}).mod.respondToProposal('t', ID, 'ACCEPT', open), /not confirmed/);
});

test('rebooking reopens the slot picker, asks again about missing services and never books', async () => {
  const visits = [];
  const posts = [];
  const load = loader({
    'store/useAuthStore': signedIn,
    'react-native': { Alert: { alert: () => {} } },
    'navigation/navigationRef': { __esModule: true, default: { navigate: (...args) => visits.push(args) } },
    'services/salonService': { __esModule: true, default: {
      getSalonDetails: async () => ({ name: 'Salon' }),
      getSalonServices: async () => [{ _id: 's1', price: 500, durationMinutes: 30, isActive: true }],
    } },
    'services/api': { __esModule: true, default: { post: () => posts.push(1) } },
  });
  const { openRebook } = load('utils/rebook');
  await openRebook({ salonId: 'x', barberId: 'p1', date: '2099-01-05', serviceIds: ['s1'] }, 't');
  const params = visits[0][1].params.params;
  assert.equal(params.screen, 'BookingDetails');
  assert.equal(params.params.totalAmount, 500);
  assert.equal(params.params.preselectBarberId, 'p1');
  await openRebook({ salonId: 'x', serviceIds: ['s1', 'gone'] }, 't');
  assert.equal(visits[1][1].params.params.screen, 'SalonDetails');
  assert.equal(posts.length, 0);
});

// ---------- notifications and owner ----------
test('notifications open the right booking and never treat other ids as bookings', () => {
  const { routeForNotice } = loader()('utils/noticeRoute');
  const open = (type, role, data = {}) => routeForNotice({ type, bookingId: ID, data }, [role], 'u');
  assert.equal(open('OFF_PEAK_REQUEST', 'BARBER')[1].screen, 'BookingRequestDetails');
  assert.equal(open('BOOKING_REJECTED', 'CUSTOMER')[1].params.params.m5Notice.bookingId, ID);
  for (const type of ['QUEUE_SLOT_TAKEN', 'QUEUE_EXPIRED']) {
    assert.equal(open(type, 'CUSTOMER', { queueId: ID })[1].screen, 'Notifications');
  }
  assert.equal(open('BREAK_OVER', 'CUSTOMER')[1].screen, 'Notifications');
});

test('break limits are validated and the saved values verified', async () => {
  let saved = { branchId: 'b1', policy: { maxBreakMinutesPerDay: 60, minBreakDuration: 15, other: 1 } };
  const sent = [];
  const load = loader({
    'services/api': { __esModule: true, default: {
      put: async (url, body) => { sent.push(body); return { data: { success: true, data: saved } }; } } },
    'services/statisticsService': { __esModule: true, default: {} },
    'components/shared/Panel': { ui: {} },
    'screens/Owner/SalonPicker': { __esModule: true, default: 'SalonPicker' },
    'store/useOwnerSalonStore': { __esModule: true, default: () => '', activeSalonId: () => '' },
    react: require('react'),
    'react-native': {},
  });
  const { policyProblem, saveBreakPolicy } = load('screens/Owner/BreakPolicyPanel');
  assert.ok(policyProblem('30', '45'));
  assert.ok(policyProblem('10', '15'));
  assert.equal(policyProblem('60', '33'), '');
  await saveBreakPolicy('t', 'b1', '60', '15');
  assert.deepEqual(sent[0], { maxBreakMinutesPerDay: 60, minBreakDuration: 15 });
  saved = { branchId: 'b1', policy: {} };
  await assert.rejects(saveBreakPolicy('t', 'b1', '60', '15'), /not confirmed/);
});

// ---------- both barber screens, driven through their visible buttons ----------
function screen(file, mocks, props) {
  const slots = [];
  let cursor = 0;
  let effects = [];
  const same = (a, b) => a && b && a.length === b.length && a.every((value, i) => Object.is(value, b[i]));
  const memo = (make, deps) => {
    const i = cursor++;
    if (!slots[i] || !same(slots[i].deps, deps)) slots[i] = { deps, value: make() };
    return slots[i].value;
  };
  const react = {
    createElement: (type, p, ...children) => ({ type, props: { ...p, children } }),
    useState: initial => {
      const i = cursor++;
      if (!slots[i]) slots[i] = { value: typeof initial === 'function' ? initial() : initial };
      return [slots[i].value, next => { slots[i].value = typeof next === 'function' ? next(slots[i].value) : next; }];
    },
    useRef: initial => memo(() => ({ current: initial }), []),
    useMemo: memo,
    useCallback: (fn, deps) => memo(() => fn, deps),
    useEffect: (fn, deps) => {
      const i = cursor++;
      if (!slots[i] || !deps || !same(slots[i].deps, deps)) { slots[i] = { deps }; effects.push(fn); }
    },
  };
  react.default = react;
  const Component = loader({ ...mocks, react: Object.assign(react, { __esModule: true }) })(file).default;
  const render = () => {
    cursor = 0; effects = [];
    const tree = Component(props);
    effects.forEach(run => run());
    return tree;
  };
  return { render };
}
const nodes = node => (Array.isArray(node) ? node.flatMap(nodes)
  : node && typeof node === 'object' ? [node, ...nodes(node.props?.children)] : []);
const words = node => (typeof node === 'string' ? node
  : Array.isArray(node) ? node.map(words).join('') : words(node?.props?.children ?? ''));
const native = {
  View: 'View', Text: 'Text', ScrollView: 'ScrollView', ActivityIndicator: 'ActivityIndicator',
  Pressable: 'Pressable', TouchableOpacity: 'Pressable', StatusBar: 'StatusBar',
  StyleSheet: { create: value => value }, Alert: { alert: () => {} },
};

for (const [name, file] of [['Appointment Details', 'screens/Barber/AppointmentDetailsScreen'],
  ['Booking Request Details', 'screens/Barber/BookingRequestDetailsScreen']]) {
  test(name + ': Reject asks for a reason and sends it to the server', async () => {
    const server = barberServer();
    const sent = [];
    const appointments = { appointments: [], actionId: null, fetchAppointments: async () => {},
      runAction: async (...args) => { sent.push(args); return { success: true, message: 'ok' }; } };
    const barber = { appointments: [], bookingRequestDetails: server.row(ID), bookingRequestLoading: false,
      fetchBookingRequestDetails: async () => {}, clearBookingRequestDetails: () => {} };
    const pick = state => selector => (selector ? selector(state) : state);
    const view = screen(file, {
      'react-native': native,
      'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
      '@expo/vector-icons': { Ionicons: 'Icon' },
      '@react-navigation/native': { useNavigation: () => ({}), useRoute: () => ({ params: { bookingId: ID } }) },
      'store/useAuthStore': { __esModule: true, default: pick({ token: 't', user: {} }) },
      'store/useBarberStore': { __esModule: true, default: pick(barber) },
      'store/useBarberAppointmentsStore': { __esModule: true, default: pick(appointments) },
      'components/Barber/RejectPanel': { __esModule: true, default: 'RejectPanel' },
      'components/Barber/ProposeTimePanel': { __esModule: true, default: 'ProposeTimePanel' },
      'hooks/useLiveRefresh': { __esModule: true, default: () => {} },
      'services/barberBookingActions': { readRequest: async id => server.row(id) },
      'constants/Colors': { __esModule: true, default: {} },
      'utils/formatDuration': { __esModule: true, default: () => '' },
    }, { navigation: {}, route: { params: { appointmentId: ID, booking: { _id: ID, status: 'PENDING_BARBER' } } } });
    const realSetInterval = global.setInterval;
    global.setInterval = () => 0;
    try {
      let tree = view.render();
      const button = nodes(tree).find(node => node.type === 'Pressable' && /^Reject( Request)?$/.test(words(node).trim()));
      assert.ok(button, 'a Reject control is visible');
      button.props.onPress();
      await tick();
      tree = view.render();
      const panel = nodes(tree).find(node => node.type === 'RejectPanel');
      assert.ok(panel, 'the reason panel opens');
      assert.equal(sent.length, 0);
      await panel.props.onSubmit('Fully booked');
      assert.deepEqual(sent[0], ['REJECT', ID, 'Fully booked']);
    } finally { global.setInterval = realSetInterval; }
  });
}

// ---------- Step 11b: review findings ----------
// A small renderer with hook state per component, so modal panels can be driven
// through their real buttons.
function hookRuntime() {
  let current;
  const same = (a, b) => a && b && a.length === b.length && a.every((value, i) => Object.is(value, b[i]));
  const slot = () => current.cursor++;
  const memo = (make, deps) => {
    const host = current; const i = slot();
    if (!host.slots[i] || !same(host.slots[i].deps, deps)) host.slots[i] = { deps, value: make() };
    return host.slots[i].value;
  };
  const react = {
    __esModule: true,
    createElement: (type, p, ...children) => ({ type, props: { ...p, children: children.length ? children : p?.children } }),
    useState: initial => {
      const host = current; const i = slot();
      if (!host.slots[i]) host.slots[i] = { value: typeof initial === 'function' ? initial() : initial };
      return [host.slots[i].value, next => {
        host.slots[i].value = typeof next === 'function' ? next(host.slots[i].value) : next;
      }];
    },
    useRef: initial => memo(() => ({ current: initial }), []),
    useMemo: memo,
    useCallback: (fn, deps) => memo(() => fn, deps),
    useEffect: (fn, deps) => {
      const host = current; const i = slot();
      if (!host.slots[i] || !deps || !same(host.slots[i].deps, deps)) {
        host.slots[i]?.cleanup?.();
        host.slots[i] = { deps };
        host.effects.push([host.slots[i], fn]);
      }
    },
  };
  react.default = react;
  const mount = (Component, props) => {
    const host = { slots: [], cursor: 0, effects: [] };
    return {
      render() {
        const outer = current;
        current = host; host.cursor = 0; host.effects = [];
        const tree = Component(props);
        current = outer;
        host.effects.forEach(([record, fn]) => { record.cleanup = fn(); });
        return tree;
      },
      unmount() { host.slots.forEach(record => record?.cleanup?.()); },
    };
  };
  return { react, mount };
}

// Expands the hook-free building blocks so their buttons and text are visible.
const PURE = ['Panel', 'State', 'Button', 'Field'];
function expand(node) {
  if (Array.isArray(node)) return node.map(expand);
  if (!node || typeof node !== 'object') return node;
  if (typeof node.type === 'function' && PURE.includes(node.type.name)) return expand(node.type(node.props));
  return { ...node, props: { ...node.props, children: expand(node.props?.children) } };
}
const pressables = tree => nodes(tree).filter(node => node.type === 'Pressable');
const button = (tree, title) => pressables(tree).find(node => words(node) === title);
const enabled = (tree, title) => { const found = button(tree, title); return !!found && !found.props.disabled; };
const settle = async view => { let tree; for (let i = 0; i < 6; i++) { tree = view.render(); await tick(); } return tree; };

const panelNative = {
  ...native, Modal: 'Modal', TextInput: 'TextInput', KeyboardAvoidingView: 'KeyboardAvoidingView',
  Platform: { OS: 'android' },
};

function bookingServer(detail = {}) {
  const server = {
    patches: [], alerts: [], flags: [],
    session: { token: 't', user: { _id: 'customer-a' } },
    detail: { _id: ID, status: 'CONFIRMED', bookingDate: '2099-01-05T00:00:00.000Z', startTime: '10:00',
      endTime: '10:30', depositAmount: 300, totalAmount: 1000, appointmentCode: '123456',
      isOffPeakBooking: false, ...detail },
    eligibility: {}, estimate: {}, saved: {}, refund: {},
    onPatch: null,
  };
  server.request = async (token, method, url) => {
    const part = url.split('/')[2];
    const d = server.detail;
    if (!part) return { ...d };
    if (part === 'refund-status' && server.refund instanceof Error) throw server.refund;
    const value = {
      'cancellation-eligibility': () => ({ bookingId: ID, status: d.status, eligible: true,
        reason: 'Booking can be cancelled', ...server.eligibility }),
      'calculate-refund': () => ({ bookingId: ID, bookingStatus: d.status, cancellationEligible: true,
        currency: 'PKR', depositAmount: d.depositAmount, totalAmount: d.totalAmount, refundPercentage: 100,
        estimatedRefundAmount: d.depositAmount, reason: 'Booking can be cancelled', ...server.estimate }),
      'cancellation-details': () => ({ bookingId: ID, status: 'CANCELLED',
        payment: { depositAmount: d.depositAmount, currency: 'PKR' }, ...server.saved }),
      'refund-status': () => ({ bookingId: ID, bookingStatus: 'CANCELLED', refundStatus: 'NOT_INITIATED',
        refundAmount: null, ...server.refund }),
    }[part]();
    return value;
  };
  return server;
}

function panel(server, status = server.detail.status) {
  const runtime = hookRuntime();
  const load = loader({
    react: runtime.react,
    'react-native': { ...panelNative, Alert: { alert: (...args) => server.alerts.push(args) } },
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
    'services/api': { __esModule: true, default: { patch: async (url, body) => {
      server.patches.push([url, body]); server.onPatch?.(url, body); return { data: { success: true } }; } } },
    'services/apiRequest': { request: (...args) => server.request(...args) },
    'store/useAuthStore': { __esModule: true, default: { getState: () => server.session } },
    'utils/featureFlags': { supports: name => server.flags.includes(name) },
    'utils/rebook': { openRebook: async () => true },
  });
  const Component = load('screens/Customer/Bookings/CurrentBookingActions').default;
  const outer = runtime.mount(Component, { bookingId: ID, status, token: 't', refresh: () => {} });
  let inner;
  const views = [];
  const open = async () => {
    const trigger = () => expand(outer.render());
    const first = pressables(trigger())[0];
    if (!first) return null;
    first.props.onPress();
    const tree = outer.render();
    const manage = nodes(tree).find(node => typeof node.type === 'function' && !PURE.includes(node.type.name));
    inner = runtime.mount(manage.type, manage.props);
    views.push(inner);
    return show();
  };
  const show = async () => expand(await settle(inner));
  return {
    open, show,
    outer: () => expand(outer.render()),
    press: async title => {
      const tree = await show();
      assert.ok(enabled(tree, title), 'button available: ' + title);
      await button(tree, title).props.onPress();
      return show();
    },
    type: async text => {
      const input = nodes(await show()).find(node => node.type === 'TextInput');
      input.props.onChangeText(text);
      return show();
    },
    confirm: async () => {
      const actions = server.alerts.at(-1)[2];
      await actions.find(entry => entry.text === 'Confirm').onPress();
      return show();
    },
    close: () => views.forEach(view => view.unmount()),
  };
}

// Opens the cancellation section and fills in a reason.
async function readyToCancel(server) {
  const view = panel(server);
  await view.open();
  await view.press('Cancel booking');
  if (enabled(await view.show(), 'Cancel appointment') || nodes(await view.show()).some(n => n.type === 'TextInput')) {
    await view.type('Plans changed');
  }
  return view;
}

test('11b: a refusal from the refund calculation blocks cancelling', async () => {
  const server = bookingServer();
  server.estimate = { cancellationEligible: false, estimatedRefundAmount: 0, refundPercentage: 0,
    reason: 'Appointment has already started' };
  const view = await readyToCancel(server);
  const tree = await view.show();
  assert.match(words(tree), /already started/);
  assert.equal(enabled(tree, 'Cancel appointment'), false);
  assert.equal(server.patches.length, 0);
  view.close();
});

for (const [name, change] of [
  ['the estimate changed', server => { server.estimate = { estimatedRefundAmount: 0, refundPercentage: 0 }; }],
  ['the server now refuses', server => { server.eligibility = { eligible: false, reason: 'Too late now' }; }],
  ['the booking moved', server => { server.detail.startTime = '11:00'; }],
  ['the account changed', server => { server.session = { token: 'u', user: { _id: 'customer-b' } }; }],
]) {
  test('11b: no cancellation is sent when ' + name + ' before the final confirmation', async () => {
    const server = bookingServer();
    const view = await readyToCancel(server);
    await view.press('Cancel appointment');
    change(server);
    await view.confirm();
    assert.equal(server.patches.length, 0);
    view.close();
  });
}

test('11b: an unchanged estimate is cancelled once', async () => {
  const server = bookingServer();
  server.onPatch = () => { server.detail.status = 'CANCELLED'; };
  const view = await readyToCancel(server);
  await view.press('Cancel appointment');
  const tree = await view.confirm();
  assert.equal(server.patches.length, 1);
  assert.match(words(tree), /Booking cancelled/);
  view.close();
});

test('11b: an unpaid booking is never shown as due a refund', async () => {
  const server = bookingServer({ status: 'PENDING', appointmentCode: undefined });
  const view = await readyToCancel(server);
  const text = words(await view.show());
  assert.match(text, /No payment is recorded/);
  assert.doesNotMatch(text, /Estimated refund · Rs 300/);
  view.close();
});

test('11b: refund records of another booking are not shown', async () => {
  const server = bookingServer({ status: 'CANCELLED' });
  server.refund = { bookingId: OTHER, refundStatus: 'COMPLETED', refundAmount: 999 };
  const view = panel(server);
  const text = words(await view.open());
  assert.doesNotMatch(text, /999|COMPLETED/);
  assert.match(text, /could not be verified/);
  view.close();
});

test('11b: a failed refund lookup is not reported as no refund', async () => {
  const server = bookingServer({ status: 'CANCELLED' });
  server.refund = new Error('offline');
  const view = panel(server);
  const text = words(await view.open());
  assert.match(text, /could not be checked/);
  assert.doesNotMatch(text, /No refund record/);
  view.close();
});

const soon = () => new Date(Date.now() + 240000).toISOString();
const proposal = extra => bookingServer({ status: 'PENDING_CUSTOMER_RESCHEDULE', appointmentCode: undefined,
  rescheduleProposedStartTime: '11:00', rescheduleProposedEndTime: '11:30', holdExpiresAt: soon(), ...extra });

for (const [name, extra] of [
  ['has no deadline', { holdExpiresAt: null }],
  ['has expired', { holdExpiresAt: new Date(Date.now() - 1000).toISOString() }],
  ['has no new end time', { rescheduleProposedEndTime: null }],
  ['has no original time', { startTime: undefined }],
]) {
  test('11b: a proposal that ' + name + ' cannot be answered', async () => {
    const server = proposal(extra);
    const view = panel(server);
    const tree = await view.open();
    assert.equal(enabled(tree, 'Accept new time'), false);
    assert.equal(enabled(tree, 'Reject new time'), false);
    assert.equal(server.patches.length, 0);
    view.close();
  });
}

test('11b: a proposal replaced while the dialog was open is not answered', async () => {
  const server = proposal();
  const view = panel(server);
  await view.open();
  await view.press('Accept new time');
  server.detail.rescheduleProposedStartTime = '12:00';
  server.detail.rescheduleProposedEndTime = '12:30';
  const tree = await view.confirm();
  assert.equal(server.patches.length, 0);
  assert.match(words(tree), /changed/);
  view.close();
});

for (const [name, saved] of [['end time', { endTime: '11:45' }], ['date', { bookingDate: '2099-01-06T00:00:00.000Z' }]]) {
  test('11b: acceptance is not confirmed when the saved ' + name + ' differs', async () => {
    const server = proposal();
    server.onPatch = () => Object.assign(server.detail,
      { status: 'PENDING_CUSTOMER', startTime: '11:00', endTime: '11:30' }, saved);
    const view = panel(server);
    await view.open();
    await view.press('Accept new time');
    const tree = await view.confirm();
    assert.equal(server.patches.length, 1);
    assert.match(words(tree), /not confirmed/);
    view.close();
  });
}

test('11b: one future flag does not hide the other current actions', async () => {
  const visible = (status, flags) => {
    const server = bookingServer({ status });
    server.flags = flags;
    return words(panel(server).outer());
  };
  assert.match(visible('PENDING_BARBER', ['cancel']), /Manage appointment/);
  assert.match(visible('PENDING_CUSTOMER_RESCHEDULE', ['cancel']), /Review new time/);
  assert.match(visible('PENDING_BARBER', ['proposals']), /Manage appointment/);
  assert.equal(visible('PENDING_CUSTOMER_RESCHEDULE', ['proposals']), '');
  assert.equal(visible('CONFIRMED', ['cancel']), '');
  // With moves only, the flagged panel keeps "Manage appointment", so this one is named apart.
  assert.equal(visible('CONFIRMED', ['moves']), 'Cancel options');
  const screenSource = fs.readFileSync(path.join(SRC, 'screens/Customer/Bookings/BookingScreen.js'), 'utf8');
  assert.doesNotMatch(screenSource, /supports\('cancel'\) && !supports\('moves'\)/);
});

test('11b: missing timing evidence is never treated as an open request', async () => {
  const utils = loader()('utils/bookingUtils');
  assert.equal(utils.requestWindow({ status: 'PENDING_BARBER' }).open, false);
  assert.equal(utils.requestWindow({ status: 'PENDING_BARBER_APPROVAL', date: '2099-01-05' }).open, false);
  assert.equal(utils.requestWindow({ status: 'PENDING_BARBER_APPROVAL', date: '2099-01-05',
    startTime: '10:00', holdExpiresAt: null }).open, true);
  for (const [status, extra] of [['PENDING_BARBER', { holdExpiresAt: null }],
    ['PENDING_BARBER_APPROVAL', { holdExpiresAt: null, startTime: null }]]) {
    const server = barberServer(status, extra);
    assert.equal((await actions(server).barberAction('ACCEPT', ID, 't')).success, false);
    assert.equal(writes(server), 0);
  }
});

test('11b: signing out or switching during the check sends nothing', async () => {
  for (const next of [{ token: 'u', user: { _id: 'barber-b' } }, { token: null, user: null }]) {
    let session = { token: 't', user: { _id: 'barber-a' } };
    const server = barberServer();
    const read = server.api.getBookingRequestDetails;
    server.api.getBookingRequestDetails = async id => { const value = await read(id); session = next; return value; };
    const module = loader({
      'services/BarberService': { __esModule: true, default: server.api },
      'store/useAuthStore': { __esModule: true, default: { getState: () => session } },
    })('services/barberBookingActions');
    assert.equal((await module.barberAction('ACCEPT', ID, 't')).success, false);
    assert.equal(writes(server), 0);
  }
});

test('11b: accept must reach the state of its own flow', async () => {
  for (const [from, wrong] of [['PENDING_BARBER', 'CONFIRMED'], ['PENDING_BARBER_APPROVAL', 'PENDING_CUSTOMER']]) {
    const server = barberServer(from);
    server.fail = () => { server.status = wrong; return { success: true, data: { bookingId: ID, status: wrong } }; };
    const result = await actions(server).barberAction('ACCEPT', ID, 't');
    assert.equal(result.success, false);
    assert.equal(result.stale, true);
    assert.match(result.message, /Refresh/);
    assert.equal(writes(server), 1);
  }
});

async function tapQueueNotice(roles) {
  const runtime = hookRuntime();
  const rebooked = [];
  const visits = [];
  const session = { token: 't', isAuthenticated: true, user: { _id: 'u1', roles } };
  const item = { _id: ID, type: 'QUEUE_EXPIRED', title: 'Queue', message: 'Gone', createdAt: '2099-01-01',
    data: { rebook: { salonId: 's', serviceIds: ['x'] } } };
  const store = { notifications: [item], unreadCount: 1, fetchNotifications: () => {}, fetchUnreadCount: () => {},
    refreshNotifications: () => {}, loadMoreNotifications: () => {}, markAsRead: async () => {}, markAllAsRead: () => {} };
  const auth = selector => selector(session);
  auth.getState = () => session;
  const load = loader({
    react: runtime.react,
    'react-native': { ...panelNative, FlatList: 'FlatList', RefreshControl: 'RefreshControl' },
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
    '@expo/vector-icons': { Ionicons: 'Icon' },
    'components/shared/AppointmentNotice': { AppointmentNotice: 'AppointmentNotice' },
    'store/useAuthStore': { __esModule: true, default: auth },
    'store/useNotificationStore': { __esModule: true, default: () => store },
    'utils/rebook': { openRebook: (...args) => rebooked.push(args) },
    'utils/featureFlags': { supports: () => false },
  });
  const Component = load('screens/shared/notifications/NotificationsScreen').default;
  const view = runtime.mount(Component, { navigation: { navigate: (...args) => visits.push(args) } });
  const list = nodes(view.render()).find(node => node.type === 'FlatList');
  list.props.renderItem({ item }).props.onPress();
  return { rebooked, visits };
}

test('11b: a queue tap on an ambiguous multi-role account stays in the inbox', async () => {
  const both = await tapQueueNotice(['CUSTOMER', 'BARBER']);
  assert.equal(both.rebooked.length, 0);
  assert.equal(both.visits.length, 0);
  assert.equal((await tapQueueNotice(['CUSTOMER'])).rebooked.length, 1);
});

test('11b: rebooking stops if the account changed while the salon loaded', async () => {
  let session = { token: 't', user: { _id: 'a' } };
  const visits = [];
  const alerts = [];
  for (const fail of [false, true]) {
    session = { token: 't', user: { _id: 'a' } };
    const { openRebook } = loader({
      'react-native': { Alert: { alert: (...args) => alerts.push(args) } },
      'navigation/navigationRef': { __esModule: true, default: { navigate: (...args) => visits.push(args) } },
      'store/useAuthStore': { __esModule: true, default: { getState: () => session } },
      'services/salonService': { __esModule: true, default: {
        getSalonDetails: async () => { session = { token: 'u', user: { _id: 'b' } };
          if (fail) throw new Error('offline'); return {}; },
        getSalonServices: async () => [{ _id: 's1' }],
      } },
    })('utils/rebook');
    assert.equal(await openRebook({ salonId: 'x', serviceIds: ['s1'] }, 't'), false);
  }
  assert.equal(visits.length, 0);
  assert.equal(alerts.length, 0);
});

// Drives the review screen after an unanswered submission.
async function resubmit(pages) {
  const runtime = hookRuntime();
  const posts = [];
  const asked = [];
  const alerts = [];
  const session = { token: 't', user: { _id: 'u1' } };
  const auth = selector => selector(session);
  auth.getState = () => session;
  const slot = { startTime: '10:00', endTime: '10:30', isAvailable: true, bookingFlow: 'REGULAR' };
  const load = loader({
    react: runtime.react,
    'react-native': { ...panelNative, Alert: { alert: (...args) => alerts.push(args) } },
    '@expo/vector-icons': { Ionicons: 'Icon' },
    'screens/Customer/Explore/QueueStatus': { __esModule: true, default: 'QueueStatus' },
    'screens/Customer/Explore/PointsQuote': { __esModule: true, default: 'PointsQuote' },
    'utils/featureFlags': { supports: () => false },
    'store/useAuthStore': { __esModule: true, default: auth },
    'utils/submissionLock': { hasUnconfirmed: () => true, markUnconfirmed: () => {}, clearUnconfirmed: () => {} },
    'services/bookingService': { __esModule: true,
      slotOptions: () => [slot],
      default: {
        getMyQueue: async () => ({ success: true, data: null }),
        getAllBookings: async (token, page = 1) => { asked.push(page); return pages(page); },
        getAvailableSlots: async () => ({}),
        createBooking: async () => { posts.push(1); return { success: true, data: { bookingId: ID, status: 'PENDING_BARBER' } }; },
      } },
  });
  const Component = load('screens/Customer/Explore/BookingReviewScreen').default;
  const view = runtime.mount(Component, { navigation: { goBack: () => {} }, route: { params: {
    branchId: 'b', salon: { name: 'Salon' }, selectedServices: [{ _id: 's1', price: 100, durationMinutes: 30 }],
    selectedBarber: { barberProfileId: 'p', name: 'Ali' }, selectedDate: '2099-01-05', selectedSlot: slot } } });
  const confirm = pressables(view.render()).find(node => node.props.onPress?.name === 'handleConfirmBooking');
  await confirm.props.onPress();
  return { posts, asked, alerts };
}
const bookingPage = (page, rows, totalPages = 2) =>
  ({ bookings: rows, page, limit: 100, total: 101, totalPages });
const done = id => ({ _id: id, status: 'COMPLETED' });

test('11b: an active booking on page 2 stops a second submission', async () => {
  const result = await resubmit(page => bookingPage(page,
    page === 1 ? [done('one')] : [{ _id: 'two', status: 'CONFIRMED' }]));
  assert.equal(result.posts.length, 0);
  assert.deepEqual(result.asked, [1, 2]);
  assert.equal(result.alerts.at(-1)[0], 'Already submitted');
});

test('11b: failed or inconsistent pages keep the submission blocked', async () => {
  for (const second of [() => { throw lost(); }, () => bookingPage(1, [done('two')]),
    () => bookingPage(2, [done('one')])]) {
    const result = await resubmit(page => (page === 1 ? bookingPage(1, [done('one')]) : second()));
    assert.equal(result.posts.length, 0);
    assert.match(JSON.stringify(result.alerts.at(-1)), /View bookings/);
  }
});

test('11b: a failed area search shows the real error', async () => {
  const runtime = hookRuntime();
  const salonService = { getSalons: async () => [], getNearbySalons: async () => [],
    getSalonsByArea: async () => { throw httpError(500, 'Area search is down'); } };
  const animation = { start: () => {} };
  const load = loader({
    react: runtime.react,
    'react-native': { ...panelNative, PanResponder: { create: () => ({ panHandlers: {} }) },
      Animated: { View: 'View', Value: class { setValue() {} stopAnimation() {} interpolate() { return 0; } },
        spring: () => animation, timing: () => animation } },
    '@expo/vector-icons': { Ionicons: 'Icon' },
    'expo-location': { requestForegroundPermissionsAsync: async () => ({ status: 'denied' }), Accuracy: {} },
    '@maplibre/maplibre-react-native': { __esModule: true, Map: 'Map', Camera: 'Camera', Marker: 'Marker', MapView: 'Map' },
    'services/salonService': { __esModule: true, default: salonService },
    'services/favoriteService': { __esModule: true, default: { getFavorites: async () => [] } },
    'store/useAuthStore': { __esModule: true, default: selector => selector({ token: 't' }) },
  });
  const Component = load('screens/Customer/Explore/ExploreScreen').default;
  const previousFetch = global.fetch;
  global.fetch = async () => { throw new Error('offline'); };
  const log = console.log;
  console.log = () => {};
  try {
    const view = runtime.mount(Component, { navigation: {} });
    let tree = await settle(view);
    nodes(tree).find(node => node.type === 'TextInput').props.onChangeText('Clifton');
    tree = view.render();
    await nodes(tree).find(node => node.type === 'TextInput').props.onSubmitEditing();
    assert.match(words(await settle(view)), /Area search is down/);
    view.unmount();
  } finally {
    console.log = log;
    global.fetch = previousFetch;
  }
});

test('11b: an incomplete detail is read once more before anything is sent', async () => {
  const server = barberServer('PENDING_BARBER');
  const read = server.api.getBookingRequestDetails;
  let reads = 0;
  server.api.getBookingRequestDetails = async id => {
    const value = await read(id);
    if (!reads++) value.data.holdExpiresAt = null;
    return value;
  };
  assert.equal((await actions(server).barberAction('ACCEPT', ID, 't')).success, true);
  assert.equal(writes(server), 1);
});

test('11b: an open proposal closes itself when its deadline passes', async () => {
  const server = proposal({ holdExpiresAt: new Date(Date.now() + 400).toISOString() });
  const view = panel(server);
  assert.equal(enabled(await view.open(), 'Accept new time'), true);
  await new Promise(resolve => setTimeout(resolve, 1200));
  const tree = await view.show();
  assert.equal(enabled(tree, 'Accept new time'), false);
  assert.match(words(tree), /has passed/);
  view.close();
});

// Section 13.3 asks these taps to open the booking (or the barber's request), which is
// why they no longer stay in the inbox as the Step 07 checks expected.
test('11b: the newly routed types still refuse bad ids, other accounts and unclear roles', () => {
  const { routeForNotice, routeOrInbox } = loader()('utils/noticeRoute');
  for (const [type, role] of [['BOOKING_TIMEOUT', 'CUSTOMER'], ['OFF_PEAK_REJECTED', 'CUSTOMER'],
    ['OFF_PEAK_REQUEST', 'BARBER']]) {
    const opened = JSON.stringify(routeForNotice({ type, bookingId: ID }, [role], 'u'));
    assert.match(opened, new RegExp(ID));
    for (const bookingId of ['../bad', '', undefined]) {
      const route = routeForNotice({ type, bookingId }, [role], 'u');
      assert.equal(route[1].screen, 'Notifications');
    }
    assert.equal(routeForNotice({ type, bookingId: ID, recipientId: 'someone-else' }, [role], 'u'), null);
    assert.equal(routeForNotice({ type, bookingId: ID }, ['CUSTOMER', 'BARBER'], 'u'), null);
    const fallback = routeOrInbox({ type, bookingId: ID }, ['CUSTOMER', 'BARBER'], 'u');
    assert.doesNotMatch(JSON.stringify(fallback), new RegExp(ID));
  }
});

// ---------- Step 12: frontend against the current server ----------
test('12: a suggested time keeps the stored interval, cleanup included', () => {
  const { proposalFor } = loader({ 'components/shared/Panel': {}, react: require('react'), 'react-native': {} })(
    'components/Barber/ProposeTimePanel');
  const row = { date: '2099-01-05', startTime: '10:00', endTime: '10:45', totalDuration: 30 };
  assert.deepEqual(proposalFor(row, '11:00'), { newStartTime: '11:00', newEndTime: '11:45' });
  assert.equal(proposalFor({ ...row, endTime: undefined }, '11:00'), null);
  assert.equal(proposalFor({ ...row, endTime: '10:15' }, '11:00'), null);
  assert.equal(proposalFor(row, '23:30'), null);
  const today = { ...row, date: '2099-01-05' };
  assert.equal(proposalFor(today, '09:00', Date.parse('2099-01-05T09:30:00+05:00')), null);
});

test('12: a proposal that drops the cleanup time is not sent', async () => {
  const server = barberServer('PENDING_BARBER');
  const result = await actions(server).barberAction('PROPOSE', ID, 't', { newStartTime: '11:00', newEndTime: '11:30' });
  assert.equal(result.success, false);
  assert.equal(writes(server), 0);
});

test('12: a code or an off-peak booking counts as already paid', () => {
  const { paidEvidence } = loader()('utils/responseUtils');
  assert.equal(paidEvidence({ appointmentCode: 'A1' }), true);
  assert.equal(paidEvidence({ isOffPeakBooking: true }), true);
  assert.equal(paidEvidence({ status: 'PENDING_CUSTOMER', appointmentCode: null, depositPreviouslyRecorded: true }), true);
  assert.equal(paidEvidence({ status: 'PENDING_CUSTOMER' }), false);
});

test('12: pending requests older than the newest notification page are recovered', async () => {
  const server = barberServer('PENDING_BARBER_APPROVAL');
  const older = 'c'.repeat(24);
  const pages = [];
  const reads = [];
  const { barber } = barberStores(server, {
    getBookingRequestDetails: async id => { reads.push(id); return { success: true, data: server.row(id) }; },
    getDailyTimeline: async () => ({ success: true, data: {} }),
    getNotifications: async ({ page }) => { pages.push(page); return { success: true, data: { pagination: { page, totalPages: 2 },
      notifications: page === 2 ? [{ type: 'OFF_PEAK_REQUEST', bookingId: older }] : [] } }; },
  });
  await barber.getState().syncPendingRequests();
  assert.ok(barber.getState().pendingRequests[older]);
  await barber.getState().syncPendingRequests();
  assert.deepEqual(pages, [1, 2, 1]);
  server.status = 'CONFIRMED';
  await barber.getState().syncPendingRequests();
  assert.equal(barber.getState().pendingRequests[older], undefined);
  const count = reads.length;
  await barber.getState().syncPendingRequests();
  assert.equal(reads.length, count, 'an answered request is not read again');
});

test('12: price history requires the selected salon and verifies the service', async () => {
  const requests = [];
  const load = loader({
    react: {}, 'react-native': {}, 'components/shared/Panel': {},
    'services/apiRequest': { request: async (token, method, url, query) => {
      requests.push({ method, url, query });
      return { serviceId: ID, history: [], totalPages: 2 };
    } },
  });
  const { loadPriceHistory } = load('screens/Owner/Profile/PriceHistory');
  await assert.rejects(loadPriceHistory('t', '', ID, 1), /Choose a salon/);
  assert.equal(requests.length, 0);
  await loadPriceHistory('t', OTHER, ID, 2);
  assert.deepEqual(requests[0], { method: 'GET', url: 'owner/services/' + ID + '/history',
    query: { branchId: OTHER, page: 2, limit: 10 } });
  await assert.rejects(loadPriceHistory('t', OTHER, OTHER, 1), /verified/);
});

// ---------- Step 12: owner salon selection ----------
function ownerSide(salons) {
  const zustand = require('zustand');
  const auth = zustand.create(() => ({ token: 't', user: { _id: 'owner-a' } }));
  const sent = [];
  const reply = async () => ({ data: { success: true, data: {} } });
  const api = { get: async (url, config) => { sent.push([url, config.params]); return reply(); },
    post: async (url, body) => { sent.push([url, body]); return reply(); },
    patch: async (url, body) => { sent.push([url, body]); return reply(); },
    put: async (url, body) => { sent.push([url, body]); return reply(); } };
  const load = loader({
    'store/useAuthStore': { __esModule: true, default: auth },
    'services/statisticsService': { __esModule: true, default: { getOwnerSalons: salons } },
    'services/api': { __esModule: true, default: api },
    'services/apiRequest': {}, 'utils/featureFlags': { supports: () => false },
  });
  return { auth, sent, store: load('store/useOwnerSalonStore'),
    staff: load('services/ownerStaffService').default, services: load('services/ownerService').default };
}

test('12: with no verified salon no owner request is sent', async () => {
  const broken = ownerSide(async () => { throw httpError(500, 'Internal server error'); });
  await assert.rejects(broken.staff.getBarbers('t'), /could not be loaded/);
  await assert.rejects(broken.services.createService({ name: 'Cut' }, 't'), /could not be loaded/);
  assert.equal(broken.sent.length, 0);
});

test('12: several salons need an explicit choice, used on every request', async () => {
  const side = ownerSide(async () => [{ _id: ID, name: 'A' }, { _id: OTHER, name: 'B' }]);
  await assert.rejects(side.staff.getBarbers('t'), /Choose a salon/);
  side.store.default.getState().select('f'.repeat(24));
  assert.equal(side.store.activeSalonId(side.store.default.getState()), '');
  side.store.default.getState().select(OTHER);
  await side.staff.getBarberSchedule('t', 'p1');
  await side.staff.addBarber('t', { phoneNumber: '03001234567' });
  await side.services.updateServicePrice('s1', 100, 't');
  assert.deepEqual(side.sent.map(([, params]) => params.branchId), [OTHER, OTHER, OTHER]);
});

test('12: changing account clears the salons', async () => {
  const side = ownerSide(async () => [{ _id: ID, name: 'A' }]);
  await side.store.default.getState().load();
  assert.equal(side.store.activeSalonId(side.store.default.getState()), ID);
  side.auth.setState({ user: { _id: 'owner-b' } });
  assert.deepEqual(side.store.default.getState().salons, []);
});
