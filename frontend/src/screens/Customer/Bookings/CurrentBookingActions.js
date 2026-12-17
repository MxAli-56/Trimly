// Cancellation, refund details and time proposals using the routes the server has
// today. The richer quote-based contract in BookingActions stays behind its flags.
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { request } from '../../../services/apiRequest';
import api from '../../../services/api';
import { statusOf } from '../../../utils/responseUtils';
import { openRebook } from '../../../utils/rebook';
import { supports } from '../../../utils/featureFlags';
import useAuthStore from '../../../store/useAuthStore';
import {
  accountOf, dateOnly, karachiDate, karachiInstant, karachiTime, time12, unknownOutcome,
} from '../../../utils/bookingUtils';
import { Button, Panel, State, Field, useAction, ui, useResource } from '../../../components/shared/Panel';

const CANCELLABLE = ['PENDING', 'PENDING_BARBER', 'PENDING_CUSTOMER', 'PENDING_BARBER_APPROVAL', 'CONFIRMED'];
const CLOSED = ['CANCELLED', 'REJECTED', 'EXPIRED'];
const amount = value => Number.isFinite(value) && value >= 0;
const paid = detail => !!detail?.appointmentCode || !!detail?.isOffPeakBooking;
const currentAccount = () => accountOf(useAuthStore?.getState?.() || {});

async function readDetail(token, bookingId) {
  const row = await request(token, 'GET', 'bookings/' + bookingId);
  if (String(row._id || row.bookingId) !== bookingId) throw new Error('Appointment unavailable.');
  return row;
}

// Some routes answer with success only, so the saved booking is the proof.
async function send(token, path, body) {
  const { data } = await api.patch('/api/' + path, body, { headers: { Authorization: 'Bearer ' + token } });
  if (data?.success !== true) {
    const error = new Error(data?.message || 'The server did not accept this change.');
    error.response = { status: 400, data };
    throw error;
  }
  return data;
}

// The server's current cancellation decision, checked against the booking itself.
// { blocked } carries a refusal; anything inconsistent is an error.
export async function cancellationTerms(token, bookingId) {
  const path = 'bookings/' + bookingId;
  const detail = await readDetail(token, bookingId);
  const status = statusOf(detail);
  const decision = await request(token, 'GET', path + '/cancellation-eligibility');
  if (String(decision.bookingId) !== bookingId) throw new Error('Appointment unavailable.');
  if (decision.eligible !== true) return { blocked: decision.reason || 'This booking cannot be cancelled here.' };
  const value = await request(token, 'GET', path + '/calculate-refund');
  if (String(value.bookingId) !== bookingId) throw new Error('Appointment unavailable.');
  if (value.cancellationEligible !== true) {
    return { blocked: value.reason || 'This booking cannot be cancelled here.' };
  }
  const deposit = value.depositAmount;
  const refund = value.estimatedRefundAmount;
  if (decision.status !== status || value.bookingStatus !== status || value.currency !== 'PKR' ||
      !amount(deposit) || !amount(refund) || refund > deposit || deposit !== detail.depositAmount ||
      (value.totalAmount !== undefined && value.totalAmount !== detail.totalAmount) ||
      (amount(detail.totalAmount) && deposit > detail.totalAmount) ||
      (detail.isOffPeakBooking && refund !== 0)) {
    throw new Error('The refund estimate does not match this booking.');
  }
  return {
    status, deposit, refund, paid: paid(detail), offPeak: !!detail.isOffPeakBooking,
    reason: value.reason || '',
    // Anything that changes here needs a new decision from the customer.
    key: [status, dateOnly(detail.bookingDate), detail.startTime, detail.endTime, detail.totalAmount,
      deposit, refund, value.refundPercentage, paid(detail), !!detail.isOffPeakBooking, value.reason].join('|'),
  };
}

export async function cancelBooking(token, bookingId, reason) {
  let problem;
  try {
    await send(token, 'bookings/' + bookingId + '/cancel', { reason });
  } catch (error) {
    if (!unknownOutcome(error)) throw error;
    problem = error;
  }
  const saved = await readDetail(token, bookingId);
  if (statusOf(saved) !== 'CANCELLED') {
    throw problem || new Error('Cancellation was not confirmed. Check this booking again.');
  }
  return saved;
}

// Sends nothing unless the terms the customer saw are still the server's terms.
export async function confirmCancellation(token, bookingId, reason, shown) {
  const account = currentAccount();
  const terms = await cancellationTerms(token, bookingId);
  if (currentAccount() !== account || shown.account !== account) {
    throw new Error('The signed-in account changed. Nothing was sent.');
  }
  if (terms.blocked) throw new Error(terms.blocked + ' Nothing was sent.');
  if (terms.key !== shown.key) throw new Error('This booking or its refund terms changed. Review them again.');
  return cancelBooking(token, bookingId, reason);
}

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

// Why a proposed time cannot be answered, or '' when it can.
export function proposalProblem(detail, now = Date.now()) {
  const times = [detail?.startTime, detail?.endTime,
    detail?.rescheduleProposedStartTime, detail?.rescheduleProposedEndTime];
  const deadline = Date.parse(detail?.holdExpiresAt);
  if (statusOf(detail) !== 'PENDING_CUSTOMER_RESCHEDULE') return 'This proposal is no longer open.';
  if (!dateOnly(detail.bookingDate) || !times.every(time => CLOCK.test(time || '')) ||
      times[0] >= times[1] || times[2] >= times[3] || !Number.isFinite(deadline)) {
    return 'The details of this proposal are incomplete. Please contact the salon.';
  }
  return deadline > now ? '' : 'The time to answer this proposal has passed.';
}

const proposalKey = detail => [dateOnly(detail.bookingDate), detail.startTime, detail.endTime,
  detail.rescheduleProposedStartTime, detail.rescheduleProposedEndTime, detail.holdExpiresAt,
  detail.depositAmount, paid(detail), !!detail.isOffPeakBooking].join('|');

export async function respondToProposal(token, bookingId, choice, detail) {
  const account = currentAccount();
  const current = await readDetail(token, bookingId);
  if (currentAccount() !== account) throw new Error('The signed-in account changed. Nothing was sent.');
  const invalid = proposalProblem(current);
  if (invalid) throw new Error(invalid + ' Nothing was sent.');
  if (proposalKey(current) !== proposalKey(detail)) {
    throw new Error('The proposed time changed. Review it again. Nothing was sent.');
  }
  const offPeak = !!current.isOffPeakBooking;
  // A visit that was already paid cannot be paid again if it returns to payment.
  if (choice === 'ACCEPT' && !offPeak && current.appointmentCode) {
    throw new Error('This paid booking cannot accept a new time here. Please contact the salon.');
  }
  let problem;
  try {
    await send(token, 'bookings/' + bookingId + '/respond-reschedule', { action: choice });
  } catch (error) {
    if (!unknownOutcome(error)) throw error;
    problem = error;
  }
  const saved = await readDetail(token, bookingId);
  const status = statusOf(saved);
  const done = choice === 'REJECT'
    ? status === 'CANCELLED'
    : status === (offPeak ? 'CONFIRMED' : 'PENDING_CUSTOMER') &&
      dateOnly(saved.bookingDate) === dateOnly(current.bookingDate) &&
      saved.startTime === current.rescheduleProposedStartTime &&
      saved.endTime === current.rescheduleProposedEndTime;
  if (!done) throw problem || new Error('The change was not confirmed. Check this booking again.');
  return saved;
}

// The saved cancellation and refund rows are shown only when they belong here.
// A failed lookup is kept apart from a server that found no refund record.
export function savedRefund(detail, bookingId, saved, refund) {
  const record = saved.value;
  const reason = record && String(record.bookingId) === bookingId && record.status === 'CANCELLED'
    ? record.cancellationReason : '';
  if (refund.status !== 'fulfilled') return { reason, problem: 'Refund status could not be checked.' };
  const row = refund.value;
  const money = row?.refundAmount;
  if (String(row?.bookingId) !== bookingId || row.bookingStatus !== 'CANCELLED' || !row.refundStatus ||
      (money != null && (!amount(money) || !(money <= detail.depositAmount)))) {
    return { reason, problem: 'The refund record could not be verified.' };
  }
  if (row.refundStatus === 'NOT_INITIATED') return { reason, note: 'No refund record was found.' };
  return { reason, status: row.refundStatus.replace(/_/g, ' '), money };
}

function Manage({ bookingId, token, close, refresh }) {
  const path = 'bookings/' + bookingId;
  const [reason, setReason] = useState('');
  const [editing, setEditing] = useState(false);
  const [outcome, setOutcome] = useState('');
  const action = useAction();
  const result = useResource(useCallback(async () => {
    const detail = await readDetail(token, bookingId);
    const status = statusOf(detail);
    if (status !== 'CANCELLED' || supports('cancel')) return { detail, status };
    const [saved, refund] = await Promise.allSettled(['cancellation-details', 'refund-status']
      .map(segment => request(token, 'GET', path + '/' + segment)));
    return { detail, status, record: savedRefund(detail, bookingId, saved, refund) };
  }, [bookingId, token, path]));
  const { detail, status, record } = result.data || {};

  const quote = useResource(useCallback(async () => {
    if (!editing) return null;
    const account = currentAccount();
    return { ...await cancellationTerms(token, bookingId), account };
  }, [editing, bookingId, token]));
  const estimate = quote.data;

  // Reload once the answering time runs out, so an old proposal cannot be tapped.
  const proposalIssue = status === 'PENDING_CUSTOMER_RESCHEDULE' ? proposalProblem(detail) : '';
  const deadline = Date.parse(detail?.holdExpiresAt);
  useEffect(() => {
    if (status !== 'PENDING_CUSTOMER_RESCHEDULE' || !(deadline > Date.now())) return undefined;
    const timer = setTimeout(result.reload, Math.min(deadline - Date.now() + 500, 2147483647));
    return () => clearTimeout(timer);
  }, [status, deadline]);

  const confirm = (title, message, work) => Alert.alert(title, message, [
    { text: 'Go back', style: 'cancel' },
    { text: 'Confirm', onPress: () => action.run(async () => {
      try { setOutcome(await work()); }
      catch (error) { setEditing(false); await result.reload(); throw error; }
    }) },
  ]);

  const refundText = estimate?.paid
    ? 'Estimated refund: Rs ' + estimate.refund + '. This is an estimate, not a transfer, and cancelling does not record a refund.'
    : 'No payment is recorded for this booking, so no refund is promised.';
  const cancel = () => confirm('Cancel this booking?', refundText,
    async () => {
      await confirmCancellation(token, bookingId, reason.trim(), estimate);
      return 'Booking cancelled.';
    });

  // A visit that was already paid cannot be paid again if it returns to payment.
  const paidRegular = !!detail?.appointmentCode && !detail?.isOffPeakBooking;
  const respond = choice => confirm(choice === 'ACCEPT' ? 'Accept the new time?' : 'Reject the new time?',
    choice === 'ACCEPT'
      ? (detail.isOffPeakBooking ? 'Your booking stays confirmed at the new time.'
        : 'You will then need to pay the deposit within 3 minutes.')
      : 'Your booking will be cancelled. ' + (paid(detail)
        ? 'A refund is not guaranteed by this step. Check the refund details afterwards.'
        : 'No payment is recorded for it.'),
    async () => {
      const updated = await respondToProposal(token, bookingId, choice, detail);
      return choice === 'REJECT' ? 'The booking was cancelled.'
        : statusOf(updated) === 'CONFIRMED' ? 'New time confirmed.' : 'New time accepted. Pay the deposit to confirm.';
    });

  const rebook = CLOSED.includes(status) ? {
    salonId: detail.branchId?._id || detail.branchId,
    date: String(detail.bookingDate || '').slice(0, 10),
    serviceIds: (detail.services || []).map(row => row.serviceId?._id || row.serviceId),
  } : null;

  return <Panel title="Appointment" onClose={() => { close(); if (outcome) refresh(); }} busy={action.busy}>
    {!!action.error && <Text style={ui.error}>{action.error}</Text>}
    {outcome ? <Text style={ui.label}>{outcome}</Text> : <State result={result}>
      {detail && <>
        <Text style={ui.label}>{String(detail.bookingDate || '').slice(0, 10)} · {detail.startTime}</Text>
        <Text style={ui.text}>{status.replace(/_/g, ' ')} · Deposit Rs {detail.depositAmount}</Text>
        {!!record && <View style={ui.card}>
          {!!(record.reason || detail.cancelReason) &&
            <Text style={ui.text}>{record.reason || detail.cancelReason}</Text>}
          {record.problem ? <>
            <Text style={ui.muted}>{record.problem}</Text>
            <Button title="Check again" onPress={result.reload} />
          </> : record.note ? <Text style={ui.muted}>{record.note}</Text> : <>
            <Text style={ui.gold}>Refund status · {record.status}</Text>
            {record.money != null && <Text style={ui.text}>Rs {record.money}</Text>}
          </>}
          <Text style={ui.muted}>This is not a transfer confirmation. Contact the salon about any deposit.</Text>
        </View>}
        {status === 'PENDING_CUSTOMER_RESCHEDULE' && !supports('proposals') && <>
          <Text style={ui.label}>Proposed time · {detail.rescheduleProposedStartTime} – {detail.rescheduleProposedEndTime}</Text>
          {!!proposalIssue ? <>
            <Text style={ui.muted}>{proposalIssue}</Text>
            <Button title="Check again" onPress={result.reload} />
          </> : <>
            <Text style={ui.muted}>Answer before {time12(karachiTime(deadline))} on {karachiDate(deadline)} (Pakistan time).</Text>
            {paidRegular
              ? <Text style={ui.muted}>Accepting is turned off: the server would ask for the deposit again and could not take it. Please contact the salon.</Text>
              : <Button title="Accept new time" disabled={action.busy} onPress={() => respond('ACCEPT')} />}
            <Button title="Reject new time" danger disabled={action.busy} onPress={() => respond('REJECT')} />
          </>}
        </>}
        {CANCELLABLE.includes(status) && !(status === 'CONFIRMED' && supports('cancel')) && <Button disabled={action.busy}
          title={editing ? 'Keep appointment' : 'Cancel booking'} onPress={() => setEditing(!editing)} />}
        {editing && <State result={quote}>
          {estimate?.blocked ? <Text style={ui.muted}>{estimate.blocked}</Text> : estimate && <>
            <Text style={ui.label}>{estimate.paid ? 'Estimated refund · Rs ' + estimate.refund : 'No payment is recorded'}</Text>
            <Text style={ui.muted}>{refundText}</Text>
            {!!estimate.reason && <Text style={ui.muted}>{estimate.reason}</Text>}
            {estimate.offPeak && <Text style={ui.muted}>Off-peak deposits are not refunded.</Text>}
            <Field value={reason} onChangeText={setReason} placeholder="Cancellation reason" maxLength={500} editable={!action.busy} />
            <Button title="Cancel appointment" danger disabled={!reason.trim() || action.busy} onPress={cancel} />
          </>}
        </State>}
        {!!rebook && <Button title="Book again"
          onPress={async () => { if (await openRebook(rebook, token)) close(); }} />}
      </>}
    </State>}
  </Panel>;
}

// A feature flag hands only its own action to the newer panel.
function offered(status) {
  if (status === 'PENDING_CUSTOMER_RESCHEDULE') return !supports('proposals');
  if (status === 'CONFIRMED' && supports('cancel')) return false;
  return CANCELLABLE.includes(status) || CLOSED.includes(status);
}

export default function CurrentBookingActions({ bookingId, status, token, refresh }) {
  const [open, setOpen] = useState(false);
  if (!offered(status) || !bookingId) return null;
  return <View style={{ marginTop: 12 }}>
    <Button onPress={() => setOpen(true)} title={status === 'PENDING_CUSTOMER_RESCHEDULE' ? 'Review new time'
      : status === 'CANCELLED' && !supports('cancel') ? 'Refund details'
      // With the newer panel showing refund details, rebooking is what is left here.
      : CLOSED.includes(status) ? 'Book again'
      // The newer panel may already show "Manage appointment" for a confirmed visit.
      : status === 'CONFIRMED' && supports('moves') ? 'Cancel options' : 'Manage appointment'} />
    {open && <Manage {...{ bookingId, token, refresh }} close={() => setOpen(false)} />}
  </View>;
}
