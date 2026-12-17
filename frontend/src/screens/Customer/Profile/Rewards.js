import React, { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { request } from '../../../services/apiRequest';
import { rowsOf } from '../../../utils/responseUtils';
import { Panel, State, Pager, ui, useResource } from '../../../components/shared/Panel';

export default function Rewards({ token, close }) {
  const [page, change] = useState(1);
  const summary = useResource(useCallback(async () => {
    const data = await request(token, 'GET', 'customer/me/loyalty');
    if (!Number.isFinite(data.balance)) throw new Error('Your balance is currently unavailable.');
    return data;
  }, [token]));
  const history = useResource(useCallback(async () => {
    const data = await request(token, 'GET', 'customer/me/loyalty/history', {page, limit: 10});
    return { items: rowsOf(data, 'items'), pages: data.totalPages };
  }, [token, page]));
  const rewards = summary.data;
  return <Panel title="Trimly Rewards" onClose={close}>
    <State result={summary}>
      {rewards && <View style={ui.card}>
        <Text style={ui.heading}>{rewards.balance} points</Text>
        {rewards.completedCount != null && <Text style={ui.text}>Completed visits · {rewards.completedCount}</Text>}
        {rewards.visitsUntilBonus != null && <Text style={ui.gold}>Visits to next bonus · {rewards.visitsUntilBonus}</Text>}
        {!!rewards.nextExpiryAt && <Text style={ui.muted}>Next expiry · {new Date(rewards.nextExpiryAt).toLocaleDateString()}</Text>}
      </View>}
    </State>
    <Text style={ui.label}>Points history</Text>
    <State result={history}>
      {history.data?.items.length === 0 && <Text style={ui.muted}>No points activity yet.</Text>}
      {history.data?.items.map(row => <View key={row._id} style={ui.card}>
        <Text style={ui.gold}>{row.points > 0 ? '+' : ''}{row.points} · {row.reason || row.type}</Text>
        <Text style={ui.muted}>{new Date(row.createdAt).toLocaleDateString()} · Balance {row.balanceAfter}</Text>
      </View>)}
      <Pager page={page} change={change} pages={history.data?.pages} />
    </State>
  </Panel>;
}
