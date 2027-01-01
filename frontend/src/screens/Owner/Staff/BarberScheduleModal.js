import { Sheet, useStaffStyle } from './StaffUI';
import { clock12 } from '../../../utils/bookingUtils';
import { ui, touch } from '../../../theme/luxury';

import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRoute } from '@react-navigation/native';

import useSalonForm from '../../../hooks/useSalonForm';
import { useStaffScope, useStaffRead, useStaffWrite } from './useOwnerStaff';
import staff, { scheduleEditing, staffDate } from '../../../services/ownerStaffService';
import { toast } from '../../../utils/toast';

const DAYS = [
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
  'SUNDAY',
];

const createEmptySchedule = () =>
  DAYS.map((dayOfWeek) => ({
    dayOfWeek,
    startTime: '09:00',
    endTime: '18:00',
    breakStart: '',
    breakEnd: '',
    isWorkingDay: false,
  }));

const BarberScheduleModal = ({ navigation }) => {
  const { p, s, c, bronze } = useStaffStyle();
  const route = useRoute();
  const { barberProfileId, barberName } = route.params || {};

  const scope = useStaffScope(route.params?.scope || {});
  const load = useCallback(() => staff.getBarberSchedule(scope, barberProfileId), [scope, barberProfileId]);
  const { data, loading, error: loadError, reload: loadSchedule } = useStaffRead(scope, load);
  const [draft, setSchedule] = useState(null);
  const action = useStaffWrite(scope);
  const [selected, select] = useState(null);
  const [field, edit] = useState(null);
  useSalonForm({ open: !!draft, dirty: true, busy: action.busy, close: () => navigation.goBack() });
  const schedule = draft || (scheduleEditing ? createEmptySchedule().map(day => ({
    ...day, ...data?.find(row => row.dayOfWeek === day.dayOfWeek),
  })) : (data || []));

  const updateDay = (dayOfWeek, field, value) => {
    setSchedule(
      schedule.map((day) =>
        day.dayOfWeek === dayOfWeek
          ? { ...day, [field]: value }
          : day
      )
    );
  };

  const validateSchedule = () => {
    for (const day of schedule) {
      if (!day.isWorkingDay) continue;

      const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;

      if (
        !timePattern.test(day.startTime) ||
        !timePattern.test(day.endTime)
      ) {
        return `${day.dayOfWeek}: Enter valid start and end times (HH:mm).`;
      }

      if (day.startTime >= day.endTime) {
        return `${day.dayOfWeek}: End time must be after start time.`;
      }

      if (day.breakStart || day.breakEnd) {
        if (!day.breakStart || !day.breakEnd) {
          return `${day.dayOfWeek}: Enter both break times or leave both empty.`;
        }

        if (
          !timePattern.test(day.breakStart) ||
          !timePattern.test(day.breakEnd)
        ) {
          return `${day.dayOfWeek}: Enter valid break times (HH:mm).`;
        }

        if (
          day.breakStart >= day.breakEnd ||
          day.breakStart < day.startTime ||
          day.breakEnd > day.endTime
        ) {
          return `${day.dayOfWeek}: Break must fall within working hours.`;
        }
      }
    }

    return null;
  };

  const handleSave = async () => {
    const validationError = validateSchedule();

    if (validationError) {
      select(validationError.split(':')[0]);
      edit(null);
      toast.warning(validationError);
      return;
    }

    if (!scheduleEditing || !data || action.uncertain) return;
    const rows = schedule.map(({ dayOfWeek, startTime, endTime, breakStart, breakEnd, isWorkingDay }) =>
      ({ dayOfWeek, startTime, endTime, breakStart: breakStart || null, breakEnd: breakEnd || null, isWorkingDay }));
    action.prepare(() => staff.saveSchedule(scope, barberProfileId, rows, data.length > 0), result => {
      navigation.goBack();
      // A change to a saved schedule starts later; only a first schedule is in use at once.
      if (Array.isArray(result)) toast.success('Schedule saved.');
      else toast.success('Saved. The new schedule starts on ' + staffDate(result.effectiveDate) +
        '.', 4000);
    })();
  };

  const day = schedule.find(d => d.dayOfWeek === selected) || schedule.find(d => d.isWorkingDay) || schedule[0];
  const locked = action.busy || action.uncertain || !scheduleEditing;
  const time = (key, label) => (
    <View style={[p.flex, { gap: 5 }]}>
      <Text style={s.muted}>{label}</Text>
      <Pressable style={touch([s.input, p.row, { gap: 5 }])} disabled={locked} onPress={() => edit(key)}>
        <Ionicons name="time-outline" size={18} color={bronze} />
        <Text style={[p.text, { flexShrink: 1, fontSize: 15 }]}>{(day[key] && clock12(day[key])) || 'Set time'}</Text>
      </Pressable>
    </View>
  );
  const setPart = (index, delta) => {
    const [hours, minutes] = (day[field] || '13:00').split(':').map(Number);
    const total = (hours * 60 + minutes + (index === 0 ? delta * 60 : delta) + 1440) % 1440;
    const next = [Math.floor(total / 60), total % 60].map(n => String(n).padStart(2, '0')).join(':');
    updateDay(day.dayOfWeek, field, next);
  };
  return <Sheet title="Working hours" close={() => navigation.goBack()} busy={action.busy}>
    <Text style={s.muted}>{scope && barberName || 'Barber'}</Text>
    {loading ? <ActivityIndicator /> : loadError ? <>
      <Text style={s.error}>{loadError}</Text>
      <Pressable style={touch(s.button)} onPress={loadSchedule}><Text style={ui.actionText}>Retry</Text></Pressable>
    </> : day ? <>
      <View style={[p.row, { gap: 4 }]}>
        {schedule.map(d => <Pressable key={d.dayOfWeek} accessibilityRole="tab" accessibilityLabel={d.dayOfWeek}
          accessibilityState={{ selected: day === d }} onPress={() => { select(d.dayOfWeek); edit(null); }}
          style={touch([p.flex, ui.center, { borderRadius: 21, minHeight: 44, backgroundColor: d === day ? c.ink : c.paper }])}>
          <Text style={[p.text, d === day && p.light]}>{d.dayOfWeek[0] + d.dayOfWeek[1].toLowerCase()}</Text>
        </Pressable>)}
      </View>
      <View style={s.card}>
        <View style={p.row}>
          <Text style={[p.text, p.flex, { fontSize: 20 }]}>{day.dayOfWeek[0] + day.dayOfWeek.slice(1).toLowerCase()}</Text>
          <Pressable accessibilityRole="switch" accessibilityLabel={day.dayOfWeek} disabled={locked}
            accessibilityState={{ checked: day.isWorkingDay }} hitSlop={9}
            style={touch({ width: 50, borderRadius: 16, padding: 3, backgroundColor: day.isWorkingDay ? c.approved : c.line,
              alignItems: day.isWorkingDay ? 'flex-end' : 'flex-start' })}
            onPress={() => { select(day.dayOfWeek); edit(null); updateDay(day.dayOfWeek, 'isWorkingDay', !day.isWorkingDay); }}>
            <View style={{ width: 23, height: 23, borderRadius: 12, backgroundColor: c.onGlass }} />
          </Pressable>
        </View>
        {day.isWorkingDay ? <>
          <View style={p.row}>{time('startTime', 'Start')}{time('endTime', 'End')}</View>
          <Text style={p.text}>Break (optional)</Text>
          <View style={p.row}>{time('breakStart', 'Break start')}{time('breakEnd', 'Break end')}</View>
          {field && <View style={{ gap: 6 }}>
            <Text style={p.text}>Set {field.replace(/([A-Z])/g, ' $1').toLowerCase()} · {clock12(day[field] || '13:00')}</Text>
            {['Hour', 'Minute'].map((unit, i) => <View style={p.row} key={unit}>
              <Text style={[p.text, p.flex]}>{unit}</Text>
              {[-1, 1].map(n => <Pressable key={n} accessibilityLabel={(n < 0 ? 'Decrease ' : 'Increase ') + unit}
                style={touch(s.circle)} onPress={() => setPart(i, n)}>
                <Ionicons name={n < 0 ? 'remove' : 'add'} size={22} color={c.text} /></Pressable>)}
              {i === 1 && <Pressable style={touch(s.circle)} onPress={() => setPart(1, 15)}><Text>+15</Text></Pressable>}
            </View>)}
            <Pressable style={touch(s.button)} onPress={() => { if (!day[field]) updateDay(day.dayOfWeek, field, '13:00'); edit(null); }}>
              <Text style={ui.actionText}>Done</Text></Pressable>
          </View>}
          {!!(day.breakStart || day.breakEnd) && !locked && <Pressable style={touch(ui.iconButton)} onPress={() => {
            edit(null);
            setSchedule(schedule.map(d => d === day ? { ...d, breakStart: '', breakEnd: '' } : d));
          }}><Text style={s.error}>Clear break</Text></Pressable>}
        </> : <Text style={s.muted}>Day off</Text>}
      </View>
      <Text style={s.muted}>{data?.length ? 'You’ll see the start date after saving.' : 'Your first schedule starts immediately.'}</Text>
      {!!action.error && <Text style={s.error}>{action.error}</Text>}
      {scheduleEditing && !field && <Pressable disabled={locked} style={touch([s.button, locked && { opacity: 0.5 }])} onPress={handleSave}>
        <Text style={ui.actionText}>{action.busy ? 'Saving…' : 'Save Schedule'}</Text></Pressable>}
    </> : <Text style={s.muted}>No schedule saved.</Text>}
  </Sheet>;
};

export default BarberScheduleModal;
