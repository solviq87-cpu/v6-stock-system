'use strict';
// Offline miniature exchange archives and synthetic clock boundaries.
// No provider authorization, network, notifications or real observations.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const {readRoster}=require('../src/selection/ranked-roster');
const {snapshotVersionOf}=require('../src/server/market-snapshot-runtime');
const {marketRisk,reviewMarketRisk}=require('../src/selection/market-risk');
const {parseIndices}=require('../src/core/index-quote-protocol');
const {observeTurnover,turnoverHistory}=require('../src/selection/market-risk-turnover');
const {brokenPool}=require('../src/selection/market-risk-boards');
const {nextDay}=require('../src/core/settled-calendar');
const day='2026-12-02',now=Date.parse(day+'T10:00:00+08:00');
function indices(at){
 const time=new Date(at-1000+28800000).toISOString().slice(0,19).replace(/\D/g,'');
 const bytes=['sh000001','sz399001','sz399006','sh000688'].map((code,i)=>{
  const f=Array(36).fill('');
  f[2]=code.slice(2);f[3]='3300';f[30]=time;f[32]='-1.2';f[35]='1/1/'+(40000000000+i);
  return 'v_'+code+'="'+f.join('~')+'";';
 });
 return {at,items:parseIndices(Buffer.from(bytes.join('\n')),at,x=>x)};
}
function industry(at){
 return {sectorsAt:at,sectorsDay:day,sectorsInd:[{code:'BK001',name:'行业甲',mainInflow:-100000000,
  source:'eastmoney',sourceTimestamp:at-1000,retrievedAt:at,fundsUnit:'CNY',fundsMethod:'vendor-order-size-estimate'}]};
}
function archive(t){
 // Reuse the existing offline generator, expanding only the SSE main test
 // page so the original 200-row minimum stays intact.
 const file=fs.readFileSync(path.join(__dirname,'product-market-scope.test.js'),'utf8').replace(/\r\n/g,'\n');
 const prepare=file.match(/const prepare=String\.raw\x60([\s\S]*?)\n\x60;/)[1];
 assert.equal(createHash('sha256').update(prepare).digest('hex'),'b17055665c0b93ae49d22ea32008872027dc52eb0e1a2e3728cfdd32dd9dbdc8');
 const script=prepare.replace('b=json.dumps(dict(pageHelp=dict(pageCount=1,pageNo=1,total=1),result=[item])).encode()',
  'items=[item] if star else [dict(item,A_STOCK_CODE=str(600000+i)) for i in range(196)]\n'+
  '  b=json.dumps(dict(pageHelp=dict(pageCount=1,pageNo=1,total=len(items)),result=items)).encode()');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'personal-market-risk-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 execFileSync(process.env.V6_MODEL_PYTHON||'python3',['-I','-B','-c',script,
  path.resolve(__dirname,'../scripts/exchange-roster.py'),root,day]);
 for(const f of fs.readdirSync(path.join(root,day)))fs.chmodSync(path.join(root,day,f),0o600);
 const roster=readRoster(root,day,{privateOnly:true});
 assert.equal(roster?.identity.verifiedMembership,true);
 assert.equal(roster.codes.size,200);
 return roster;
}
function batch(roster,at,up){
 const stocks=[...roster.names].map(([code,name],n)=>{
  const pct=n<up?2:n<190?-2:0;
  return {code,name,quoteSource:'tencent',quoteAt:at-1000,receivedAt:at,tradeDate:day,canTrade:true,
   pct,price:10+pct/10,preClose:10,priceBasis:'unadjusted',volume:100,volumeUnit:'shares'};
 });
 const version=snapshotVersionOf({at,rows:stocks});
 return {day,stocks,stocksAt:at,stocksVersion:version,roster,idxRt:indices(at),...industry(at),
  marketAcquisition:{captureSession:{status:'continuous'},canTrade:false,canNotify:false,fullMarketCertified:false,
   snapshotVersion:version,stockSnapshotAt:at,startedAt:at-3000,publishedAt:at,rosterSha256:roster.sha256,
   listings:{day,receivedAt:roster.receivedAt,expected:stocks.length,covered:stocks.length,missing:0}}};
}
test('index receipts require four matching symbols from one session; overlapping totals are excluded',()=>{
 const state={day,idxRt:indices(now),...industry(now)};
 const partial=marketRisk(state,{},now);
 assert.equal(partial.indices.items.length,4);
 assert.equal(partial.indices.amount,80000000001);
 assert.equal(partial.industry.amount,-1e8);
 assert.equal(partial.level,'unknown');
 assert.equal(partial.triggered,false);
 for(const patch of [{name:'错指数'},{code:'0.399006'},{tradeDate:'2026-12-01'},{quoteAt:null},
   {receivedAt:now+1},{canNotify:true},{quoteSource:'sina-index'},{withdrawn:true},{quoteAt:now+1}]){
  const c=structuredClone(state);
  Object.assign(c.idxRt.items[0],patch);
  assert.equal(marketRisk(c,{},now).indices,null);
 }
 assert.ok(marketRisk(state,{},now+14000).indices);
 assert.equal(marketRisk(state,{},now+14001).indices,null);
 assert.equal(marketRisk(state,{},now+14001).industry,null);
 state.sectorsInd[0].sourceTimestamp=null;
 assert.equal(marketRisk(state,{},now).industry,null);
});
test('the original cold-market veto needs breadth including flat stocks, contemporaneous flow and indices',t=>{
 const roster=archive(t),s=batch(roster,now,70);
 const prev=marketRisk(s,{},now);
 assert.equal(prev.mood.upRatio,.35);
 assert.equal(prev.level,'elevated');
 assert.equal(prev.blocked,false);
 const at=now+5000,current=batch(roster,at,69);
 const r=marketRisk(current,{},at,prev);
 assert.equal(r.level,'high');
 assert.equal(r.blocked,true);
 assert.equal(r.triggered,true);
 assert.equal(r.canNotify,false);
 assert.equal(r.canRecommend,false);
 assert.equal(r.sourceAt,at-1000);
 assert.equal(marketRisk(current,{},at+1,r).triggered,false);
 assert.equal(reviewMarketRisk(r,current,{},at+14000),true);
 assert.equal(reviewMarketRisk(r,current,{},at+14001),false);
 assert.equal(reviewMarketRisk({...r,sourceAt:at},current,{},at+1),false);
 const later={...current,idxRt:indices(at+1)};
 assert.equal(reviewMarketRisk(r,later,{},at+1),false);
 const absent=marketRisk({...current,sectorsInd:[]},{},at,prev);
 assert.equal(absent.level,'elevated');
 assert.equal(absent.blocked,false);
 assert.equal(absent.triggered,false);
 const wrong=batch(roster,at,69);
 wrong.stocks[0].price++;
 for(const patch of [{roster:{...roster}},wrong,{idxRt:null},{day:'2026-11-30'},{stockCoverage:{excluded:1}},
  {round:{complete:false}},{stocks:current.stocks.slice(1)},{marketAcquisition:null,breadth:{decisionEligible:true}}]){
  const rejected=marketRisk({...current,...patch},{},at,prev);
  assert.equal(rejected.level,'unknown');
  assert.equal(rejected.triggered,false);
 }
 assert.equal(marketRisk(batch(roster,at,150),{},at,prev).level,'unknown');
 const capture=batch(roster,at,150);
 for(const q of capture.stocks)Object.assign(q,{quoteSource:'eastmoney',amount:1000,amountUnit:'CNY',
  canTrade:false,verifiedLive:false,researchOnly:true});
 capture.stocksVersion=snapshotVersionOf({at,rows:capture.stocks});
 capture.round={complete:true,active:true,startedAt:at-2000,receivedAt:at,received:200,total:200,disputed:0};
 const full=marketRisk(capture,{},at);
 assert.equal(full.turnover.currentAmount,200000);
 assert.equal(full.level,'unknown');
 const stale=marketRisk(capture,{},at+120000,full);
 assert.equal(stale.turnover,null);
 assert.deepEqual(stale.turnoverHistory,full.turnoverHistory);
 assert.equal(marketRisk({...capture,round:{...capture.round,complete:false}},{},at).turnover,null);
 assert.equal(marketRisk({...capture,round:{...capture.round,active:false}},{},at).turnover,null);
});
test('twenty aligned full trading days are mandatory and an equal-clock change quarantines the slot',()=>{
 let date='2026-10-12',history=turnoverHistory(null,null,now);
 function read(amount,{offset=0,code='600000',minute=1}={}){
  const end=Date.parse(date+'T10:0'+minute+':05+08:00')+offset;
  const snapshot={date,startedAt:new Date(end-2000).toISOString(),retrievedAt:new Date(end).toISOString(),
   source:'eastmoney-clist-unverified-live',sourceCoverage:{monetaryUnit:'provider-CNY-unverified'},
   universeSize:2,stocks:[code,'600007'].map(code=>({code,vendorQuoteAt:end-3000,amount,pctChange:1}))};
  return observeTurnover(snapshot,end,history);
 }
 for(let n=0;n<20;n++){
  const r=read(1000);
  assert.equal(r.view.comparableDays,n);
  assert.equal(r.view.relativeChangePct,null);
  const extra=read(2000,{minute:6});
  assert.equal(extra.view.comparableDays,n);
  history=r.history;
  history=read(2000,{minute:6}).history;
  date=nextDay(date);
 }
 const prior={turnoverHistory:structuredClone(history)};
 const weekend=marketRisk({day:date},{},Date.parse(date+'T16:00:00+08:00'),null,prior);
 history=weekend.turnoverHistory;
 assert.equal(history.rows.length,40);
 assert.equal(read(1000,{offset:31000}).view.relativeChangePct,null);
 assert.equal(read(1000,{code:'600008'}).view.relativeChangePct,null);
 const d=read(1500);
 assert.equal(d.view.median,2000);
 assert.equal(d.view.relativeChangePct,50);
 assert.equal(d.view.canNotify,false);
 assert.equal(read(1500,{minute:6}).view.relativeChangePct,-25);
 history=d.history;
 const conflict=read(1700);
 assert.equal(conflict.view,null);
 history=conflict.history;
 assert.equal(read(1500).view,null);
 history.rows[0].totalAmount=1;
 assert.equal(turnoverHistory({turnoverHistory:history},null,now).rows.length,0);
});
test('a re-seal count never fills a missing disjoint unsealed pool or proves a source clock',()=>{
 const ref={url:'https://push2ex.eastmoney.com/getTopicZTPool?pagesize=10000',receivedAt:now-1000,sha256:'a'.repeat(64)};
 const other={url:'https://push2ex.eastmoney.com/getTopicZBPool?pagesize=5000',source:'eastmoney:broken',
  receivedAt:now-500,sha256:'b'.repeat(64)};
 const body={rc:0,data:{qdate:20261202,tc:1,pool:[{c:'600000',n:'浦发银行',p:10800,ztp:11000}]}};
 const broken={tradeDate:day,complete:true,originalReceiptDeclared:true,retrievedAt:other.receivedAt,
  totalCount:1,fetchedCount:1,symbols:['600000']};
 const capture={ref,sourceRefs:[other],decisionAt:now,market:{retrievedAt:now,sentiment:{broken,
  sealed:{symbols:['600007','600008']},breakRate:1/3,sealRate:2/3}}};
 const read=(c=capture,at=now)=>brokenPool('',c,day,at,()=>body);
 assert.equal(read().breakRate,1/3);
 assert.equal(read().sourceAt,null);
 assert.equal(read({...capture,sourceRefs:[]}),null);
 assert.equal(read(capture,now+600000),null);
 body.data.pool[0].p=12000;
 assert.equal(read(),null);
 body.data.pool[0].p=10800;
 body.data.pool[0].c=broken.symbols[0]='600008';
 assert.equal(read(),null);
});
