// 运行状态/健康卡正文业务口径：数据状态/来源/更新时间/异常原因，
// 工程措辞（回执/验收/台账）只保留在可展开的原始字段对照详情中。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {runtimeRecordSummary} from '../public/nova/operations.js';
import {cardDataSummary,fieldStateLabel,readCardEvidence} from '../public/nova/card-audit.mjs';

const nova=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../public/nova');
const ops=fs.readFileSync(path.join(nova,'operations.js'),'utf8');
const audit=fs.readFileSync(path.join(nova,'card-audit.mjs'),'utf8');
const diagnostics=ops.slice(ops.indexOf('function diagnostics(ctx){'));

test('runtime record summary counts present/missing without zero-filling',()=>{
 assert.deepEqual(runtimeRecordSummary([['a','后台任务',{}],['b','跳过记录',null],['c','扫描进度',0]]),
  {total:3,present:2,missing:['跳过记录']});
 assert.deepEqual(runtimeRecordSummary([]),{total:0,present:0,missing:[]});
});

test('card data summary never counts pending/abnormal cards as normal',()=>{
 const cards=[
  {issues:0,fields:[{state:'ok'}]},
  {issues:0,fields:[{state:'ok',empty:true}]},
  {issues:0,fields:[{state:'stale'}]},
  {issues:2,fields:[{state:'ok'}]},
  {issues:0,fields:[]}];
 assert.deepEqual(cardDataSummary(cards),{total:5,abnormal:2,normal:3});
 assert.equal(fieldStateLabel('ok'),'数据正常');
 assert.equal(fieldStateLabel('stale'),'数据已过期');
 assert.equal(fieldStateLabel(undefined),'待确认');
});

test('diagnostics body uses business wording; engineering terms stay in details',()=>{
 for(const text of ['运行状态摘要','数据来源：','更新时间 ','异常组件','数据缺口',
  '通知通道状态','行情来源状态','当前设备连接状态','任务与扫描记录',
  '重新读取行情来源状态','跳过记录'])
  assert.ok(diagnostics.includes(text),text);
 for(const text of ["panel('后端原始运行回执'","panel('配置与私密通道健康'",
  "panel('行情请求与排队'","panel('当前设备通信诊断'",'跳过台账','采集回执',
  '运行回执非正常项','外部待验条件','原证据缺口'])
  assert.ok(!diagnostics.includes(text),text);
 // 原始字段对照仍在详情入口中可追溯，不删业务数据。
 for(const id of ['components','gaps','v3-requirements','dtl-receipts','worker-admission','transport'])
  assert.ok(diagnostics.includes("'data-readiness-detail':'"+id+"'"),id);
});

test('twelve runtime records merge into one summary panel with detail entries',()=>{
 assert.ok(diagnostics.includes("'data-diagnostic-field':key"));
 assert.ok(diagnostics.includes('数据状态：\'+recordSummary.present'));
 assert.ok(!diagnostics.includes('fields.map(([key,title])=>panel(title'));
});

test('card audit body uses data-status wording with summary before details',()=>{
 for(const text of ['卡片数据状态','数据状态汇总：共 ','数据来源与异常原因','逐项数据状态',
  '数据正常 ','异常原因在各卡详情中'])
  assert.ok(audit.includes(text),text);
 for(const text of ['业务卡片数据核验','正式验收单独核对','回包未通过','无逐字段契约','已见字段'])
  assert.ok(!audit.includes(text),text);
});

test('Phoenix audit explains missing native receipts without accepting them or reflecting server text',async()=>{
 const replies={
  '/api/auction-review':{status:200,body:{ok:false,status:'archive-unavailable',code:'600884',date:'20261222',error:'private-note'}},
  '/api/close-review-evidence':{status:503,body:{ok:false,error:'公开渠道尚未返回这一天的收盘回执'}},
  '/api/reference-indexes':{status:200,body:{ok:false,source:'tencent-qt',items:{},missing:['sh','sz','cyb','kc50'],canTrade:false,verifiedLive:false,error:'private-note'}},
  '/api/research/public-sectors':{ok:true,result:{schemaVersion:1,status:'not-observed',selectionRequired:true,canTrade:false}}
 };
 async function read(){
  const api=async url=>{
   if(url==='/api/state')return {sessionRole:'edit',authenticated:true,snapshotSchemaVersion:1,dashboard:{},marketClock:{day:'2026-12-22',trading:false,openDay:true}};
   const row=replies[url.split('?')[0]];
   if(row.status)throw Object.assign(Error('private-note'),row);
   return row;
  };
  const {cards}=await readCardEvidence({api,role:'edit',code:'600884',signal:new AbortController().signal,onlyPaths:Object.keys(replies)});
  const issues=Object.fromEntries(cards.flatMap(c=>c.routes.filter(r=>Object.hasOwn(replies,r.path)).map(r=>[r.path,r.reason])));
  assert.doesNotMatch(JSON.stringify(issues),/已读取|private-note/);
  assert.equal(cardDataSummary(cards).normal,0);
  return issues;
 }
 const first=await read();
 assert.match(first['/api/auction-review'],/600884.*2026-12-22.*竞价.*不能判定/);
 assert.match(first['/api/close-review-evidence'],/^HTTP 503 · 2026-12-22.*收盘/);
 assert.match(first['/api/reference-indexes'],/指数.*核实/);
 assert.match(first['/api/research/public-sectors'],/未选择板块/);
 replies['/api/auction-review'].body.code='000001';
 replies['/api/close-review-evidence'].body.error='private-note';
 replies['/api/reference-indexes'].status=403;
 const other=await read();
 assert.equal(other['/api/auction-review'],'业务条件未满足');
 assert.equal(other['/api/close-review-evidence'],'HTTP 503');
 assert.equal(other['/api/reference-indexes'],'HTTP 403');
});
