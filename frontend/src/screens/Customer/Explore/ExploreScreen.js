import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, BackHandler, FlatList, Keyboard, Linking, Pressable, ScrollView, StatusBar, Text, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as MapLibreGL from '@maplibre/maplibre-react-native';
import { useIsFocused } from '@react-navigation/native';
import { ScreenHeader } from '../../../components/ui/Surfaces';
import { SearchField } from '../../../components/ui/Controls';
import exploreMapStyle from '../../../utils/exploreMapStyle';

import { useTheme, useThemedStyles } from '../../../theme/useTheme';
import useRecommendations from '../../../hooks/useRecommendations';
import useSalonDiscovery, { NEARBY_KM, readPosition } from '../../../hooks/useSalonDiscovery';
import useSalonPhotos from '../../../hooks/useSalonPhotos';
import useFavorites from '../../../hooks/useFavorites';
import MapSheet from '../../../components/Customer/MapSheet';
import RecommendationsPanel from '../../../components/Customer/RecommendationsPanel';
import SalonMarker from '../../../components/Customer/SalonMarker';
import SalonPreview from '../../../components/Customer/SalonPreview';
import SalonRow from '../../../components/Customer/SalonRow';
import { boundsOf, clampZoom, distanceLabel, groupSalons, isOnePlace, salonCoordinates } from '../../../utils/salonMap';

const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
const MAP_WAIT = 15000;
const KARACHI = [67.0011, 24.8607];
const START_ZOOM = 12;
const MARKER_HEIGHT = 60;

const FILTERS = [
  { mode: 'nearby', label: 'Nearby', icon: 'navigate-outline' },
  { mode: 'all', label: 'All salons', icon: 'storefront-outline' },
  { mode: 'area', label: 'By area', icon: 'location-outline' },
];

const salonCount = count => `${count} ${count === 1 ? 'salon' : 'salons'}`;

async function fetchMapStyle(signal) {
  const response = await fetch(MAP_STYLE_URL, { signal });
  if (!response.ok) throw new Error('Map style unavailable');
  const style = await response.json();
  if (!Array.isArray(style?.layers) || style.layers.some(layer => !layer?.type)) throw new Error('Invalid map style');
  return style;
}

function RoundButton({ icon, label, onPress, color, busy = false, style }) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <Pressable style={[styles.round, style]} onPress={onPress} disabled={busy} hitSlop={4}
      accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ busy }}>
      {busy ? <ActivityIndicator size="small" color={colors.goldOnCard} /> : <Ionicons name={icon} size={21} color={color || colors.onCard} />}
    </Pressable>
  );
}

const ExploreScreen = ({ navigation }) => {
  const focused = useIsFocused();
  const { colors, map } = useTheme();
  const styles = useThemedStyles(makeStyles);

  // P4-36: loads on focus, separately from salon discovery, so a failure never blocks the map.
  const recommendations = useRecommendations(focused);
  const [recommendationsOpen, setRecommendationsOpen] = useState(false);
  const openRecommended = (params) => {
    setRecommendationsOpen(false);
    if (params?.branchId) navigation.navigate('SalonDetails', params);
  };

  const discovery = useSalonDiscovery();
  const { salons, mode, query, loading, error, notice, results, userLocation, setUserLocation } = discovery;
  const favourites = useFavorites('salon', focused);

  const [text, setText] = useState('');
  const [selected, setSelected] = useState(null);
  // The salons of one shared marker, while the customer picks one of them.
  const [choices, setChoices] = useState(null);
  const [stop, setStop] = useState('collapsed');
  // A salon picked in the results returns to them when it is closed.
  const fromList = useRef(false);
  // What the keyboard's search button does: 'search', or 'area' after tapping By area.
  const [entering, setEntering] = useState('search');

  const cameraRef = useRef(null);
  const locationRequest = useRef(0);
  const cancelLocation = useCallback(() => {
    locationRequest.current++;
    setLocating(false);
  }, []);
  useEffect(() => {
    if (!focused) cancelLocation();
    return () => { locationRequest.current++; };
  }, [focused, cancelLocation]);
  const inputRef = useRef(null);
  const typing = useRef(false);
  const [mapStyle, setMapStyle] = useState(null);
  const tiles = useMemo(() => exploreMapStyle(mapStyle, map), [mapStyle, map]);
  const [mapFailed, setMapFailed] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [mapTry, setMapTry] = useState(0);
  const [view, setView] = useState({ zoom: START_ZOOM, bounds: null });
  const zoomTarget = useRef(null);
  const [locating, setLocating] = useState(false);

  const [size, setSize] = useState({ screen: 0, top: 130, heading: 76, preview: 190 });
  const measure = (name, ignore) => event => {
    const height = Math.round(event.nativeEvent.layout.height);
    // The keyboard shrinks the screen for a moment; the sheet must not jump with it.
    if (!height || ignore?.()) return;
    setSize(previous => (Math.abs(previous[name] - height) < 2 ? previous : { ...previous, [name]: height }));
  };

  const screenHeight = size.screen || 600;
  const sheetMax = Math.max(200, screenHeight - size.top - 8);
  // Leave a strip of map visible above the preview on short phones.
  const photoHeight = sheetMax < 390 ? 0 : Math.min(144, sheetMax - 310);
  const stops = useMemo(() => {
    const fit = height => Math.min(sheetMax, height);
    if (selected) return { collapsed: fit(size.heading), half: fit(size.heading + size.preview) };
    return { collapsed: fit(size.heading), half: fit(Math.round(screenHeight * 0.5)), full: sheetMax };
  }, [selected, size.heading, size.preview, screenHeight, sheetMax]);
  const currentStop = stops[stop] ? stop : 'half';

  // Space the search bar and the sheet take from the map, so nothing is centred behind them.
  const padding = useCallback((sheet) => {
    const bottom = sheet + 16;
    const top = Math.max(0, Math.min(size.top + MARKER_HEIGHT, screenHeight - bottom - 40));
    return { top, bottom, left: 60, right: 60 };
  }, [size.top, screenHeight]);

  // ---------- map ----------
  useEffect(() => {
    let active = true;
    const request = new AbortController();
    const timer = setTimeout(() => request.abort(), MAP_WAIT);
    setMapFailed(false);
    fetchMapStyle(request.signal)
      .then(style => { if (active) setMapStyle(style); })
      .catch(() => { if (active) setMapFailed(true); })
      .finally(() => clearTimeout(timer));
    return () => { active = false; clearTimeout(timer); request.abort(); };
  }, [mapTry]);

  const reloadMap = () => {
    setMapStyle(null);
    setMapReady(false);
    setMapTry(value => value + 1);
  };

  // A map that failed leaves the list as the way to find a salon.
  useEffect(() => { if (mapFailed) setStop(now => (now === 'collapsed' ? 'half' : now)); }, [mapFailed]);

  const onRegion = ({ nativeEvent }) => {
    const { zoom, bounds } = nativeEvent || {};
    if (!Number.isFinite(zoom)) return;
    zoomTarget.current = null;
    setView({ zoom, bounds });
  };

  const zoomBy = (step) => {
    cancelLocation();
    zoomTarget.current = clampZoom((zoomTarget.current ?? view.zoom) + step);
    cameraRef.current?.zoomTo(zoomTarget.current, { duration: 250 });
  };

  const locate = async () => {
    if (locating) return;
    setLocating(true);
    const request = ++locationRequest.current;
    const { position, reason } = await readPosition().catch(() => ({}));
    if (request !== locationRequest.current || navigation.isFocused?.() === false) return;
    setLocating(false);
    if (position) {
      setUserLocation(position);
      cameraRef.current?.easeTo({ center: position, zoom: 14, padding: padding(stops[currentStop]), duration: 600 });
    } else if (reason === 'denied') {
      Alert.alert('Location is off', 'Allow location for Trimly in your phone settings to see where you are.', [
        { text: 'Not now', style: 'cancel' },
        { text: 'Open settings', onPress: () => Linking.openSettings().catch(() => {}) },
      ]);
    } else {
      Alert.alert('Location not found', 'Check that location is switched on, then try again.');
    }
  };

  // ---------- choosing ----------
  const select = (salon) => {
    cancelLocation();
    setSelected(salon);
    setStop('half');
  };

  const dismiss = useCallback(() => {
    setSelected(null);
    setChoices(null);
    setStop('collapsed');
  }, []);

  // One step back: from a salon to the list it was picked from, then to the map.
  const stepBack = useCallback(() => {
    if (selected && (choices || fromList.current)) {
      setSelected(null);
      setStop('half');
    } else dismiss();
  }, [selected, choices, dismiss]);

  const onMarker = (event, group) => {
    cancelLocation();
    // The press would otherwise reach the map and close what it just opened.
    event?.stopPropagation?.();
    Keyboard.dismiss();
    fromList.current = false;
    if (group.salons.length === 1) {
      setChoices(null);
      select(group.salons[0]);
      return;
    }
    setSelected(null);
    setChoices(group.salons);
    setStop('half');
    const bounds = boundsOf(group.salons.map(salonCoordinates));
    if (!isOnePlace(bounds)) cameraRef.current?.fitBounds(bounds, { padding: padding(screenHeight * 0.5), duration: 500 });
  };

  const openDetails = salon => navigation.navigate('SalonDetails', { branchId: salon._id });

  const onRow = (salon) => {
    Keyboard.dismiss();
    if (mapFailed) openDetails(salon);
    else {
      fromList.current = true;
      select(salon);
    }
  };

  // Keeps the chosen salon visible above the sheet, also once the sheet's real height is known.
  const selectedId = selected ? String(selected._id) : '';
  const zoomNow = useRef(view.zoom);
  zoomNow.current = view.zoom;
  useEffect(() => {
    const center = salonCoordinates(selected);
    if (!mapReady || !center) return;
    cameraRef.current?.easeTo({ center, zoom: Math.max(zoomNow.current, 15), padding: padding(stops.half), duration: 500 });
  }, [selectedId, mapReady, stops.half]);

  // Shows new results: several are fitted, one is centred. A salon chosen meanwhile keeps the map.
  const shown = useRef(0);
  useEffect(() => {
    if (loading || !results || shown.current === results) return;
    if (selected || choices) { shown.current = results; return; }
    // A search, or anything the customer has to read, opens the list.
    const showList = mode === 'search' || mode === 'area' || !salons.length || !!notice;
    if (showList) setStop(now => (now === 'full' ? now : 'half'));
    if (!mapReady || !size.screen) return;
    shown.current = results;
    const space = padding(showList ? stops.half : stops[currentStop]);
    const places = salons.map(salonCoordinates).filter(Boolean);
    const bounds = boundsOf(mode === 'nearby' && userLocation && places.length ? [...places, userLocation] : places);
    if (!bounds) {
      if (userLocation && mode === 'nearby') {
        cameraRef.current?.easeTo({ center: userLocation, zoom: 13, padding: space, duration: 600 });
      }
    } else if (isOnePlace(bounds)) {
      cameraRef.current?.easeTo({ center: places[0], zoom: 15, padding: space, duration: 600 });
    } else {
      cameraRef.current?.fitBounds(bounds, { padding: space, duration: 600 });
    }
  }, [results, loading, mapReady, size.screen]);

  // Android's Back button closes what is open before it leaves Explore.
  const open = !!selected || !!choices || (stop !== 'collapsed' && !mapFailed);
  useEffect(() => {
    if (!focused || !open) return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { stepBack(); return true; });
    return () => subscription.remove();
  }, [focused, open, stepBack]);

  // ---------- searching ----------
  const find = (nextMode, words = '') => {
    cancelLocation();
    Keyboard.dismiss();
    setSelected(null);
    setChoices(null);
    setEntering('search');
    discovery.load(nextMode, words);
  };

  const submit = (nextMode) => {
    const words = text.trim();
    if (words) find(nextMode, words);
    else {
      setEntering(nextMode);
      inputRef.current?.focus?.();
    }
  };

  const clearSearch = () => {
    cancelLocation();
    setText('');
    setEntering('search');
    if (mode !== 'search' && mode !== 'area') return;
    setSelected(null);
    setChoices(null);
    discovery.clear();
  };

  const onFilter = (nextMode) => {
    if (nextMode === 'area') { submit('area'); return; }
    setText('');
    find(nextMode);
  };

  // ---------- what is on the map ----------
  const { groups, named, selected: chosen } = useMemo(
    () => groupSalons(
      // A salon picked just before a new search finished stays on the map.
      selected && !salons.some(row => row._id === selected._id) ? [...salons, selected] : salons,
      { ...view, selectedId }
    ),
    [salons, view, selected, selectedId]
  );

  const rows = choices || (loading ? [] : salons);
  const [visiblePhotos, setVisiblePhotos] = useState([]);
  const onVisiblePhotos = useRef(({ viewableItems }) => {
    setVisiblePhotos(viewableItems.map(row => row.item?._id).filter(Boolean));
  }).current;
  const photosOf = useSalonPhotos([
    selectedId,
    ...visiblePhotos,
    ...(currentStop === 'collapsed' ? [] : rows.slice(0, 5).map(row => row._id)),
    ...groups.map(group => group.salons[0]._id),
  ]);

  const filterTitle = { nearby: 'Salons near you', all: 'All salons', area: `Salons in ${query}`, search: `Results for “${query}”` };
  let title = filterTitle[mode];
  let summary = mode === 'nearby' ? `${salonCount(salons.length)} within ${NEARBY_KM} km` : salonCount(salons.length);
  if (selected) {
    title = selected.name || 'Salon';
    summary = '';
  } else if (choices) {
    title = `${salonCount(choices.length)} here`;
    summary = 'Choose one to see it.';
  } else if (loading) summary = 'Finding salons…';
  else if (error) summary = 'Could not load salons';

  const saved = favourites.has(selectedId);
  const heading = (
    <View style={styles.heading}>
      <View style={styles.flex}>
        <Text style={styles.title} numberOfLines={2} accessibilityRole="header" maxFontSizeMultiplier={1.4}>{title}</Text>
        {!!summary && <Text style={styles.summary} accessibilityLiveRegion="polite">{summary}</Text>}
      </View>
      {!!selected && (
        <RoundButton busy={favourites.isBusy(selectedId)} onPress={() => favourites.toggle(selectedId)}
          icon={saved ? 'heart' : 'heart-outline'} color={saved ? colors.favourite : colors.onCard}
          label={`${saved ? 'Remove from favourites' : 'Save to favourites'}: ${title}`} />
      )}
      {selected || choices ? (
        <RoundButton icon="close" label={selected && (choices || fromList.current) ? 'Back to the list' : 'Close'} onPress={stepBack} />
      ) : (
        <RoundButton icon={stop === 'collapsed' ? 'chevron-up' : 'chevron-down'}
          label={stop === 'collapsed' ? 'Show the list of salons' : 'Hide the list of salons'}
          onPress={() => setStop(stop === 'collapsed' ? 'half' : 'collapsed')} />
      )}
    </View>
  );

  const message = (words, action, onPress) => (
    <View style={styles.message}>
      <Text style={styles.messageText}>{words}</Text>
      <Pressable style={styles.messageButton} onPress={onPress} accessibilityRole="button">
        <Text style={styles.messageButtonText}>{action}</Text>
      </Pressable>
    </View>
  );

  let empty = message(`Nothing matches “${query}”. Try a shorter name or another area.`, 'Clear the search', clearSearch);
  if (loading) empty = <ActivityIndicator style={styles.message} color={colors.goldOnCard} />;
  else if (error) empty = message(error, 'Try again', discovery.retry);
  else if (mode === 'nearby') {
    empty = message(`No salon has joined Trimly within ${NEARBY_KM} km of you yet.`, 'Show all salons', () => find('all'));
  } else if (mode === 'all') empty = message('No salons have joined Trimly yet.', 'Check again', discovery.retry);

  const listTop = choices ? null : (
    <View>
      {!!notice && <Text style={styles.notice}>{notice}</Text>}
      {!!recommendations.view && (
        <Pressable style={styles.forYou} accessibilityRole="button" onPress={() => setRecommendationsOpen(true)}>
          <Ionicons name="star-outline" size={19} color={colors.goldOnCard} />
          <View style={styles.flex}>
            <Text style={styles.forYouTitle} numberOfLines={1}>{recommendations.view.title}</Text>
            <Text style={styles.forYouText} numberOfLines={2}>Barbers, services and salons picked from ratings and bookings</Text>
          </View>
          <Ionicons name="chevron-forward" size={17} color={colors.onCardMuted} />
        </Pressable>
      )}
    </View>
  );

  const marker = (group, isSelected) => {
    const id = (isSelected ? 'selected-' : 'salon-') + group.key;
    return (
      <MapLibreGL.Marker key={id} id={id} lngLat={group.at} anchor="bottom" style={{ zIndex: isSelected ? 2 : 1 }}
        onPress={event => onMarker(event, group)}>
        <SalonMarker group={group} named={named} selected={isSelected} photos={photosOf(group.salons[0]._id)} />
      </MapLibreGL.Marker>
    );
  };

  return (
    <View style={styles.screen} testID="explore" onLayout={measure('screen', () => typing.current)}>
      {focused && <StatusBar barStyle="light-content" backgroundColor={colors.chrome} />}
      {!!mapStyle && !mapFailed && (
        <MapLibreGL.Map key={mapTry} style={styles.map} mapStyle={tiles} logo={false} attribution
          attributionPosition={{ top: size.top + 8, left: 8 }} compass={false} touchRotate={false} touchPitch={false}
          onPress={() => { Keyboard.dismiss(); dismiss(); }} onRegionDidChange={onRegion}
          onDidFinishLoadingStyle={() => setMapReady(true)} onDidFinishLoadingMap={() => setMapReady(true)}
          onDidFailLoadingMap={() => { if (!mapReady) setMapFailed(true); }}>
          <MapLibreGL.Camera ref={cameraRef} initialViewState={{ center: KARACHI, zoom: START_ZOOM }} />
          {!!userLocation && (
            <MapLibreGL.GeoJSONSource id="userLocation" data={{ type: 'Feature', properties: {},
              geometry: { type: 'Point', coordinates: userLocation } }}>
              <MapLibreGL.Layer id="userLocationCircle" type="circle" paint={{ 'circle-radius': 8, 'circle-color': colors.location,
                'circle-stroke-width': 3, 'circle-stroke-color': colors.onPhoto }} />
            </MapLibreGL.GeoJSONSource>
          )}
          {groups.map(group => marker(group, false))}
          {!!chosen && marker(chosen, true)}
        </MapLibreGL.Map>
      )}

      {!mapFailed && !mapReady && (
        <View style={[styles.mapState, { top: size.top }]} pointerEvents="none">
          <ActivityIndicator color={colors.text} />
        </View>
      )}
      {mapFailed && (
        <View style={[styles.mapState, styles.mapError, { top: size.top }]}>
          <Text style={styles.messageText}>The map could not be loaded. You can still use the list below.</Text>
          <Pressable style={styles.messageButton} onPress={reloadMap} accessibilityRole="button" accessibilityLabel="Reload the map">
            <Text style={styles.messageButtonText}>Reload the map</Text>
          </Pressable>
        </View>
      )}

      {/* The controls sit above the closed sheet and go under it when it opens. */}
      {!mapFailed && (
        <View style={[styles.controls, { bottom: stops.collapsed + 16 }]}>
          <RoundButton icon="add" label="Zoom in" onPress={() => zoomBy(1)} />
          <RoundButton icon="remove" label="Zoom out" onPress={() => zoomBy(-1)} />
          <RoundButton icon="locate-outline" label="Show my location" onPress={locate} busy={locating} />
        </View>
      )}

      <MapSheet max={sheetMax} stops={stops} stop={currentStop} heading={heading} onHeading={measure('heading')}
        onStop={next => { if (next === 'collapsed' && (selected || choices)) dismiss(); else setStop(next); }}>
        {selected ? (
          <ScrollView showsVerticalScrollIndicator={false}>
            <View onLayout={measure('preview')}>
              <SalonPreview photoHeight={photoHeight} salon={selected} photos={photosOf(selectedId)} distance={distanceLabel(userLocation, selected)}
                onOpen={() => openDetails(selected)} />
            </View>
          </ScrollView>
        ) : (
          <FlatList data={rows} onViewableItemsChanged={onVisiblePhotos} keyExtractor={row => String(row._id)} keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => (
              <SalonRow salon={item} photos={photosOf(item._id)} distance={distanceLabel(userLocation, item)} onPress={() => onRow(item)} />
            )}
            ListHeaderComponent={listTop} ListEmptyComponent={empty}
            // The part of the sheet below the screen must not hide the last salon.
            contentContainerStyle={{ paddingBottom: sheetMax - stops[currentStop] + 20 }} />
        )}
      </MapSheet>

      <View style={styles.top} pointerEvents="box-none" onLayout={measure('top')}>
        <ScreenHeader actions={
          <View style={styles.actions}>
            <RoundButton icon="heart-outline" label="Your favourites" style={styles.headerAction}
              color={colors.onChrome} onPress={() => navigation.navigate('Favorites')} />
            <RoundButton icon="notifications-outline" label="Notifications" style={styles.headerAction}
              color={colors.onChrome} onPress={() => navigation.navigate('Notifications')} />
          </View>
        }>
          <SearchField inputRef={inputRef} value={text} onChangeText={value => { cancelLocation(); setText(value); }}
            placeholder={entering === 'area' ? 'Type an area, like Gulshan' : 'Search salons or areas'}
            accessibilityLabel="Search salons by name, area or street" maxLength={80} maxFontSizeMultiplier={1.3}
            onFocus={() => { typing.current = true; }} onBlur={() => { typing.current = false; }}
            onSubmitEditing={() => submit(entering)} onSearch={() => submit(entering)}
            showClear={!!text || mode === 'search' || mode === 'area'} onClear={clearSearch} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.filters}>
            {FILTERS.map(filter => {
              const on = filter.mode === (entering === 'area' ? 'area' : mode);
              return (
                <Pressable key={filter.mode} style={[styles.filter, on && styles.filterOn]} onPress={() => onFilter(filter.mode)}
                  accessibilityRole="button" accessibilityState={{ selected: on }} hitSlop={{ top: 3, bottom: 3 }}>
                  <Ionicons name={filter.icon} size={15} color={on ? colors.onSelected : colors.onChrome} />
                  <Text style={[styles.filterText, on && styles.filterTextOn]} maxFontSizeMultiplier={1.3}>{filter.label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </ScreenHeader>
      </View>

      <RecommendationsPanel visible={recommendationsOpen} result={recommendations}
        onClose={() => setRecommendationsOpen(false)} onOpenSalon={openRecommended} />
    </View>
  );
};

function makeStyles({ colors, typography, shadows, radius, minTouchSize }) {
  return {
    screen: { flex: 1, backgroundColor: colors.background, overflow: 'hidden' },
    flex: { flex: 1 },
    map: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
    top: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 20, elevation: 20 },
    actions: { flexDirection: 'row' },
    headerAction: { backgroundColor: colors.chrome },
    filters: { gap: 8 },
    filter: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 42, paddingHorizontal: 12,
      borderRadius: radius.pill, backgroundColor: colors.chrome, borderWidth: 1, borderColor: colors.outline },
    filterOn: { backgroundColor: colors.selected, borderColor: colors.selected },
    filterText: { ...typography.caption, fontWeight: '600', color: colors.onChrome },
    filterTextOn: { color: colors.onSelected },
    round: { width: minTouchSize, height: minTouchSize, borderRadius: radius.pill,
      alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card },
    controls: { position: 'absolute', right: 12, borderRadius: radius.pill,
      backgroundColor: colors.card, ...shadows.card },
    mapState: { position: 'absolute', left: 16, right: 16, padding: 12, alignItems: 'center', gap: 8 },
    mapError: { marginTop: 8, backgroundColor: colors.card, borderRadius: radius.md },
    heading: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 20, paddingRight: 14, paddingBottom: 10 },
    title: { ...typography.heading, color: colors.onCard },
    summary: { marginTop: 1, ...typography.caption, color: colors.onCardMuted },

    forYou: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 20, marginTop: 2, marginBottom: 6, padding: 14,
      borderRadius: 16, backgroundColor: colors.card },
    forYouTitle: { fontSize: 15, fontWeight: '700', color: colors.onCard },
    forYouText: { marginTop: 1, fontSize: 13, lineHeight: 18, color: colors.onCardMuted },
    notice: { marginHorizontal: 20, marginBottom: 8, fontSize: 13, lineHeight: 19, color: colors.onCardMuted },

    message: { paddingHorizontal: 28, paddingVertical: 22, alignItems: 'center', gap: 12 },
    messageText: { fontSize: 14, lineHeight: 21, textAlign: 'center', color: colors.onCard },
    messageButton: { minHeight: 46, paddingHorizontal: 20, justifyContent: 'center', borderRadius: 14, backgroundColor: colors.action },
    messageButtonText: { fontSize: 14, fontWeight: '700', color: colors.onAction },
  };
}

export default ExploreScreen;
