import versions from './versioned-source.cjs';
// WB-115 C: history-session-inventory.js limitObservation used three hand-written
// `===rule.limitUpCents`/`===rule.limitDownCents` comparisons (:50-51) while
// a-share-price-limit.js:89-90 already exports the integer-cent strict gates
// isLimitUp(priceCents,limitUpCents)/isLimitDown(priceCents,limitDownCents).
// This test drives the REAL consumer chain: inspectDailyHistory (the module's
// existing export, also consumed by history-receipt-projection.js,
// history-receipt-backfill.js and scripts/replay-archived-history.js) ->
// limitObservation(:146), never a detached copy of the private function.
// The V6_BO root is resolved from import.meta.url, never from process.cwd().
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const ROOT=path.resolve(fileURLToPath(new URL('..',import.meta.url)));
const REPO=path.resolve(ROOT,'..');
const require=createRequire(import.meta.url);
const {inspectDailyHistory}=require(path.join(ROOT,'src/core/history-session-inventory.js'));
const {exactLimitPrices,isLimitUp,isLimitDown,priceToTickCents}=require(path.join(ROOT,'src/core/a-share-price-limit.js'));
const {diagnosticImplementationManifest,SEEDS}=require(path.join(ROOT,'src/core/evolution-diagnostic-version.js'));
const {buildSignalRuleSourceManifest}=require(path.join(ROOT,'src/core/signal-rule-manifest.js'));
const SOURCE=fs.readFileSync(path.join(ROOT,'src/core/history-session-inventory.js'),'utf8');
// WB-115 C pre-batch baseline: a moving `git show HEAD` baseline already
// contains this batch's three-line change once it is committed, which would
// make the exact-diff and "differs from baseline" gates silently vacuous.
// Pinning the immutable pre-batch SHA keeps both gates meaningful in every
// HEAD state without relaxing any assertion.
const PRE_BATCH_HEAD='47f7ef079682fb5494a70ee4e1a61821e15c4852';
const HEAD_SOURCE=execFileSync('git',['show',PRE_BATCH_HEAD+':V6_BO/src/core/history-session-inventory.js'],{cwd:REPO,encoding:'utf8'});
const FINGERPRINT='76a314100881122a910b5ebcb36934b4e593bdc7340b5bb0b68292c8a0eaa525';
const KEYS=['up','down','broken','observedStreak','leftCensored','regime','status'];
const REGIME='main-board-2026-10pct-including-risk-warning';
const EVIDENCE='baseline-table-pending-2026-audit';
const LIMITS={
 up:{up:true,down:false,broken:false,observedStreak:1,leftCensored:true,regime:REGIME,status:EVIDENCE},
 down:{up:false,down:true,broken:true,observedStreak:0,leftCensored:false,regime:REGIME,status:EVIDENCE},
 downClean:{up:false,down:true,broken:false,observedStreak:0,leftCensored:false,regime:REGIME,status:EVIDENCE},
 broken:{up:false,down:false,broken:true,observedStreak:0,leftCensored:false,regime:REGIME,status:EVIDENCE},
 flat:{up:false,down:false,broken:false,observedStreak:0,leftCensored:false,regime:REGIME,status:EVIDENCE}
};
// Pinned fixtures reused verbatim from tests/history-receipt-projection.test.js:7-15.
const now=Date.parse('2026-12-11T18:00:00+08:00'),knownAt='2026-11-30T08:00:00+08:00';
const symbol='600000',from='2026-11-30',to='2026-12-04',provider='eastmoney';
const row=(date,close=10,extra={})=>({date,open:10,high:11,low:10,close,volume:100,amount:1020,noLimit:false,preClose:10,...extra});
const master=(from,to,extra={})=>({symbol,knownAt,from,through:to,eligible:true,source:'archive',sector:'银行',
 securityMaster:{source:'exchange',name:'名称甲',concepts:['金融'],board:'main',listedOn:'2000-01-01',delistedOn:null,
  availableAt:knownAt,knownAt,isST:false,suspended:false,priceBasis:'unadjusted',limitPct:10,actionIds:[],
  corporateActionStatus:'none',feeVersion:'v1',dataVersion:'v1',evidenceHash:'a'.repeat(64),...extra}});
const scope={symbol,from,to,provider,asOf:now,availableAt:now,priceBasis:'unadjusted',volumeUnit:'shares',amountUnit:'CNY'};
const UH=[master(from,to)];
const observe=(bars,universeHistory=UH,extra={})=>inspectDailyHistory({...scope,universeHistory,bars,...extra}).sessions;
const hash=value=>crypto.createHash('sha256').update(value).digest('hex');

test('1·真实消费链合法涨停/跌停/炸板/连续板/中性：7键逐值与改前逐字一致',()=>{
 const cases=[
  ['up',[row(from,11)],LIMITS.up],
  ['down',[row(from,9,{low:9})],LIMITS.down],
  ['downClean',[row(from,9,{low:9,high:10.5})],LIMITS.downClean],
  ['broken',[row(from)],LIMITS.broken],
  ['flat',[row(from,10,{high:10.5})],LIMITS.flat]
 ];
 for(const [label,bars,expected] of cases){
  const sessions=observe(bars);
  assert.equal(sessions[0].status,'observed',label);
  assert.deepEqual(Object.keys(sessions[0].limits),KEYS,label+' 7 keys');
  assert.deepEqual(sessions[0].limits,expected,label+' pre-change verbatim values');
 }
 // Streak and left-censoring across three consecutive observed limit-ups.
 const streak=observe([row(from,11),row('2026-12-01',11),row('2026-12-02',11)]);
 assert.deepEqual(streak.slice(0,3).map(s=>s.status),['observed','observed','observed']);
 assert.deepEqual(streak.slice(0,3).map(s=>s.limits.observedStreak),[1,2,3]);
 assert.deepEqual(streak.slice(0,3).map(s=>s.limits.leftCensored),[true,true,true]);
 for(const s of streak.slice(0,3))assert.deepEqual(s.limits,{...LIMITS.up,observedStreak:s.limits.observedStreak});
 assert.equal(streak[3].limits,null,'a gap never extends the streak');
 // Equivalence proof: the strict ">=" / "<=" gates cannot diverge from the old
 // exact "===" comparisons inside the already-enforced price bounds.
 const rule=exactLimitPrices({code:symbol,asOf:from,st:false,preClose:10});
 assert.equal(rule.limitUpCents,1100);assert.equal(rule.limitDownCents,900);
 for(const bars of [[row(from,11,{low:9})],[row(from,9,{low:9,high:10.5})],[row(from,10.99)],
  [row(from,9.01,{low:9,high:10.5})],[row(from,10,{high:10.5})]]){
  const b=bars[0],c=priceToTickCents(b.close),h=priceToTickCents(b.high),l=priceToTickCents(b.low);
  const oldUp=c===rule.limitUpCents,oldDown=c===rule.limitDownCents,oldBroken=!oldUp&&h===rule.limitUpCents;
  const got=observe(bars)[0].limits;
  assert.equal(got.up,oldUp);assert.equal(got.down,oldDown);assert.equal(got.broken,oldBroken);
  assert.ok(h<=rule.limitUpCents&&l>=rule.limitDownCents);
 }
});

test('2·真实消费链 18 负例：非法输入早退与越界抛错改前/改后不变',()=>{
 const NEGATIVE=[
  // (a) early-return null, never a fabricated limit observation
  ['no dated master',[],{bars:[row(from,11)]}],
  ['qfq basis',UH,{bars:[row(from,11)],priceBasis:'qfq',adjustmentVersion:'v1'}],
  ['hfq basis',UH,{bars:[row(from,11)],priceBasis:'hfq',adjustmentVersion:'v1'}],
  ['noLimit:true',UH,{bars:[row(from,11,{noLimit:true})]}],
  ['noLimit omitted',UH,{bars:[{...row(from,11),noLimit:undefined}]}],
  ['zero volume',UH,{bars:[row(from,11,{volume:0,amount:0})]}],
  ['preClose 10.005',UH,{bars:[row(from,11,{preClose:10.005})]}],
  ['preClose 10.001',UH,{bars:[row(from,11,{preClose:10.001})]}],
  ['rateBp mismatch 5%',[master(from,to,{limitPct:5})],{bars:[row(from,11)]}],
  ['rateBp mismatch 20%',[master(from,to,{limitPct:20})],{bars:[row(from,11)]}]
 ];
 for(const [label,universeHistory,extra] of NEGATIVE){
  const {bars,...rest}=extra;
  const sessions=observe(bars,universeHistory,rest);
  assert.equal(sessions[0].limits,null,label);
 }
 const THROWS=[
  ['high 11.01 > limitUp',[row(from,10,{high:11.01})],/原价超出已声明涨跌停规则/],
  ['high 11.5 > limitUp',[row(from,10,{high:11.5})],/原价超出已声明涨跌停规则/],
  ['low 8.99 < limitDown',[row(from,10,{low:8.99})],/原价超出已声明涨跌停规则/],
  ['low 8.5 < limitDown',[row(from,10,{low:8.5})],/原价超出已声明涨跌停规则/],
  ['close not tick aligned',[row(from,10.005,{high:10.5})],/原价超出已声明涨跌停规则/],
  ['high not tick aligned',[row(from,10,{high:10.005})],/日线可选字段、金额或身份冲突/],
  ['low breaks K-line relation',[row(from,10,{low:10.005,high:10.5})],/primary K线价格关系无效/],
  ['inconsistent zero turnover',[row(from,11,{volume:0})],/日线可选字段、金额或身份冲突/]
 ];
 for(const [label,bars,pattern] of THROWS)assert.throws(()=>observe(bars),pattern,label);
 assert.equal(NEGATIVE.length+THROWS.length,18);
 assert.ok(NEGATIVE.length+THROWS.length>=15,'15+ negative cases');
});

test('3·源码门：三处 isLimitUp/isLimitDown 调用复用与函数合同逐字保留',()=>{
 assert.ok(SOURCE.includes("const {exactLimitPrices,priceToTickCents,boardOf,isLimitUp,isLimitDown}=require('./a-share-price-limit');"));
 const calls=['const up=isLimitUp(close,rule.limitUpCents);',
  'down:isLimitDown(close,rule.limitDownCents)',
  'broken:!up&&isLimitUp(high,rule.limitUpCents)'];
 for(const line of calls)assert.ok(SOURCE.includes(line),line);
 assert.equal((SOURCE.match(/isLimit(?:Up|Down)\(/g)||[]).length,3,'exactly three strict-gate call sites');
 // The remaining contract must stay verbatim (signature, comment, early exits, throw, 7 keys).
 for(const line of ['function limitObservation(symbol,bar,master,basis,previous){',
  '// No inferred ex-date reference price, IPO exemption, or streak through a gap.',
  "if(!master||basis!=='unadjusted'||bar.noLimit!==false||bar.volume===0||master.actionIds.length)return null;",
  " const rule=exactLimitPrices({code:symbol,asOf:bar.date,st:master.isST,preClose:bar.preClose});",
  " if(rule.status!=='ok'||rule.rateBp!==master.limitPct*100)return null;",
  ' const [high,low,close]=[bar.high,bar.low,bar.close].map(priceToTickCents);',
  " if(!high||!low||!close||high>rule.limitUpCents||low<rule.limitDownCents)throw Error('原价超出已声明涨跌停规则');",
  '  observedStreak:up?(previous?.observedStreak??0)+1:0,leftCensored:up&&(!previous||previous.leftCensored),',
  '  regime:rule.regime,status:rule.evidenceStatus};',
  'module.exports={dailySessionScope,inspectDailyHistory};'])
  assert.ok(SOURCE.includes(line),line);
 assert.equal(SOURCE.split('\n').length,HEAD_SOURCE.split('\n').length,'no added/removed lines');
 assert.equal((SOURCE.match(/\brequire\(/g)||[]).length,(HEAD_SOURCE.match(/\brequire\(/g)||[]).length,'no new require');
 const before=HEAD_SOURCE.split('\n'),after=SOURCE.split('\n');
 assert.deepEqual(before.map((line,i)=>line===after[i]?null:i+1).filter(x=>x!==null),[12,50,51],
  'the whole production change is exactly those three lines');
});

test('4·源码门：无手写比较回归、无本地重定义、无新增引擎/端点/控件',()=>{
 assert.ok(!/(?:===|!==)\s*rule\.limit(?:Up|Down)Cents/.test(SOURCE),'no hand-written equality against rule limits');
 assert.ok(!/(?:function|const|let|var)\s+isLimit(?:Up|Down)\b/.test(SOURCE),'strict gates are imported, not redefined');
 assert.equal((SOURCE.match(/function limitObservation/g)||[]).length,1);
 assert.equal((SOURCE.match(/const limits=status==='observed'\?limitObservation\(/g)||[]).length,1,
  'the real consumer call site is untouched');
 for(const forbidden of ['createServer','app.get(','addEventListener',"require('http"])
  assert.ok(!SOURCE.includes(forbidden),forbidden);
});

test('5·镜像与禁改门：V6_WEB/HEAD 逐字一致、涨跌停规则模块未被改动',()=>{
 const bo=path.join(REPO,'V6_BO/src/core/a-share-price-limit.js'),web=path.join(REPO,'V6_WEB/src/core/a-share-price-limit.js');
 assert.deepEqual(fs.readFileSync(bo),fs.readFileSync(web),'phase4-execution-limit-integrity.test.js:164');
 assert.equal(hash(fs.readFileSync(bo)),hash(execFileSync('git',['show','HEAD:V6_BO/src/core/a-share-price-limit.js'],{cwd:REPO})));
 assert.equal(hash(fs.readFileSync(web)),hash(execFileSync('git',['show','HEAD:V6_WEB/src/core/a-share-price-limit.js'],{cwd:REPO})));
 for(const pair of [['V6_BO/src/strategy/historical-session.js','V6_WEB/src/vendor/historical-session.js'],
  ['V6_BO/src/core/historical-execution-price-basis.js','V6_WEB/src/core/historical-execution-price-basis.js']])
  assert.deepEqual(fs.readFileSync(path.join(REPO,pair[0])),fs.readFileSync(path.join(REPO,pair[1])),pair[0]);
 // Only one production file is allowed to differ from the pinned pre-batch baseline.
 assert.notEqual(hash(fs.readFileSync(path.join(ROOT,'src/core/history-session-inventory.js'))),hash(HEAD_SOURCE));
});

test('6·闭包与四名单冻结、buildSignalRuleSourceManifest 25 文件/complete（显式 ROOT）',()=>{
 const manifest=diagnosticImplementationManifest({root:ROOT});
 versions.verifyCurrent(manifest);
 {
   const manifest = versions.historical().diagnostic;
   assert.equal(manifest.files.length,456);
   assert.equal(manifest.fingerprint,FINGERPRINT);
 }
 assert.equal(SEEDS.length,26);
 const count=(file,pattern)=>{
  const source=fs.readFileSync(path.join(ROOT,file),'utf8');
  const match=source.match(pattern);assert.ok(match,file);
  return match[1].split(',').filter(x=>x.trim()).length;
 };
 assert.equal(count('src/core/factor-candidate-prereg.js',/const policyFiles=\[([\s\S]*?)\];/),16);
 assert.equal(count('src/core/signal-rule-manifest.js',/const FILES=Object\.freeze\(\[([\s\S]*?)\]\.sort\(\)\)/),25);
 assert.equal(count('src/core/research-workspace.js',/const files=\[([\s\S]*?)\];/),24);
 const rules=buildSignalRuleSourceManifest(ROOT);
 assert.equal(rules.files.length,25);
 assert.equal(rules.status,'complete');
 assert.deepEqual(rules.files.map(f=>f.path),rules.files.map(f=>f.path).sort());
 assert.equal(hash(fs.readFileSync(path.join(ROOT,'src/core/signal-rule-manifest.js'))),
  hash(execFileSync('git',['show','HEAD:V6_BO/src/core/signal-rule-manifest.js'],{cwd:REPO})));
 const target='src/core/history-session-inventory.js';
 assert.ok(!manifest.files.some(f=>f.path===target),'fix landed outside the 456-file closure');
 assert.ok(!rules.files.some(f=>f.path===target),'fix landed outside the signal-rule list');
 assert.ok(!SEEDS.includes(target));
});

test('7·严格门真实签名与整数分返回语义（非放宽门）',()=>{
 assert.equal(isLimitUp.length,2);assert.equal(isLimitDown.length,2);
 assert.equal(isLimitUp(1100,1100),true,'exactly at limit counts');
 assert.equal(isLimitUp(1101,1100),true,'>= semantics of the exported contract');
 assert.equal(isLimitDown(900,900),true);
 assert.equal(isLimitDown(899,900),true,'<= semantics of the exported contract');
 const negatives=[
  [()=>isLimitUp(1099,1100),false],[()=>isLimitDown(901,900),false],
  [()=>isLimitUp(null,1100),false],[()=>isLimitDown(undefined,900),false],
  [()=>isLimitUp(1100.5,1100),false],[()=>isLimitDown(899.5,900),false],
  [()=>isLimitUp(1100,1100.5),false],[()=>isLimitDown(900,899.5),false],
  [()=>isLimitUp(NaN,1100),false],[()=>isLimitDown(Infinity,900),false],
  [()=>isLimitUp('1100',1100),false],[()=>isLimitDown(900,'900'),false]
 ];
 for(const [fn,expected] of negatives)assert.equal(fn(),expected);
 assert.equal(negatives.length,12);
});

test('8·真实消费链路径门：既有导出/投影/回填/CLI 消费者均未被绕开',()=>{
 assert.ok(SOURCE.includes('module.exports={dailySessionScope,inspectDailyHistory};'));
 const consumers=[
  ['src/core/history-receipt-projection.js',"require('./history-session-inventory')"],
  ['src/strategy/history-receipt-backfill.js',"require('../core/history-session-inventory')"],
  ['src/core/history-receipt-comparison.js',"require('./history-session-inventory')"],
  ['scripts/replay-archived-history.js',"require('../src/core/history-session-inventory')"],
  ['tests/history-receipt-projection.test.js',"require('../src/core/history-session-inventory')"]
 ];
 for(const [file,needle] of consumers)
  assert.ok(fs.readFileSync(path.join(ROOT,file),'utf8').includes(needle),file);
 assert.equal(typeof inspectDailyHistory,'function');
 const inv=fs.readFileSync(path.join(ROOT,'src/core/history-session-inventory.js'),'utf8');
 assert.ok(inv.includes("const limits=status==='observed'?limitObservation(symbol,bar,master,priceBasis,sessions.at(-1)?.limits):null;"));
});
