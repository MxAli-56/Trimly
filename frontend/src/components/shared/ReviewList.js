import React, { useCallback, useState } from 'react';
import { View, Text } from 'react-native';
import { Panel, Pager, State, ui, useResource } from './Panel';
import { request } from '../../services/apiRequest';
import { rowsOf } from '../../utils/responseUtils';

const summaryOf = stats => {
  if (stats?.totalRatings === 0) return '0 ratings';
  if (!Number.isFinite(stats?.averageRating) || !Number.isFinite(stats?.totalRatings)) {
    return 'Rating unavailable';
  }
  return Number(stats.averageRating.toFixed(1)) + '/5 · ' + stats.totalRatings + ' ratings';
};
const dateOf = value => {
  const date = new Date(value || NaN);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString();
};

export default function ReviewList({ token, path, close }) {
  const [page, change] = useState(1);
  const result = useResource(useCallback(async () => {
    const data = await request(token, 'GET', path, {page,limit:10});
    const stats = data.stats ?? (data.ratingCount != null
      ? { averageRating: data.avgRating, totalRatings: data.ratingCount } : null);
    return { items: rowsOf(data, 'reviews'), pages: data.pagination?.totalPages ?? data.totalPages, stats };
  }, [path, token, page]));
  const stats = result.data?.stats;
  const pages = result.data?.pages;
  if (pages >= 1 && page > pages) change(pages);
  // Salon results can include soft-deleted rows. Totals stay as the server reports them.
  const seen = new Set();
  const items = result.data?.items.filter(row => {
    if (!row || row.deletedAt || seen.has(row._id)) return false;
    if (row._id) seen.add(row._id);
    return true;
  });
  return <Panel title="Reviews" onClose={close}>
    <State result={result}>
      <Text style={ui.gold}>{summaryOf(stats)}</Text>
      {items?.length === 0 && <Text style={ui.muted}>
        {pages > 1 || result.data.items.length ? 'No visible reviews on this page.' : 'No reviews yet.'}
      </Text>}
      {items?.map((row, index) => <View style={ui.card} key={row._id || index}>
        {Number.isFinite(row.rating) && <Text style={ui.label}>{row.rating}/5</Text>}
        {typeof row.comment === 'string' && !!row.comment.trim() && <Text style={ui.text}>{row.comment}</Text>}
        {!!dateOf(row.createdAt) && <Text style={ui.muted}>{dateOf(row.createdAt)}</Text>}
      </View>)}
      <Pager page={page} pages={pages} change={change} />
    </State>
  </Panel>;
}
