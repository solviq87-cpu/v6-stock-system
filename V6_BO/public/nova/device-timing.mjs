// C15 uses the server's read instant, never the time spent looking at a page.
export function deviceTiming(row, receipt, now = Date.now()) {
  const {idleAsOf: at, viewIdleHours: hours} = receipt ?? {};
  const limit = Number.isSafeInteger(hours) && hours >= 1 && hours <= 720 ? hours : null;
  const ts = Number.isSafeInteger(at) && at > 0 && at <= now &&
    Number.isSafeInteger(row?.ts) && row.ts > 0 && row.ts <= at ? row.ts : null;
  const remaining = ts !== null && limit !== null
    ? Math.max(0, Math.ceil((limit * 3600000 - (at - ts)) / 3600000)) : null;
  const valid = ts !== null && limit !== null && (row.role === 'edit'
    ? row.idleLeftHours == null
    : row.role === 'view' && row.idleLeftHours === remaining);
  return {ts, limit, valid, left: valid && row.role === 'view' ? remaining : null};
}
