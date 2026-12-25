const test = require('node:test');
const assert = require('node:assert/strict');
const { hookRuntime, loader, native, zustand, all, deferred, tick } = require('./support/ui.cjs');

function setup() {
  const { react, mount } = hookRuntime();
  const setting = deferred();
  let listener;
  const AccessibilityInfo = {
    isReduceMotionEnabled: () => setting.promise,
    addEventListener: (name, fn) => {
      assert.equal(name, 'reduceMotionChanged');
      listener = fn;
      return { remove() { listener = null; } };
    },
  };
  const navigator = () => ({ Navigator: 'Navigator', Screen: 'Screen' });
  const load = loader({
    react, zustand, 'react-native': { ...native, AccessibilityInfo },
    '@react-navigation/native': { getFocusedRouteNameFromRoute: route => route.child },
    '@react-navigation/bottom-tabs': { createBottomTabNavigator: navigator },
    '@react-navigation/native-stack': { createNativeStackNavigator: navigator },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ bottom: 20 }) },
    '@expo/vector-icons': { Ionicons: 'Icon' },
    'navigation/ChatStackNavigator': {}, 'navigation/ExploreTabNavigator': {},
    'screens/Customer/Profile/CustomerProfileScreen': {},
    'screens/Customer/Profile/EditCustomerProfileScreen': {},
    'screens/Customer/Bookings/BookingScreen': {}, 'screens/Auth/UpdatePasswordScreen': {},
    'screens/shared/notifications/NotificationsScreen': {},
    'hooks/useUnreadChats': { __esModule: true, default: () => 7,
      inboxOptions: unread => ({ tabBarBadge: unread }) },
  });
  const root = load('navigation/CustomerTabNavigator').default();
  const tabs = mount(all(root, 'Screen')[0].props.component);
  const options = (name = 'Explore', child) => tabs.render().props.screenOptions({ route: { name, child } });
  return { tabs, options, setting, change: value => listener(value), listening: () => !!listener };
}

test('tabs preserve route order, badge forwarding, bottom inset and full-screen chat', () => {
  const { tabs, options } = setup();
  const screens = all(tabs.render(), 'Screen');
  assert.deepEqual(screens.map(s => s.props.name), ['Explore', 'Bookings', 'Inbox', 'Profile']);
  assert.equal(screens[2].props.options.tabBarBadge, 7);
  assert.equal(options('Inbox', 'ChatScreen').tabBarStyle.display, 'none');
  assert.equal(options('Inbox', 'ChatList').tabBarStyle.display, 'flex');
  assert.equal(options().tabBarStyle.paddingBottom, 28);
  assert.equal(options('Bookings').tabBarIcon({ focused: true }).props.name, 'calendar');
  tabs.unmount();
});

test('fades wait for motion permission, update live and unsubscribe', async () => {
  const h = setup();
  assert.equal(h.options().animation, 'none');
  h.setting.resolve(false);
  await tick();
  assert.equal(h.options().animation, 'fade');
  h.change(true);
  assert.equal(h.options().animation, 'none');
  h.tabs.unmount();
  assert.equal(h.listening(), false);
});

test('late preference read cannot override a newer reduced-motion event', async () => {
  const h = setup();
  h.options();
  h.change(true);
  h.setting.resolve(false);
  await tick();
  assert.equal(h.options().animation, 'none');
  h.tabs.unmount();
});
