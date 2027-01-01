import React, { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ui, touch } from '../../../theme/luxury';
import { staffDate } from '../../../services/ownerStaffService';
import { useStaffStyle } from './StaffUI';

export default function LeaveDate({ label, value, min, change, disabled }) {
  const { p, s, c, bronze } = useStaffStyle();
  const [month, open] = useState('');
  const first = new Date((month || min.slice(0, 7)) + '-01T00:00:00Z');
  const shift = delta => new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + delta, 1));
  const days = shift(1).getTime() - first.getTime();
  const offset = (first.getUTCDay() + 6) % 7;
  const cell = { width: '14.28%', minHeight: 42, ...ui.center };
  return <View style={s.card}>
    <Pressable style={touch(p.row)} disabled={disabled} onPress={() => open(month ? '' : (value || min).slice(0, 7))}>
      <Ionicons name="calendar-outline" size={25} color={bronze} />
      <View style={p.flex}><Text style={s.muted}>{label}</Text><Text style={p.text}>{value ? staffDate(value) : 'Choose date'}</Text></View>
      <Ionicons name={month ? 'chevron-up' : 'chevron-forward'} size={20} color={c.text} />
    </Pressable>
    {!!month && !disabled && <>
      <View style={p.row}>
        {[-1, 1].map(n => <Pressable key={n} disabled={n < 0 && month <= min.slice(0, 7)} style={touch(s.circle)}
          accessibilityLabel={n < 0 ? 'Previous month' : 'Next month'} onPress={() => open(shift(n).toISOString().slice(0, 7))}>
          <Ionicons name={n < 0 ? 'chevron-back' : 'chevron-forward'} size={20} color={c.text} /></Pressable>)}
        <Text style={p.text}>{first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</Text>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {['Mo','Tu','We','Th','Fr','Sa','Su'].map(d => <View key={d} style={cell}><Text style={s.muted}>{d}</Text></View>)}
        {Array.from({ length: offset + days / 86400000 }, (_, i) => {
          if (i < offset) return <View key={i} style={cell} />;
          const day = i - offset + 1;
          const date = month + '-' + String(day).padStart(2, '0');
          return <Pressable key={i} disabled={date < min} accessibilityLabel={staffDate(date)} accessibilityState={{ selected: date === value }}
            style={touch([cell, date === value && { backgroundColor: c.ink, borderRadius: 22 }, date < min && { opacity: 0.3 }])}
            onPress={() => { change(date); open(''); }}><Text style={[p.text, date === value && p.light]}>{day}</Text></Pressable>;
        })}
      </View>
    </>}
  </View>;
}
