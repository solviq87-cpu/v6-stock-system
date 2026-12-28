// 423条第二轮独立复查整改回归（Muse自查，不依赖API结论）
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {formatField} from '../public/nova/muse-wiring-batch1.mjs';
import {planCardQuery,EDIT_ONLY_ROUTES} from '../public/nova/muse-wiring-cards.mjs';
import {turnoverEvidenceView} from '../public/nova/muse-wiring-batch11.mjs';
test('formatField不显Infinity与[object Object]',()=>{
 assert.equal(formatField(Infinity),'—');assert.equal(formatField(-Infinity),'—');
 assert.equal(formatField({a:1}),'—');assert.equal(formatField([1,2]),'—');
 assert.equal(formatField(0),'0');});
test('push-log与lock/phone为编辑路由，查看者零请求',()=>{
 assert.ok(EDIT_ONLY_ROUTES.has('/api/push-log'));assert.ok(EDIT_ONLY_ROUTES.has('/api/lock/phone'));
 const plan=planCardQuery('C11',{},'view');
 assert.ok(!plan.requests.some(r=>r.path==='/api/push-log'));
 assert.ok(plan.skipped.some(r=>r.path==='/api/push-log'));});
test('换手证据角色命名统一edit',()=>{
 const payload={result:{code:'300470',tradeDate:'2026-12-18',scope:'szse-turnover',researchOnly:true,
  canTrade:false,canTrain:false,canNotify:false,evaluations:[],
  evidence:{code:'300470',source:'tencent',turnoverStatus:'consistent',turnoverPct:1,
   capital:{code:'300470',tradeDate:'2026-12-18',source:'szse',scope:'szse-a-share-list',
    comparison:'consistent',canTrade:false,canNotify:false,canTrain:false,
    sourceHash:'a'.repeat(64),volumeShares:100,floatShares:10000,receivedAt:1,recomputedTurnover:1}}}};
 assert.ok(turnoverEvidenceView(payload,{code:'300470',date:'2026-12-18',role:'edit'}).importAction);
 assert.equal(turnoverEvidenceView(payload,{code:'300470',date:'2026-12-18',role:'view'}).importAction,null);});
test('预览第二轮守卫：无硬编码editor/串股过滤/编辑路由守卫/代次',()=>{
 const html=fs.readFileSync(new URL('../public/nova/muse-wiring-preview.html',import.meta.url),'utf8');
 assert.ok(!html.includes("role:'editor'"));
 assert.ok(html.includes('hitReasons(m).filter(h=>h.code===c)'));
 assert.ok(html.includes('editOnly15')&&html.includes('role14'));
 assert.ok(html.includes('beginSec')&&html.includes('curSec'));});
