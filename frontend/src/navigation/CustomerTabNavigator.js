import React from 'react';

import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import ChatStackNavigator from './ChatStackNavigator';
import ExploreTabNavigator from './ExploreTabNavigator';
import CustomerProfileScreen from '../screens/Customer/Profile/CustomerProfileScreen';
import EditCustomerProfileScreen from '../screens/Customer/Profile/EditCustomerProfileScreen';
import BookingScreen from '../screens/Customer/Bookings/BookingScreen';
import UpdatePasswordScreen from '../screens/Auth/UpdatePasswordScreen';
import { getFocusedRouteNameFromRoute } from '@react-navigation/native';
import NotificationsScreen from '../screens/shared/notifications/NotificationsScreen';

import Colors from '../constants/Colors';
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

  return (
    <Tab.Navigator
      screenOptions={({ route }) => {
        const focusedRoute = getFocusedRouteNameFromRoute(route);
        const hideTabBar =
          route.name === 'Inbox' && focusedRoute === 'ChatScreen';

        return {
          headerShown: false,
          tabBarActiveTintColor: Colors.accent,
          tabBarInactiveTintColor: Colors.textMuted,
          tabBarStyle: {
            display: hideTabBar ? 'none' : 'flex',
            backgroundColor: Colors.primary,
            borderTopColor: Colors.borderDark,
            height: 64 + insets.bottom,
            paddingTop: 6,
            paddingBottom: insets.bottom + 6,
          },
          tabBarLabelPosition: 'below-icon',
          tabBarAllowFontScaling: false,
          tabBarLabelStyle: {
            fontSize: 11,
            lineHeight: 15,
            fontWeight: '600',
          },
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={
                focused
                  ? ICONS[route.name]
                  : `${ICONS[route.name]}-outline`
              }
              size={22}
              color={color}
            />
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