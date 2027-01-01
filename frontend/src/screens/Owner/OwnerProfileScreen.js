import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Modal, Image, Pressable, RefreshControl, ScrollView,
  StatusBar, StyleSheet, Text, View, useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { Ionicons as Icon, MaterialCommunityIcons as Material } from '@expo/vector-icons';

import { touch } from '../../theme/luxury';
import useAuthStore from '../../store/useAuthStore';
import BreakPolicyPanel from './BreakPolicyPanel';
import SalonSwitcher from '../../components/Owner/SalonSwitcher';
import BarberModeCard from '../../components/Owner/BarberModeCard';
import useOwnerSalonInfo from '../../hooks/useOwnerSalonInfo';
import { rememberPhotos } from '../../hooks/useSalonPhotos';
import { useReviewSalon } from '../../hooks/useReviewPage';
import { supports } from '../../utils/featureFlags';
import { initialsOf, publicPhotos, salonAddress, sizedPhoto } from '../../utils/salonMap';
import { toast } from '../../utils/toast';
import ProfilePanels from './Profile/ProfilePanels';
import BrandImages from './Profile/BrandImages';
import useProfileSummary, { hoursLabel } from './Profile/useProfileSummary';
import DeleteAccountModal from '../../components/shared/DeleteAccountModal';
import { useOwnerStyle } from './Profile/profileStyles';

const types = { MEN: 'Men', WOMEN: 'Women', UNISEX: 'Men and women' };
const art = {
  cover: require('../../assets/owner/cover.jpg'),
  clock: require('../../assets/owner/clock.png'),
  tools: require('../../assets/owner/tools.png'),
};
function amenityIcon(label) {
  if (/air condition|^ac$/i.test(label)) return 'snowflake';
  if (/wi.?fi/i.test(label)) return 'wifi';
  if (/parking/i.test(label)) return 'parking';
  if (/waiting|seat/i.test(label)) return 'sofa-outline';
  if (/wheelchair|accessible/i.test(label)) return 'wheelchair-accessibility';
  return 'check-circle-outline';
}

function Pill({ icon, label, glass, onPress, style }) {
  const { s, c, gold, bronze } = useOwnerStyle();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={touch([s.pill, glass && s.glass, style])}>
      <Icon name={icon} size={19} color={glass ? c.onGlass : c.text} />
      <Text style={[s.pillText, glass && s.light]}>{label}</Text>
    </Pressable>
  );
}

function ActionRow({ icon, label, value, onPress }) {
  const { s, c, gold, bronze } = useOwnerStyle();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={touch(s.action)}>
      <View style={s.icon}><Icon name={icon} size={25} color={gold} /></View>
      <View style={s.content}>
        <Text style={[s.text, { flexShrink: 1 }]}>{label}</Text>
        {!!value && <Text style={s.sub}>{value}</Text>}
      </View>
      <Icon name="chevron-forward" size={19} color={c.text} />
    </Pressable>
  );
}

function ManagementTile({ label, caption, image, onPress }) {
  const { s, c, gold, bronze } = useOwnerStyle();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={touch(s.tile)}>
      <Image source={image} resizeMode="contain" style={[s.art, image === art.clock && { width: 69 }]} />
      <Text style={s.tileText}>{label}</Text>
      <Text style={s.caption}>{caption}</Text>
    </Pressable>
  );
}

function SalonPhoto({ uri, size, fallback }) {
  const [failed, setFailed] = useState(false);
  const [original, setOriginal] = useState(false);
  if (!uri || failed) return fallback;
  const url = sizedPhoto(uri, size);
  return <Image source={{ uri: original ? uri : url }} style={StyleSheet.absoluteFill}
    onError={() => original || url === uri ? setFailed(true) : setOriginal(true)} />;
}

export default function OwnerProfileScreen() {
  const { s, c, gold, bronze } = useOwnerStyle();
  const navigation = useNavigation();
  const { user, logout, token } = useAuthStore();
  const owner = user?.name || user?.firstName || 'Owner';
  const store = useReviewSalon();
  const { branchId, salons } = store;
  const picked = salons.find(row => row._id === branchId);
  const info = useOwnerSalonInfo(branchId);
  const salon = info.detail || {};
  const summary = useProfileSummary(user?._id || user?.id, branchId, token);
  const { width, fontScale } = useWindowDimensions();

  const narrow = width / fontScale < 340;
  const scroll = useRef(null);
  const [compact, setCompact] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [panel, setPanel] = useState('');
  const [firstPhoto, setFirstPhoto] = useState(0);
  const name = picked?.name || salon.name || (store.loading ? 'Loading…' : 'Choose a salon');
  const address = salonAddress({ ...picked, ...salon, address: salon.address || picked?.address });
  const category = types[salon.salonType] || 'Not set';
  const amenities = Array.isArray(salon.amenities) ? salon.amenities : [];
  const gallery = publicPhotos({ gallery: salon.gallery });
  const cover = publicPhotos({ coverPhoto: salon.coverPhoto })[0];
  const limit = picked?.maxBreakMinutesPerDay;

  useEffect(() => {
    if (info.detail) rememberPhotos(branchId, info.detail);
  }, [info.detail, branchId]);

  useEffect(() => {
    setExpanded(false);
    setPanel('');
    setCompact(false);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [branchId]);

  const open = screen => {
    if (screen === 'break' || screen === 'images') return setPanel(screen);
    setPanel('');
    navigation.navigate(screen);
  };
  const showGallery = index => {
    setFirstPhoto(index);
    setPanel('gallery');
  };
  const [leaving, setLeaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const signingOut = useRef(false);
  const cancelLogout = () => { if (!signingOut.current) setPanel(''); };
  const confirmLogout = async () => {
    if (signingOut.current) return;
    signingOut.current = true;
    setLeaving(true);
    try {
      await logout();
      toast.success("You've been logged out successfully.");
    } catch {
      toast.error('Could not finish logging out. Please try again.');
    } finally {
      signingOut.current = false;
      setLeaving(false);
      setPanel('');
    }
  };

  return (
    <SafeAreaView style={s.root} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="light-content" />
      <View style={s.header}>
        <Text accessibilityRole="header" style={s.title} numberOfLines={2}>
          {compact && picked ? name : 'Store & Profile'}
        </Text>
        {salons.length > 1 && <Pill icon="swap-horizontal" label="Switch salon" glass onPress={() => setPanel('switch')} />}
      </View>
      <ScrollView ref={scroll} scrollEventThrottle={64} showsVerticalScrollIndicator={false}
        onScroll={e => setCompact(e.nativeEvent.contentOffset.y > 130)}
        refreshControl={<RefreshControl refreshing={store.loading || summary.loading} onRefresh={() => { store.load(); info.reload(); summary.reload(); }}
          tintColor={c.onGlass} />}>
        <View style={[s.hero, { minHeight: Math.min(width * 0.86, 420) }]}>
          <SalonPhoto key={cover || 'default'} uri={cover} size={1100}
            fallback={<Image source={art.cover} style={StyleSheet.absoluteFill} />} />
          <View style={s.shade} />
          <View style={s.identity}>
            {!!picked && <View style={s.badge}>
              <SalonPhoto key={salon.logo || 'initials'} uri={salon.logo} size={180}
                fallback={<><Material name="content-cut" size={20} color={gold} />
                  <Text style={s.initials} allowFontScaling={false}>{initialsOf(name)}</Text></>} />
            </View>}
            <View style={s.flex}>
              <Text style={s.name}>{picked ? name : store.error || (salons.length || store.loading ? name : 'No approved salon yet')}</Text>
              {!!picked && <View style={s.status}>
                <Icon name="checkmark-circle" size={16} color={c.approved} /><Text style={s.approved}>Approved</Text>
              </View>}
            </View>
          </View>
          {picked ? <View style={[s.row, narrow && s.column]}>
            <Pill style={!narrow && s.flex} icon="pencil-outline" label="Edit salon" onPress={() => setPanel('edit')} />
            <Pill style={!narrow && s.flex} icon="eye-outline" label="View as customer" glass onPress={() => setPanel('preview')} />
          </View> : !!store.error && <Pill icon="refresh" label="Try again" onPress={() => store.load()} />}
        </View>

        <View style={[s.sheet, { paddingBottom: 32 }]}>
          {!!picked && <>
            <View style={s.section}>
              <Text accessibilityRole="header" style={s.heading}>Manage salon</Text>
              <View style={[s.row, { alignItems: 'stretch' }, narrow && s.column]}>
                <ManagementTile label="Opening hours" caption={hoursLabel(info.hours, summary.now)}
                  image={art.clock} onPress={() => open('OwnerStoreHours')} />
                <ManagementTile label="Services" image={art.tools} onPress={() => open('OwnerServices')}
                  caption={summary.services ? summary.services.length + (summary.services.length === 1 ? ' service' : ' services') : 'View services'} />
              </View>
              <ActionRow icon="people-outline" label="Manage team" onPress={() => open('Staff')}
                value={summary.total != null ? summary.total + (summary.total === 1 ? ' barber' : ' barbers') : ''} />
              {!!summary.error && <View style={s.details}>
                <Text accessibilityLiveRegion="polite" style={s.text}>{summary.error}</Text>
                <Pill label="Try again" icon="refresh" onPress={summary.reload} />
              </View>}
              <ActionRow icon="cafe-outline" label="Daily break limit" onPress={() => open('break')}
                value={limit != null ? limit + ' min per barber' : ''} />
            </View>

            {info.loading && <ActivityIndicator color={bronze} />}
            {!!info.error && <View style={s.details}>
              <Text style={s.text}>{info.error}</Text>
              <Pill label="Try again" icon="refresh" onPress={info.reload} />
            </View>}
            {!!info.detail && <>
              <View style={s.section}>
                <Text accessibilityRole="header" style={s.heading}>Salon details</Text>
                <View style={s.details}>
                  <View style={s.row}>
                    <Icon name="location-outline" size={28} color={bronze} />
                    <Text style={[s.text, s.flex]}>{address || 'Address not listed'}</Text>
                  </View>
                  <View style={s.facts}>
                    <View style={s.row}><Icon name="call-outline" size={23} color={bronze} />
                      <Text style={s.text}>{salon.businessPhone || 'No phone listed'}</Text></View>
                    <View style={s.row}><Material name="content-cut" size={24} color={bronze} />
                      <Text style={s.text}>{category}</Text></View>
                  </View>
                  {!!salon.description && <Text style={s.sub} numberOfLines={3}>{salon.description}</Text>}
                </View>
              </View>
              <View style={s.section}>
                <View style={s.sectionTitle}>
                  <Text accessibilityRole="header" style={s.heading}>Amenities</Text>
                  {amenities.length > 4 && <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
                    style={touch(s.more)} onPress={() => setExpanded(v => !v)}>
                    <Text style={s.text}>{expanded ? 'Show less' : 'Show all ' + amenities.length}</Text>
                    <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={19} color={c.text} />
                  </Pressable>}
                </View>
                <View style={s.grid}>
                  {amenities.slice(0, expanded ? amenities.length : 4).map(label => (
                    <View key={label} style={[s.amenity, narrow && { width: '100%' }]}>
                      <Material name={amenityIcon(label)} size={26} color={bronze} />
                      <Text style={[s.text, s.flex]}>{label}</Text>
                    </View>
                  ))}
                  {!amenities.length && <Text style={s.sub}>No amenities listed</Text>}
                </View>
              </View>
              <View style={s.section}>
                <View style={s.sectionTitle}>
                  <Text accessibilityRole="header" style={s.heading}>Gallery</Text>
                  {!!gallery.length && <Pressable accessibilityRole="button" style={touch(s.more)} onPress={() => showGallery(0)}>
                    <Text style={s.text}>View all</Text><Icon name="chevron-forward" size={18} color={c.text} />
                  </Pressable>}
                </View>
                <View style={s.row}>
                  {gallery.slice(0, 3).map((uri, i) => (
                    <Pressable key={uri} accessibilityRole="button" accessibilityLabel={'Photo ' + (i + 1) + ' of ' + gallery.length}
                      style={touch(s.photo)} onPress={() => showGallery(i)}>
                      <SalonPhoto uri={uri} size={320} fallback={<Icon name="image-outline" color={c.text} size={30} />} />
                      {i === 2 && gallery.length > 3 && <View style={s.overlay}>
                        <Text style={s.accountText}>+{gallery.length - 3}</Text>
                      </View>}
                    </Pressable>
                  ))}
                  {!gallery.length && <Text style={s.sub}>No gallery photos yet</Text>}
                </View>
              </View>
            </>}
          </>}
          <View style={s.section}>
            <Text accessibilityRole="header" style={s.heading}>My account</Text>
            <View style={s.account}>
              <View style={s.badge}>
                <SalonPhoto key={user?.profilePhoto || 'owner'} uri={user?.profilePhoto} size={180}
                  fallback={<Text style={s.initials} allowFontScaling={false}>{initialsOf(owner)}</Text>} />
              </View>
              <Text style={s.accountText}>{owner}</Text>
              <Text style={s.caption}>Owner</Text>
              <Pill label="Edit profile" icon="pencil-outline" onPress={() => open('EditCustomerProfile')} />
            </View>
          </View>
          {supports('salonOnboarding') && <ActionRow icon="storefront-outline" label="My salons" onPress={() => open('OwnerApplications')} />}
          <ActionRow icon="lock-closed-outline" label="Change password" onPress={() => open('UpdatePassword')} />
          <BarberModeCard branchId={branchId} salonName={name} />
          <Pressable accessibilityRole="button" style={touch(s.logout)} onPress={() => setPanel('logout')}>
            <Icon name="exit-outline" size={27} color={c.danger} /><Text style={s.danger}>Log out</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={touch(s.logout)} onPress={() => setDeleting(true)}>
            <Icon name="trash-outline" size={25} color={c.danger} /><Text style={s.danger}>Delete account</Text>
          </Pressable>
        </View>
      </ScrollView>
      {panel === 'logout' && (
        <Modal transparent visible animationType="fade" onRequestClose={cancelLogout}>
          <SafeAreaView style={s.scrim}>
            <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={cancelLogout} />
            <ScrollView style={s.dialog} contentContainerStyle={s.dialogBody} accessibilityViewIsModal>
              <View style={s.exitIcon}><Icon name="exit-outline" color={c.danger} size={32} /></View>
              <Text style={s.question} accessibilityRole="header">Log out of Trimly?</Text>
              <Text style={s.explain}>You’ll need to sign in again to manage your salon.</Text>
              <View style={[s.row, s.line, { alignSelf: 'stretch' }, narrow && s.column]}>
                <Pressable accessibilityRole="button" disabled={leaving} onPress={cancelLogout}
                  style={touch([s.dialogButton, !narrow && s.flex])}>
                  <Text style={s.text}>Cancel</Text>
                </Pressable>
                <Pressable accessibilityRole="button" disabled={leaving} onPress={confirmLogout}
                  style={touch([s.dialogButton, !narrow && s.flex, s.confirm])}>
                  <Text style={[s.text, s.light]}>{leaving ? 'Logging out…' : 'Log out'}</Text>
                </Pressable>
              </View>
            </ScrollView>
          </SafeAreaView>
        </Modal>
      )}
      {deleting && <DeleteAccountModal onClose={() => setDeleting(false)} />}
      <SalonSwitcher visible={panel === 'switch'} salons={salons} activeId={branchId}
        onSelect={store.select} onClose={() => setPanel('')} />
      {panel === 'break' && !!token && <BreakPolicyPanel key={branchId} token={token} onClose={() => setPanel('')} />}
      {panel === 'images' && !!picked && <BrandImages back={() => setPanel('edit')} key={branchId} ownerId={user?._id || user?.id}
        branchId={branchId} salon={salon} close={() => setPanel('')}
        onSaved={() => { setPanel(''); info.reload(); }} />}
      {!!picked && ['edit', 'preview', 'gallery'].includes(panel) && <ProfilePanels mode={panel} close={() => setPanel('')}
        open={open} salon={salon} name={name} address={address} category={category} hours={info.hours}
        services={summary.services} photos={[...gallery.slice(firstPhoto), ...gallery.slice(0, firstPhoto)]} />}
    </SafeAreaView>
  );
}
