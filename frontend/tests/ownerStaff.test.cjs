const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const babel = require('@babel/core');
const { toastOf } = require('./support/ui.cjs');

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

const A = 'a'.repeat(24), B = 'b'.repeat(24), profile = '1'.repeat(24), user = '2'.repeat(24);
const other = '3'.repeat(24), replacement = '4'.repeat(24), bookingId = '5'.repeat(24);
const scope = { ownerId: A, branchId: B };
const ok = data => ({ data: { success: true, data } });
const next = () => new Promise(resolve => setTimeout(resolve, 10));
const info = { _id: profile, name: 'Barber', branch: { _id: B, name: 'Salon' }, userId: user, schedule: [] };
const booking = { bookingId, barberId: user, status: 'CONFIRMED', bookingDate: '2026-12-31T19:00:00Z',
  startTime: '11:00', endTime: '11:45', depositAmount: 300 };
const option = { barberProfileId: other, barberUserId: replacement, name: 'Second', available: true };
const options = (fields = {}, list = [option]) => ok({ booking: { ...booking, currentBarberId: user, ...fields }, options: list });
const assigned = fields => ok({ booking: { ...booking, previousBarberId: user, barber: option, ...fields } });
const cancelled = fields => ok({ bookingId, status: 'CANCELLED', refundedAmount: 300, ...fields });
const team = (page = 1, extra = {}) => ok({ barbers: [info], page: String(page), totalPages: 2, total: 11, ...extra });
function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}
function harness(api, mocks = {}) {
  let index = 0;
  const slots = [], effects = [], cleanup = [], alerts = [];
  const react = {
    ...require('react'),
    useState(initial) {
      const i = index++;
      if (!(i in slots)) slots[i] = initial;
      return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }];
    },
    useCallback(fn, deps) {
      const i = index++;
      if (!slots[i] || deps.some((d, j) => d !== slots[i].deps[j])) slots[i] = { fn, deps };
      return slots[i].fn;
    },
    useMemo(fn, deps) { const i = index++; if (!slots[i] || deps.some((v, j) => v !== slots[i].deps[j])) slots[i] = { value: fn(), deps }; return slots[i].value; },
    useRef(value) { return react.useState({ current: value })[0]; },
    useEffect(fn, deps) {
      const i = index++;
      if (!slots[i] || deps.some((d, j) => d !== slots[i][j])) {
        slots[i] = deps;
        effects.push(() => { cleanup[i]?.(); cleanup[i] = fn(); });
      }
    },
  };
  const auth = { token: 'token', user: { id: A } };
  const branch = { selectedId: B, loaded: true };
  const store = state => Object.assign(selector => selector ? selector(state) : state, { getState: () => state });
  const load = loader({
    zustand: require('./support/ui.cjs').zustand,
    react,
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    'assets/owner/cover.jpg': 1, 'assets/owner/calendar.png': 2,
    'services/api': api,
    'store/useAuthStore': store(auth),
    'store/useOwnerSalonStore': { __esModule: true, default: store(branch), activeSalonId: state => state.selectedId },
    'react-native': {
      BackHandler: { addEventListener: () => ({ remove() {} }) },
      Alert: { alert: (...args) => alerts.push(args) }, Platform: { OS: 'android' },
      StyleSheet: { create: s => s },
      ...Object.fromEntries('View ScrollView Text Modal TextInput KeyboardAvoidingView Pressable ActivityIndicator TouchableOpacity RefreshControl'.split(' ').map(k => [k, k])),
    },
    '@expo/vector-icons': { Ionicons: 'Icon' },
    '@react-navigation/native': {
      useFocusEffect: fn => react.useEffect(fn, [fn]), useNavigation: () => ({}), usePreventRemove() {},
    },
    ...mocks,
  });
  const render = fn => {
    index = 0;
    const result = fn();
    effects.splice(0).forEach(run => run());
    return result;
  };
  return { react, load, auth, branch, alerts, render, unmount: () => cleanup.forEach(fn => fn?.()) };
}
function nodes(node) {
  if (Array.isArray(node)) return node.flatMap(nodes);
  return node?.props ? [node, ...nodes(node.props.children)] : [];
}
function fixture(server, mocks) {
  const calls = [];
  const api = {};
  for (const method of ['get', 'post', 'patch', 'put']) {
    api[method] = async (url, arg, config = arg) => {
      const fields = method === 'get' ? arg.params : arg;
      calls.push([method, url, fields]);
      assert.equal(config.headers.Authorization, 'Bearer token');
      assert.equal(fields.branchId, B);
      return server(method, url, fields);
    };
  }
  const h = harness(api, mocks);
  const { default: staff, ...utils } = h.load('services/ownerStaffService');
  return { ...h, staff, calls, ...utils };
}

test('search is literal and paged at the selected salon, with numeric page controls', async () => {
  const { staff, calls } = fixture(() => team(2));
  const page = await staff.getBarbers(scope, 2, ' a.b( ');
  assert.deepEqual(calls, [['get', '/api/owner/barbers', { branchId: B, limit: 10, page: 2, search: 'a\\.b\\(' }]]);
  assert.equal(page.page, 2);
  assert.equal(page.total, 11);
});
test('empty list and malformed replies have distinct results', async () => {
  const results = [team(1, { total: 0, totalPages: 0, barbers: [] }), ok({}), team(2), { data: { success: false } }];
  const { staff } = fixture(() => results.shift());
  assert.equal((await staff.getBarbers(scope)).totalPages, 1);
  for (let i = 0; i < 3; i++) await assert.rejects(staff.getBarbers(scope), /Unexpected/);
});
test('no guessed salon, signed-out owner or invalid profile is sent to the server', async () => {
  const { staff, auth, branch, calls } = fixture(() => team());
  await assert.rejects(staff.getBarbers(null));
  await assert.rejects(staff.getBarbers({ ...scope, branchId: A }));
  assert.throws(() => staff.getBarberDetails(scope, '../x'));
  branch.selectedId = '';
  await assert.rejects(staff.getBarbers(scope));
  branch.selectedId = B;
  auth.token = '';
  await assert.rejects(staff.getBarbers(scope));
  assert.equal(calls.length, 0);
});
test('a delayed list cannot cross owners or salons', async () => {
  for (const key of ['auth', 'branch']) {
    const wait = deferred();
    const f = fixture(() => wait.promise);
    const pending = f.staff.getBarbers(scope);
    if (key === 'auth') f.auth.user = { id: B };
    else f.branch.selectedId = A;
    wait.resolve(team());
    await assert.rejects(pending, /changed/);
  }
});
test('valid local and international numbers remain 11-digit strings', async () => {
  const { staff, calls } = fixture(() => ok({ _id: profile, currentBranchId: B }));
  for (const input of ['0300 1234567', '+92 3001234567']) await staff.addBarber(scope, input);
  for (const call of calls) assert.deepEqual(call, ['post', '/api/owner/barbers/add', { branchId: B, phoneNumber: '03001234567' }]);
});
test('bad phones and short removal reasons never send a request', () => {
  const { calls, staff } = fixture();
  for (const input of ['', '+9203001234567', '3001234567', '0300-1234567', '0300123456', '02112345678'])
    assert.throws(() => staff.addBarber(scope, input));
  assert.throws(() => staff.removeBarber(scope, profile, '  xx '));
  assert.equal(calls.length, 0);
});
test('a different salon on the created record cannot confirm addition', async () => {
  const { staff } = fixture(() => ok({ _id: profile, currentBranchId: A }));
  await assert.rejects(staff.addBarber(scope, '03001234567'), { uncertain: true });
});
test('details and schedule use profile ids, verify branch and read the real array', async () => {
  const results = [ok(info), ok([]), ok({ ...info, branch: { _id: A } }), ok({ ...info, _id: B }), ok({})];
  const { staff, calls } = fixture(() => results.shift());
  assert.equal((await staff.getBarberDetails(scope, profile)).name, 'Barber');
  assert.deepEqual(await staff.getBarberSchedule(scope, profile), []);
  assert.equal(calls[0][1], '/api/owner/barbers/' + profile);
  assert.equal(calls[1][1], calls[0][1] + '/schedule');
  await assert.rejects(staff.getBarberDetails(scope, profile));
  await assert.rejects(staff.getBarberDetails(scope, profile));
  await assert.rejects(staff.getBarberSchedule(scope, profile));
});
const week = (over = {}) => [
  { dayOfWeek: 'MONDAY', startTime: '10:00', endTime: '17:00', breakStart: '13:00', breakEnd: '14:00', isWorkingDay: true, ...over },
  { dayOfWeek: 'TUESDAY', startTime: '09:00', endTime: '18:00', breakStart: '', breakEnd: '', isWorkingDay: false },
];
const sentRows = [
  { dayOfWeek: 'MONDAY', startTime: '10:00', endTime: '17:00', breakStart: '13:00', breakEnd: '14:00', isWorkingDay: true },
  { dayOfWeek: 'TUESDAY', startTime: '09:00', endTime: '18:00', breakStart: null, breakEnd: null, isWorkingDay: false },
];
const saved = { requestId: bookingId, barberProfileId: profile, effectiveDate: '2026-12-26T10:00:00.000Z', totalDays: 2,
  message: 'Schedule change saved.' };
const httpError = (status, code) => Object.assign(new Error('refused'), { response: { status, data: { success: false, error: { code, message: code } } } });
test('a first schedule is created with POST and the saved rows are checked', async () => {
  const { staff, calls } = fixture(() => ok(sentRows));
  const result = await staff.saveSchedule(scope, profile, week(), false);
  assert.deepEqual(calls, [['post', '/api/owner/barbers/' + profile + '/schedule', { schedule: sentRows, branchId: B }]]);
  assert.equal(result.length, 2);
});
test('a change to a saved schedule is sent with PUT and answers with the start date', async () => {
  const { staff, calls } = fixture(() => ok(saved));
  const result = await staff.saveSchedule(scope, profile, week(), true);
  assert.deepEqual(calls, [['put', '/api/owner/barbers/' + profile + '/schedule', { schedule: sentRows, branchId: B }]]);
  assert.equal(result.effectiveDate, saved.effectiveDate);
});
test('a schedule reply for another barber, another size or without a date is not trusted', async () => {
  for (const [existing, reply] of [[true, { ...saved, barberProfileId: other }], [true, { ...saved, effectiveDate: undefined }],
    [true, { ...saved, totalDays: 1 }], [false, [sentRows[0]]], [false, []], [false, { rows: sentRows }],
    [false, [sentRows[0], { dayOfWeek: 'FRIDAY' }]]]) {
    const { staff } = fixture(() => ok(reply));
    await assert.rejects(staff.saveSchedule(scope, profile, week(), existing), { uncertain: true }, JSON.stringify(reply));
  }
});
test('saved days and times are kept; a day off sends placeholder hours and no break', () => {
  const { scheduleRows } = fixture().staff && fixture();
  const rows = scheduleRows([{ dayOfWeek: 'FRIDAY', startTime: '11:00', endTime: '20:00', isWorkingDay: true },
    { dayOfWeek: 'SUNDAY', startTime: null, endTime: undefined, breakStart: '12:00', breakEnd: '13:00', isWorkingDay: false }]);
  assert.deepEqual(rows[0], { dayOfWeek: 'FRIDAY', isWorkingDay: true, startTime: '11:00', endTime: '20:00', breakStart: null, breakEnd: null });
  assert.deepEqual(rows[1], { dayOfWeek: 'SUNDAY', isWorkingDay: false, startTime: '09:00', endTime: '18:00', breakStart: null, breakEnd: null });
});
test('an invalid schedule is refused before anything is sent', () => {
  const { staff, calls } = fixture();
  const mon = week()[0];
  for (const [bad, pattern] of [
    [[], /at least one day/], [null, /at least one day/],
    [[mon, { ...mon }], /more than once/], [[{ ...mon, dayOfWeek: 'FUNDAY' }], /unknown day/],
    [[{ ...mon, isWorkingDay: 'yes' }], /working day or day off/],
    [[{ ...mon, startTime: '25:00' }], /valid start and end/], [[{ ...mon, endTime: '9:5' }], /valid start and end/],
    [[{ ...mon, startTime: '17:00', endTime: '10:00' }], /end time must be after/], [[{ ...mon, endTime: '10:00' }], /end time must be after/],
    [[{ ...mon, breakEnd: '' }], /both break times/], [[{ ...mon, breakStart: '', breakEnd: '14:00' }], /both break times/],
    [[{ ...mon, breakStart: '14:00', breakEnd: '13:00' }], /within working hours/],
    [[{ ...mon, breakStart: '09:00', breakEnd: '10:30' }], /within working hours/],
    [[{ ...mon, breakStart: '16:00', breakEnd: '18:00' }], /within working hours/],
    [[{ ...mon, breakStart: 'noon', breakEnd: '14:00' }], /valid break times/],
  ]) for (const existing of [true, false]) assert.throws(() => staff.saveSchedule(scope, profile, bad, existing), pattern, JSON.stringify(bad));
  assert.equal(calls.length, 0);
});
test('schedule refusals reach the owner and a lost reply is reported as uncertain', async () => {
  for (const [status, code] of [[403, 'BRANCH_NOT_APPROVED'], [403, 'FORBIDDEN'], [409, 'ACTIVE_REQUEST_EXISTS'], [400, 'VALIDATION_ERROR']]) {
    const { staff } = fixture(() => { throw httpError(status, code); });
    await assert.rejects(staff.saveSchedule(scope, profile, week(), true), error => error.response.data.error.code === code && !error.uncertain, code);
  }
  for (const failure of [new Error('offline'), httpError(500, 'SERVER_ERROR'), httpError(409, undefined)]) {
    const { staff } = fixture(() => { throw failure; });
    await assert.rejects(staff.saveSchedule(scope, profile, week(), false), { uncertain: true });
  }
});

// ---------- owner leave for a barber ----------
const NOW = Date.parse('2026-12-19T20:30:00Z'); // 01:30 on 20 December in Karachi
const awayReply = (from, to, count = 2) => ok({ barberProfile: { _id: profile, unavailableFrom: from + 'T00:00:00.000Z',
  unavailableTo: to + 'T00:00:00.000Z', unavailabilityReason: 'Sick' }, affectedBookingsCount: count, affectedBookings: [] });
test('leave is sent as dates in Karachi time with the salon and the count is read back', async () => {
  const { staff, calls } = fixture(() => awayReply('2099-12-22', '2099-12-24'));
  const result = await staff.setUnavailability(scope, profile, { from: '2099-12-22', to: '2099-12-24', reason: ' Sick ' });
  assert.deepEqual(calls, [['patch', '/api/owner/barbers/' + profile + '/unavailability',
    { isUnavailable: true, unavailableFrom: '2099-12-22', unavailableTo: '2099-12-24', reason: 'Sick', branchId: B }]]);
  assert.equal(result.affectedBookingsCount, 2);
});
test('clearing leave sends only the flag and needs both dates gone in the reply', async () => {
  const cleared = ok({ barberProfile: { _id: profile, unavailableFrom: null, unavailableTo: null }, affectedBookings: [] });
  const { staff, calls } = fixture(() => cleared);
  await staff.clearUnavailability(scope, profile);
  assert.deepEqual(calls, [['patch', '/api/owner/barbers/' + profile + '/unavailability', { isUnavailable: false, branchId: B }]]);
  for (const reply of [awayReply('2099-12-22', '2099-12-24'), ok({ barberProfile: { _id: other, unavailableFrom: null, unavailableTo: null } }), ok({})]) {
    await assert.rejects(fixture(() => reply).staff.clearUnavailability(scope, profile), { uncertain: true });
  }
});
test('leave replies for other dates, another barber or without a count are not trusted', async () => {
  for (const reply of [awayReply('2099-12-23', '2099-12-24'), awayReply('2099-12-22', '2099-12-25'),
    awayReply('2099-12-22', '2099-12-24', null), awayReply('2099-12-22', '2099-12-24', -1),
    ok({ barberProfile: { _id: other, unavailableFrom: '2099-12-22', unavailableTo: '2099-12-24' }, affectedBookingsCount: 0 })]) {
    await assert.rejects(fixture(() => reply).staff.setUnavailability(scope, profile,
      { from: '2099-12-22', to: '2099-12-24', reason: 'Sick' }), { uncertain: true });
  }
});
test('leave dates follow Karachi time: today is allowed, the past and impossible dates are not', () => {
  const { unavailabilityInput } = fixture();
  assert.deepEqual(unavailabilityInput({ from: '2026-12-20', to: '2026-12-20', reason: 'Sick' }, NOW),
    { unavailableFrom: '2026-12-20', unavailableTo: '2026-12-20', reason: 'Sick' });
  for (const [input, pattern] of [
    [{ from: '2026-12-19', to: '2026-12-21', reason: 'Sick' }, /cannot be in the past/],
    [{ from: '2026-12-21', to: '2026-12-20', reason: 'Sick' }, /before the first day/],
    [{ from: '2027-02-31', to: '2027-03-01', reason: 'Sick' }, /real dates/],
    [{ from: '2026-12-22', to: '22-12-2026', reason: 'Sick' }, /real dates/],
    [{ from: '', to: '', reason: 'Sick' }, /real dates/],
    [{ from: undefined, to: '2026-12-22', reason: 'Sick' }, /real dates/],
    [{ from: '2026-12-22', to: '2026-12-23', reason: 'ab' }, /3 to 300/],
    [{ from: '2026-12-22', to: '2026-12-23', reason: '  ' }, /3 to 300/],
    [{ from: '2026-12-22', to: '2026-12-23', reason: 'x'.repeat(301) }, /3 to 300/],
  ]) assert.throws(() => unavailabilityInput(input, NOW), pattern, JSON.stringify(input));
});
test('invalid leave is never sent and server refusals are passed on', async () => {
  const { staff, calls } = fixture();
  assert.throws(() => staff.setUnavailability(scope, profile, { from: '2020-01-01', to: '2020-01-02', reason: 'Sick' }));
  assert.throws(() => staff.setUnavailability(scope, 'bad', { from: '2099-01-01', to: '2099-01-02', reason: 'Sick' }));
  assert.equal(calls.length, 0);
  for (const [status, code] of [[403, 'BRANCH_NOT_APPROVED'], [400, 'UNAVAILABILITY_IN_PAST'], [404, 'BARBER_NOT_FOUND']]) {
    const h = fixture(() => { throw httpError(status, code); });
    await assert.rejects(h.staff.setUnavailability(scope, profile, { from: '2099-01-01', to: '2099-01-02', reason: 'Sick' }),
      error => error.response.data.error.code === code && !error.uncertain, code);
  }
  await assert.rejects(fixture(() => { throw new Error('offline'); }).staff.setUnavailability(scope, profile,
    { from: '2099-01-01', to: '2099-01-02', reason: 'Sick' }), { uncertain: true });
});
test('removal needs the same profile and explicit detached state', async () => {
  const results = [{ _id: B, currentBranchId: null }, { _id: profile }, { _id: profile, currentBranchId: B },
    { _id: profile, currentBranchId: null }];
  const { staff, calls } = fixture(() => ok(results.shift()));
  for (let i = 0; i < 3; i++) await assert.rejects(staff.removeBarber(scope, profile, 'Leaving'), { uncertain: true });
  await staff.removeBarber(scope, profile, ' Leaving ');
  assert.deepEqual(calls[3], ['patch', '/api/owner/barbers/' + profile + '/remove', { branchId: B, reason: 'Leaving' }]);
});
test('Phase 11 lists pending and confirmed visits with no appointment code or customer phone in the UI model', async () => {
  const b = { ...booking, appointmentCode: 'private', customer: { name: 'Guest', phone: 'private' },
    barber: { _id: user }, status: 'PENDING_BARBER_APPROVAL', services: [{ name: 'Trim' }] };
  const { staff, calls, staffDate } = fixture(() => ok({ count: 1, bookings: [b] }));
  const rows = await staff.upcoming(scope, profile);
  assert.equal(rows[0].services, 'Trim');
  assert.equal(rows[0].barberId, user);
  assert.equal(JSON.stringify(rows).includes('private'), false);
  assert.match(staffDate(rows[0].bookingDate), /1 Jan 2027/);
  await staff.upcoming(scope);
  assert.deepEqual(calls[0], ['get', '/api/owner/bookings/needs-substitute', { branchId: B, barberProfileId: profile }]);
  assert.deepEqual(calls[1][2], { branchId: B });
  await assert.rejects(staff.upcoming(scope, ''));
  assert.equal(calls.length, 2);
});
test('substitution rechecks the options and sends only the server profile id and reason', async () => {
  const { staff, calls } = fixture(method => method === 'get' ? options() : assigned());
  await staff.resolve(scope, booking, option, ' Left salon ');
  assert.deepEqual(calls, [
    ['get', '/api/owner/bookings/' + bookingId + '/substitute-options', { branchId: B }],
    ['patch', '/api/owner/bookings/substitute', { branchId: B, bookingId, substituteBarberProfileId: other, reason: 'Left salon' }],
  ]);
});
test('a cancellation uses the owner route, not the customer deposit policy', async () => {
  const { staff, calls } = fixture(method => method === 'get' ? options({}, []) : cancelled());
  const row = await staff.resolve(scope, booking, null, 'No cover');
  assert.equal(row.refundedAmount, 300);
  assert.deepEqual(calls[1], ['patch', '/api/owner/bookings/' + bookingId + '/cancel', { branchId: B, reason: 'No cover' }]);
});
for (const [label, response] of [
  ['changed slot', options({ startTime: '12:00' })],
  ['changed assignment', options({ currentBarberId: replacement })],
  ['wrong visit', options({ bookingId: B })],
  ['unavailable substitute', options({}, [{ ...option, available: false }])],
  ['different user behind profile', options({}, [{ ...option, barberUserId: A }])],
]) test(label + ' prevents the substitution write', async () => {
  const { staff, calls } = fixture(() => response);
  await assert.rejects(staff.resolve(scope, booking, option, 'Left salon'));
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'get');
});
test('no write after closing the modal during the availability recheck', async () => {
  const { staff, calls } = fixture(() => options());
  await assert.rejects(staff.resolve(scope, booking, null, 'No cover', () => false));
  assert.equal(calls.length, 1);
});
test('missing or unavailable choice cannot trigger cancellation', async () => {
  const { staff, calls } = fixture();
  for (const item of [undefined, {}, { ...option, available: false }, { ...option, barberUserId: user }])
    await assert.rejects(staff.resolve(scope, booking, item, 'Left salon'));
  assert.equal(calls.length, 0);
});
for (const [label, choice, response] of [
  ['wrong barber', option, assigned({ barber: {} })], ['wrong booking', option, assigned({ bookingId: B })],
  ['wrong time', option, assigned({ endTime: '11:30' })], ['pending', option, assigned({ status: 'PENDING_BARBER_APPROVAL' })],
  ['partial amount', null, cancelled({ refundedAmount: 100 })], ['wrong cancellation', null, cancelled({ bookingId: A })],
  ['missing success', null, { data: { data: cancelled().data.data } }],
]) test(label + ' never confirms a write or retries automatically', async () => {
  const { staff, calls } = fixture(method => method === 'get' ? options() : response);
  await assert.rejects(staff.resolve(scope, booking, choice, 'No cover'), { uncertain: true });
  assert.equal(calls.length, 2);
});
const hook = 'screens/Owner/Staff/useOwnerStaff';
test('a delayed page never replaces the latest response or its error', async () => {
  const h = fixture();
  const { useStaffRead } = h.load(hook);
  const wait = deferred();
  const first = () => wait.promise;
  const second = async () => ['current'];
  const show = fn => h.render(() => useStaffRead(scope, fn));
  show(first);
  await next();
  assert.equal(show(second).loading, true);
  await next();
  wait.resolve(['old']);
  await next();
  assert.deepEqual(show(second).data, ['current']);
  const bad = async () => { throw new Error('server error'); };
  show(bad);
  await next();
  assert.equal(show(bad).error, 'server error');
  assert.equal(show(bad).data, undefined);
  h.unmount();
});
test('a double confirmation sends once and a late success after switching accounts is ignored', async () => {
  const h = fixture();
  const wait = deferred();
  const { useStaffWrite } = h.load(hook);
  const show = () => h.render(() => useStaffWrite(scope));
  let sent = 0, success = 0;
  const submit = show().prepare(() => { sent++; return wait.promise; }, () => success++);
  const first = submit();
  await submit();
  assert.equal(sent, 1);
  h.auth.user = { id: B };
  wait.resolve({});
  await first;
  assert.equal(success, 0);
  h.unmount();
});
test('a confirmation after a branch switch or screen close sends nothing', async () => {
  const h = fixture();
  const { useStaffWrite } = h.load(hook);
  const show = () => h.render(() => useStaffWrite(scope));
  const send = () => assert.fail('stale confirmation');
  const first = show().prepare(send);
  h.branch.selectedId = A;
  await first();
  h.branch.selectedId = B;
  const other = show().prepare(send);
  h.unmount();
  await other();
});
test('a removal conflict opens the filtered bookings flow and never replays removal', async () => {
  const navigation = { navigate: (...args) => routes.push(args) };
  const routes = [];
  const failure = { response: { status: 409, data: { error: { code: 'BARBER_HAS_UPCOMING_BOOKINGS', details: { count: 2 } } } } };
  const h = fixture(method => { if (method === 'patch') throw failure; return ok(info); },
    { '@react-navigation/native': { useNavigation: () => navigation,
      useRoute: () => ({ params: { scope, barberProfileId: profile } }),
      useFocusEffect: fn => h.react.useEffect(fn, [fn]) } });
  const Details = h.load('screens/Owner/Staff/OwnerBarberDetailsScreen').default;
  const show = () => nodes(h.render(Details));
  const press = label => show().find(n => n.type === 'Pressable' && nodes(n).some(t => t.props.children === label)).props.onPress();
  show();
  await next();
  press('Remove barber');
  show().find(n => n.type === 'TextInput').props.onChangeText('Leaving');
  press('Confirm removal');
  assert.equal(h.calls.length, 1);
  const dialog = show().find(n => n.props.dialog).props.dialog;
  assert.equal(dialog.danger, true);
  assert.equal(dialog.cancel, 'Keep barber');
  await dialog.send();
  assert.match(h.alerts[0][1], /2 upcoming/);
  h.alerts[0][2][1].onPress();
  assert.equal(routes[0][0], 'OwnerBarberBookings');
  assert.equal(routes[0][1].barberProfileId, profile);
  assert.equal(routes[0][1].barberUserId, user);
  assert.equal(h.calls.length, 2);
  h.unmount();
});
test('a pending cancellation requires a reason and confirmation, and a lost response locks actions', async () => {
  const h = fixture(method => { if (method === 'patch') throw new Error('offline'); return options(); });
  const Modal = h.load('screens/Owner/Staff/SubstituteModal').default;
  const show = () => nodes(h.render(() => Modal({ scope, booking, close: () => {}, refresh: () => {} })));
  const cancel = () => show().find(n => n.type === 'Pressable' &&
    nodes(n).some(t => t.props.children === 'Cancel booking and refund deposit'));
  show();
  await next();
  assert.equal(cancel().props.disabled, true);
  show().find(n => n.type === 'TextInput').props.onChangeText('No cover');
  cancel().props.onPress();
  assert.equal(h.calls.length, 1);
  const dialog = show().find(n => n.props.dialog).props.dialog;
  assert.match(dialog.message, /Rs 300/);
  assert.equal(dialog.danger, true);
  await dialog.send();
  assert.equal(cancel(), undefined);
  assert.equal(h.calls.filter(call => call[0] === 'patch').length, 1);
  assert.equal(h.alerts.length, 0);
  h.unmount();
});
test('a multi-salon owner must select an approved salon before the team mounts', () => {
  const h = fixture();
  const salons = [{ _id: A, name: 'First' }, { _id: B, name: 'Second' }];
  let selected;
  Object.assign(h.branch, { salons, loaded: true, selectedId: '', load: () => {}, select: id => { selected = id; } });
  const Screen = h.load('screens/Owner/OwnerStaffScreen').default;
  const initial = nodes(h.render(Screen));
  const choices = initial.filter(n => n.props.accessibilityRole === 'radio');
  assert.equal(choices.length, 2);
  choices[1].props.onPress();
  assert.equal(selected, B);
  h.branch.selectedId = selected;
  const mounted = h.render(Screen);
  assert.deepEqual(mounted.props.scope, scope);
  assert.equal(h.calls.length, 0);
  h.unmount();
});
function scheduleModal(rows, server) {
  const h = fixture(server || (() => ok(rows)), { '@react-navigation/native': {
    useFocusEffect: fn => h.react.useEffect(fn, [fn]),
    useRoute: () => ({ params: { scope, barberProfileId: profile } }),
  } });
  const Modal = h.load('screens/Owner/Staff/BarberScheduleModal').default;
  const navigation = { went: 0, goBack() { navigation.went++; } };
  const show = () => nodes(h.render(() => Modal({ navigation })));
  const press = (tree, title) => tree.find(n => n.type === 'Pressable' && nodes(n).some(t => t.props.children === title));
  return { h, show, press, navigation };
}
test('the schedule editor keeps saved times and never switches a day on by itself', async () => {
  const rows = [{ dayOfWeek: 'FRIDAY', startTime: '10:00', endTime: '17:00', isWorkingDay: true }];
  const { h, show } = scheduleModal(rows);
  show();
  await next();
  const result = show();
  assert.ok(result.some(n => n.props.children === '10:00 AM'));
  assert.ok(result.some(n => n.props.children === '5:00 PM'));
  assert.ok(result.some(n => n.props.children === 'Save Schedule'));
  const tabs = result.filter(n => n.props.accessibilityRole === 'tab');
  assert.equal(tabs.length, 7);
  for (const tab of tabs) {
    tab.props.onPress();
    const day = show().find(n => n.props.accessibilityRole === 'switch');
    assert.equal(day.props.accessibilityState.checked, tab.props.accessibilityLabel === 'FRIDAY');
  }
  h.unmount();
});
test('saving a first schedule posts it and says it is in use', async () => {
  const sent = [];
  const { h, show, press, navigation } = scheduleModal([], (method, url, fields) => {
    if (method === 'get') return ok([]);
    sent.push([method, fields]);
    return ok(fields.schedule);
  });
  show();
  await next();
  let tree = show();
  // Switch Monday on, then save.
  const monday = rows => rows.find(n => n.type === 'Pressable' &&
    n.props.accessibilityRole === 'switch' && n.props.accessibilityLabel === 'MONDAY');
  const toggle = monday(tree);
  assert.equal(toggle.props.accessibilityState.checked, false);
  toggle.props.onPress();
  tree = show();
  assert.equal(monday(tree).props.accessibilityState.checked, true);
  press(tree, 'Save Schedule').props.onPress();
  await next();
  assert.equal(sent.length, 1);
  assert.equal(sent[0][0], 'post');
  assert.equal(sent[0][1].branchId, B);
  assert.equal(sent[0][1].schedule.filter(day => day.isWorkingDay).length, 1);
  assert.equal(navigation.went, 1);
  assert.equal(toastOf(h.load), 'Schedule saved.');
  h.unmount();
});
test('saving a change to a saved schedule shows the day it starts', async () => {
  const rows = [{ dayOfWeek: 'FRIDAY', startTime: '10:00', endTime: '17:00', isWorkingDay: true }];
  const sent = [];
  const { h, show, press, navigation } = scheduleModal(rows, (method, url, fields) => {
    if (method === 'get') return ok(rows);
    sent.push(method);
    return ok({ requestId: bookingId, barberProfileId: profile, effectiveDate: '2026-12-26T10:00:00.000Z',
      totalDays: fields.schedule.length, message: 'x' });
  });
  show();
  await next();
  press(show(), 'Save Schedule').props.onPress();
  await next();
  assert.deepEqual(sent, ['put']);
  assert.equal(navigation.went, 1);
  assert.match(toastOf(h.load), /new schedule starts on 26 Dec 2026/);
  h.unmount();
});
test('a refused schedule shows the server message and stays on the screen', async () => {
  const rows = [{ dayOfWeek: 'FRIDAY', startTime: '10:00', endTime: '17:00', isWorkingDay: true }];
  const { h, show, press, navigation } = scheduleModal(rows, method => {
    if (method === 'get') return ok(rows);
    throw httpError(409, 'ACTIVE_REQUEST_EXISTS');
  });
  show();
  await next();
  press(show(), 'Save Schedule').props.onPress();
  await next();
  assert.equal(navigation.went, 0);
  assert.equal(h.alerts.length, 0);
  assert.ok(show().some(n => n.props.children === 'ACTIVE_REQUEST_EXISTS' || n.props.children === 'refused'));
  h.unmount();
});
test('search changes reset pagination and obsolete pages cannot overwrite the new query', async () => {
  const h = fixture((_, url, fields) => team(fields.page));
  const useTeam = h.load(hook).default;
  const show = () => h.render(() => useTeam(scope));
  show();
  await next();
  show().goToPage(2);
  show();
  await next();
  assert.equal(show().page, 2);
  show().setSearch('A');
  assert.equal(show().page, 1);
  show().setSearch('Ali');
  show();
  await new Promise(resolve => setTimeout(resolve, 330));
  assert.deepEqual(h.calls.map(c => [c[2].page, c[2].search]), [[1, ''], [2, ''], [1, 'Ali']]);
  assert.equal(show().totalPages, 2);
  h.unmount();
});
test('a booking with a different barber is never rendered for the selected profile', async () => {
  const h = fixture(() => ok({ count: 1, bookings: [{ ...booking, barber: { _id: replacement } }] }),
    { 'react-native': { FlatList: 'FlatList', View: 'View', Text: 'Text', Pressable: 'Pressable',
      ActivityIndicator: 'ActivityIndicator', RefreshControl: 'RefreshControl', StyleSheet: { create: s => s } } });
  const Screen = h.load('screens/Owner/Staff/OwnerBarberBookingsScreen').default;
  const route = { params: { scope, barberProfileId: profile, barberUserId: user } };
  const show = () => nodes(h.render(() => Screen({ route, navigation: {} }))).find(n => n.type === 'FlatList').props;
  show();
  await next();
  const list = show();
  assert.equal(list.data.length, 0);
  assert.ok(nodes(list.ListEmptyComponent).some(n => String(n.props.children).includes('assignment changed')));
  h.unmount();
});

test('Staff reads every page and counts a barber on leave as unavailable through the last day', async () => {
  const h = fixture((method, url, config) => team(config.page, {
    barbers: config.page === 1 ? [info] : [{ ...info, _id: other, isAvailable: true,
      unavailableFrom: '2027-01-01', unavailableTo: '2027-01-03' }],
  }));
  const { roster } = h.load('screens/Owner/OwnerStaffScreen');
  const { availableToday } = h.load('screens/Owner/Staff/StaffUI');
  const rows = await roster(scope);
  assert.deepEqual(rows.map(row => row._id), [profile, other]);
  assert.equal(availableToday(rows[1], '2027-01-01'), false);
  assert.equal(availableToday(rows[1], '2027-01-03'), false);
  assert.equal(availableToday(rows[1], '2027-01-04'), true);
  assert.equal(availableToday({ ...rows[1], isAvailable: false }, '2027-01-04'), false);
  h.unmount();
});

test('assignment dialog names the chosen barber, checks again on confirm and sends only once', async () => {
  const h = fixture(method => method === 'patch' ? assigned() : options());
  const Modal = h.load('screens/Owner/Staff/SubstituteModal').default;
  let refreshed = 0;
  const show = () => nodes(h.render(() => Modal({ scope, booking, close() {}, refresh() { refreshed++; } })));
  show();
  await next();
  show().find(n => n.props.accessibilityRole === 'radio').props.onPress();
  show().find(n => n.type === 'TextInput').props.onChangeText('Away today');
  show().find(n => n.type === 'Pressable' && nodes(n).some(t => t.props.children === 'Assign to Second')).props.onPress();
  const dialog = show().find(n => n.props.dialog).props.dialog;
  assert.equal(dialog.title, 'Assign to Second?');
  assert.equal(h.calls.length, 1);
  await Promise.all([dialog.send(), dialog.send()]);
  assert.deepEqual(h.calls.map(c => c[0]), ['get', 'get', 'patch']);
  assert.equal(refreshed, 1);
  h.unmount();
});

function hubVisit(server) {
  const messages = [];
  const h = fixture(server, {
    'services/statisticsService': {}, 'components/shared/ToastHost': () => null,
    'utils/toast': { toast: { success: value => messages.push(value) } },
  });
  const { VisitDetails } = h.load('screens/Owner/Hub/OwnerAppointmentsDetailsScreen');
  const visit = { bookingId, barberProfileId: profile, bookingDate: booking.bookingDate, startTime: booking.startTime };
  const navigation = { goBack: () => messages.push('back') };
  const render = () => nodes(h.render(() => VisitDetails({ scope, visit, navigation })));
  const cancel = () => render().find(n => n.props.title === 'Cancel booking');
  const prompt = () => render().find(n => n.type.name === 'Confirmation')?.props.prompt;
  return { ...h, render, cancel, prompt, messages };
}

const upcomingResponse = (fields = {}) => ok({ count: 1, bookings: [{
  ...booking, barber: { _id: user, name: 'Test barber' }, customer: { name: 'Customer' }, ...fields,
}] });

test('Hub details require a reason, confirmation and a live assignment before cancelling once', async () => {
  const h = hubVisit((method, url) => method === 'patch' ? cancelled() :
    url.endsWith('/needs-substitute') ? upcomingResponse() : options());
  h.render();
  await next();
  assert.equal(h.cancel().props.disabled, true);
  h.render().find(n => n.type === 'TextInput').props.onChangeText(' Salon closing ');
  assert.equal(h.cancel().props.disabled, false);
  h.cancel().props.onPress();
  assert.equal(h.calls.length, 1);
  const prompt = h.prompt();
  assert.match(prompt.message, /Rs. 300/);
  await Promise.all([prompt.confirm(), prompt.confirm()]);
  assert.deepEqual(h.calls.map(row => row[0]), ['get', 'get', 'patch']);
  assert.deepEqual(h.calls[2], ['patch', '/api/owner/bookings/' + bookingId + '/cancel',
    { branchId: B, reason: 'Salon closing' }]);
  assert.equal(h.messages[0], 'back');
  assert.match(h.messages[1], /Refund pending: Rs. 300/);
  h.unmount();
});

test('a changed slot or a booking missing from the eligible list has no cancellation button', async () => {
  for (const response of [upcomingResponse({ startTime: '12:00' }), ok({ count: 0, bookings: [] })]) {
    const h = hubVisit(() => response);
    h.render();
    await next();
    assert.equal(h.cancel(), undefined);
    assert.ok(h.render().some(n => n.props.title === 'Try again'));
    assert.equal(h.calls.length, 1);
    h.unmount();
  }
});

test('a stale Hub cancellation confirmation cannot write to another salon', async () => {
  const h = hubVisit(() => upcomingResponse());
  h.render();
  await next();
  h.render().find(n => n.type === 'TextInput').props.onChangeText('Salon closing');
  h.cancel().props.onPress();
  const prompt = h.prompt();
  h.branch.selectedId = A;
  await prompt.confirm();
  assert.equal(h.calls.length, 1);
  assert.deepEqual(h.messages, []);
  h.unmount();
});

test('an unconfirmed Hub cancellation never indicates a successful refund or offers another write', async () => {
  const h = hubVisit((method, url) => method === 'patch' ? cancelled({ refundedAmount: 1 }) :
    url.endsWith('/needs-substitute') ? upcomingResponse() : options());
  h.render();
  await next();
  h.render().find(n => n.type === 'TextInput').props.onChangeText('Salon closing');
  h.cancel().props.onPress();
  await h.prompt().confirm();
  assert.equal(h.cancel(), undefined);
  assert.ok(h.render().some(n => n.props.title === 'Return to Hub'));
  assert.deepEqual(h.messages, []);
  h.unmount();
});

test('leave reassignment uses Karachi dates, both endpoints and only the affected barber', () => {
  const { affectedByLeave } = fixture().load('screens/Owner/Staff/OwnerBarberBookingsScreen');
  const last = { ...booking, bookingDate: '2027-01-03T00:00:00Z' };
  const rows = [booking, last, { ...booking, barberId: replacement }, { ...booking, bookingDate: '2027-01-04' }];
  assert.deepEqual(affectedByLeave(rows, { leaveBarberId: user, leaveFrom: '2027-01-01', leaveTo: '2027-01-03' }), [booking, last]);
  assert.equal(affectedByLeave(rows, {}), rows);
});

test('profile can retry a failed count and refresh active services together', async () => {
  let reads = 0;
  const h = fixture(null, {
    'services/ownerStaffService': { getBarbers: async () => {
      if (++reads === 1) throw new Error('offline');
      return { total: 3 };
    } },
    'services/salonService': { getSalonServices: async () => [{ isActive: reads === 2 }] },
  });
  const useSummary = h.load('screens/Owner/Profile/useProfileSummary').default;
  const show = () => h.render(() => useSummary(A, B, 'token'));
  try {
    show();
    await next();
    assert.match(show().error, /team size/);
    assert.equal(show().services.length, 0);
    show().reload();
    show();
    await next();
    assert.equal(show().total, 3);
    assert.equal(show().error, '');
    assert.equal(show().services.length, 1);
  } finally { h.unmount(); }
});

test('Staff cards, input text and muted accents follow the active owner theme', () => {
  const h = fixture();
  const { useStaffStyle } = h.load('screens/Owner/Staff/StaffUI');
  const light = h.render(useStaffStyle);
  h.load('theme/useTheme').setTheme('graphite');
  const night = h.render(useStaffStyle);
  assert.notEqual(light.s.card.backgroundColor, night.s.card.backgroundColor);
  assert.notEqual(light.s.input.color, night.s.input.color);
  assert.equal(light.s.glass.borderColor, night.gold);
  assert.equal(night.s.glass.borderColor, night.gold);
  h.unmount();
});

test('saving leave opens affected bookings only when the server reports conflicts', async () => {
  for (const count of [0, 2]) {
    const routes = [];
    const navigation = { navigate: (...args) => routes.push(args) };
    const day = '2099-12-22';
    const h = fixture(method => method === 'patch' ? awayReply(day, day, count) : ok(info),
      { '@react-navigation/native': { useNavigation: () => navigation,
        useRoute: () => ({ params: { scope, barberProfileId: profile } }),
        useFocusEffect: fn => h.react.useEffect(fn, [fn]) } });
    const Details = h.load('screens/Owner/Staff/OwnerBarberDetailsScreen').default;
    const show = () => nodes(h.render(Details));
    const press = label => show().find(n => n.type === 'Pressable' && nodes(n).some(t => t.props.children === label)).props.onPress();
    show();
    await next();
    press('Set leave');
    show().find(n => n.props.label === 'First day').props.change(day);
    show().find(n => n.type === 'TextInput').props.onChangeText('Family event');
    await press('Save leave');
    assert.equal(h.calls.length, 2);
    assert.deepEqual(routes, count ? [['OwnerBarberBookings', {
      scope, barberName: info.name, leaveBarberId: user, leaveFrom: day, leaveTo: day,
    }]] : []);
    h.unmount();
  }
});

test('Back stays guarded while leave conflicts are loading or unresolved and releases after refresh', () => {
  let guarded, back, reads = 0;
  const state = { loading: true, reload: () => reads++ };
  const h = fixture(null, {
    '@react-navigation/native': { usePreventRemove: (active, callback) => { guarded = active; back = callback; } },
    'screens/Owner/Staff/useOwnerStaff': { useStaffScope: () => scope, useStaffRead: () => state },
    'react-native': { FlatList: 'FlatList', View: 'View', Text: 'Text', Pressable: 'Pressable',
      Alert: { alert: (...args) => h.alerts.push(args) }, RefreshControl: 'RefreshControl',
      ActivityIndicator: 'ActivityIndicator', StyleSheet: { create: s => s } },
  });
  const Screen = h.load('screens/Owner/Staff/OwnerBarberBookingsScreen').default;
  const route = { params: { scope, leaveBarberId: user } };
  const show = () => h.render(() => Screen({ navigation: {}, route }));
  show();
  assert.equal(guarded, true);
  state.loading = false;
  state.data = [booking];
  show();
  assert.equal(guarded, true);
  back();
  h.alerts[0][2][0].onPress();
  assert.equal(reads, 1);
  state.data = [];
  show();
  assert.equal(guarded, false);
  state.data = [booking];
  route.params = { scope };
  show();
  assert.equal(guarded, false);
  h.unmount();
});
