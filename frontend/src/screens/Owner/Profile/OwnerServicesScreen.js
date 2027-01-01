import { ui } from '../../../theme/luxury';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Modal, RefreshControl, ScrollView, StatusBar,
  Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useOwnerStyle } from './profileStyles';
import { Panel } from '../../../components/Owner/OwnerSheet';
import SalonSwitcher from '../../../components/Owner/SalonSwitcher';
import useAuthStore from '../../../store/useAuthStore';

import PriceHistory from './PriceHistory';
import useOwnerSalonStore, { activeSalonId } from '../../../store/useOwnerSalonStore';
import { accountOf } from '../../../utils/bookingUtils';
import { getCategoryName } from '../../../utils/ownerServiceForm';
import useOwnerServices from '../../../hooks/useOwnerServices';

const formatPrice = (price) => {
  const value = Number(price);
  return Number.isFinite(value) ? value.toLocaleString('en-US') : '—';
};

export default function OwnerServicesScreen({ navigation }) {
  const account = useAuthStore(accountOf);
  const signedIn = useAuthStore(state => !!state.token);
  const salonId = useOwnerSalonStore(activeSalonId);
  const load = useOwnerSalonStore(state => state.load);

  useEffect(() => {
    if (account && signedIn && !useOwnerSalonStore.getState().loaded) load();
  }, [account, signedIn, load]);

  // Discard forms, history and cached rows synchronously when their owner or salon changes.
  return <ServiceMenu key={account + '/' + salonId + '/' + signedIn}
    account={account} salonId={salonId} navigation={navigation} />;
}

function ServiceMenu({ account, salonId, navigation }) {
  const {
    services, activeCategory, setActiveCategory, loading, refreshing, submitting, loadError,
    modalVisible, openAddService, serviceName, setServiceName, servicePrice, setServicePrice,
    serviceDuration, setServiceDuration, serviceCategory, setServiceCategory, serviceCategories,
    categoryError, history, setHistory, categories, formErrors, setFormErrors, editingService,
    editPrice, setEditPrice, editPriceError, setEditPriceError, editPriceVisible, updatingPrice,
    current, fetchServices, closeModal, removingDiscount, removeDiscount, deletingService, deleteService, handleAddService,
    openPriceEditor, closePriceEditor, handleUpdatePrice, saveDisabled, addDisabled,
    filteredServices, activeCount,
  } = useOwnerServices({ account, salonId });

  const { s, c, bronze } = useOwnerStyle();
  const [switching, switchSalon] = useState(false);
  const [confirm, ask] = useState(null);
  const [choosing, choose] = useState(false);
  const store = useOwnerSalonStore(state => state);
  const salons = store.salons || [];
  const salon = salons.find(item => item._id === salonId);
  const locked = refreshing || !!removingDiscount || !!deletingService;
  const art = () => <Image source={require('../../../assets/owner/tools.png')} accessible={false} resizeMode="contain" style={[s.illustration, { height: 58 }]} />;
  const field = (key, label, placeholder, value, setter) => <View style={{ gap: 6 }}>
    <Text style={s.text}>{label}</Text>
    <TextInput value={value} accessibilityLabel={label} editable={!submitting} style={s.field}
      keyboardType={key === 'name' ? 'default' : 'number-pad'} maxLength={key === 'name' ? 100 : undefined}
      placeholderTextColor={c.muted} placeholder={placeholder}
      onChangeText={input => { setter(input); setFormErrors(prev => ({ ...prev, [key]: '' })); }} />
    {!!formErrors[key] && <Text style={s.error}>{formErrors[key]}</Text>}
  </View>;
  const renderService = (service) => {
    const name = service.name || service.serviceName || 'Unnamed service';
    const category = getCategoryName(service.category);
    const price = service.price ?? service.basePrice;
    const duration = service.duration ?? service.durationMinutes;
    const isActive = service.isActive !== false && service.active !== false;

    return <View key={service._id || service.id || name} style={[s.paper, { padding: 14, gap: 10 }]}>
      <View style={s.row}>
        <MaterialCommunityIcons name={/beard/i.test(category) ? 'face-man' : /wash/i.test(name) ? 'shower-head' : 'content-cut'}
          color={bronze} size={29} />
        <View style={s.flex}>
          <Text style={[s.text, { fontSize: 18 }]}>{name}</Text>
          <Text style={s.sub}>{duration ?? '—'} min · {category}{!isActive ? ' · Inactive' : ''}</Text>
        </View>
        <Text style={s.text}>Rs. {formatPrice(price)}</Text>
      </View>
      {service.discountPercentage > 0 && <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Text style={s.sub}>{service.discountPercentage}% off</Text>
        <TouchableOpacity disabled={locked} style={ui.iconButton} onPress={() => ask({ service, discount: true })}>
          <Text style={s.text}>{removingDiscount === service._id ? 'Removing…' : 'Remove discount'}</Text>
        </TouchableOpacity>
      </View>}
      <View style={[s.row, s.line, { paddingTop: 6, gap: 6 }]}>
        <TouchableOpacity disabled={locked} onPress={() => openPriceEditor(service)} style={[s.row, s.flex, { minHeight: 44, gap: 4 }]}>
          <Ionicons name="pencil-outline" size={17} color={c.text} /><Text style={[s.text, { fontSize: 14, flexShrink: 1 }]}>Edit price</Text>
        </TouchableOpacity>
        <View style={s.split} />
        <TouchableOpacity disabled={locked} onPress={() => setHistory(service)} style={[s.row, { flex: 1.3, minHeight: 44, gap: 4 }]}>
          <Ionicons name="time-outline" size={19} color={bronze} /><Text style={[s.text, { fontSize: 14, flexShrink: 1 }]}>Price history</Text>
        </TouchableOpacity>
        <View style={s.split} />
        <TouchableOpacity accessibilityLabel={'Delete service ' + name} disabled={locked} style={ui.iconButton}
          onPress={() => ask({ service, discount: false })}>
          {deletingService === service._id ? <ActivityIndicator color={c.danger} /> : <Ionicons name="trash-outline" size={21} color={c.danger} />}
        </TouchableOpacity>
      </View>
    </View>;
  };

  return <SafeAreaView style={s.root} edges={['top']}>
    <StatusBar barStyle="light-content" />
    <View style={s.header}>
      <TouchableOpacity accessibilityLabel="Back" style={ui.iconButton} onPress={() => navigation.goBack()}>
        <Ionicons name="chevron-back" size={24} color={c.onGlass} /></TouchableOpacity>
      <Text style={[s.title, s.flex]}>Services &amp; pricing</Text>
    </View>
    <ScrollView style={s.page} contentContainerStyle={s.body} refreshControl={salonId ?
      <RefreshControl refreshing={refreshing} onRefresh={() => fetchServices(true)} tintColor={bronze} /> : undefined}>
      {salons.length ? <TouchableOpacity disabled={salons.length < 2 || locked} onPress={() => switchSalon(true)}
        style={[s.paper, s.row, { padding: 14 }]}>
        <Ionicons name="location-outline" size={24} color={bronze} />
        <Text style={[s.text, s.flex]}>{salon?.name || 'Choose a salon'}</Text>
        {salons.length > 1 && <Ionicons name="chevron-down" size={21} color={c.text} />}
      </TouchableOpacity> : store.loading ? <ActivityIndicator /> :
        <TouchableOpacity style={s.details} onPress={() => store.load()}>
          <Text style={s.sub}>{store.error || 'No approved salon available.'}</Text><Text style={s.text}>Try again</Text>
        </TouchableOpacity>}
      {!!salonId && <>
        <View style={[s.banner, { flexWrap: 'wrap' }]}>
          {[[services.length, 'Total services'], [activeCount, 'Active']].map(([value, label], i) =>
            <View key={label} style={[{ flexGrow: 1, flexBasis: 82 }, i === 1 && { borderLeftWidth: 1, borderColor: c.glassRule, paddingLeft: 12 }]}>
              <Text style={s.title}>{loading || loadError ? '—' : value}</Text><Text style={s.caption}>{label}</Text>
            </View>)}
          {art()}
        </View>
        <View style={[s.sectionTitle, { flexWrap: 'wrap' }]}>
          <Text style={s.heading}>Services</Text>
          <TouchableOpacity style={[s.row, s.button, addDisabled && { opacity: 0.5 }]} disabled={addDisabled}
            onPress={() => { choose(false); openAddService(); }}>
            <Ionicons name="add" size={20} color={c.onGlass} /><Text style={s.buttonText}>Add service</Text>
          </TouchableOpacity>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={[s.paper, { borderRadius: 28 }]}
          contentContainerStyle={{ padding: 3, flexGrow: 1 }}>
          {categories.map(category => {
            const selected = activeCategory === category;
            return <TouchableOpacity key={category === null ? 'all' : 'category-' + category}
              accessibilityState={{ selected }} onPress={() => setActiveCategory(category)}
              style={[ui.iconButton, { paddingHorizontal: 16, flexGrow: 1 }, selected && s.button]}>
              <Text style={selected ? s.buttonText : s.text}>{category ?? 'All'}</Text>
            </TouchableOpacity>;
          })}
        </ScrollView>
        {!!categoryError && !loadError && !loading && <>
          <Text style={s.error}>{categoryError}</Text>
          <TouchableOpacity disabled={refreshing} onPress={() => fetchServices(true)} style={s.button}>
            <Text style={s.buttonText}>Reload categories</Text></TouchableOpacity>
        </>}
        {loading ? <ActivityIndicator color={bronze} /> : loadError ? <>
          <Text style={s.error}>{loadError}</Text>
          <TouchableOpacity style={s.button} onPress={() => fetchServices()}><Text style={s.buttonText}>Try again</Text></TouchableOpacity>
        </> : filteredServices.length ? filteredServices.map(renderService) :
          <Text style={s.sub}>{services.length ? 'No services in this category' : 'No services added yet'}</Text>}
      </>}
    </ScrollView>
    <SalonSwitcher visible={switching} salons={salons} activeId={salonId} onSelect={store.select} onClose={() => switchSalon(false)} />
    {!!history && <PriceHistory branchId={salonId} current={current} service={history} close={() => setHistory(null)} />}
    {modalVisible && <Panel title="Add service" busy={submitting} onClose={closeModal}>
      <View style={s.row}><Ionicons name="storefront-outline" size={23} color={bronze} /><Text style={[s.text, s.flex]}>{salon?.name}</Text></View>
      {field('name', 'Service name', 'e.g. Premium Haircut', serviceName, setServiceName)}
      <Text style={s.text}>Category</Text>
      <TouchableOpacity style={[s.row, s.field]} disabled={submitting || !serviceCategories.length}
        onPress={() => choose(!choosing)} accessibilityState={{ expanded: choosing }}>
        <Text style={[s.text, s.flex]}>{serviceCategories.find(row => row._id === serviceCategory)?.name ||
          (serviceCategories.length ? 'Choose category' : 'General')}</Text>
        {!!serviceCategories.length && <Ionicons name={choosing ? 'chevron-up' : 'chevron-down'} size={21} color={c.text} />}
      </TouchableOpacity>
      {choosing && serviceCategories.map(row => <TouchableOpacity key={row._id} style={s.field} disabled={submitting}
        onPress={() => { setServiceCategory(row._id); choose(false); }}><Text style={s.text}>{row.name}</Text></TouchableOpacity>)}
      {!!formErrors.category && <Text style={s.error}>{formErrors.category}</Text>}
      <View style={[s.row, { alignItems: 'flex-start' }]}>
        <View style={s.flex}>{field('price', 'Price (PKR)', '800', servicePrice, setServicePrice)}</View>
        <View style={s.flex}>{field('duration', 'Duration (min)', '30', serviceDuration, setServiceDuration)}</View>
      </View>
      <TouchableOpacity disabled={submitting} style={s.button} onPress={handleAddService}>
        <Text style={s.buttonText}>{submitting ? 'Adding…' : 'Add service'}</Text></TouchableOpacity>
      <TouchableOpacity disabled={submitting} style={ui.iconButton} onPress={closeModal}><Text style={s.text}>Cancel</Text></TouchableOpacity>
    </Panel>}
    {editPriceVisible && editingService && <Panel title="Edit price" busy={updatingPrice} onClose={closePriceEditor}>
      <View style={[s.banner, { flexWrap: 'wrap' }]}>
        {art()}<View style={{ flexBasis: 100, flexGrow: 1 }}>
          <Text style={s.tileText}>{editingService.name || editingService.serviceName}</Text>
          <Text style={s.caption}>{editingService.durationMinutes ?? editingService.duration} min</Text>
        </View>
        <View style={{ flexBasis: 96, flexGrow: 1 }}><Text style={s.tileText}>Rs. {formatPrice(editingService.price ?? editingService.basePrice)}</Text>
          <Text style={s.caption}>Current price</Text></View>
      </View>
      <Text style={s.text}>New price (PKR)</Text>
      <TextInput value={editPrice} onChangeText={v => { setEditPrice(v); setEditPriceError(''); }}
        placeholder="Enter new price" placeholderTextColor={c.muted} keyboardType="number-pad" editable={!updatingPrice} style={s.field} />
      {!!editPriceError && <Text style={s.error}>{editPriceError}</Text>}
      <TouchableOpacity style={[s.button, saveDisabled && { opacity: 0.5 }]} disabled={saveDisabled} onPress={handleUpdatePrice}>
        <Text style={s.buttonText}>{updatingPrice ? 'Saving…' : 'Save price'}</Text></TouchableOpacity>
      <TouchableOpacity disabled={updatingPrice} style={ui.iconButton} onPress={closePriceEditor}><Text style={s.text}>Cancel</Text></TouchableOpacity>
    </Panel>}
    {!!confirm && <Modal transparent visible animationType="fade" onRequestClose={() => ask(null)}>
      <View style={s.scrim}>
        <ScrollView style={s.dialog} contentContainerStyle={s.dialogBody}>
          <View style={[s.exitIcon, confirm.discount && { backgroundColor: c.neutral }]}>
            <Ionicons name={confirm.discount ? 'pricetag-outline' : 'trash-outline'} size={30} color={confirm.discount ? bronze : c.danger} />
          </View>
          <Text style={s.question}>{confirm.discount ? 'Remove discount?' : 'Delete service?'}</Text>
          <Text style={s.explain}>{confirm.service.name || confirm.service.serviceName || 'This service'} {confirm.discount ?
            'will return to Rs. ' + formatPrice(confirm.service.price ?? confirm.service.basePrice) + ' without the ' + confirm.service.discountPercentage + '% discount.'
            : 'will be removed from the menu. Customers won’t be able to book it.'}</Text>
          <View style={[s.row, s.line, { alignSelf: 'stretch' }]}>
            <TouchableOpacity style={[s.dialogButton, s.flex]} onPress={() => ask(null)}><Text style={s.text}>Keep</Text></TouchableOpacity>
            <TouchableOpacity style={[s.dialogButton, s.flex, s.confirm]} onPress={() => {
              ask(null);
              return (confirm.discount ? removeDiscount : deleteService)(confirm.service);
            }}><Text style={s.buttonText}>{confirm.discount ? 'Remove' : 'Delete'}</Text></TouchableOpacity>
          </View>
        </ScrollView>
      </View>
    </Modal>}
  </SafeAreaView>;
}
