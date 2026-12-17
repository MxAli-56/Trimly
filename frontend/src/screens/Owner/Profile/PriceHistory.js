import React, { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { Panel, State, Pager, ui, useResource } from '../../../components/shared/Panel';
import { request } from '../../../services/apiRequest';
import { rowsOf } from '../../../utils/responseUtils';

export const validAmount = (value, min, max) =>
  /^\d+$/.test(value.trim()) && Number(value) >= min && Number(value) <= max;

export default function PriceHistory({ token, service, close }) {
  const [page, change] = useState(1);
  const id = service._id || service.id;
  const result = useResource(useCallback(async () => {
    const data = await request(token, 'GET', 'owner/services/' + id + '/history', {page, limit: 10});
    return { rows: rowsOf(data, 'history'), pages: data.totalPages };
  }, [id, token, page]));
  return <Panel title="Price history" onClose={close}>
    <Text style={ui.label}>{service.name}</Text>
    <State result={result}>
      {result.data?.rows.length === 0 && <Text style={ui.muted}>No changes recorded yet.</Text>}
      {result.data?.rows.map(row => <View style={ui.card} key={row._id}>
        <Text style={ui.gold}>{(row.oldPrice == null || row.oldPrice === 0) ? 'Initial price' : 'Rs ' + row.oldPrice} → Rs {row.newPrice}</Text>
        <Text style={ui.muted}>{row.changedBy?.name || 'System'} · {row.changedAt
          ? new Date(row.changedAt).toLocaleString('en-GB', {timeZone:'Asia/Karachi'}) : 'Time unavailable'}</Text>
      </View>)}
      <Pager page={page} pages={result.data?.pages} change={change} />
    </State>
  </Panel>;
}
