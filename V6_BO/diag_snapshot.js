// -*- coding: utf-8 -*-
// 量化看盘·数据源 自检快照（只读聚合）
// 经 server.js 的 /api/diag 暴露，供本机 curl / 已登录设备查看退避与降级观测。
// 设计：纯函数、只读、任何一步失败都不崩，只把错误记进对应字段。
const fs = require('fs');
const path = require('path');

function buildSelfCheck(em) {
  const snap = { ok: true, at: Date.now(), ts: null, backoff: null, dayGuard: null, financial: null };
  snap.ts = new Date(snap.at).toISOString();
  try {
    snap.backoff = (em && typeof em.backoffStats === 'function') ? em.backoffStats() : null;
    if(snap.backoff?.error)snap.backoff={error:'market-backoff-unavailable'};
  } catch { snap.backoff = {error:'market-backoff-unavailable'}; }
  try {
    // Keep original correction evidence on its private owner. This shared
    // readout never needs the lists of watched symbols or original prices.
    const guard=em?.dayGuardStats?.();
    if(guard?.error)snap.dayGuard={error:'daily-guard-unavailable'};
    else if(guard&&typeof guard==='object'&&!Array.isArray(guard)){
      snap.dayGuard={};
      for(const key of ['dropped','rebuilt','appended','adjMismatch','unverified','noSnap']){
        const v=guard[key];
        snap.dayGuard[key]=Number.isSafeInteger(v)&&v>=0?v:null;
      }
      const t=guard.lastAt;
      snap.dayGuard.lastAt=Number.isSafeInteger(t)&&t>0&&t<=snap.at?t:null;
    }
  } catch { snap.dayGuard = {error:'daily-guard-unavailable'}; }
  // 财报季（只读 external_data.json；失败不崩）
  try {
    const f = path.join(__dirname, 'external_data.json');
    if (fs.existsSync(f)) {
      const j = JSON.parse(fs.readFileSync(f, 'utf8'));
      const fin = j && j.items && j.items.financials;
      // mergeExt may carry an old financial section through a newer
      // refresh of unrelated sections. Only expose this section's clocks.
      if (fin?.error) snap.financial = {error:'financial-source-unavailable'};
      else if (fin && typeof fin === 'object' && !Array.isArray(fin)) {
        snap.financial = {
          updated: typeof fin.updated === 'string' ? fin.updated : null,
          receivedAt: Number.isSafeInteger(fin.receivedAt) && fin.receivedAt > 0 && fin.receivedAt <= snap.at ? fin.receivedAt : null,
          season: fin.reportSeason ?? null,
          total: Number.isSafeInteger(fin.total) && fin.total >= 0 ? fin.total : null,
          stale: fin.stale === true,
          source: fin.source === 'eastmoney' ? fin.source : null
        };
      }
    }
  } catch (e) { snap.financial = { error: 'financial-archive-unavailable' }; }
  // ok must reflect section failures/missing source, never stay恒绿.
  snap.ok = Boolean(snap.backoff && !snap.backoff.error && snap.dayGuard && !snap.dayGuard.error && !(snap.financial && snap.financial.error));
  return snap;
}

module.exports = { buildSelfCheck };
