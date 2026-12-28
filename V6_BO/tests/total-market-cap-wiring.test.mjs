import versions from './versioned-source.cjs';
// WB-20261225-117-A: tshare 真实总市值接线（用户裁决 6=A + 指纹/名单单独裁决 A）。
// 合法来源：同一东财四池响应的 tshare（总市值），与 ltsz（流通市值）严格分离。
// 完整链：em.js fetchZTPool → S.ztPool → server.js items；public-market-context.js
// parsePool → relay-close-review / shortline-v6-data → close-review.js 逐股只读明细。
// 不补零、不混用、不改正式阈值、不新增第二套引擎/卡片/接口。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import * as closeReview from '../public/nova/close-review.js';
const {cloudReport}=closeReview;
const totalCapFacts=(...args)=>{
 assert.equal(typeof closeReview.totalCapFacts,'function','需要提供独立可测的总市值只读明细纯函数');
 return closeReview.totalCapFacts(...args);
};
const require=createRequire(import.meta.url);
const ROOT=path.resolve(fileURLToPath(new URL('../',import.meta.url)));
const REPO=path.dirname(ROOT);
const read=file=>fs.readFileSync(path.join(ROOT,file),'utf8');
const SOURCES={
 'em.js':read('em.js'),
 'src/core/public-market-context.js':read('src/core/public-market-context.js'),
 'server.js':read('server.js'),
 'src/core/relay-close-review.js':read('src/core/relay-close-review.js'),
 'src/research/shortline-v6-data.js':read('src/research/shortline-v6-data.js'),
 'public/nova/close-review.js':read('public/nova/close-review.js')
};
const {diagnosticImplementationManifest,SEEDS}=require('../src/core/evolution-diagnostic-version');
const {buildSignalRuleSourceManifest}=require('../src/core/signal-rule-manifest');
const {fetchReviewLimitPool}=require('../src/core/public-market-context');
const FINGERPRINT='76a314100881122a910b5ebcb36934b4e593bdc7340b5bb0b68292c8a0eaa525';
// 凤凰轮 server.js 接线（5d7527f1/60f5180d，signal FILES(25) 名单内）后按既有
// 机制一次同步 signal 常量；历史证据 JSON 保留原值。闭包 FINGERPRINT 内容未变不改。
const SIGNAL_FINGERPRINT='c39f3884a1ee7275944a88556a954baca9e4ce96bf44cb83b366d96f60e1513e';
const DAY='2026-11-19';
const FLOAT=5e9,TOTAL=1.2e10;
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const now=Date.parse('2026-11-16T10:00:00+08:00');
class Clock extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
function fn(source,name){const start=source.indexOf('function '+name+'(');assert.ok(start>=0,name);return source.slice(source.slice(start-6,start)==='async '?start-6:start,source.indexOf('\n}',start)+2);}
function pool(payload,ths=[]){
 const c=vm.createContext({Date:Clock,EMX:'https://push2ex.eastmoney.com',get:async()=>payload,curlGet:async()=>payload,
  fetchZTPoolThs:async()=>ths,_srcWarn(){},require:require('node:module').createRequire(path.join(ROOT,'em.js'))});
 vm.runInContext(fn(SOURCES['em.js'],'fetchZTPool'),c);return c.fetchZTPool;
}
const emWire=(extra={})=>({data:{qdate:'20261113',pool:[{c:'600000',n:'样本',p:11000,zdp:10,...extra}]}});
const sealed=extra=>({rc:0,data:{qdate:'20261119',tc:1,pool:[{c:'002212',hs:'9.5',ltsz:FLOAT,...extra}]}});
const supplement=extra=>({day:DAY,sealed:{complete:true,tradeDate:DAY,totalCount:1,records:[{symbol:'002212',name:'天融信',price:7.7,
 changePct:10,amountCny:5e8,industry:'软件',firstSealTime:'092500',lastSealTime:'092500',breakCount:0,sealedFundsCny:214427983,
 consecutiveLimits:1,turnoverPct:4.38,floatCapCny:FLOAT,...extra}]}});

test('1·真实消费链：tshare 经两条四池映射与逐字段挑选到达逐股只读明细',async()=>{
 // ① em.js 主池：ltsz → floatCap，tshare → totalCap，两者独立
 const [row]=await pool(emWire({ltsz:FLOAT,tshare:TOTAL}))('20261113');
 assert.equal(row.floatCap,FLOAT);
 assert.equal(row.totalCap,TOTAL);
 assert.notEqual(row.totalCap,row.floatCap,'总市值不得等于/冒充流通市值');
 // ② 收盘复盘四池：floatCapCny / totalCapCny 独立
 const review=await fetchReviewLimitPool(DAY,'sealed',async()=>({json:sealed({tshare:TOTAL})}));
 assert.equal(review.records[0].floatCapCny,FLOAT);
 assert.equal(review.records[0].totalCapCny,TOTAL);
 // ③ cloudReport 规范视图 + 只读明细
 const view=cloudReport({closeSession:{day:DAY}},supplement({totalCapCny:TOTAL}));
 assert.equal(view.rows.length,1);
 const chosen=view.rows[0];
 assert.equal(chosen.floatCap,FLOAT);
 assert.equal(chosen.totalCap,TOTAL);
 assert.deepEqual(totalCapFacts(chosen),[['总市值','120.00 亿']]);
 // 既有 17 键合同 + 唯一新增 totalCap 键，封单/流通市值纯函数逐字未变
 assert.deepEqual(Object.keys(chosen).sort(),['amount','breakCount','code','firstSeal','floatCap','flowSource',
  'lastSeal','level','mainInflow','name','reason','reasonSource','reasonUrl','sector','sealAmount','tags','totalCap','turnover'].sort());
 assert.equal(view.stats[0][0],'涨停');
 assert.equal(view.promotion,undefined);
 assert.equal(view.poolRejections,null);
});

test('2·严格门负例：缺失/非法/零/负 tshare 不补零、不拿流通市值代入',async()=>{
 for(const v of [null,undefined,'','   ',false,'-',-1,Infinity,'0x00',{},[],0,'0']){
  const [r]=await pool(emWire({ltsz:FLOAT,tshare:v}))('20261113');
  assert.equal(r.totalCap===TOTAL,false,'主池 tshare='+JSON.stringify(v));
  assert.equal(r.floatCap,FLOAT,'流通市值不受 tshare 影响');
  const missing=await fetchReviewLimitPool(DAY,'sealed',async()=>({json:sealed({tshare:v})}));
  assert.notEqual(missing.records[0].totalCapCny,TOTAL,'复盘四池 tshare='+JSON.stringify(v));
  assert.equal(missing.records[0].floatCapCny,FLOAT);
 }
 for(const row of [null,undefined,{},{floatCap:FLOAT},{totalCap:0},{totalCap:-1},{totalCap:'1.2e10'},
  {totalCap:NaN},{totalCap:Infinity},{totalCap:null},{totalCap:TOTAL,floatCap:0}]){
  const facts=totalCapFacts(row);
  const ok=finiteCap(row?.totalCap);
  assert.equal(facts.length,ok?1:0,JSON.stringify(row));
  if(ok)assert.deepEqual(facts,[['总市值','120.00 亿']]);
 }
 // 只给流通市值、不给总市值：绝不把 floatCap 当作 totalCap 展示
 const view=cloudReport({closeSession:{day:DAY}},supplement());
 assert.equal(view.rows[0].totalCap,null);
 assert.deepEqual(totalCapFacts(view.rows[0]),[]);
});
function finiteCap(v){return typeof v==='number'&&Number.isFinite(v)&&v>0;}

test('3·源码门：五处逐字段挑选纯追加，既有字段与正式阈值逐字保留',()=>{
 const em=SOURCES['em.js'],pm=SOURCES['src/core/public-market-context.js'],sv=SOURCES['server.js'],
  relay=SOURCES['src/core/relay-close-review.js'],short=SOURCES['src/research/shortline-v6-data.js'],cr=SOURCES['public/nova/close-review.js'];
 assert.match(em,/floatCap: observed\(d\.ltsz\), totalCap: observed\(d\.tshare\), turnover: observed\(d\.hs\)/);
 assert.match(pm,/floatCapCny:number\(row\.ltsz\),totalCapCny:number\(row\.tshare\)/);
 assert.match(sv,/floatCap: s\.floatCap \?\? null, totalCap: s\.totalCap \?\? null, amount: s\.amount \?\? null/);
 assert.match(relay,/totalCap:Number\.isFinite\(r\.totalCapCny\)&&r\.totalCapCny>0\?r\.totalCapCny:null/);
 assert.match(short,/floatCap:r\.floatCapCny,totalCap:r\.totalCapCny,turnover:r\.turnoverPct/);
 assert.match(cr,/turnover:row\.turnoverPct,sealAmount:row\.sealedFundsCny,floatCap:row\.floatCapCny,totalCap:row\.totalCapCny/);
 assert.match(cr,/totalCap:finite\(row\.totalCap\)&&row\.totalCap>0\?row\.totalCap:null/);
 assert.match(cr,/export function totalCapFacts\(row\)/);
 assert.match(cr,/\['成交额',money\(chosen\.amount\)\],\['封单金额',money\(chosen\.sealAmount\)\],\.\.\.sealFloatCapFacts\(chosen\),\.\.\.totalCapFacts\(chosen\),/);
 assert.match(cr,/\['主力净额',money\(chosen\.mainInflow\)\]/);
 assert.match(cr,/\.filter\(\(\[,value\]\)=>value!=='—'\)\.map\(\(\[label,value\]\)=>h\('div',\{\},h\('dt',\{\},label\),h\('dd',\{\},value\)\)\)\)/);
 for(const old of ["['连板高度',levelName(chosen.level)]","['首次封板',chosen.firstSeal||'—']",
   "['最后封板',chosen.lastSeal||'—']","['开板次数',count(chosen.breakCount,' 次')]",
   "['换手率',finite(chosen.turnover)?format(chosen.turnover,2)+'%':'—']"])
  assert.ok(cr.includes(old),'既有明细逐字保留 '+old);
 assert.match(cr,/'data-seal-float-cap-note':true/);
 // 新增段无补零/交易宣称/新卡/网络与定时器
 const added=cr.slice(cr.indexOf('const rate='),cr.indexOf('export function cloudReport'));
 assert.doesNotMatch(added,/\|\|0|\?\?0|:0[,;]/);
 assert.doesNotMatch(added,/计划亏损|固定\s*3%|亏损\s*3%|能干|晋级|可买入|已验证|胜率/);
 assert.doesNotMatch(added,/fetch\(|setTimeout|setInterval|XMLHttpRequest|localStorage|innerHTML|canTrade:\s*true|canNotify:\s*true/);
 assert.equal((added.match(/card\(/g)||[]).length,0,'不重复建卡');
 // 正式阈值/规则文件字节未改
 for(const f of ['myrules.js','analysis.js','src/core/a-share-price-limit.js','src/core/signal-rule-manifest.js'])
  assert.equal(hash(read(f)),hash(execFileSync('git',['show','HEAD:V6_BO/'+f],{cwd:REPO})),f+' 未被改写');
});

test('4·口径边界：总市值与流通市值两条独立口径，固定标注且不作为准入',()=>{
 const cr=SOURCES['public/nova/close-review.js'];
 const note=cr.slice(cr.indexOf('const SEAL_FLOAT_CAP_NOTE'),cr.indexOf('export function cloudReport'));
 assert.match(note,/只读描述性比值/);
 assert.match(note,/只使用流通市值口径/);
 assert.match(note,/沪深主板总市值偏好 50 至 300 亿元，区间外不因此剔除/);
 assert.match(note,/不与流通市值混用/);
 assert.match(note,/不等于可成交性、收益或风险认证/);
 assert.match(note,/总市值来自同一东财四池响应的 tshare/);
 assert.match(note,/两者不混用/);
 assert.doesNotMatch(note,/能干|晋级|可买入|已验证|胜率/);
});

test('5·闭包与四名单冻结：456 文件、最终指纹、signal 25 文件/complete',()=>{
 const m=diagnosticImplementationManifest({root:ROOT});
 versions.verifyCurrent(m);
 {
   const m = versions.historical().diagnostic;
   assert.equal(m.files.length,456);
   assert.equal(m.fingerprint,FINGERPRINT);
 }
 assert.equal(SEEDS.length,26);
 const count=(file,pattern)=>{
  const match=read(file).match(pattern);assert.ok(match,file);
  return match[1].split(',').filter(x=>x.trim()).length;
 };
 assert.equal(count('src/core/factor-candidate-prereg.js',/const policyFiles=\[([\s\S]*?)\];/),16);
 assert.equal(count('src/core/signal-rule-manifest.js',/const FILES=Object\.freeze\(\[([\s\S]*?)\]\.sort\(\)\)/),25);
 assert.equal(count('src/core/research-workspace.js',/const files=\[([\s\S]*?)\];/),24);
 const rules=buildSignalRuleSourceManifest(ROOT);
 assert.equal(rules.files.length,25);
 assert.equal(rules.status,'complete');
 assert.deepEqual(rules.files.map(f=>f.path),rules.files.map(f=>f.path).sort());
 assert.equal(rules.fingerprint, versions.CANDIDATE.signalFingerprint);
 {
   const rules = versions.historical().signal;
   assert.equal(rules.fingerprint,SIGNAL_FINGERPRINT);
 }
 // 接线落点在闭包内两处，四名单本身未增删
 assert.equal(m.files.some(f=>f.path==='src/core/public-market-context.js'),true);
 assert.equal(m.files.some(f=>f.path==='src/research/shortline-v6-data.js'),true);
 assert.equal(m.files.some(f=>f.path==='public/nova/close-review.js'),false);
 assert.equal(m.files.some(f=>f.path==='em.js'),false);
 assert.equal(rules.files.some(f=>f.path==='src/core/public-market-context.js'),false);
});

test('同一档案的市值偏好仅标注，区间外不移除，跨界显示不被两位小数掩盖',()=>{
 const cases=[
  [29e8,'29.00 亿',false],[50e8-1,'不足 50 亿',false],[50e8,'50.00 亿',true],
  [200e8,'200.00 亿',true],[300e8,'300.00 亿',true],[300e8+1,'超过 300 亿',false],
  [500e8,'500.00 亿',false]
 ];
 const state={closeSession:{day:DAY}};
 for(const [v,label,preferred] of cases){
  const view=cloudReport(state,supplement({totalCapCny:v,floatCapCny:15e8}));
  assert.equal(view.rows.length,1);
  const row=view.rows[0];
  assert.equal(row.floatCap,15e8);
  assert.deepEqual(totalCapFacts(row),[['总市值',label]]);
  const note=preferred?'在偏好区间内 · 仅标注':'偏好区间外 · 不排除';
  assert.deepEqual(closeReview.capPreferenceFacts(row),[['总市值偏好',note]]);
  assert.equal(closeReview.capSummary(row),'总市值 '+label+' · '+note);
 }
 assert.equal(closeReview.capSummary(cloudReport(state,supplement()).rows[0]),'');
 for(const code of ['300750','688001','920001',null]){
  assert.deepEqual(closeReview.capPreferenceFacts({code,totalCap:100e8}),[]);
 }
 assert.deepEqual(cloudReport(state,{...supplement({totalCapCny:100e8}),day:'2026-11-18'}).rows,[]);
});
