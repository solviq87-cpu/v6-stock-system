'use strict';

/**
 * HMAC 链式审计日志：每条记录的 hash = HMAC(key, 上一条hash + 本条规范JSON)。
 * 任何一条被篡改或删除，verifyChain 都会失败（除非同时拿到密钥重算整条链）。
 */

const fs = require('fs');
const crypto = require('crypto');

function createAudit({ logFile, keyHex }) {
  if (!keyHex || !/^[0-9a-f]{64}$/i.test(keyHex)) throw new Error('审计密钥必须是 32 字节 hex');
  const key = Buffer.from(keyHex, 'hex');
  fs.mkdirSync(require('path').dirname(logFile), { recursive: true });

  function lastHash() {
    try {
      const lines = fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean);
      if (!lines.length) return '0'.repeat(64);
      return JSON.parse(lines[lines.length - 1]).hash || '0'.repeat(64);
    } catch { return '0'.repeat(64); }
  }

  function append(entry) {
    const prev = lastHash();
    const rec = {
      seq: Date.now(),
      ts: new Date().toISOString(),
      actor: String(entry.actor || 'unknown'),
      action: String(entry.action || 'unknown'),
      ok: !!entry.ok,
      detail: entry.detail === undefined ? null : entry.detail,
      prev,
    };
    const canonical = prev + '|' + JSON.stringify({
      seq: rec.seq, ts: rec.ts, actor: rec.actor, action: rec.action, ok: rec.ok, detail: rec.detail,
    });
    rec.hash = crypto.createHmac('sha256', key).update(canonical).digest('hex');
    fs.appendFileSync(logFile, JSON.stringify(rec) + '\n');
    return rec;
  }

  function verifyChain() {
    let prev = '0'.repeat(64), count = 0;
    const lines = fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean) : [];
    for (const line of lines) {
      let rec;
      try { rec = JSON.parse(line); } catch { return { ok: false, brokenAt: count, reason: 'JSON 解析失败' }; }
      if (rec.prev !== prev) return { ok: false, brokenAt: count, reason: 'prev 链断裂' };
      const canonical = prev + '|' + JSON.stringify({
        seq: rec.seq, ts: rec.ts, actor: rec.actor, action: rec.action, ok: rec.ok, detail: rec.detail,
      });
      const expect = crypto.createHmac('sha256', key).update(canonical).digest('hex');
      if (expect !== rec.hash) return { ok: false, brokenAt: count, reason: 'hash 不匹配' };
      prev = rec.hash; count++;
    }
    return { ok: true, count };
  }

  return { append, verifyChain, lastHash };
}

module.exports = { createAudit };
