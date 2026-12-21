import {receiptOk} from './muse-wiring-state.mjs';
const roleIsKnown = role => role === 'edit' || role === 'view';
const isSession = value => typeof value === 'string' && /^[A-Za-z0-9._~-]{8,256}$/.test(value);

export function verifyAccessReceipt(path, method, body, data) {
  switch (path) {
    case '/api/lock/status':
      if (method === 'GET' && (typeof data?.hasPassword !== 'boolean' ||
          typeof data.hasViewPassword !== 'boolean' || typeof data.local !== 'boolean' ||
          (data.role !== null && !roleIsKnown(data.role)))) {
        throw Error('服务端身份状态无法核验，请刷新后重试。');
      }
      break;
    case '/api/lock/change':
      if (method === 'POST' && (receiptOk(data) !== true || data.role !== (body?.role ?? 'edit') ||
          data.purpose !== 'change-password' || typeof data.unchanged !== 'boolean' ||
          (data.role === 'edit' ? data.unchanged || !isSession(data.token) : Object.hasOwn(data, 'token')))) {
        throw Error('口令更新回执无法核验，请重新登录后核对。');
      }
      break;
    case '/api/lock/revoke':
      if (method === 'POST' && (receiptOk(data) !== true || !Number.isSafeInteger(data.revoked) || data.revoked < 0)) {
        throw Error('设备撤销回执无法核验，请刷新设备列表。');
      }
      break;
    case '/api/auth/code':
      if (method === 'POST' && (receiptOk(data) !== true || !roleIsKnown(data.role) || data.role !== body?.role ||
          typeof data.code !== 'string' || !/^\d{6}$/.test(data.code) || data.expMin !== 5)) {
        throw Error('设备授权码回执无法核验，请重新生成。');
      }
      break;
  }
  return data;
}

export function verifyLoginReceipt(result) {
  if (receiptOk(result) !== true) throw Error('服务端未确认本次身份。');
  if (result.pending === true) {
    if (typeof result.req !== 'string' || !result.req || result.token || result.deviceToken)
      throw Error('设备申请回执无法核验，请重新提交。');
    return {request:result.req};
  }
  const token = result.deviceToken || result.token;
  if (!isSession(token) || !roleIsKnown(result.role)) throw Error('服务端没有签发可用授权。');
  return {token, role:result.role};
}
