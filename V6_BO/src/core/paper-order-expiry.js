'use strict';

// Expiration is a projection of an immutable intention. Never insert a
// cancellation or change the event sequence, fills or idempotency hashes.
// A supplied observation clock takes precedence over a requested trading day.
// A date-only projection proves expiration only as of midnight in Shanghai.
function validDay(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

function orderExpired(order, day, checkedAt) {
  if (!order || (order.timeInForce !== 'DAY' && order.expiresAt === undefined)) return false;
  if (checkedAt == null && validDay(day)) checkedAt = Date.parse(day + 'T00:00:00+08:00');
  // Missing or invalid evidence must never free a reservation.
  if (!Number.isSafeInteger(checkedAt) || !validDay(order.tradeDate)) return false;
  if (order.expiresAt !== undefined && (!Number.isSafeInteger(order.expiresAt) || order.expiresAt <= 0)) return false;
  return (order.expiresAt !== undefined && checkedAt >= order.expiresAt) ||
    (order.timeInForce === 'DAY' && checkedAt >= Date.parse(order.tradeDate + 'T15:00:00+08:00'));
}

module.exports = {orderExpired};
