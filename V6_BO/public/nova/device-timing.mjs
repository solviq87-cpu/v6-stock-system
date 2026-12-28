// C15 uses the server's read instant, never the time spent looking at a page.
export function deviceTiming(row, receipt, now = Date.now()) {
  const at = receipt?.idleAsOf;
  const ts = Number.isSafeInteger(at) && at > 0 && at <= now &&
    Number.isSafeInteger(row?.ts) && row.ts > 0 && row.ts <= at ? row.ts : null;
  return {ts, valid: ts !== null && row.role === 'edit' && row.idleLeftHours == null};
}
