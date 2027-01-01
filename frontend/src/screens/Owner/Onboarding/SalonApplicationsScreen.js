import { ui, touch } from '../../../theme/luxury';
import React from 'react';
import { ActivityIndicator, Pressable, ScrollView, Image, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { initialsOf } from '../../../utils/salonMap';
import { useOwnerStyle } from '../Profile/profileStyles';
import { labelOfMissing } from '../../../services/salonApplicationService';
import { STATUS, UNFINISHED_LIMIT, nextAction, progressLine } from '../../../utils/salonApplication';
import useSalonApplications from '../../../hooks/useSalonApplications';

const BADGE = {
  DRAFT: ['create-outline', 'Draft'],
  PENDING: ['time-outline', 'Awaiting verification'],
  REJECTED: ['close-circle-outline', 'Needs changes'],
  APPROVED: ['checkmark-circle-outline', 'Approved'],
  UNKNOWN: ['help-circle-outline', 'Status unavailable'],
};
const when = value => { const date = new Date(value); return Number.isNaN(date.getTime()) ? '' : date.toDateString(); };

// One list for every location. Used as the whole owner experience before the first approval
// and from Profile > My salons afterwards.
export default function SalonApplicationsScreen() {
  const {
    navigation, route, logout, items, loaded, loading, error, recovery, recoverNote, operating,
    refreshing, refresh, hasAccess, draft, atLimit, addLabel, checkEarlier, open, act,
  } = useSalonApplications();

  const { s, c, bronze } = useOwnerStyle();
  const approved = items.filter(item => item.status === STATUS.APPROVED).length;
  const styles = {
    fill: s.root, bar: s.header, icon: ui.iconButton, title: [s.title, s.flex], body: s.body,
    empty: { alignItems: 'center', gap: 10, paddingVertical: 24 }, heading: s.heading, hint: s.sub,
    text: { ...s.sub, color: c.text, lineHeight: 21 },
    card: { ...s.paper, ...s.row, padding: 14, gap: 13 }, name: { ...s.text, fontSize: 18 },
    badge: { ...s.row, gap: 4, padding: 7, borderRadius: 15, flexShrink: 1 },
    badgeText: { fontWeight: '700', fontSize: 13, flexShrink: 1 },
    primary: { ...s.button, paddingHorizontal: 12 }, primaryText: s.buttonText,
    ghost: { ...s.row, ...ui.center, minHeight: 56, borderWidth: 1, borderColor: c.text, borderRadius: 18 },
    ghostText: s.text, signOut: ui.iconButton, signOutText: s.error,
    warn: { ...s.paper, padding: 14, gap: 8 }, ok: { ...s.row, ...s.paper, padding: 14 },
    okText: { ...s.sub, flex: 1 },
  };
  return (
    <SafeAreaView edges={['top']} style={styles.fill}>
      <View style={styles.bar}>
        {hasAccess && navigation.canGoBack() ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Back" style={touch(styles.icon)} onPress={() => navigation.goBack()}>
            <Ionicons name="arrow-back" size={24} color={c.onGlass} />
          </Pressable>
        ) : <View style={styles.icon} />}
        <Text style={styles.title} accessibilityRole="header">My salons</Text>
        <View style={styles.icon} />
      </View>

      <ScrollView style={s.page} contentContainerStyle={styles.body}>
        {loaded && approved > 0 && <View style={s.banner}>
          <Text style={[s.title, s.flex]}>{approved} approved {approved === 1 ? 'salon' : 'salons'}</Text>
          <Image source={require('../../../assets/owner/shop.png')} resizeMode="contain" accessible={false} style={[s.illustration, { width: 112, height: 102, maxWidth: '40%' }]} />
        </View>}
        {route.params?.submitted && (
          <View style={styles.ok} accessibilityRole="alert">
            <Ionicons name="checkmark-circle" size={20} color={bronze} />
            <Text style={styles.okText}>Application submitted. We will show its status here.</Text>
          </View>
        )}
        {!!route.params?.recovered && (
          <View style={styles.ok} accessibilityRole="alert">
            <Ionicons name="checkmark-circle" size={20} color={bronze} />
            <Text style={styles.okText}>Your earlier salon was found and is listed below{route.params.recovered === STATUS.REJECTED ? '. Open it to make the requested changes.' : '.'}</Text>
          </View>
        )}
        {!!recovery && (
          <View style={styles.warn} accessibilityRole="alert">
            <Text style={styles.text}>A new salon{recovery.name ? ` (${recovery.name})` : ''} may have been saved but we did not get the reply. Check it before starting another.</Text>
            <Pressable accessibilityRole="button" disabled={refreshing || loading} style={touch(styles.ghost)} onPress={checkEarlier}><Text style={styles.ghostText}>Check now</Text></Pressable>
          </View>
        )}
        {!!recoverNote && <Text style={styles.hint} accessibilityLiveRegion="polite">{recoverNote}</Text>}
        {atLimit && (
          <View style={styles.warn}><Text style={styles.text}>You have {UNFINISHED_LIMIT} unfinished applications, which is the most allowed. Continue a draft or correct a rejected one; a new one can be added after one is approved.</Text></View>
        )}
        {!!error && !loaded && (
          <View style={styles.warn} accessibilityRole="alert">
            <Text style={styles.text}>{error}</Text>
            <Pressable accessibilityRole="button" style={touch(styles.ghost)} onPress={refresh}><Text style={styles.ghostText}>Retry</Text></Pressable>
          </View>
        )}
        {(loading || refreshing) && !items.length && <ActivityIndicator color={bronze} style={{ marginTop: 24 }} />}

        {loaded && !items.length && !hasAccess && (
          <View style={styles.empty}>
            <Ionicons name="storefront-outline" size={44} color={bronze} />
            <Text style={styles.heading}>Register your salon</Text>
            <Text style={styles.hint}>Tell us about your salon. Once an admin verifies it, customers can find and book you.</Text>
          </View>
        )}

        {items.map(app => {
          const [icon, label] = BADGE[app.status];
          const accepted = app.status === STATUS.APPROVED;
          const color = accepted ? c.approved : app.status === STATUS.REJECTED ? c.danger : c.text;
          const action = nextAction(app);
          const live = app.status === STATUS.APPROVED && operating.some(salon => salon._id === app.branchId);
          return (
            <View key={app.id} style={styles.card}>
              <View style={[s.badge, { width: 55, height: 55 }]}>
                <Text style={[s.initials, { fontSize: 19 }]}>{initialsOf(app.name)}</Text>
              </View>
              <View style={s.split} />
              <View style={[s.flex, { gap: 8 }]}>
              <Text style={styles.name} numberOfLines={2}>{app.name || 'Untitled salon'}</Text>
              {!!app.area && <Text style={styles.hint}>{[app.area, app.city].filter(Boolean).join(', ')}</Text>}
              {app.status === STATUS.DRAFT && <Text style={styles.text}>{progressLine(app, labelOfMissing)}</Text>}
              {app.status === STATUS.PENDING && <Text style={styles.text}>
                {app.submittedAt ? `Submitted ${when(app.submittedAt)}. ` : ''}An admin is reviewing it. You cannot edit while it is in review.</Text>}
              {app.status === STATUS.REJECTED && <Text style={styles.text}>{app.rejectionReason ? `Reason: ${app.rejectionReason}` : 'The admin asked for changes.'}</Text>}
              {accepted && !live && <Text style={styles.text}>Approved. Your salon is being activated — refresh in a moment.</Text>}
              {app.status === STATUS.UNKNOWN && <Text style={styles.text}>We could not verify this application's status, so actions are paused.</Text>}
              <View style={[s.row, s.line, { flexWrap: 'wrap', justifyContent: 'space-between' }]}>
                <View style={[styles.badge, accepted && { backgroundColor: c.approvedFill }]} accessibilityLabel={'Status: ' + label}>
                  <Ionicons name={icon} size={16} color={color} /><Text style={[styles.badgeText, { color }]}>{label}</Text>
                </View>
              <Pressable accessibilityRole="button" disabled={refreshing} onPress={() => act(app)}
                style={touch([styles.primary, refreshing && { opacity: 0.6 }])}>
                <Text style={styles.primaryText}>{app.status === STATUS.APPROVED && !live ? 'Refresh status' : action.label}</Text>
              </Pressable>
              </View>
              </View>
            </View>
          );
        })}

        {loaded && (
          <Pressable accessibilityRole="button" style={touch(styles.ghost)}
            onPress={() => (draft ? open(draft) : navigation.navigate('OwnerApplicationForm'))}>
            <Ionicons name="add" size={20} color={c.text} />
            <Text style={styles.ghostText}>{addLabel}</Text>
          </Pressable>
        )}
        {!hasAccess && (
          <Pressable accessibilityRole="button" style={touch(styles.signOut)} onPress={logout}>
            <Text style={styles.signOutText}>Sign out</Text>
          </Pressable>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
