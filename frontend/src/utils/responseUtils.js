export function messageOf(error, fallback = 'Unable to load data. Please try again.') {
  const body = error?.response?.data;
  if (body?.error?.code === 'OWNER_CONTEXT_REQUIRED') {
    return 'Your salon could not be identified. Contact the salon administrator.';
  }
  if (error?.response?.status === 501) return 'This feature is not available yet.';
  return [body?.error?.message, body?.message, error?.message].find(
    value => typeof value === 'string' && value.trim()
  ) || fallback;
}

export const statusOf = row =>
  String(row?.status?.name || (typeof row?.status === 'string' && row.status) ||
    row?.statusId?.name || 'PENDING').toUpperCase();

export function rowsOf(value, key) {
  const rows = Array.isArray(value) ? value : value?.[key];
  if (!Array.isArray(rows)) throw new Error('Unexpected response. Please refresh.');
  return rows;
}

// A regular deposit is paid once. A booking that already has a code was paid
// before (a new time can send it back to payment), and off-peak is paid at creation.
export const paidEvidence = row => !!row?.appointmentCode || !!row?.isOffPeakBooking || row?.depositPreviouslyRecorded === true;
