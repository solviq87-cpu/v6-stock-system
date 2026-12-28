'use strict';
const crypto = require('node:crypto');
const { performance } = require('node:perf_hooks');

const PURPOSES = Object.freeze({
  'new-device': '授权新设备',
  'change-password': '修改密码',
  'reset-password': '找回密码',
  'bind-phone': '绑定或更换手机号'
});

function createPrivateOtp({ records = new Map(), hits = new Map(), now = Date.now,
  monotonicNow = () => performance.now() } = {}) {
  const key = crypto.randomBytes(32);
  const lifetime = 5 * 60 * 1000;
  let lastClock = null, lastMonotonic = null;
  // Process-local deadlines never change the public wall-clock expiry or the
  // caller-owned record format. Grants inherit the original challenge deadline.
  const elapsed = new WeakMap();
  function readClock() {
    let time, monotonic;
    try { time = now();monotonic = monotonicNow(); } catch { time = NaN; }
    if (!Number.isSafeInteger(time) || time < 0 || time > 8e15 - lifetime ||
        lastClock !== null && time < lastClock ||
        !Number.isFinite(monotonic) || monotonic < 0 || monotonic > 8e15 - lifetime ||
        lastMonotonic !== null && monotonic < lastMonotonic) {
      // A backwards/unknown clock must not extend temporary authority. Keep
      // rate budgets intact and never revive old tickets after time recovers.
      records.clear();return null;
    }
    lastClock = time;lastMonotonic = monotonic;return time;
  }
  const error = message => ({ ok: false, error: message });
  const hash = (...values) => crypto.createHmac('sha256', key).update(JSON.stringify(values)).digest('hex');
  const validToken = value => typeof value === 'string' && /^[a-f0-9]{48}$/.test(value);
  const scopeKey = scope => hash(scope.account, scope.purpose, scope.client, scope.ip, scope.binding);
  const expires = (record,time) => !elapsed.has(record) || record.exp <= time ||
    elapsed.get(record).deadline <= lastMonotonic;
  const remaining = (record,time) => Math.max(0, Math.ceil(Math.min(record.exp - time,
    (elapsed.get(record)?.deadline ?? lastMonotonic) - lastMonotonic) / 1000));
  const resendRemaining = (record,time) => Math.max(0, Math.ceil(Math.min(record.lastSend + 60000 - time,
    (elapsed.get(record)?.lastSend ?? lastMonotonic) + 60000 - lastMonotonic) / 1000));

  const budgetExpired = (hit, time) => time - hit.t >= 10 * 60 * 1000;
  function takeBudget(kind, id, max) {
    const limitKey = hash(kind, id);
    const time = readClock();
    if (time === null) return false;
    let hit = hits.get(limitKey);
    if (!hit || budgetExpired(hit, time)) {
      // Reinsert renewed windows in start order. At capacity inspect just
      // the oldest entry; never evict an active limit to admit a new key.
      if (hit) hits.delete(limitKey);
      else if (hits.size >= 5000) {
        const [oldest, window] = hits.entries().next().value;
        if (!budgetExpired(window, time)) return false;
        hits.delete(oldest);
      }
      hit = { t: time, n: 0 };
      hits.set(limitKey, hit);
    }
    if (hit.n >= max) return false;
    hit.n++;
    return true;
  }
  function removeTicket(ticket, record) {
    records.delete(ticket);
    if (records.get(record.slot)?.ticket === ticket) records.delete(record.slot);
  }
  function issue(scope, send) {
    if (!scope || !Object.hasOwn(PURPOSES, scope.purpose)) return error('验证用途无效');
    const time = readClock();
    if (time === null) return error('系统时钟待核验，请稍后重新获取验证码');
    const origin = scopeKey(scope);
    const slot = 'CUR:' + origin;
    const previous = records.get(slot)?.ticket;
    let ticket = previous;
    let record = ticket && records.get(ticket);
    if (!record || expires(record,time)) {
      if (record) removeTicket(ticket, record);
      if (records.size >= 5000) return error('当前请求较多，请稍后重试');
      ticket = crypto.randomBytes(24).toString('hex');
      record = { origin, purpose: scope.purpose, slot, exp: time + lifetime, tries: 0,
        lastSend: null, digest: '', deliveryStatus: 'not_sent' };
      elapsed.set(record,{deadline:lastMonotonic + lifetime,lastSend:null});
    }
    const resend = record.lastSend === null || resendRemaining(record,time) === 0;
    if (resend) {
      if (!takeBudget('account-send', scope.account, 8)) return error('该账户请求频繁，请稍后重试');
      // Resending rotates the code. Keep the original deadline and failed-attempt counter.
      let code, digest;
      do {
        code = String(crypto.randomInt(100000, 1000000));
        digest = hash(ticket, origin, code);
      } while (digest === record.digest);
      record.digest = digest;
      record.lastSend = time;
      elapsed.get(record).lastSend = lastMonotonic;
      record.deliveryStatus = 'pending';
      records.set(ticket, record);
      records.set(slot, { ticket, exp: record.exp });
      const isCurrent = () => {
        const at = readClock();
        return at !== null && records.get(ticket) === record && record.digest === digest && !expires(record,at);
      };
      try {
        const sent = send(code, Math.max(1, Math.ceil(remaining(record,time) / 60)), state => {
          if (isCurrent()) record.deliveryStatus = state;
        }, PURPOSES[scope.purpose], Object.freeze({
          expiresAt:record.exp,
          // Queue admission cannot extend the challenge's original deadline.
          // Rotation, redemption, lockout and invalidation revoke queued codes.
          isCurrent
        }));
        if (!sent && record.deliveryStatus === 'pending') record.deliveryStatus = 'not_sent';
      } catch {
        record.deliveryStatus = 'failed';
      }
    }
    const responseAt = readClock();
    if (responseAt === null || records.get(ticket) !== record) return error('验证码票据无效，请重新获取');
    if (expires(record,responseAt)) { removeTicket(ticket,record);return error('验证码已过期，请重新获取'); }
    if (['blocked','unavailable','failed','not_sent'].includes(record.deliveryStatus)) {
      return { ok: false, code: 'OTP_DELIVERY_FAILED', error: '私密飞书发送失败，请稍后重试或联系部署管理员。' };
    }
    return { ok: true, ticket, expiresIn: remaining(record,responseAt), resendAfter: resendRemaining(record,responseAt),
      deliveryStatus: record.deliveryStatus, deliveryChannel: 'private-feishu',
      note: resend ? '已提交私密飞书，尚未确认送达，以最新验证码为准' : '请使用最近一次发送的验证码' };
  }
  function lookup(scope, ticket, isGrant = false) {
    const time = readClock();
    if (time === null) return null;
    if (!scope || !validToken(ticket)) return null;
    const id = isGrant ? 'R' + hash('grant', ticket) : ticket;
    const record = records.get(id);
    if (!record || record.origin !== scopeKey(scope)) return null;
    if (expires(record,time)) {
      if (isGrant) records.delete(id);
      else removeTicket(id, record);
      return null;
    }
    return {id,record,time};
  }
  function status(scope, ticket) {
    const found = lookup(scope, ticket);
    if (!found) return error('验证码票据无效或已过期');
    return { ok: true, deliveryStatus: found.record.deliveryStatus, expiresIn: remaining(found.record,found.time) };
  }
  function verify(scope, ticket, code) {
    const found = lookup(scope, ticket);
    if (!found) return error('验证码票据无效或已过期');
    const {record,time} = found;
    if (['blocked','unavailable','failed','not_sent'].includes(record.deliveryStatus)) return error('私密通道未能发送验证码');
    const candidate = typeof code === 'string' && /^\d{6}$/.test(code) && hash(ticket, record.origin, code);
    if (!candidate || !crypto.timingSafeEqual(Buffer.from(candidate,'hex'),Buffer.from(record.digest,'hex'))) {
      record.tries++;
      if (record.tries >= 3) {
        removeTicket(ticket, record);
        return error('输错次数过多，验证码已作废，请重新获取');
      }
      return error('验证码错误，还可尝试 ' + (3 - record.tries) + ' 次');
    }
    removeTicket(ticket, record);
    const otpToken = crypto.randomBytes(24).toString('hex');
    const permission = { origin: record.origin, ticket, exp: record.exp };
    elapsed.set(permission,{deadline:elapsed.get(record).deadline,lastSend:null});
    records.set('R' + hash('grant', otpToken), permission);
    const result = { ok: true, otpToken, expiresIn: remaining(record,time) };
    if (scope.purpose === 'reset-password') result.resetToken = otpToken;
    return result;
  }
  function grant(scope, token, consume) {
    const found = lookup(scope, token, true);
    if (!found) return false;
    if (consume) records.delete(found.id);
    return true;
  }
  return { issue, verify, status, grant, hash, takeBudget, clear: () => records.clear() };
}

module.exports = { createPrivateOtp, PURPOSES };
