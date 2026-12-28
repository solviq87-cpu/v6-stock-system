'use strict';
/** Durable, single-writer paper-order event store. Offline only; never talks to a broker. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { reducePaperOrderEvents, rebuildPaperOrderState } = require('./paper-order-state-machine');
const {encodePaperRecord,replacePaperRecord} = require('./paper-record-io');
const {sameEntry} = require('./private-output-directory');
const {acquireAccountGuard} = require('./account-process-lock');
const {syncDirectory} = require('../server/settings-paths');
const MAX_BYTES = 10 * 1024 * 1024;
const hash = v => crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');

function safeName(id) {
  const s = typeof id === 'string' ? id : Number.isSafeInteger(id) && id > 0 ? String(id) : '';
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(s)) throw new Error('订单ID不能用于安全文件名');
  return s;
}
function readRegular(file) {
  const st = fs.lstatSync(file);
  if (st.isSymbolicLink() || !st.isFile() || st.size > MAX_BYTES) throw new Error('订单存储文件无效');
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
function withLock(file, fn) {
  // The existing account guard is released by the kernel even on SIGKILL.
  // An old PID alone cannot prove ownership. Preserve any legacy marker.
  const busy = '订单正在被其他进程更新，已安全拒绝并发写入';
  const guard = acquireAccountGuard(file, busy);
  try {
    if (fs.lstatSync(file + '.lock', {throwIfNoEntry:false})) throw Error(busy + '，存在旧锁需离线核验');
    return fn();
  } finally { fs.closeSync(guard); }
}

// The first publication must be exclusive, unlike replacement on append.
// Publish a complete, synced inode without ever overwriting an existing order.
function createExclusive(file, encoded) {
  const stage = file + '.' + crypto.randomUUID() + '.tmp';
  const fd = fs.openSync(stage, 'wx', 0o600);
  let owned, linked = false;
  try {
    try {
      owned = fs.fstatSync(fd);
      fs.writeFileSync(fd, encoded);
      fs.fsyncSync(fd);
    } finally { fs.closeSync(fd); }
    if (!sameEntry(stage, owned) || fs.readFileSync(stage, 'utf8') !== encoded) throw Error('订单暂存读回失败');
    fs.linkSync(stage, file);
    linked = true;
    if (!sameEntry(stage, owned)) throw Error('订单暂存文件已变化');
    fs.unlinkSync(stage);
    const parent = fs.openSync(path.dirname(file), 'r');
    try { syncDirectory(fs, parent); } finally { fs.closeSync(parent); }
    if (!sameEntry(file, owned)) throw Error('订单发布文件已变化');
  } catch (error) {
    if (linked && sameEntry(file, owned)) fs.unlinkSync(file);
    if (owned && sameEntry(stage, owned)) fs.unlinkSync(stage);
    throw error;
  }
}
function createPaperOrderStore(root) {
  const dir = path.resolve(root);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  function fileOf(id) { return path.join(dir, `${safeName(id)}.order.json`); }
  // Validate before every read or append, including a duplicate retry. Never
  // regenerate a valid fingerprint over a damaged historical journal.
  function readVerified(orderId) {
    const record = readRegular(fileOf(orderId));
    if (!record || record.schemaVersion !== 1 || !record.order || !Array.isArray(record.events) || record.journalHash !== hash(record.events)) throw new Error('订单日志指纹校验失败');
    const rebuilt = rebuildPaperOrderState(record.order, record.events, record.state);
    if (rebuilt.orderId !== safeName(orderId)) throw new Error('订单文件标识与日志不一致');
    if (!record.state || record.state.fingerprint !== rebuilt.fingerprint || hash(record.state) !== hash(rebuilt)) throw new Error('订单状态与事件日志不一致');
    return { ...record, state: rebuilt };
  }
  function create(order) {
    const file = fileOf(order && order.orderId);
    return withLock(file, () => {
      const initial = { schemaVersion: 1, order, events: [], state: reducePaperOrderEvents(order, []), journalHash: hash([]) };
      createExclusive(file, encodePaperRecord(initial, MAX_BYTES));
      return initial.state;
    });
  }
  function append(orderId, event) {
    const file = fileOf(orderId);
    return withLock(file, () => {
      const record = readVerified(orderId);
      const id = String(event && event.eventId || '');
      const old = record.events.find(x => String(x.eventId) === id);
      if (old) {
        if (hash(old) !== hash(event)) throw new Error('相同 eventId 对应不同事件内容，拒绝幂等冲突');
        return record.state;
      }
      const events = [...record.events, event];
      const state = reducePaperOrderEvents(record.order, events);
      const next = { schemaVersion: 1, order: record.order, events, state, journalHash: hash(events) };
      replacePaperRecord(file, encodePaperRecord(next, MAX_BYTES));
      return state;
    });
  }
  function get(orderId) {
    const record = readVerified(orderId);
    return { ...record, paperOnly: true, brokerConnected: false };
  }
  return Object.freeze({ create, append, get });
}
module.exports = { createPaperOrderStore };
