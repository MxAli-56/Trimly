import React from 'react';

import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TabIcon } from '../components/ui/Surfaces';
import useMotionEnabled from '../hooks/useMotionEnabled';

import ChatStackNavigator from './ChatStackNavigator';
import ExploreTabNavigator from './ExploreTabNavigator';
import CustomerProfileScreen from '../screens/Customer/Profile/CustomerProfileScreen';
import EditCustomerProfileScreen from '../screens/Customer/Profile/EditCustomerProfileScreen';
import BookingScreen from '../screens/Customer/Bookings/BookingScreen';
import UpdatePasswordScreen from '../screens/Auth/UpdatePasswordScreen';
import { getFocusedRouteNameFromRoute } from '@react-navigation/native';
import NotificationsScreen from '../screens/shared/notifications/NotificationsScreen';

import { useTheme } from '../theme/useTheme';
import useUnreadChats, { inboxOptions } from '../hooks/useUnreadChats';

const Tab = createBottomTabNavigator();
const ProfileStack = createNativeStackNavigator();
const RootStack = createNativeStackNavigator();

const ICONS = {
  Explore: 'compass',
  Bookings: 'calendar',
  Inbox: 'chatbubble',
  Profile: 'person',
};

// Profile Stack
const ProfileStackNavigator = () => (
  <ProfileStack.Navigator screenOptions={{ headerShown: false }}>
    <ProfileStack.Screen name="CustomerProfile" component={CustomerProfileScreen} />
    <ProfileStack.Screen name="EditCustomerProfile" component={EditCustomerProfileScreen} />
    <ProfileStack.Screen name="UpdatePassword" component={UpdatePasswordScreen} />
  </ProfileStack.Navigator>
);

// Bottom Tab Navigator

const CustomerTabs = () => {
  const insets = useSafeAreaInsets();
  const unread = useUnreadChats();
  const { colors, minTouchSize, spacing, typography } = useTheme();
  const motion = useMotionEnabled();

  return (
    <Tab.Navigator
      screenOptions={({ route }) => {
        const focusedRoute = getFocusedRouteNameFromRoute(route);
        const hideTabBar =
          route.name === 'Inbox' && focusedRoute === 'ChatScreen';

        return {
          headerShown: false,
          animation: motion ? 'fade' : 'none',
          tabBarActiveTintColor: colors.onChrome,
          tabBarInactiveTintColor: colors.onChromeMuted,
          tabBarStyle: {
            display: hideTabBar ? 'none' : 'flex',
            backgroundColor: colors.chrome,
            borderTopColor: colors.chrome,
            height: 68 + insets.bottom,
            paddingTop: spacing.sm,
            paddingBottom: insets.bottom + spacing.sm,
          },
          tabBarLabelPosition: 'below-icon',
          tabBarAllowFontScaling: false,
          tabBarLabelStyle: typography.caption,
          tabBarIconStyle: { width: minTouchSize, height: 30 },
          tabBarIcon: ({ focused }) => (
            <TabIcon name={ICONS[route.name]} focused={focused} />
          ),
        };
      }}
    >
      <Tab.Screen name="Explore" component={ExploreTabNavigator} />
      <Tab.Screen name="Bookings" component={BookingScreen} />
      <Tab.Screen
        name="Inbox"
        component={ChatStackNavigator}
        options={inboxOptions(unread)}
      />
      <Tab.Screen name="Profile" component={ProfileStackNavigator} />
    </Tab.Navigator>
  );
};


// Root Stack Navigator
const CustomerTabNavigator = () => (
  <RootStack.Navigator screenOptions={{ headerShown: false }}>
    <RootStack.Screen name="CustomerTabs" component={CustomerTabs} />
    <RootStack.Screen name="Notifications" component={NotificationsScreen} />
  </RootStack.Navigator>
);

export default CustomerTabNavigator;
