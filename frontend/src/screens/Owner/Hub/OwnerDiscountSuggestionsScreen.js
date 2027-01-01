import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { State, useAction, useResource } from '../../../components/shared/Panel';
import { Panel } from '../../../components/Owner/OwnerSheet';
import { Art, Banner, Button, Confirmation, Page, Pager } from './HubUI';
import { useOwnerStyle } from '../Profile/profileStyles';
import useSalonForm from '../../../hooks/useSalonForm';
import SalonPicker from '../SalonPicker';
import ownerService from '../../../services/ownerService';
import { scopeNow, sameScope } from '../../../store/ownerScope';
import useAuthStore from '../../../store/useAuthStore';
import useOwnerSalonStore, { activeSalonId } from '../../../store/useOwnerSalonStore';
import { accountOf, clock12 } from '../../../utils/bookingUtils';
import { supports } from '../../../utils/featureFlags';
import {
  DISCOUNT_STATUS_TEXT, STATUS_TEXT, barPercent, dayLabel, decisionFailure, hours, readDay, readDiscount, readWindow,
} from '../../../utils/discountSuggestions';
import { karachiDate } from '../../../utils/bookingUtils';

const tag = require('../../../assets/owner/discount.png');

// A paused deployment still allows reading and ignoring suggestions.
const canApply = () => supports('discountApplication');
const PAUSED = 'Applying discounts is switched off for now. You can still review quiet days and ignore suggestions.';

export async function allServices(token, branchId) {
  const rows = [];
  for (let page = 1; ; page++) {
    const data = await ownerService.getServices(token, branchId, page);
    if (!Number.isInteger(data.totalPages) || data.totalPages < 0 || (!data.services.length && page < data.totalPages)) {
      throw new Error('Could not load the complete service list. Try again.');
    }
    rows.push(...data.services);
    if (page >= data.totalPages) break;
  }
  return rows.filter(row => row.isActive !== false);
}

export default function OwnerDiscountSuggestionsScreen({ navigation }) {
  const { s, c } = useOwnerStyle();
  const [prompt, setPrompt] = useState(null);
  const token = useAuthStore(state => state.token);
  const account = useAuthStore(state => accountOf(state));
  const { salons, selectedId } = useOwnerSalonStore();
  const branchId = activeSalonId({ salons, selectedId });

  const load = useCallback(
    () => (branchId && token ? ownerService.getDiscountSuggestions(token, branchId) : Promise.resolve(null)),
    [branchId, token, account],
  );
  const result = useResource(load);
  const [saved, setSaved] = useState({ branchId: '', rows: {} });
  const [notice, setNotice] = useState('');
  const [applying, setApplying] = useState(null);
  const ignore = useAction();
  const [creating, setCreating] = useState(null);
  const [listVersion, setListVersion] = useState(0);
  useSalonForm({ open: false, busy: ignore.busy });

  const data = result.data?.branchId === branchId ? result.data : null;
  const rows = (data?.suggestions || []).map(row =>
    (saved.branchId === branchId && saved.rows[row.suggestionId]) || row);

  const keep = (scope, row) => setSaved(previous => ({
    branchId: scope.branchId,
    rows: { ...(previous.branchId === scope.branchId ? previous.rows : {}), [row.suggestionId]: row },
  }));

  const afterFailure = (error) => {
    const failure = decisionFailure(error);
    setNotice(failure.text);
    if (failure.reload) { setSaved({ branchId: '', rows: {} }); result.reload(); }
  };

  const confirmIgnore = (row) => {
    setPrompt({
      title: 'Ignore this suggestion?', message: dayLabel(row.date) + ' keeps its normal prices.',
      art: tag, back: 'Keep it', action: 'Ignore', confirm: () => ignore.run(async () => {
        const scope = scopeNow();
        if (!sameScope(scope, { branchId, account })) { setNotice('The salon changed. Please check the list again.'); return; }
        setNotice('');
        try {
          const decision = await ownerService.ignoreDiscountSuggestion(token, scope.branchId, row.suggestionId);
          if (!sameScope(scope, scopeNow())) return;
          keep(scope, decision);
          setNotice(`${dayLabel(row.date)} ignored.`);
        } catch (error) {
          if (sameScope(scope, scopeNow())) afterFailure(error);
        }
      }),
    });
  };

  return <Page title="Quiet days ahead" navigation={navigation}>
    <SalonPicker disabled={ignore.busy || !!applying || !!creating} />
    <Confirmation prompt={prompt} close={() => setPrompt(null)} />
    {!!branchId && (<>
      <View style={[s.dark, s.row, { paddingHorizontal: 16, paddingVertical: 5 }]}>
        <Text style={[s.text, s.light, s.flex, { lineHeight: 23 }]}>Less than {data?.thresholdPercent ?? 35}% of barber time is booked on these days in the next week.</Text>
        <Art source={tag} size={80} />
      </View>
      {!canApply() && <View style={[s.paper, s.row, { padding: 14 }]}>
        <Ionicons name="information-circle-outline" size={26} color={c.bronze} />
        <View style={s.flex}><Text style={s.text}>Discounts are paused</Text><Text style={s.sub}>{PAUSED}</Text></View>
      </View>}
      <Banner message={notice} close={() => setNotice('')} success={/^(Discount of |Discount set )/.test(notice)} />
      {!!ignore.error && <Text style={{ color: c.danger }}>{ignore.error}</Text>}
      <State result={result}>
        {rows.length === 0 ? (
          <View style={[s.paper, { padding: 16, gap: 10 }]}>
            <Text style={s.heading}>No quiet days</Text>
            <Text style={s.sub}>Every working day in the next week is at least {data?.thresholdPercent ?? 35}% booked.</Text>
            <Button title="Refresh" onPress={result.reload} />
          </View>
        ) : rows.map(row => (
          <SuggestionCard key={row.suggestionId} row={row} threshold={data.thresholdPercent}
            busy={ignore.busy || !!applying} applyEnabled={canApply()}
            onApply={() => { if (!canApply()) return; setNotice(''); setApplying({ row, branchId, account }); }}
            onIgnore={() => confirmIgnore(row)} />
        ))}
      </State>
      {canApply() && (
        <DiscountList key={branchId} token={token} branchId={branchId} account={account} version={listVersion}
          onNew={() => { setNotice(''); setCreating({ branchId, account }); }} onNotice={setNotice} />
      )}
    </>)}

    {creating && canApply() && (
      <ApplyDiscount
        create
        suggestion={{ date: '', suggestedDiscountPercent: 10, reason: '' }}
        scope={creating}
        token={token}
        onClose={() => setCreating(null)}
        onApplied={(scope, saved) => {
          setCreating(null);
          setListVersion(n => n + 1);
          setNotice(`Discount of ${saved.discountPercentage}% set for ${dayLabel(saved.date)}.`);
        }}
        onFailed={error => { setCreating(null); afterFailure(error); }}
      />
    )}

    {applying && canApply() && (
      <ApplyDiscount
        suggestion={applying.row}
        scope={{ branchId: applying.branchId, account: applying.account }}
        token={token}
        onClose={() => setApplying(null)}
        onApplied={(scope, decision) => {
          setApplying(null);
          keep(scope, decision);
          setListVersion(n => n + 1);
          const count = decision.appliedServices?.length;
          const percent = decision.appliedServices?.[0]?.discountPercent;
          setNotice(count && percent ? 'Discount of ' + percent + '% on ' + count + (count === 1 ? ' service' : ' services') +
            ' for ' + dayLabel(decision.date) + '.' : 'Discount set for ' + dayLabel(decision.date) + '.');
        }}
        onFailed={error => { setApplying(null); afterFailure(error); }}
      />
    )}
  </Page>;
}

export function SuggestionCard({ row, threshold, busy, applyEnabled, onApply, onIgnore }) {
  const { s, c } = useOwnerStyle();
  const pending = row.status === 'PENDING';
  const applied = row.status === 'ACCEPTED' && row.appliedServices?.length > 0;
  return <View style={[s.paper, { padding: 16, gap: 11 }]}>
    <View style={[s.row, { flexWrap: 'wrap', justifyContent: 'space-between' }]}>
      <Text style={s.heading}>{dayLabel(row.date)}</Text>
      {!pending && <Text style={[s.text, { backgroundColor: applied ? c.approvedFill : c.soft,
        color: applied ? c.approved : c.text, borderRadius: 10, padding: 6 }]}>{STATUS_TEXT[row.status]}</Text>}
    </View>
    {pending && <Text style={s.sub}>{STATUS_TEXT[row.status]}</Text>}
    <View style={{ marginTop: 6, height: 16, borderRadius: 8, backgroundColor: c.soft }}>
      <View style={{ height: 16, borderTopLeftRadius: 8, borderBottomLeftRadius: 8,
        backgroundColor: c.text, width: barPercent(row.occupancyPercent) + '%' }} />
      <View style={{ position: 'absolute', top: -4, height: 24, width: 4, marginLeft: -2,
        borderRadius: 2, backgroundColor: c.bronze, left: barPercent(threshold) + '%' }} />
    </View>
    <View style={[s.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
      <Text style={s.sub}>{row.occupancyPercent}% booked</Text>
      <Text style={s.sub}>{threshold}% threshold</Text>
    </View>
    {!!row.capacityMinutes && <Text style={s.sub}>{hours(row.bookedMinutes)} of {hours(row.capacityMinutes)}</Text>}
    <View style={[s.line, s.row]}>
      {applied ? <Text style={s.text}>{row.appliedServices[0].discountPercent}% set on {row.appliedServices.length} service{row.appliedServices.length === 1 ? '' : 's'}.</Text>
        : <><Text style={[s.sub, s.flex]}>Suggested discount</Text>
          <Text style={[s.text, { fontSize: 20 }]}>{row.suggestedDiscountPercent}%</Text></>}
    </View>
    {!!row.reason && <Text style={s.sub}>{row.reason}</Text>}
    {pending && <View style={s.row}>
      <View style={s.flex}><Button title="Apply" onPress={onApply} disabled={busy || !applyEnabled} /></View>
      <View style={s.flex}><Button title="Ignore" onPress={onIgnore} disabled={busy} outline /></View>
    </View>}
  </View>;
}

// Dated discounts of this salon, newest first, with Cancel on the ones that have not ended.
export function DiscountList({ token, branchId, account, version, onNew, onNotice }) {
  const { s, c } = useOwnerStyle();
  const [prompt, setPrompt] = useState(null);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState('');
  const load = useCallback(
    () => ownerService.listDiscounts(token, branchId, { status: filter || undefined, page }),
    [token, branchId, account, filter, page, version],
  );
  const result = useResource(load);
  const cancel = useAction();
  useSalonForm({ open: false, busy: cancel.busy });
  const data = result.data?.branchId === branchId ? result.data : null;

  const confirmCancel = row => setPrompt({
    title: 'Cancel this discount?', message: 'Stop this discount for new bookings on ' + dayLabel(row.date) + '? Existing bookings keep their prices.',
    art: tag, back: 'Keep it', action: 'Cancel discount', danger: true,
    confirm: () => cancel.run(async () => {
      const scope = scopeNow();
      if (!sameScope(scope, { branchId, account })) { onNotice('The salon changed. Please check the list again.'); return; }
      try {
        await ownerService.cancelDiscount(token, scope.branchId, row.discountId);
        if (sameScope(scope, scopeNow())) onNotice(`${dayLabel(row.date)} discount cancelled.`);
      } catch (error) {
        if (sameScope(scope, scopeNow())) onNotice(decisionFailure(error).text);
      }
      if (sameScope(scope, scopeNow())) {
        if (filter && page > 1 && data?.discounts.length === 1) setPage(page - 1);
        else result.reload();
      }
    }),
  });

  const featured = data?.discounts?.find(row => row.status === 'ACTIVE') ||
    data?.discounts?.find(row => row.status === 'UPCOMING');
  return <View style={{ gap: 14 }}>
    <Confirmation prompt={prompt} close={() => setPrompt(null)} />
    <View style={[s.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
      <Text style={[s.heading, { fontSize: 21 }]}>Dated discounts</Text>
      <Button compact title="+ New discount" onPress={onNew} />
    </View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7, paddingVertical: 5 }}>
      {['', 'UPCOMING', 'ACTIVE', 'EXPIRED', 'CANCELLED'].map(value => (
        <Pressable key={value || 'all'} accessibilityRole="button" accessibilityState={{ selected: filter === value }}
          onPress={() => { setFilter(value); setPage(1); }} style={[s.center, filter === value ? s.selectedSalon : s.paper,
            { minHeight: 44, paddingHorizontal: 13, borderRadius: 22 }]}>
          <Text style={[s.text, { fontSize: 14 }, filter === value && s.light]}>{value ? DISCOUNT_STATUS_TEXT[value] : 'All'}</Text>
        </Pressable>
      ))}
    </ScrollView>
    {!!cancel.error && <Text style={{ color: c.danger }}>{cancel.error}</Text>}
    <State result={result}>
      {!data?.discounts?.length ? <Text style={s.sub}>No dated discounts.</Text> : data.discounts.map(row => {
        const dark = row === featured;
        const label = [s.text, dark && s.light];
        return <View key={row.discountId} style={[dark ? s.dark : s.paper, { padding: 16, gap: 9 }]}>
          <View style={s.row}>
            <Text style={[s.heading, s.flex, dark && s.light]}>{dayLabel(row.date)}</Text>
            <Text style={[s.text, { fontSize: 14, padding: 7, borderRadius: 10, backgroundColor: c.soft }]}>{DISCOUNT_STATUS_TEXT[row.status]}</Text>
          </View>
          <View style={s.row}>
            <View style={[s.flex, { gap: 5 }]}>
              <Text style={label}>{row.discountPercentage}% off · {row.startTime && !(row.startTime === '00:00' && row.endTime === '24:00') ? clock12(row.startTime) + ' – ' + clock12(row.endTime) : 'Whole day'}</Text>
              <Text style={[s.sub, dark && s.light]}>{row.appliesToAllServices ? 'All services' :
                row.services.map(service => service.name).filter(Boolean).join(', ') || row.services.length + ' services'}</Text>
              {row.source === 'SUGGESTION' && <Text style={[s.sub, dark && s.light]}>From a quiet-day suggestion</Text>}
            </View>
            {dark && <Art source={tag} size={75} />}
          </View>
          {['UPCOMING', 'ACTIVE'].includes(row.status) && <View style={s.line}>
            <Button outline title="Cancel discount" onPress={() => confirmCancel(row)} disabled={cancel.busy} />
          </View>}
        </View>;
      })}
    </State>
    {data?.totalPages > 1 && <Pager page={page} pages={data.totalPages} change={setPage} />}
  </View>;
}

export function ApplyDiscount({ suggestion, scope, token, onClose, onApplied, onFailed, create = false }) {
  const { s, c } = useOwnerStyle();
  const load = useCallback(() => allServices(token, scope.branchId), [token, scope.branchId]);
  const services = useResource(load);
  const [chosen, setChosen] = useState(null);
  const [percent, setPercent] = useState(String(suggestion.suggestedDiscountPercent));
  const [day, setDay] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const save = useAction();
  // A new discount starts with no service chosen: the owner picks some, or picks all on purpose.
  const [everything, setEverything] = useState(false);
  const all = (services.data || []).map(row => row._id);
  const ids = create ? (everything ? all : chosen ?? []) : chosen ?? all;
  useSalonForm({
    dirty: !!(chosen || everything || day || from || to) || percent !== String(suggestion.suggestedDiscountPercent),
    busy: save.busy, close: onClose,
  });
  const discount = readDiscount(percent);
  const window = readWindow(from, to);
  const dayRead = create ? readDay(day, karachiDate()) : { value: suggestion.date };

  const toggle = id => setChosen(ids.includes(id) ? ids.filter(value => value !== id) : [...ids, id]);

  const confirm = () => save.run(async () => {
    if (!canApply()) throw new Error(PAUSED);
    if (!sameScope(scope, scopeNow())) { onFailed({ response: { status: 409, data: { error: { message: 'The salon changed. Nothing was applied.' } } } }); return; }
    if (discount.error || window.error || dayRead.error || !ids.length) {
      throw new Error(discount.error || dayRead.error || window.error || 'Choose at least one service.');
    }
    try {
      if (create) {
        const saved = await ownerService.createDiscount(token, scope.branchId, {
          ...(everything ? { allServices: true } : { serviceIds: ids }),
          date: dayRead.value, discountPercentage: discount.value, ...window.value,
        });
        if (sameScope(scope, scopeNow())) onApplied(scope, saved);
        return;
      }
      const decision = await ownerService.acceptDiscountSuggestion(token, scope.branchId, suggestion.suggestionId,
        { serviceIds: ids, discountPercentage: discount.value, ...window.value });
      if (sameScope(scope, scopeNow())) onApplied(scope, decision);
    } catch (error) {
      if (!sameScope(scope, scopeNow())) return;
      // Validation problems stay in the panel; anything uncertain closes it and reloads.
      if (error?.response?.status === 400) throw error;
      onFailed(error);
    }
  });

  return (
    <Panel title={create ? 'New dated discount' : `Discount for ${dayLabel(suggestion.date)}`} onClose={onClose} busy={save.busy}>
      <Text style={s.sub}>{canApply() ? 'Applies on this day only, in Karachi time. Customers see the lower price when they book.' : PAUSED}</Text>
      {!!suggestion.reason && <Text style={s.sub}>{suggestion.reason}</Text>}
      <Text style={s.text}>Discount (1–70%)</Text>
      <View style={[s.field, s.row, { paddingVertical: 0 }]}>
        <TextInput accessibilityLabel="Discount percentage" style={[s.text, s.flex, { minHeight: 48 }]} value={percent}
          onChangeText={setPercent} keyboardType="number-pad" maxLength={2} editable={!save.busy} />
        <Text style={s.sub}>%</Text>
      </View>
      {!!discount.error && <Text style={{ color: c.danger }}>{discount.error}</Text>}
      {create && <>
        <Text style={s.text}>Day (Karachi time)</Text>
        <TextInput style={s.field} accessibilityLabel="Day in Karachi" value={day} onChangeText={setDay} maxLength={10}
          placeholder="YYYY-MM-DD" placeholderTextColor={c.muted} editable={!save.busy} />
        {!!day && !!dayRead.error && <Text style={{ color: c.danger }}>{dayRead.error}</Text>}
      </>}
      <Text style={s.text}>Times (optional)</Text>
      <View style={s.row}>
        <TextInput style={[s.field, s.flex]} value={from} onChangeText={setFrom} maxLength={5} placeholder="From 14:00"
          accessibilityLabel="From, 24 hour time" placeholderTextColor={c.muted} editable={!save.busy} />
        <TextInput style={[s.field, s.flex]} value={to} onChangeText={setTo} maxLength={5} placeholder="Until 18:00"
          accessibilityLabel="Until, 24 hour time" placeholderTextColor={c.muted} editable={!save.busy} />
      </View>
      <Text style={s.sub}>Leave both blank for the whole day. The discount ends at the time entered.</Text>
      {!!window.error && <Text style={{ color: c.danger }}>{window.error}</Text>}
      <Text style={s.text}>Services</Text>
      <View style={[s.paper, { paddingHorizontal: 14 }]}>
        {create && <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: everything, disabled: save.busy }}
          disabled={save.busy} onPress={() => setEverything(!everything)} style={[s.row, { minHeight: 50 }]}>
          <Ionicons name={everything ? 'checkbox' : 'square-outline'} size={24} color={c.text} />
          <Text style={[s.text, s.flex]}>All services of this salon</Text>
        </Pressable>}
        <State result={services}>
          {!services.data?.length ? <Text style={s.sub}>This salon has no active services.</Text> : services.data.map((row, index) => {
            const on = ids.includes(row._id);
            const disabled = save.busy || (create && everything);
            return <Pressable key={row._id} accessibilityRole="checkbox" accessibilityState={{ checked: on, disabled }}
              disabled={disabled} onPress={() => toggle(row._id)}
              style={[s.row, (create || index > 0) && s.line, { minHeight: 50, paddingVertical: 10 }]}>
              <Ionicons name={on ? 'checkbox' : 'square-outline'} size={24} color={c.text} />
              <Text style={[s.text, s.flex]}>{row.name}</Text>
              <Text style={s.sub}>Rs. {row.price}{row.discountPercentage ? ' · now ' + row.discountPercentage + '% off' : ''}</Text>
            </Pressable>;
          })}
        </State>
      </View>
      {!!save.error && <Text style={{ color: c.danger }}>{save.error}</Text>}
      <Button
        title={save.busy ? 'Applying…' : `Apply ${discount.value ?? '–'}% to ${ids.length} service${ids.length === 1 ? '' : 's'}`}
        onPress={confirm}
        disabled={!canApply() || save.busy || !!discount.error || !!window.error || !!dayRead.error || !ids.length || !services.data}
      />
    </Panel>
  );
}
