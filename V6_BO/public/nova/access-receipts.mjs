import {receiptOk} from './muse-wiring-state.mjs';
const owner = role => role === 'edit';
const isSession = value => typeof value === 'string' && /^[A-Za-z0-9._~-]{8,256}$/.test(value);

export function verifyAccessReceipt(path, method, body, data) {
  switch (path) {
    case '/api/lock/status':
      if (method === 'GET' && (typeof data?.hasPassword !== 'boolean' ||
          data.local !== false || (data.role !== null && (!owner(data.role) || !data.hasPassword)))) {
        throw Error('服务端身份状态无法核验，请刷新后重试。');
      }
      break;
    case '/api/lock/change':
      if (method === 'POST' && (receiptOk(data) !== true || !owner(data.role) || data.role !== (body?.role ?? 'edit') ||
          data.purpose !== 'change-password' || typeof data.unchanged !== 'boolean' ||
          data.unchanged || !isSession(data.token))) {
        throw Error('口令更新回执无法核验，请重新登录后核对。');
      }
      break;
    case '/api/lock/revoke':
      if (method === 'POST' && (body?.confirm !== true || receiptOk(data) !== true || !Number.isSafeInteger(data.revoked) || data.revoked < 0)) {
        throw Error('设备撤销回执无法核验，请刷新设备列表。');
      }
      break;
    case '/api/auth/code':
      if (method === 'POST' && (body?.confirm !== true || receiptOk(data) !== true || !owner(data.role) || data.role !== body?.role ||
          typeof data.code !== 'string' || !/^[1-9]\d{5}$/.test(data.code) || data.expMin !== 5)) {
        throw Error('设备授权码回执无法核验，请重新生成。');
      }
      break;
  }
  return data;
}

export function verifyLoginReceipt(result) {
  if (receiptOk(result) !== true) throw Error('服务端未确认本次身份。');
  if (result.pending === true) throw Error('服务端未确认所有者身份。');
  const token = result.deviceToken || result.token;
  if (!isSession(token) || !owner(result.role)) throw Error('服务端没有签发可用授权。');
  return {token, role:result.role};
}
