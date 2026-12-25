import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {manualHoldingRows,MANUAL_HOLDINGS_DISCLAIMER,MANUAL_UNJUDGED} from '../public/nova/risk-workbench-view.mjs';
import {reviewDigestReadout} from '../public/nova/close-review.js';
import {settingsCacheReadout,modelCapacityReadout,DEVICE_PHONE_NOTE} from '../public/nova/operations.js';

const here=path.dirname(fileURLToPath(import.meta.url));
const read=name=>fs.readFileSync(path.join(here,'../public/nova',name),'utf8');

test('manual holdings expand per stock; missing four-piece items stay unjudged',()=>{
  const rows=manualHoldingRows({status:'evaluated',
    positions:[{symbol:'002559',name:'样本',cost:7.91,shares:5600,weightPct:80,price:7.82,
      drawdownFromCostPct:-1.14,quoteStatus:'recent-provider-unverified'},
      {symbol:'600000',cost:10,shares:100,weightPct:null,price:null,drawdownFromCostPct:null,
      positionLimitPct:30,invalidationPrice:9.2,stopPrice:9,maxRiskPct:8}],
    alerts:[{symbol:'002559',severity:'warning',message:'集中度提醒',evidence:'user-declared-weight'}]});
  assert.equal(rows.length,2);
  assert.match(rows[0].cost,/7\.91/);
  assert.match(rows[0].price,/7\.82/);
  assert.match(rows[0].pnl,/-504|-1\.14%/);
  assert.match(rows[0].pnl,/申报成本推导，未含费/);
  assert.match(rows[0].weight,/80.*申报/);
  // Backend gave no four-piece fields for row 0: each stays unjudged, never invented.
  for(const key of ['positionLimit','invalidation','stop','maxRisk'])
    assert.equal(rows[0][key],MANUAL_UNJUDGED,key);
  assert.deepEqual(rows[0].alerts,['集中度提醒']);
  // Missing quote/weight stay unjudged; present four-piece fields show values.
  assert.equal(rows[1].price,MANUAL_UNJUDGED);
  assert.equal(rows[1].pnl,MANUAL_UNJUDGED);
  assert.equal(rows[1].weight,MANUAL_UNJUDGED);
  assert.match(rows[1].positionLimit,/30/);
  assert.match(rows[1].invalidation,/9\.2/);
  assert.match(rows[1].stop,/9/);
  assert.match(rows[1].maxRisk,/8/);
  assert.match(MANUAL_HOLDINGS_DISCLAIMER,/申报≠正式成交.*不并入模拟盘/);
  const source=read('risk-workbench-view.mjs');
  assert.match(source,/manualHoldingsPanel\(report,ctx\)/);
  assert.match(source,/与模拟盘分开呈现/);
});

test('review digest readout distinguishes pending, log, failure; accepted is not delivered',()=>{
  assert.match(reviewDigestReadout({ok:true,pending:true,note:'计算中'},null).text,/受理≠送达/);
  assert.match(reviewDigestReadout({ok:false,error:'数据未就绪'},null).text,/生成失败：数据未就绪/);
  const log=reviewDigestReadout(null,[
    {title:'═══ 📊 每日复盘 ═══',status:'⏳ 复盘计算中',ts:1000},
    {title:'═══ 📊 每日复盘 ═══',status:'✅ 已发送',note:'网关受理',ts:2000}]);
  assert.match(log.text,/已发送/);
  assert.match(log.text,/受理≠手机送达，未取得设备回执/);
  assert.match(reviewDigestReadout(null,[]).text,/未判定 · 待补/);
  const source=read('close-review.js');
  // Entry is click + second confirmation only; no auto POST on render.
  assert.match(source,/data-review-digest-generate|reviewDigestGenerate/);
  assert.match(source,/确认生成并推送/);
  assert.match(source,/ctx\.role==='edit'/);
  assert.equal((source.match(/ctx\.api\('\/api\/review-digest'/g)||[]).length,1); // only confirm handler POSTs
  assert.match(source,/method:'POST',body:\{\}/);
  assert.match(source,/\/api\/push-log\?n=50/);
});

test('settings cache counts only from capabilities fields; model capacity is declared read-only',()=>{
  const rows=new Map(settingsCacheReadout({ok:true,memoryKlineCount:12,diskKlineCountAtMost100:100,
    capabilities:{uploadScan:true,uploadLedger:false,memoryCacheScan:true,diskCacheScan:null,
      diskCacheLedger:true,liveProviderVerified:false}}));
  assert.equal(rows.get('内存 K 线条目'),'12');
  assert.match(rows.get('磁盘证券文件'),/至少 100/);
  assert.match(rows.get('磁盘扫描 / 磁盘账本能力'),/未判定 · 待补 \/ 可用/);
  assert.match(new Map(settingsCacheReadout(null)).get('缓存与磁盘'),/未判定 · 待补/);
  assert.match(modelCapacityReadout({result:{capacity:{active:1,maxWorkers:4,paused:false}}}),
    /声明值 · 只读口径.*1 \/ 4.*非实际主机容量/);
  assert.match(modelCapacityReadout(null),/声明值 · 只读口径）：未判定 · 待补/);
  const source=read('operations.js');
  assert.match(source,/ctx\.navigate\('lab','backtest\?focus=cache'\)/);
  assert.match(source,/createThemePreference\(document\.documentElement/);
  assert.match(source,/settingsExtras\(ctx\)/);
});

test('feishu receipt wording and device/phone explanation state are explicit',()=>{
  assert.match(DEVICE_PHONE_NOTE,/无短信验证.*不向手机号发送短信验证码/);
  assert.match(DEVICE_PHONE_NOTE,/无法验证号码所有权/);
  const source=read('operations.js');
  assert.match(source,/网关受理≠手机送达，未取得设备回执不称已送达/);
  assert.match(source,/网关受理≠设备送达 · 未取得设备回执/);
  assert.match(source,/设备管理与手机绑定说明/);
  assert.match(source,/无短信验证：本系统不向该号码发送短信验证码/);
  // Delivery tracking panel is retained.
  assert.match(source,/panel\('投递追踪'/);
});

test('new panels stay in normal flow and are not last-card spacers (bottom nav is global)',()=>{
  const ops=read('operations.js'),risk=read('risk-workbench-view.mjs'),close=read('close-review.js');
  // None of the added panels is the final node of its view, so their buttons
  // never sit at the very bottom edge under the fixed dock; reachability of
  // the true last card relies on the global .fy-main bottom padding.
  assert.match(ops,/controlsPanel,settingsExtras\(ctx\),scope/);
  assert.match(risk,/manualHoldingsPanel\(report,ctx\),\s*\n\s*riskRuntimePanel\(report\)/);
  assert.match(close,/view\.append\(header,reviewDigestPanel\(ctx\),nav,cards/);
  for(const source of [ops,risk,close]){
    assert.doesNotMatch(source,/data-bottom-spacer|fy-bottom-spacer/);
  }
});
