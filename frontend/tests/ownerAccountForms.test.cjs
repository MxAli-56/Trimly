const test = require('node:test');
const assert = require('node:assert/strict');
const { loader, base, native, zustand, hookRuntime, deepView, settle, pressText, text, all, labelled } = require('./support/ui.cjs');

function app(width = 394, fontScale = 1) {
  const { react, mount } = hookRuntime();
  const calls = [];
  const user = { name: 'First Last', email: 'old@example.com', phone: '03001234567' };
  const action = name => async payload => { calls.push([name, payload]); };
  const load = loader({
    ...base, react, zustand, 'react-native': { ...native, useWindowDimensions: () => ({ width, fontScale }) },
    'assets/owner/envelope.png': 1, 'assets/owner/phone.png': 2, 'assets/owner/padlock.png': 3,
    'store/useAuthStore': () => ({ user, token: 'test', updateUser: patch => Object.assign(user, patch) }),
    'services/authService': { __esModule: true, default: {
      requestEmailChange: action('email'), verifyEmailChange: action('verifyEmail'),
      checkPhoneChange: action('phone'), verifyPhoneChange: action('verifyPhone'),
    } },
    'services/firebase': { signInWithPhoneNumber: async (_, phone) => {
      calls.push(['sms', phone]);
      return { confirm: async code => ({ user: { getIdToken: async () => 'mock-' + code } }) };
    } },
  });
  const forms = load('screens/Owner/Profile/AccountForms');
  return { calls, user, forms, load, show: (Component, props) => deepView(Component, props, mount) };
}

for (const type of ['email', 'phone']) test('owner ' + type + ' changes only after verification', async () => {
  const { show, calls, user, forms, load } = app();
  const next = type === 'email' ? 'new@example.com' : '03121234567';
  const view = show(load('screens/Auth/ChangeContactScreen').default, {
    Form: forms.OwnerContact, route: { params: { type } }, navigation: { goBack() {} },
  });
  const inputs = () => all(view.render(), 'TextInput');
  assert.match(text(view.render()), /15 days/);
  inputs()[0].props.onChangeText(next);
  inputs()[1].props.onChangeText('example');
  assert.equal(inputs()[1].props.secureTextEntry, true);
  pressText(view.render(), 'Send code').props.onPress();
  const sent = await settle(view);
  assert.ok(text(sent).includes(next));
  assert.notEqual(user[type], next);
  assert.equal(calls[0][0], type);
  if (type === 'phone') assert.deepEqual(calls[1], ['sms', '+923121234567']);
  assert.equal(inputs().length, 1);
  inputs()[0].props.onChangeText('123');
  pressText(view.render(), 'Verify and update').props.onPress();
  assert.notEqual(user[type], next);
  inputs()[0].props.onChangeText('012345');
  pressText(view.render(), 'Verify and update').props.onPress();
  await settle(view);
  assert.equal(user[type], next);
  assert.equal(type === 'email' ? calls.at(-1)[1].code : calls.at(-1)[1].idToken,
    type === 'email' ? '012345' : 'mock-012345');
  view.unmount();
});

test('owner password visibility is independent and existing length validation blocks submission', () => {
  const { show, forms, load } = app();
  const view = show(load('screens/Auth/UpdatePasswordScreen').default, {
    Form: forms.OwnerPassword, navigation: { goBack() {} },
  });
  const inputs = () => all(view.render(), 'TextInput');
  assert.deepEqual(inputs().map(n => n.props.secureTextEntry), [true, true, true]);
  labelled(view.render(), /^Show new password$/).props.onPress();
  assert.deepEqual(inputs().map(n => n.props.secureTextEntry), [true, false, true]);
  inputs().forEach(n => n.props.onChangeText('short'));
  pressText(view.render(), 'Change password').props.onPress();
  assert.match(text(view.render()), /at least 8 characters long/);
  view.unmount();
});

test('owner sheets react to theme changes and keep the same muted accent on black glass', () => {
  const { load } = app();
  const { useOwnerStyle } = load('screens/Owner/Profile/profileStyles');
  const light = useOwnerStyle();
  load('theme/useTheme').setTheme('graphite');
  const night = useOwnerStyle();
  assert.notEqual(light.s.panel.backgroundImage, night.s.panel.backgroundImage);
  assert.notEqual(light.s.text.color, night.s.text.color);
  for (const key of ['page', 'paper', 'passwordNotice']) {
    assert.match(light.s[key].backgroundImage, /^linear-gradient/);
    assert.notEqual(light.s[key].backgroundImage, night.s[key].backgroundImage);
  }
  assert.equal(light.s.header.backgroundImage, light.s.dark.backgroundImage);
  assert.equal(light.gold, night.gold);
  assert.equal(night.s.initials.color, night.gold);
});

test('the salon highlight follows selection in both themes', () => {
  const { load } = app();
  const Switcher = load('components/Owner/SalonSwitcher').default;
  const props = {
    visible: true, salons: [{ _id: 'a', name: 'A' }, { _id: 'b', name: 'B' }],
    activeId: 'a', onSelect: id => { props.activeId = id; }, onClose() {},
  };
  const rows = () => all(Switcher(props), 'Pressable').filter(el => el.props.accessibilityRole === 'radio');
  const fill = row => Object.assign({}, ...row.props.style({ pressed: false }).flat()).backgroundImage;
  for (const name of ['light', 'graphite']) {
    load('theme/useTheme').setTheme(name);
    const c = load('theme/themes').themes[name].owner;
    const [active, other] = rows().sort((a, b) => Number(b.props.accessibilityState.checked) - Number(a.props.accessibilityState.checked));
    assert.equal(fill(active), c.action);
    assert.equal(fill(other), c.panel);
    other.props.onPress();
    assert.equal(fill(rows().find(row => row.props.key === other.props.key)), c.action);
  }
});

for (const [width, fontScale, stacked] of [[394, 1, false], [320, 1, true], [390, 1.5, true]]) {
  test('password notice leaves room for text at width ' + width + ' and scale ' + fontScale, () => {
    const { show, forms, load } = app(width, fontScale);
    const { s } = load('screens/Owner/Profile/profileStyles').useOwnerStyle();
    const view = show(forms.OwnerPassword, { navigation: {}, values: [] });
    const tree = view.render();
    const image = all(tree, 'Image')[0];
    assert.equal(image.props.resizeMode, 'contain');
    assert.equal(image.props.style.width, 58);
    assert.equal(image.props.style.height, 58);
    const tile = all(tree, 'View').find(n => n.props.style === s.lockTile);
    assert.equal(tile.props.style.width, 72);
    assert.equal(tile.props.style.height, 72);
    const notice = all(tree, 'View').find(n => n.props.style?.[0] === s.passwordNotice);
    assert.equal(Object.assign({}, ...notice.props.style).flexDirection, stacked ? 'column' : 'row');
    view.unmount();
  });
}
