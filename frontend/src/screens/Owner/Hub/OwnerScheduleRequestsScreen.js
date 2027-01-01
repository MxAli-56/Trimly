import React, { useCallback, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { State, useResource } from '../../../components/shared/Panel';
import { useOwnerStyle } from '../Profile/profileStyles';
import { Page, Button, Art, Banner, Confirmation } from './HubUI';
import useSalonForm from '../../../hooks/useSalonForm';
import SalonPicker from '../SalonPicker';
import ownerService from '../../../services/ownerService';
import { staffDate } from '../../../services/ownerStaffService';
import { scopeNow, sameScope } from '../../../store/ownerScope';
import useAuthStore from '../../../store/useAuthStore';
import useOwnerSalonStore, { activeSalonId } from '../../../store/useOwnerSalonStore';
import { accountOf, clock12 } from '../../../utils/bookingUtils';

const calendar = require('../../../assets/owner/calendar.png');
const DAY = {
  MONDAY: 'Monday', TUESDAY: 'Tuesday', WEDNESDAY: 'Wednesday', THURSDAY: 'Thursday',
  FRIDAY: 'Friday', SATURDAY: 'Saturday', SUNDAY: 'Sunday',
};

// What a requested day says: hours and break, or a day off.
const dayText = (day) => (day.isWorkingDay
  ? `${clock12(day.startTime)} – ${clock12(day.endTime)}${day.breakStart && day.breakEnd ? `\nBreak ${clock12(day.breakStart)} – ${clock12(day.breakEnd)}` : ''}`
  : 'Day off');

export default function OwnerScheduleRequestsScreen({ navigation }) {
  const { s, c } = useOwnerStyle();
  const token = useAuthStore(state => state.token);
  const account = useAuthStore(state => accountOf(state));
  const { salons, selectedId } = useOwnerSalonStore();
  const branchId = activeSalonId({ salons, selectedId });

  const load = useCallback(
    () => (branchId && token ? ownerService.getScheduleRequests(token, branchId) : Promise.resolve(null)),
    [branchId, token, account],
  );
  const result = useResource(load);
  const data = result.data?.branchId === branchId ? result.data : null;

  // Choices per request and day: 'APPROVE' or 'REJECT'. Nothing is chosen for the owner.
  const [choices, setChoices] = useState({});
  const [sending, setSending] = useState('');
  const [notice, setNotice] = useState('');
  const [prompt, setPrompt] = useState(null);
  const lock = useRef(false);
  useSalonForm({ open: Object.keys(choices).length > 0, dirty: true, busy: !!sending, close: () => { setPrompt(null); setChoices({}); } });

  const choose = (requestId, dayOfWeek, value) =>
    setChoices(prev => ({ ...prev, [requestId]: { ...prev[requestId], [dayOfWeek]: value } }));
  const chooseAll = (request, value) =>
    setChoices(prev => ({ ...prev, [request.requestId]: Object.fromEntries(request.days.map(day => [day.dayOfWeek, value])) }));

  const submit = (request) => {
    const picked = choices[request.requestId] || {};
    if (lock.current || request.days.some(day => !picked[day.dayOfWeek])) return;
    const approvedDays = request.days.filter(day => picked[day.dayOfWeek] === 'APPROVE').map(day => day.dayOfWeek);
    const rejectedDays = request.days.filter(day => picked[day.dayOfWeek] === 'REJECT').map(day => day.dayOfWeek);
    setPrompt({
      title: 'Save your decision?', art: calendar, back: 'Back', action: 'Save',
      summary: request.barberName + '\n' + approvedDays.length + ' approved · ' + rejectedDays.length + ' rejected',
      message: (approvedDays.length ? 'Approved changes start on ' + staffDate(request.effectiveDate) + '. ' : '') + 'This cannot be undone.',
      confirm: async () => {
        if (lock.current) return;
        const scope = scopeNow();
        if (!sameScope(scope, { branchId, account })) { setNotice('The salon changed. Please check the list again.'); return; }
        lock.current = true;
        setSending(request.requestId);
        setNotice('');
        try {
          await ownerService.reviewScheduleRequest(token, scope.branchId, request.requestId, { approvedDays, rejectedDays });
          if (sameScope(scope, scopeNow())) setNotice(`${request.barberName}'s request is saved.`);
        } catch (error) {
          if (!sameScope(scope, scopeNow())) return;
          const status = error?.response?.status;
          const server = error?.response?.data?.error?.message || error?.response?.data?.message;
          setNotice(!error?.response || status >= 500
            ? 'We could not confirm the decision. The list has been refreshed; check it before trying again.'
            : server || error.message || 'Could not save the decision.');
        } finally {
          lock.current = false;
          setSending('');
          setChoices(prev => { const { [request.requestId]: _gone, ...rest } = prev; return rest; });
          if (sameScope(scope, scopeNow())) result.reload();
        }
      },
    });
  };

  return <Page title="Schedule requests" navigation={navigation}>
    <SalonPicker disabled={!!sending} />
    <Banner message={notice} success={notice.endsWith('request is saved.')} close={() => setNotice('')} />
    {!!branchId && <State result={result}>
      {!data?.requests?.length ? <View style={[s.paper, { padding: 18, gap: 14 }]}>
        <View style={s.center}><Art source={calendar} size={158} /></View>
        <Text style={[s.heading, { textAlign: 'center' }]}>No requests waiting</Text>
        <Text style={[s.sub, { textAlign: 'center' }]}>New requests to change working hours will appear here.</Text>
        <View style={s.rule} />
        <Button title="Refresh" onPress={result.reload} />
      </View> : data.requests.map(request => {
        const picked = choices[request.requestId] || {};
        const done = request.days.length > 0 && request.days.every(day => picked[day.dayOfWeek]);
        const busy = !!sending;
        return <View key={request.requestId} style={{ gap: 16, marginBottom: 12 }}>
          <View style={[s.dark, s.row, { paddingHorizontal: 16, paddingVertical: 6 }]}>
            <View style={[s.flex, { gap: 6 }]}>
              <Text style={[s.heading, s.light]}>{request.barberName}</Text>
              <Text style={[s.sub, { color: c.glassMuted }]}>Starts {staffDate(request.effectiveDate)} if approved</Text>
            </View>
            <Art source={calendar} />
          </View>
          <Text style={s.heading}>Requested changes</Text>
          <View style={[s.paper, { padding: 16, gap: 16 }]}>
            {request.days.map((day, index) => <View key={day.dayOfWeek} style={[{ gap: 12 }, index > 0 && s.line]}>
              <View style={[s.row, { alignItems: 'flex-start' }]}>
                <Ionicons name={day.isWorkingDay ? 'time-outline' : 'calendar-outline'} color={c.bronze} size={25} />
                <View style={s.flex}>
                  <Text style={[s.text, { fontSize: 20 }]}>{DAY[day.dayOfWeek]}</Text>
                  <Text style={[s.sub, { lineHeight: 23 }]}>{dayText(day)}</Text>
                </View>
              </View>
              <View style={s.row}>
                {['Approve', 'Reject'].map(label => {
                  const value = label.toUpperCase();
                  const on = picked[day.dayOfWeek] === value;
                  return <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: on, disabled: busy }}
                    accessibilityLabel={label + ' ' + DAY[day.dayOfWeek]} disabled={busy}
                    onPress={() => choose(request.requestId, day.dayOfWeek, value)}
                    style={[s.row, s.flex, s.center, { minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: c.line },
                      on && { backgroundColor: c.approved, backgroundImage: label === 'Reject' ? c.destructiveFill : undefined }]}>
                    {on && <Ionicons name={label === 'Approve' ? 'checkmark' : 'close'} color={c.onGlass} size={18} />}
                    <Text style={[s.text, on && s.light]}>{label}</Text>
                  </Pressable>;
                })}
              </View>
            </View>)}
          </View>
          <View style={[s.row, s.paper, { padding: 5 }]}>
            <Pressable accessibilityRole="button" disabled={busy} style={[s.flex, s.center, { minHeight: 44 }]} onPress={() => chooseAll(request, 'APPROVE')}>
              <Text style={s.text}>Approve all</Text>
            </Pressable>
            <View style={s.split} />
            <Pressable accessibilityRole="button" disabled={busy} style={[s.flex, s.center, { minHeight: 44 }]} onPress={() => chooseAll(request, 'REJECT')}>
              <Text style={s.text}>Reject all</Text>
            </Pressable>
          </View>
          <Button title={sending === request.requestId ? 'Saving…' : 'Save decision'} onPress={() => submit(request)} disabled={busy || !done} />
          {!done && <Text style={[s.sub, { textAlign: 'center' }]}>Choose an option for each day.</Text>}
        </View>;
      })}
    </State>}
    <Confirmation prompt={prompt} close={() => setPrompt(null)} />
  </Page>;
}
