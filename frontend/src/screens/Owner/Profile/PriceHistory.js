import { ui } from '../../../theme/luxury';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator, Text, TouchableOpacity, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useOwnerStyle } from './profileStyles';
import { Panel } from '../../../components/Owner/OwnerSheet';
import ownerService from '../../../services/ownerService';
import useAuthStore from '../../../store/useAuthStore';
import { messageOf } from '../../../utils/responseUtils';

const amount = value => 'Rs ' + value.toLocaleString('en-US');
const timestamp = value => {
  const date = value && new Date(value);
  if (!date || !Number.isFinite(date.getTime())) return 'Time unavailable';
  return date.toLocaleString('en-GB', {
    timeZone: 'Asia/Karachi', day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: true,
  }) + ' PKT';
};

export default function PriceHistory({ branchId, service, close, current }) {
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const id = service._id;

  useEffect(() => {
    let active = true;
    if (!current()) return;
    setResult(null);
    setError('');
    ownerService.getPriceHistory(useAuthStore.getState().token, branchId, id, page)
      .then(data => {
        if (!active || !current()) return;
        if (page > Math.max(1, data.totalPages)) setPage(Math.max(1, data.totalPages));
        else setResult(data);
      })
      .catch(err => {
        if (active && current()) setError(messageOf(err, 'Could not load price history.'));
      });
    return () => { active = false; };
  }, [branchId, current, id, page, retry]);

  const pages = result?.totalPages;
  const { s, c, bronze } = useOwnerStyle();
  const price = service.price ?? service.basePrice;
  return <Panel title="Price history" onClose={close}>
    <View style={s.row}><Ionicons name="cut-outline" color={bronze} size={25} /><Text style={s.heading}>{service.name}</Text></View>
    <View style={s.banner}>
      <Ionicons name="time-outline" color={c.gold} size={42} /><View style={s.split} />
      <View style={s.flex}><Text style={s.caption}>Current price</Text>
        <Text style={s.title}>{Number.isFinite(price) ? amount(price) : '—'}</Text></View>
    </View>
    <Text style={s.text}>Previous changes</Text>
    {error ? <>
      <Text style={s.error}>{error}</Text>
      <TouchableOpacity style={s.button} onPress={() => setRetry(n => n + 1)}><Text style={s.buttonText}>Try again</Text></TouchableOpacity>
    </> : !result || Number(result.page) !== page ? <ActivityIndicator color={bronze} /> :
      <View style={s.details}>
        {!result.history.length && <Text style={s.sub}>No price changes recorded yet.</Text>}
        {result.history.map((row, i) => <View key={row._id} style={[s.row, i > 0 && s.line]}>
          <Ionicons name="time-outline" color={bronze} size={23} />
          <View style={s.flex}>
            <Text style={s.text}>{row.oldPrice === 0 || row.oldPrice === null ? 'Initial price' : amount(row.oldPrice)} → {amount(row.newPrice)}</Text>
            <Text style={s.sub}>{timestamp(row.changedAt)} · {row.changedBy?.name || 'System'}</Text>
          </View>
        </View>)}
      </View>}
    {pages > 1 && Number(result.page) === page && <View style={s.sectionTitle}>
      <TouchableOpacity disabled={page === 1} style={ui.iconButton} onPress={() => setPage(page - 1)}>
        <Text style={[s.text, page === 1 && { opacity: 0.5 }]}>Previous</Text></TouchableOpacity>
      <Text style={s.sub}>{page} of {pages}</Text>
      <TouchableOpacity disabled={page === pages} style={ui.iconButton} onPress={() => setPage(page + 1)}>
        <Text style={[s.text, page === pages && { opacity: 0.5 }]}>Next</Text></TouchableOpacity>
    </View>}
  </Panel>;
}
