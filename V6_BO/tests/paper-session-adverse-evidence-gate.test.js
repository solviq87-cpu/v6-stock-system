'use strict';
/** Offline, in-memory only: no network, no flock/0700/0600 account files, no
 * HTTP studio fixture. The interactive paper-account session must reuse the
 * same historical admission gate as backtests and market-data quality audit. */
const test=require('node:test'),assert=require('node:assert/strict');
const {buildSession,validateSession,summary,assertAppend}=require('../src/core/paper-session');
const {validateDataset,assertAdmissibleHistoricalEvidence,runValidatedBacktest}=require('../src/core/historical-validation');
const {auditMarketData}=require('../src/core/market-data-quality');
const {reconcileAccount}=require('../src/core/account-reconciliation');
const date=i=>new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10);
const dates=Array.from({length:67},(_,i)=>date(i));
const fixture=(count=65)=>({source:'fixture',asOf:'2026-04-30',stocks:[{code:'000001',name:'研究样本',market:'main',
 bars:Array.from({length:count},(_,i)=>{const p=10+i*.08;return {date:date(i),open:p,high:p+.25,low:p-.2,close:p+.1,volume:100000};})}]});
const BAR_WHERE='000001/'+date(31);
// level / patch / where locator / whether auditMarketData also declares ADVERSE_MARKET_EVIDENCE
const CASES=[
 ['dataset/sourceConflict',h=>{h.sourceConflict=true},'dataset',true],
 ['dataset/evidenceStatus-conflict',h=>{h.evidenceStatus='conflict'},'dataset',true],
 ['dataset/retractedAt',h=>{h.retractedAt='2026-11-01T00:00:00Z'},'dataset',true],
 ['stock/quoteStatus-conflict',h=>{h.stocks[0].quoteStatus='conflict'},'000001',true],
 ['stock/retracted',h=>{h.stocks[0].retracted=true},'000001',true],
 ['stock/expiredAt',h=>{h.stocks[0].expiredAt='2026-11-01T00:00:00Z'},'000001',true],
 ['bar/retractedAt',h=>{h.stocks[0].bars[31].retractedAt='2026-11-01T00:00:00Z'},BAR_WHERE,true],
 ['bar/quoteStatus-conflict',h=>{h.stocks[0].bars[31].quoteStatus='conflict'},BAR_WHERE,true],
 ['bar/expiredAt',h=>{h.stocks[0].bars[31].expiredAt='2026-11-01T00:00:00Z'},BAR_WHERE,true],
 ['bar/sourceConflict',h=>{h.stocks[0].bars[31].sourceConflict=true},BAR_WHERE,true],
 // historical:true only keys: the shared gate is deliberately stricter than
 // the non-historical quality audit, and must still refuse session admission.
 ['dataset/complete-false',h=>{h.complete=false},'dataset',false],
 ['stock/readOnlyBackup',h=>{h.stocks[0].readOnlyBackup=true},'000001',false],
 ['bar/complete-false',h=>{h.stocks[0].bars[31].complete=false},BAR_WHERE,false]
];
const MESSAGE='历史行情冲突、失效或未闭合证据: ';
const gateMessage=where=>MESSAGE+where;
const FIXTURES=CASES.map(([label,patch,where,audited])=>[label,()=>{const h=fixture();patch(h);return h},where,audited]);

test('clean fixture keeps the original session, report and reconciliation receipt',()=>{
 const h=fixture();
 assert.equal(assertAdmissibleHistoricalEvidence(h),undefined);
 assert.equal(validateDataset(h).barsPerStock,65);
 const quality=auditMarketData(h);
 assert.equal(quality.issues.some(x=>x.code==='ADVERSE_MARKET_EVIDENCE'),false);
 const result=buildSession(h);
 assert.equal(result.updated,true);
 const s=result.session;
 assert.equal(s.schemaVersion,1);
 assert.equal(s.mode,'offline-paper-session');
 assert.equal(s.canTrade,false);
 assert.equal(s.verifiedLive,false);
 assert.equal(s.revision,1);
 assert.equal(s.lastDate,date(64));
 assert.deepEqual(s.history,h);
 assert.deepEqual(s.config,{});
 assert.equal(s.report.mode,'offline-paper-replay');
 assert.equal(s.report.fingerprint,s.historyHash);
 assert.equal(s.report.dataset.lastDate,date(64));
 assert.ok(s.report.equity.length>0);
 assert.ok(Array.isArray(s.report.cashFlows)&&s.report.cashFlows.length>0);
 assert.equal(validateSession(s),s);
 assert.equal(reconcileAccount(s.report).balanced,true);
 const r=summary(s);
 assert.equal(r.mode,'offline-paper-session');
 assert.equal(r.revision,1);
 assert.equal(r.source,'fixture');
 assert.equal(r.canTrade,false);
 assert.equal(r.verifiedLive,false);
 assert.equal(r.historyHash,s.historyHash);
 assert.equal(r.reportHash,s.reportHash);
 const configured=buildSession(h,{maxPositions:2}).session;
 assert.deepEqual(configured.config,{maxPositions:2});
 assert.equal(validateSession(configured),configured);
});

test('validateDataset structure/PIT semantics unchanged: adverse provenance is only refused by the shared gate',()=>{
 for(const [label,make,where] of FIXTURES){
  assert.equal(validateDataset(make()).barsPerStock,65,label);
  assert.throws(()=>assertAdmissibleHistoricalEvidence(make()),{message:gateMessage(where)},label+'/gate');
 }
 const h=fixture();h.stocks[0].bars[31].open=-1;
 assert.throws(()=>validateDataset(h),/OHLCV无效/);
 assert.equal(typeof assertAdmissibleHistoricalEvidence,'function');
});

test('buildSession refuses dataset/stock/bar adverse markers with the original where locator',()=>{
 for(const [label,make,where] of FIXTURES){
  let published=false;
  try{buildSession(make());published=true;}
  catch(error){
   assert.equal(error.message,gateMessage(where),label);
   assert.match(error.message,new RegExp(where),label+' 错误消息需含 where 定位');
  }
  assert.equal(published,false,label+' 不得生成会话或回执');
  assert.throws(()=>runValidatedBacktest(make()),{message:gateMessage(where)},label+'/回测同一门禁');
 }
});

test('ADVERSE_MARKET_EVIDENCE blocker and the interactive account receipt no longer contradict',()=>{
 for(const [label,make,where,audited] of FIXTURES){
  if(!audited)continue;
  const h=make(),quality=auditMarketData(h),issue=quality.issues.find(x=>x.code==='ADVERSE_MARKET_EVIDENCE');
  assert.ok(issue,label);
  assert.equal(issue.severity,'blocker');
  assert.equal(quality.reviewReady,false);
  assert.equal(issue.dataset+issue.stocks+issue.bars>0,true);
  let published=false;
  try{buildSession(h);published=true;}catch(error){assert.equal(error.message,gateMessage(where),label);}
  assert.equal(published,false,label+' 质量审计拒绝而账户不得回执');
 }
});

test('append path fails closed while clean version, config and ledger semantics stay unchanged',()=>{
 const first=buildSession(fixture()).session;
 const next=buildSession(fixture(67),{},first);
 assert.equal(next.updated,true);
 assert.equal(next.session.revision,2);
 assert.equal(next.session.report.equity.length,36);
 assert.equal(validateSession(next.session),next.session);
 assert.equal(reconcileAccount(next.session.report).balanced,true);
 const again=buildSession(fixture(67),{},next.session);
 assert.equal(again.updated,false);
 assert.equal(again.session.revision,2);
 const configured=buildSession(fixture(),{maxPositions:2}).session;
 assert.throws(()=>buildSession(fixture(67),{maxPositions:3},configured),/参数不可修改/);
 // Dataset-level provenance does not change any stock/bar hash, so without the
 // admission gate this append would silently publish a new revision.
 const badDataset=fixture(67);badDataset.sourceConflict=true;
 assert.throws(()=>buildSession(badDataset,{},first),{message:gateMessage('dataset')},'带冲突标记的追加不得更新既有账户');
 const bad=fixture(67);bad.stocks[0].bars[31].retractedAt='2026-11-01T00:00:00Z';
 assert.throws(()=>buildSession(bad,{},first),{message:gateMessage(BAR_WHERE)},'带撤回标记的追加必须给出门禁定位');
});

test('assertHistoricalContextAppend / assertAppend / integrity / price-basis guards are not bypassed',()=>{
 const previous=fixture();
 const edited=fixture(66);edited.stocks[0].bars[1].close+=0.01;
 assert.throws(()=>assertAppend(previous,edited),/改写/);
 assert.throws(()=>buildSession(edited,{},buildSession(previous).session),/改写/);
 assert.throws(()=>assertAppend(previous,fixture(64)),/删除/);
 const source=fixture(66);source.source='imported';source.provider='fake';
 assert.throws(()=>assertAppend(previous,source),/来源/);
 const row=through=>({symbol:'000001',from:date(0),through,eligible:true,source:'isolated-membership-provider',knownAt:'2025-12-31T00:00:00Z'});
 const withUniverse=(count,through)=>({...fixture(count),universeHistory:[row(through)]});
 const old=withUniverse(65,date(64)),grown=withUniverse(67,date(66));
 assert.equal(validateDataset(grown).barsPerStock,67);
 assert.equal(assertAppend(old,grown),true,'同一历史股票池状态延长区间仍合法');
 const rewritten=withUniverse(67,date(66));rewritten.universeHistory[0].eligible=false;
 assert.throws(()=>assertAppend(old,rewritten),/历史证券状态或历史股票池证据被改写/);
 const tampered=buildSession(fixture()).session;tampered.canTrade=true;
 assert.throws(()=>buildSession(fixture(67),{},tampered),/完整性/);
 const adjusted=fixture();adjusted.priceBasis='qfq';
 assert.throws(()=>buildSession(adjusted),/未复权价格/);
 const undated=fixture();delete undated.stocks[0].bars[0].date;
 assert.throws(()=>buildSession(undated),/真实交易日期|混用/);
 assert.equal(dates.length,67);
});
