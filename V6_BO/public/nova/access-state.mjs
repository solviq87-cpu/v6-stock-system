// Native JSON receipts require an own boolean. A missing or malformed flag
// cannot authorize a write or stand in for an explicit negative diagnostic.
export function receiptOk(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  try {
    const flag = Object.getOwnPropertyDescriptor(value, 'ok')?.value;
    return typeof flag === 'boolean' ? flag : null;
  } catch { return null; }
}
// Read projections may also receive an unwrapped local section without an
// ok flag. Never treat a malformed flag or a denied envelope as that section.
// This is not authority for a write or an independent result certification.
export function readableSection(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  try {
    if ('ok' in value && receiptOk(value) !== true) return false;
    for (const key of ['locked','hidden','denied','needPassword']) {
      if (key in value && Object.getOwnPropertyDescriptor(value,key)?.value !== false) return false;
    }
    return true;
  } catch { return false; }
}
