import React, { useState } from 'react';
import { View, Text } from 'react-native';
import { request } from '../../../services/apiRequest';
import { Field, Button, ui, useAction } from '../../../components/shared/Panel';

export default function PointsQuote({ token, selection, quote, onQuote, pending, disabled }) {
  const [points, setPoints] = useState('');
  const action = useAction();
  const active = React.useRef(true);
  React.useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const preview = () => action.run(async () => {
    if (!/^\d+$/.test(points) || !Number.isSafeInteger(Number(points)) || Number(points) <= 0) {
      throw new Error('Enter a positive whole number of points.');
    }
    const result = await request(token, 'POST', 'bookings/quote', {
      ...selection, redeemPoints: Number(points),
    });
    if (!result.quoteId || result.currency !== 'PKR' || result.pointsToRedeem !== Number(points) || !(Date.parse(result.expiresAt) > Date.now()) ||
        ![result.subtotal, result.discountAmount, result.totalAmount, result.depositAmount, result.pointsToRedeem]
          .every(x => Number.isFinite(x) && x >= 0)) {
      throw new Error('A verified price is unavailable. Try again.');
    }
    if (active.current) { onQuote(result); pending(false); }
  });
  return <View style={ui.card}>
    <Text style={ui.label}>Use reward points</Text>
    <Field editable={!disabled && !action.busy} placeholder="Points to redeem" value={points}
      keyboardType="number-pad" onChangeText={v => { setPoints(v); onQuote(null); pending(!!v); action.setError(''); }} />
    <Button title="Check discount" disabled={disabled || action.busy} onPress={preview} />
    {!!action.error && <Text style={ui.error}>{action.error}</Text>}
    {quote && <Text style={ui.text}>{quote.pointsToRedeem} points · Rs {quote.subtotal} less Rs {quote.discountAmount}
      {'\n'}Total Rs {quote.totalAmount} · Deposit Rs {quote.depositAmount}</Text>}
  </View>;
}
