import versions from './versioned-source.cjs';
// WB-111: Phoenix handoff《A股复盘工作台-技术交接-完整版-20261224.txt》对照。
// 凤凰 sealRatio = fund/ltsz*100（封单占流通市值 %）；绯曜四池同源观测已由
// src/core/public-market-context.js parsePool 映射为 sealedFundsCny / floatCapCny，
// 到 public/nova/close-review.js cloudReport 后已有 sealAmount / floatCap，
// 但原「涨停原因」逐股只读明细只列 8 项，缺这两项的消费链末端。
// 本测试驱动真实 cloudReport 与新增纯门，不触网络/定时器/写入/新卡。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import * as closeReview from '../public/nova/close-review.js';
const {cloudReport}=closeReview;
// Namespace access keeps the HEAD (no new readout) state a red assertion about
// the missing strict gate instead of an ESM link error.
const sealFloatCapRatioPct=(...args)=>{
 assert.equal(typeof closeReview.sealFloatCapRatioPct,'function','WB-111 需要提供独立可测的封单/流通市值严格门纯函数');
 return closeReview.sealFloatCapRatioPct(...args);
};
const sealFloatCapFacts=(...args)=>{
 assert.equal(typeof closeReview.sealFloatCapFacts,'function','WB-111 需要提供独立可测的只读明细纯函数');
 return closeReview.sealFloatCapFacts(...args);
};
const require=createRequire(import.meta.url);
const ROOT=path.resolve(fileURLToPath(new URL('../',import.meta.url)));
const SOURCE=fs.readFileSync(new URL('../public/nova/close-review.js',import.meta.url),'utf8');
const {diagnosticImplementationManifest,SEEDS}=require('../src/core/evolution-diagnostic-version');
const {buildSignalRuleSourceManifest}=require('../src/core/signal-rule-manifest');
const DAY='2026-11-19';
// 凤凰交接 2.1 真实样本 002212 天融信：fund 封单金额 214427983 元。
const SEAL=214427983;
const RECORD={symbol:'002212',name:'天融信',price:7.7,changePct:10,amountCny:5e8,industry:'软件',
 firstSealTime:'092500',lastSealTime:'092500',breakCount:0,sealedFundsCny:SEAL,
 consecutiveLimits:1,turnoverPct:4.38,floatCapCny:5e9};
const supplement=()=>({day:DAY,sealed:{complete:true,tradeDate:DAY,totalCount:1,records:[RECORD]}});
const report=()=>cloudReport({closeSession:{day:DAY}},supplement());

test('真实消费链：四池字段经 cloudReport 到达复盘逐股明细，两项只读回显与凤凰口径一致',()=>{
 const view=report();
 assert.equal(view.rows.length,1);
 const row=view.rows[0];
 assert.equal(row.code,'002212');
 assert.equal(row.sealAmount,SEAL,'封单金额来自 sealedFundsCny');
 assert.equal(row.floatCap,5e9,'流通市值来自 floatCapCny');
 assert.ok(Math.abs(sealFloatCapRatioPct(row)-100*SEAL/5e9)<1e-9);
 assert.deepEqual(sealFloatCapFacts(row),[['流通市值','50.00 亿'],['封单 / 流通市值','4.29%']]);
 // 既有 cloudReport 合同逐字不变：8 项旧明细字段、tags、统计与拒绝状态未被改写
 // WB-20261225-117-A：tshare 真实总市值独立接线，cloudReport 规范视图新增 totalCap 单键。
 assert.deepEqual(Object.keys(row).sort(),['amount','breakCount','code','firstSeal','floatCap','flowSource',
  'lastSeal','level','mainInflow','name','reason','reasonSource','reasonUrl','sector','sealAmount','tags','totalCap','turnover'].sort());
 assert.equal(view.stats[0][0],'涨停');
 assert.equal(view.promotion,undefined);
 assert.equal(view.poolRejections,null);
});

test('严格门正例：有限正流通市值 + 有限非负封单，0~100% 边界内才计算',()=>{
 assert.equal(sealFloatCapRatioPct({floatCap:1e8,sealAmount:0}),0);
 assert.equal(sealFloatCapRatioPct({floatCap:1e8,sealAmount:1e8}),100);
 assert.ok(Math.abs(sealFloatCapRatioPct({floatCap:1e9,sealAmount:2.5e7})-2.5)<1e-9);
 assert.deepEqual(sealFloatCapFacts({floatCap:1e8,sealAmount:0}),[['流通市值','1.00 亿'],['封单 / 流通市值','0.00%']]);
});

test('严格门负例：缺失/非法/负/零市值/超范围一律 null，不补零、不拿成交额或总市值代入',()=>{
 const bad=[null,undefined,{},{floatCap:0,sealAmount:SEAL},{floatCap:-1,sealAmount:SEAL},
  {floatCap:'5e9',sealAmount:SEAL},{floatCap:NaN,sealAmount:SEAL},{floatCap:Infinity,sealAmount:SEAL},
  {floatCap:5e9},{floatCap:5e9,sealAmount:null},{floatCap:5e9,sealAmount:'214427983'},
  {floatCap:5e9,sealAmount:-1},{floatCap:5e9,sealAmount:NaN},{floatCap:5e9,sealAmount:Infinity},
  {floatCap:5e9,sealAmount:6e9}];
 for(const row of bad){
  assert.equal(sealFloatCapRatioPct(row),null,JSON.stringify(row));
  const facts=sealFloatCapFacts(row);
  assert.equal(facts.length,2);
  assert.equal(facts[1][1],'—','比值缺失不得显示 0 或补零');
 }
 assert.equal(sealFloatCapFacts(null)[0][1],'—','流通市值缺失不补零');
 // 成交额 / 总市值等其它字段绝不代入流通市值口径
 const mixed={floatCap:5e9,sealAmount:SEAL,amountCny:1e12,totalCap:1e8};
 assert.equal(sealFloatCapRatioPct(mixed),100*SEAL/5e9);
 assert.equal(sealFloatCapFacts(mixed)[0][1],'50.00 亿');
});

test('源码门：纯追加、既有八项与渲染顺序逐字保留，固定口径标注且无 3% 承诺',()=>{
 assert.match(SOURCE,/export function sealFloatCapRatioPct\(row\)/);
 assert.match(SOURCE,/export function sealFloatCapFacts\(row\)/);
 assert.match(SOURCE,/\['成交额',money\(chosen\.amount\)\],\['封单金额',money\(chosen\.sealAmount\)\],\.\.\.sealFloatCapFacts\(chosen\),/);
 assert.match(SOURCE,/\['主力净额',money\(chosen\.mainInflow\)\]/);
 assert.match(SOURCE,/\.filter\(\(\[,value\]\)=>value!=='—'\)\.map\(\(\[label,value\]\)=>h\('div',\{\},h\('dt',\{\},label\),h\('dd',\{\},value\)\)\)\)/);
 for(const old of ["['连板高度',levelName(chosen.level)]","['首次封板',chosen.firstSeal||'—']",
   "['最后封板',chosen.lastSeal||'—']","['开板次数',count(chosen.breakCount,' 次')]",
   "['换手率',finite(chosen.turnover)?format(chosen.turnover,2)+'%':'—']"])
  assert.ok(SOURCE.includes(old),'既有明细逐字保留 '+old);
 assert.match(SOURCE,/沪深主板总市值偏好 50 至 300 亿元，区间外不因此剔除，不与流通市值混用/);
 assert.match(SOURCE,/'data-seal-float-cap-note':true/);
 // 禁止固定 3% 亏损承诺与缺失补零
 const added=SOURCE.slice(SOURCE.indexOf('const rate='),SOURCE.indexOf('export function cloudReport'));
 assert.doesNotMatch(added,/计划亏损|固定\s*3%|3%\s*亏损|亏损\s*3%|\|\|0|\?\?0|:0[,;]/);
 assert.doesNotMatch(added,/fetch\(|setTimeout|setInterval|XMLHttpRequest|localStorage|innerHTML|canTrade:\s*true|canNotify:\s*true/);
 assert.equal((added.match(/card\(/g)||[]).length,0,'不重复建卡');
});

test('口径边界：九项评分未作为正式准入，总市值口径不与流通市值混用',()=>{
 const note=SOURCE.slice(SOURCE.indexOf('const SEAL_FLOAT_CAP_NOTE'),SOURCE.indexOf('export function cloudReport'));
 assert.match(note,/只读描述性比值/);
 assert.match(note,/只使用流通市值口径/);
 assert.match(note,/沪深主板总市值偏好 50 至 300 亿元，区间外不因此剔除/);
 assert.match(note,/不与流通市值混用/);
 assert.match(note,/不等于可成交性、收益或风险认证/);
 assert.doesNotMatch(note,/能干|晋级|可买入|已验证|胜率/);
});

test('诊断闭包与名单冻结：落点 OUT 闭包，四名单与指纹不变',()=>{
 const m=diagnosticImplementationManifest({root:ROOT});
 versions.verifyCurrent(m);
 {
   const m = versions.historical().diagnostic;
   assert.equal(m.files.length,456);
   assert.equal(m.fingerprint,'76a314100881122a910b5ebcb36934b4e593bdc7340b5bb0b68292c8a0eaa525');
 }
 assert.equal(m.files.some(f=>String(f.path).includes('public/nova/close-review.js')),false);
 assert.equal(SEEDS.length,26);
 const s=buildSignalRuleSourceManifest(ROOT);
 assert.equal(s.status,'complete');
 assert.equal(s.files.length,25);
 assert.equal(s.files.some(f=>String(f.path).includes('close-review.js')),false);
});

test('复盘同股同日仍不得把两个批次的封单与流通市值拼成比值',()=>{
 const old={code:RECORD.symbol,tradeDate:DAY,sealAmount:SEAL};
 const state={closeSession:{day:DAY},review:{date:DAY,items:[old]}};
 const receipt=supplement();
 receipt.sealed.records=[{...RECORD,sealedFundsCny:null}];
 const row=cloudReport(state,receipt).rows[0];
 assert.equal(row.floatCap,5e9);
 assert.equal(row.sealAmount,null);
 assert.equal(sealFloatCapRatioPct(row),null);
 receipt.sealed.records[0].sealedFundsCny=0;
 const zero=cloudReport(state,receipt).rows[0];
 assert.equal(zero.sealAmount,0);
 assert.equal(sealFloatCapRatioPct(zero),0);
 const rejected={...receipt,poolRejections:{day:DAY,sealed:true}};
 assert.equal(cloudReport(state,rejected).rows.length,0);
});
