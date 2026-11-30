'use strict';
const crypto = require('node:crypto');

const PURPOSES = Object.freeze({
  'new-device': '授权新设备',
  'change-password': '修改密码',
  'reset-password': '找回密码',
  'bind-phone': '绑定或更换手机号',
  'change-feishu': '变更私密飞书通道',
  'sensitive-settings': '变更敏感安全设置'
});

function createPrivateOtp({ records = new Map(), hits = new Map(), now = Date.now } = {}) {
  const key = crypto.randomBytes(32);
  const lifetime = 5 * 60 * 1000;
  const error = message => ({ ok: false, error: message });
  const hash = (...values) => crypto.createHmac('sha256', key).update(JSON.stringify(values)).digest('hex');
  const validToken = value => typeof value === 'string' && /^[a-f0-9]{48}$/.test(value);
  const scopeKey = scope => hash(scope.account, scope.purpose, scope.client, scope.ip, scope.binding);
  const remaining = exp => Math.max(0, Math.ceil((exp - now()) / 1000));

  function takeBudget(kind, id, max) {
    const limitKey = hash(kind, id);
    const time = now();
    let hit = hits.get(limitKey);
    if (!hit || time - hit.t >= 10 * 60 * 1000) {
      if (hits.size >= 5000 && !hit) return false;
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
    const time = now();
    const origin = scopeKey(scope);
    const slot = 'CUR:' + origin;
    const previous = records.get(slot)?.ticket;
    let ticket = previous;
    let record = ticket && records.get(ticket);
    if (!record || record.exp <= time) {
      if (record) removeTicket(ticket, record);
      if (records.size >= 5000) return error('当前请求较多，请稍后重试');
      ticket = crypto.randomBytes(24).toString('hex');
      record = { origin, purpose: scope.purpose, slot, exp: time + lifetime, tries: 0,
        lastSend: null, digest: '', deliveryStatus: 'not_sent' };
    }
    const resend = record.lastSend === null || time - record.lastSend >= 60000;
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
      record.deliveryStatus = 'pending';
      records.set(ticket, record);
      records.set(slot, { ticket, exp: record.exp });
      try {
        const sent = send(code, Math.max(1, Math.ceil(remaining(record.exp) / 60)), state => {
          const current = records.get(ticket);
          if (current === record && current.digest === digest && current.exp > now()) current.deliveryStatus = state;
        }, PURPOSES[scope.purpose], Object.freeze({
          expiresAt:record.exp,
          // Queue admission cannot extend the challenge's original deadline.
          // Rotation, redemption, lockout and invalidation revoke queued codes.
          isCurrent:()=>records.get(ticket)===record && record.digest===digest && record.exp>now()
        }));
        if (!sent && record.deliveryStatus === 'pending') record.deliveryStatus = 'not_sent';
      } catch {
        record.deliveryStatus = 'failed';
      }
    }
    if (['blocked','unavailable','failed','not_sent'].includes(record.deliveryStatus)) {
      return { ok: false, code: 'OTP_DELIVERY_FAILED', error: '私密飞书发送失败，请稍后重试或联系部署管理员。' };
    }
    return { ok: true, ticket, expiresIn: remaining(record.exp), resendAfter: Math.max(0, Math.ceil((record.lastSend + 60000 - time) / 1000)),
      deliveryStatus: record.deliveryStatus, deliveryChannel: 'private-feishu',
      note: resend ? '已提交私密飞书，尚未确认送达，以最新验证码为准' : '请使用最近一次发送的验证码' };
  }
  function lookup(scope, ticket) {
    if (!scope || !validToken(ticket)) return null;
    const record = records.get(ticket);
    if (!record || record.origin !== scopeKey(scope) || record.exp <= now()) return null;
    return record;
  }
  function status(scope, ticket) {
    const record = lookup(scope, ticket);
    if (!record) return error('验证码票据无效或已过期');
    return { ok: true, deliveryStatus: record.deliveryStatus, expiresIn: remaining(record.exp) };
  }
  function verify(scope, ticket, code) {
    const record = lookup(scope, ticket);
    if (!record) return error('验证码票据无效或已过期');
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
    records.set('R' + hash('grant', otpToken), { origin: record.origin, ticket, exp: record.exp });
    const result = { ok: true, otpToken, expiresIn: remaining(record.exp) };
    if (scope.purpose === 'reset-password') result.resetToken = otpToken;
    return result;
  }
  function grant(scope, token, consume) {
    if (!scope || !validToken(token)) return false;
    const id = 'R' + hash('grant', token);
    const record = records.get(id);
    if (!record || record.origin !== scopeKey(scope) || record.exp <= now()) return false;
    if (consume) records.delete(id);
    return true;
  }
  return { issue, verify, status, grant, hash, takeBudget, clear: () => records.clear() };
}

module.exports = { createPrivateOtp, PURPOSES };
