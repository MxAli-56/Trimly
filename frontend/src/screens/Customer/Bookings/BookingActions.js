import React, { useCallback, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import bookingService from '../../../services/bookingService';
import { request, requestId } from '../../../services/apiRequest';
import { rowsOf, statusOf } from '../../../utils/responseUtils';
import { supports } from '../../../utils/featureFlags';
import { Button, Panel, State, Field, useAction, ui, useResource } from '../../../components/shared/Panel';

const isAmount = value => Number.isFinite(value) && value >= 0;

function validRefund(refund, bookingId, deposit) {
  return refund?.bookingId === bookingId && refund.currency === 'PKR' &&
    isAmount(deposit) && refund.depositAmount === deposit &&
    isAmount(refund.refundAmount) && refund.refundAmount <= deposit &&
    (refund.refundStatus === 'ENTITLED' ||
      (['NONE', 'NOT_ELIGIBLE'].includes(refund.refundStatus) && refund.refundAmount === 0));
}

function verifiedOutcome(verb, body, updated, detail, bookingId) {
  const status = statusOf(updated);
  const deposit = detail.depositAmount;
  if (verb === 'cancel') {
    if (updated.bookingId !== bookingId || status !== 'CANCELLED' ||
        !validRefund(updated.refund, bookingId, deposit)) return null;
    return 'Cancelled. Refund entitlement · Rs ' + updated.refund.refundAmount +
      ' · ' + updated.refund.refundStatus + '. This is not a transfer confirmation.';
  }
  if (verb === 'respond-reschedule' && body.action === 'REJECT') {
    // The server decides what rejection means. Never infer a refund from the action.
    if (updated.bookingId !== bookingId || !['CONFIRMED', 'CANCELLED'].includes(status)) return null;
    return 'Appointment status · ' + status + '. Check My Bookings for details.';
  }
  const isMove = verb === 'reschedule';
  const expectedDate = isMove ? body.date : String(detail.bookingDate || detail.date || '').slice(0, 10);
  const expectedTime = isMove ? body.startTime : detail.proposal.newStartTime;
  const expectedBarber = isMove ? body.barberProfileId : detail.barberProfileId;
  if (!expectedDate || !expectedTime || !expectedBarber ||
      updated.previousBookingId !== bookingId ||
      typeof updated.bookingId !== 'string' || !updated.bookingId.trim() ||
      status !== 'CONFIRMED' || !isAmount(deposit) || updated.depositCarried !== deposit ||
      updated.bookingDate !== expectedDate || updated.startTime !== expectedTime ||
      updated.barberProfileId !== expectedBarber ||
      (!isMove && updated.endTime !== detail.proposal.newEndTime)) return null;
  return 'Appointment updated · CONFIRMED · ' + expectedDate + ' at ' + expectedTime +
    '. Deposit carried · Rs ' + updated.depositCarried;
}

function MovePicker({ token, detail, save, busy }) {
  const branch = detail.branchId?._id || detail.branchId;
  const ids = detail.services?.map(row => row.serviceId?._id || row.serviceId);
  if (!branch || !ids?.length || !ids.every(id => typeof id === 'string')) {
    return <Text style={ui.muted}>Rescheduling needs the original service details. Please contact the salon.</Text>;
  }
  return <Slots {...{token, branch, ids, save, busy}} />;
}

function Slots({ token, branch, ids, save, busy }) {
  const [profile, choose] = useState('');
  const [date, select] = useState('');
  const [slot, pick] = useState(null);
  const key = ids.join(',');
  const barbers = useResource(useCallback(async () =>
    rowsOf(await bookingService.getSalonBarbers(branch, token), 'barbers')
      .filter(row => row.isAvailable !== false), [branch, token]));
  const dates = useResource(useCallback(async () => profile
    ? rowsOf(await bookingService.getAvailableDates(profile, key.split(','), token), 'availableDates')
    : [], [profile, key, token]));
  const times = useResource(useCallback(async () => profile && date
    ? rowsOf(await bookingService.getAvailableSlots(profile, date, key.split(','), token), 'availableSlots')
      .filter(row => row.isAvailable !== false) : [], [profile, date, key, token]));
  return <View style={ui.card}>
    <Text style={ui.label}>Choose a barber at this salon</Text>
    <State result={barbers}>
      {barbers.data?.length === 0 && <Text style={ui.muted}>No barbers available.</Text>}
      {barbers.data?.map(row => {
        const id = row.barberProfileId || row._id;
        return <Button key={id} title={(profile === id ? '✓ ' : '') + (row.name || row.userId?.name || 'Barber')}
          disabled={busy} onPress={() => {choose(id); select(''); pick(null);}} />;
      })}
    </State>
    {!!profile && <State result={dates}>
      {dates.data?.length === 0 && <Text style={ui.muted}>No available dates.</Text>}
      <View style={ui.line}>{dates.data?.map(value => <Button key={value} disabled={busy}
        title={(value === date ? '✓ ' : '') + value} onPress={() => {select(value); pick(null);}} />)}</View>
    </State>}
    {!!date && <State result={times}>
      {times.data?.length === 0 && <Text style={ui.muted}>No free times.</Text>}
      <View style={ui.line}>{times.data?.map(value => <Button key={value.startTime} disabled={busy}
        title={(value.startTime === slot ? '✓ ' : '') + value.startTime}
        onPress={() => pick(value.startTime)} />)}</View>
    </State>}
    {!!slot && <Button title={'Move to ' + date + ' · ' + slot} disabled={busy}
      onPress={() => save('reschedule', {barberProfileId:profile, date, startTime:slot}, 'Move to ' + date + ' at ' + slot + '?')} />}
  </View>;
}

function Manage({ bookingId, token, close, refresh }) {
  const path = 'bookings/' + bookingId;
  const [reason, setReason] = useState('');
  const [editing, setEditing] = useState(false);
  const [outcome, setOutcome] = useState('');
  const action = useAction();
  const result = useResource(useCallback(async () => {
    const detail = await request(token, 'GET', path);
    if ((detail._id || detail.bookingId) !== bookingId) throw new Error('Appointment unavailable.');
    const status = statusOf(detail);
    if (status === 'CANCELLED') {
      const [saved, refund] = await Promise.all(['cancellation-details', 'refund-status']
        .map(segment => request(token, 'GET', path + '/' + segment)));
      if (saved.bookingId !== bookingId || statusOf(saved) !== 'CANCELLED' ||
          !validRefund(refund, bookingId, detail.depositAmount)) {
        throw new Error('Unable to verify the saved refund for this appointment.');
      }
      return { detail, status, saved, refund };
    }
    return { detail, status };
  }, [path, token]));
  const { detail, status, saved, refund } = result.data || {};
  const quote = useResource(useCallback(async () => {
    if (!editing || !detail?.canCancel) return null;
    const decision = await request(token, 'GET', path + '/cancellation-eligibility');
    if (decision.eligible !== true) throw new Error(decision.reason || 'Cancellation is unavailable.');
    const value = await request(token, 'GET', path + '/calculate-refund');
    if (decision.bookingId !== bookingId || decision.revision !== detail.revision ||
        value.bookingId !== bookingId || value.currency !== 'PKR' || value.estimatedRefundAmount < 0 ||
        !value.previewId || value.revision !== detail.revision || !Number.isInteger(value.revision) ||
        value.cancellationEligible !== true || value.eligible !== true ||
        !isAmount(detail.depositAmount) || value.depositAmount !== detail.depositAmount ||
        !Number.isFinite(value.estimatedRefundAmount) || value.estimatedRefundAmount > detail.depositAmount ||
        !(Date.parse(value.expiresAt) > Date.now())) {
      throw new Error('Refresh this appointment for a current quote.');
    }
    return value;
  }, [editing, detail, token, path]));
  const preview = quote.data;
  const save = (verb, body, prompt) => Alert.alert(prompt, 'Check the appointment before continuing.', [
    {text:'Go back', style:'cancel'},
    {text:'Confirm', onPress: () => action.run(async () => {
      if (verb === 'cancel' && !(Date.parse(preview?.expiresAt) > Date.now())) {
        setEditing(false);
        throw new Error('The quote expired. Please request another.');
      }
      if (verb === 'respond-reschedule' && !(Date.parse(detail.proposal.expiresAt) > Date.now())) {
        await result.reload();
        throw new Error('The proposed time has expired.');
      }
      try {
        const updated = await request(token, 'PATCH', path + '/' + verb, body, requestId());
        const message = verifiedOutcome(verb, body, updated, detail, bookingId);
        if (!message) throw new Error('The server response could not be verified.');
        setOutcome(message);
      } catch (error) {
        if (verb === 'cancel' && error.response?.status === 409 &&
            error.response.data?.error?.code === 'PREVIEW_STALE') {
          setEditing(false);
          await result.reload();
          throw new Error('The estimate changed. Review cancellation again for a fresh quote.');
        }
        if (!error.response || error.response.status >= 500 || error.response.status === 409) {
          setEditing(false);
          setOutcome('Check My Bookings for the latest status before trying again.');
        }
        throw error;
      }
    })},
  ]);
  const proposal = detail?.proposal;
  return <Panel title="Appointment" onClose={() => { close(); if (outcome) refresh(); }} busy={action.busy}>
    {!!action.error && <Text style={ui.error}>{action.error}</Text>}
    {outcome ? <Text style={ui.label}>{outcome}</Text> : <State result={result}>
      {detail && <>
        <Text style={ui.label}>{String(detail.bookingDate || detail.date).slice(0,10)} · {detail.startTime}</Text>
        <Text style={ui.text}>{status.replace(/_/g, ' ')} · Deposit Rs {detail.depositAmount}</Text>
        {!!refund && <View style={ui.card}>
          <Text style={ui.text}>{saved.cancelReason}</Text>
          <Text style={ui.gold}>Refund entitlement · Rs {refund.refundAmount} · {refund.refundStatus}</Text>
          <Text style={ui.muted}>This amount is not a transfer confirmation.</Text>
        </View>}
        {status === 'PENDING_CUSTOMER_RESCHEDULE' && proposal && supports('proposals') && <>
          <Text style={ui.label}>Proposed time · {proposal.newStartTime} – {proposal.newEndTime}</Text>
          <Text style={ui.muted}>Expires {new Date(proposal.expiresAt).toLocaleString()}</Text>
          {!(Date.parse(proposal.expiresAt) > Date.now()) ? <Text style={ui.muted}>Proposal expired</Text> : ['ACCEPT','REJECT'].map(choice => <Button key={choice} title={choice} disabled={action.busy}
            onPress={() => save('respond-reschedule', {action:choice}, choice === 'ACCEPT'
              ? 'Accept this time?' : 'Reject this proposal? The visit may be cancelled.')} />)}
        </>}
        {detail.canCancel === true && supports('cancel') && <Button title={editing ? 'Keep appointment' : 'Review cancellation'}
          disabled={action.busy} onPress={() => setEditing(!editing)} />}
        {editing && <State result={quote}>
          {preview && <>
            <Text style={ui.label}>Estimated refund · Rs {preview.estimatedRefundAmount}</Text>
            <Field value={reason} onChangeText={setReason} placeholder="Cancellation reason" maxLength={500} editable={!action.busy} />
            <Button title="Cancel appointment" danger disabled={!reason.trim() || action.busy}
              onPress={() => save('cancel', {reason:reason.trim(), previewId:preview.previewId, revision:preview.revision},
                'Cancel with an estimated refund of Rs ' + preview.estimatedRefundAmount + '?')} />
          </>}
        </State>}
        {!editing && detail.canReschedule === true && Number.isInteger(detail.revision) && supports('moves') &&
          <MovePicker token={token} detail={detail} busy={action.busy}
            save={(verb, body, prompt) => save(verb, {...body, revision:detail.revision}, prompt)} />}
      </>}
    </State>}
  </Panel>;
}

export default function BookingActions({ bookingId, status, token, refresh }) {
  const [open, setOpen] = useState(false);
  const available = (status === 'CANCELLED' && supports('cancel')) ||
    (status === 'CONFIRMED' && (supports('cancel') || supports('moves'))) ||
    (status === 'PENDING_CUSTOMER_RESCHEDULE' && supports('proposals'));
  if (!available || !bookingId) return null;
  return <View style={{marginTop:12}}>
    <Button title={status === 'CANCELLED' ? 'Refund details' : 'Manage appointment'} onPress={() => setOpen(true)} />
    {open && <Manage {...{bookingId, token, refresh}} close={() => setOpen(false)} />}
  </View>;
}
