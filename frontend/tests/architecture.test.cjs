const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const babel = require('@babel/core');
const { SRC, loader, hookRuntime, native, tick, deferred, pressText, all } = require('./support/ui.cjs');

test('UI uses domain services, reusable controls stay independent, and only navigation or screens compose screens', () => {
  const problems = [];
  for (const file of fs.readdirSync(SRC, { recursive: true })) {
    if (!file.endsWith('.js')) continue;
    const name = file.split(path.sep).join('/');
    const ui = /^(screens|components|navigation|hooks)\//.test(name);
    const report = message => problems.push(name + ' ' + message);
    function check(spec) {
      if (!spec) return;
      const target = spec.startsWith('.') ?
        path.posix.join(path.posix.dirname(name), spec).replace(/\.js$/, '') : spec;
      if (ui && ['axios', 'services/api', 'services/apiRequest'].includes(target)) report('imports ' + spec);
      if (target.startsWith('screens/') && !/^(screens|navigation)\//.test(name)) report('imports ' + spec);
      if (/^(theme|components\/ui)\//.test(name) &&
          /^(services|store|navigation|constants\/Colors|components\/(?!ui))/.test(target)) report('imports ' + spec);
    }
    const ast = babel.parseSync(fs.readFileSync(path.join(SRC, file), 'utf8'), {
      babelrc: false, configFile: false, parserOpts: { plugins: ['jsx'] },
    });
    babel.traverse(ast, {
      noScope: true,
      ImportDeclaration({ node }) { check(node.source.value); },
      ExportNamedDeclaration({ node }) { check(node.source?.value); },
      ExportAllDeclaration({ node }) { check(node.source.value); },
      CallExpression({ node }) {
        if (node.callee.name === 'require' || node.callee.type === 'Import') check(node.arguments[0]?.value);
        if (ui && node.callee.name === 'fetch') report('calls fetch');
      },
    });
  }
  assert.deepEqual(problems, []);
});

const response = { ok: true, json: async () => ({ layers: [{ type: 'fill' }, { type: 'symbol' }] }) };

test('pin picker waits for opening, retries after failure and retains its selected coordinates', async t => {
  const { react, mount } = hookRuntime();
  const load = loader({
    react, 'react-native': native, 'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
    '@maplibre/maplibre-react-native': { Map: 'Map', Camera: 'Camera', GeoJSONSource: 'Source', Layer: 'Layer' },
    'expo-location': {}, '@expo/vector-icons': { Ionicons: 'Icon' },
  });
  const fetch = t.mock.method(global, 'fetch', async () => response);
  fetch.mock.mockImplementationOnce(async () => ({ ok: false }));
  const props = { visible: false, initial: { type: 'Point', coordinates: [67, 24.9] } };
  const view = mount(load('components/shared/PinPickerModal').default, props);
  t.after(() => view.unmount());
  view.render();
  assert.equal(fetch.mock.callCount(), 0);
  props.visible = true;
  view.render();
  await tick();
  pressText(view.render(), 'Retry map').props.onPress();
  view.render();
  await tick();
  const tree = view.render();
  assert.equal(fetch.mock.callCount(), 2);
  assert.deepEqual(all(tree, 'Map')[0].props.mapStyle.layers, [{ type: 'fill' }]);
  assert.deepEqual(all(tree, 'Camera')[0].props.initialViewState.center, props.initial.coordinates);
});

test('abandoned map requests and native callbacks cannot replace a newer retry', async t => {
  const { react, mount } = hookRuntime();
  const useMapStyle = loader({ react })('hooks/useMapStyle').default;
  const late = deferred();
  const fetch = t.mock.method(global, 'fetch', async () => response);
  fetch.mock.mockImplementationOnce(() => late.promise);
  const view = mount(() => useMapStyle(true));
  t.after(() => view.unmount());
  const old = view.render();
  old.retry();
  view.render();
  assert.equal(fetch.mock.calls[0].arguments[1].signal.aborted, true);
  await tick();
  late.reject(new Error('offline'));
  old.onFailure();
  await tick();
  const current = view.render();
  assert.equal(current.failed, false);
  assert.equal(current.attempt, 1);
  assert.ok(current.tiles);
});

test('booking reads keep identifiers in one URL segment and forward the session token', async () => {
  const reads = loader({ 'services/apiRequest': { request: (...args) => args } })('services/bookingReads');
  for (const [method, path] of [
    ['readQueueEntry', 'bookings/queue/a%2Fb'],
    ['readAppointment', 'bookings/a%2Fb'],
    ['readAppointmentCode', 'bookings/a%2Fb/appointment-code'],
  ]) assert.deepEqual(await reads[method]('session', 'a/b'), ['session', 'GET', path]);
});
