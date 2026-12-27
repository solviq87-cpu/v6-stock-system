'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),os=require('node:os'),vm=require('node:vm');
const {createPaperApplicationService}=require('../src/core/paper-application-service');
const {paperReadEvidence}=require('../src/server/paper-read-evidence');
const {paperPositionPnl,projectPaperAccount}=require('../src/core/paper-unified-view');
const {evaluateManualHoldingRisks}=require('../src/core/manual-holding-risk-watch');
const {aShareCalendarDate}=require('../src/core/a-share-calendar');
const {buildAccountEquityEvidence}=require('../src/core/account-equity-evidence');
const server=require.resolve('../server.js'),source=fs.readFileSync(server,'utf8');
const appSource=fs.readFileSync(path.resolve(__dirname,'../public/assets/app.js'),'utf8');
const symbol='600000',start=Date.parse('2026-11-05T10:00:00+08:00');
function fn(text,name){
 const begin=text.indexOf('function '+name+'('),end=text.indexOf('\n}',begin);
 assert.ok(begin>=0&&end>begin,name);
 return text.slice(begin,end+2);
}
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'paper-mark-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 let now=start;
 const file=path.join(dir,'pool.json');
 const app=createPaperApplicationService({file,clock:()=>now,calendar:{isOpen:d=>['2026-11-05','2026-11-06'].includes(d)}});
 app.adoptLegacy({initial:100000,cash:100000,realized:0,positions:{},trades:[],enabled:false});
 const submit=(orderId,side,quantity)=>app.submit({orderId,side,quantity,limitPrice:10,symbol,tradeDate:aShareCalendarDate(now)});
 const fill=(id,volume=1000000)=>app.fill(id,id+'-fill',{symbol,price:10,source:'simulated',tradeDate:aShareCalendarDate(now),
  timestamp:now,volume,volumeUnit:'shares',upperLimit:11,lowerLimit:9,suspended:false,tradable:true});
 const nodes={};
 const c=vm.createContext({require:require('node:module').createRequire(server),Map,Date:class extends Date{static now(){return now;}},
  PAPER_CFG:{pool:{name:'临时模拟',initial:100000}},S:{stocks:[],lastPx:new Map()},PAPER:{},tradeDaysSince:()=>1,
  paperAudit:()=>({ok:true}),isReplica:()=>false,quoteBasis:()=>null,newsWarnsCode:()=>false,esc:String,
  document:{getElementById:key=>nodes[key]??={}}});
 vm.runInContext(['paperPrices','paperEquity','paperSnap'].map(n=>fn(source,n)).join('\n')+'\n'+['paperTradeTimeLabel','paperTradeSourceLabel','renderPaper'].map(n=>fn(appSource,n)).join('\n'),c);
 const quote=(price=10,extra={})=>({code:symbol,symbol,quoteSource:'tencent',provider:'tencent',quoteAt:now,receivedAt:now,
  quoteMode:'public-live-unverified',priceBasis:'unadjusted',price,...extra});
 const snapshot=(rows=[],change=()=>{})=>{
  const bytes=fs.readFileSync(file),book=app.read(),account=app.legacy();
  if(book.corporateEvents)Object.defineProperty(account,Symbol.for('fayo.paper.settlements'),{value:book.corporateEvents});
  change(account);c.PAPER.pool=account;c.S.stocks=rows;
  const cashContext={book,accountId:'pool',checkedAt:now,revision:book.revision};
  const snap=c.paperSnap('pool',c.paperPrices(),cashContext);
  c.renderPaper('Pool',snap,false);
  assert.deepEqual(fs.readFileSync(file),bytes);
  return {snap,account,book,cashContext,now,html:nodes.ppPoolSummary.innerHTML,pos:nodes.ppPoolPos.innerHTML};
 };
 const settle=(kind,cashDelta,shareDelta=0)=>app.settle({kind,eventId:kind,sourceRecordId:kind,actionId:kind,
  source:'imported',provider:'isolated-statement',publishedAt:new Date(now-1000).toISOString(),symbol,
  effectiveDate:aShareCalendarDate(now),expectedCostBasis:2005,expectedQuantity:200,cashDelta,shareDelta,basisDelta:0},app.read().revision);
 return {app,submit,fill,snapshot,quote,settle,nextDay(){now+=86400000;}};
}
test('Real temporary authority reserves/cancels a buy and keeps partial sale cost and negative P&L to the cent',t=>{
 const f=fixture(t);f.submit('cancel-buy','buy',100);
 const reserved=f.snapshot().snap;assert.equal(reserved.availableCash,98995);assert.equal(reserved.reservedCash,1005);
 f.app.cancel('cancel-buy','release');assert.equal(f.snapshot().snap.availableCash,100000);
 f.submit('buy','buy',300);f.fill('buy');f.nextDay();
 f.submit('sell','sell',300);f.fill('sell',10000);f.app.cancel('sell','cancel-rest');
 const q=f.quote(9.99),{snap,book,now,pos}=f.snapshot([q]);
 assert.equal(book.orders.sell.state.remainingQuantity,200);
 const p=snap.positions[0],lot=book.account.positions[symbol].lots[0];
 assert.equal(p.basis,2003.33);assert.equal(p.basis,lot.cost);assert.equal(p.shares,200);
 assert.equal(p.pnl,-5.33);assert.equal(p.pnlPct,-.27);assert.match(pos,/-0\.27%/);
 assert.equal(snap.totalPnl,Math.round((snap.realized+p.pnl)*100)/100);
 const independent=buildAccountEquityEvidence({book,accountId:'pool',quotes:{[symbol]:q},now});
 assert.equal(independent.equity,snap.equity);assert.equal(independent.unrealizedPnl,p.pnl);
});
test('Missing, conflicting and stale intraday quotes do not produce P&L or an account total from the purchase price',t=>{
 const f=fixture(t);f.submit('buy','buy',200);f.fill('buy');f.nextDay();
 const stale=f.quote(11,{quoteAt:start+60000,receivedAt:start+60001});
 for(const rows of [[],[f.quote(10),f.quote(11)],[f.quote(11,{quoteAt:null})],[stale]]){
  const {snap,html,pos}=f.snapshot(rows),p=snap.positions[0];
  assert.equal(p.pnl,null);assert.equal(p.pnlPct,null);assert.equal(snap.totalPnl,null);
  assert.equal(snap.totalPct,null);assert.equal(snap.equity,null);assert.equal(snap.marketValue,null);
  assert.equal(snap.availableCash,97995);assert.match(html,/估值待核/);assert.match(pos,/—/);
  assert.doesNotMatch(html+pos,/NaN|null%|undefined%|总资产 <b>0</);
 }
 const {snap}=f.snapshot([],a=>{a.positions[symbol].lastPrice=20;});
 assert.equal(snap.positions[0].lastPrice,20);assert.equal(snap.positions[0].pnl,null);
});
test('A dated close cannot cross an ex-date, and a cash dividend is realized only on the settlement date',t=>{
 const f=fixture(t);f.submit('buy','buy',200);f.fill('buy');f.nextDay();
 const close=start+18600000,old=f.quote(10,{quoteAt:close,receivedAt:close+500,tradeDate:'2026-11-05'});
 const before=f.snapshot([old]);
 assert.equal(before.snap.positions[0].pnl,-5);assert.equal(before.snap.equity,99995);
 assert.match(before.pos,/2026-11-05/);
 f.settle('cash-dividend',12.34);
 const {snap}=f.snapshot([f.quote(10)]);
 assert.equal(snap.realized,12.34);assert.equal(snap.totalPnl,7.34);
 assert.deepEqual(snap.realizedSeries,[{day:'2026-11-05',value:0},{day:'2026-11-06',value:12.34}]);
 assert.equal(f.snapshot([old]).snap.positions[0].pnl,null);
 f.settle('share-distribution',0,200);
 assert.equal(f.snapshot([old]).snap.marketValue,null);
 const after=f.snapshot([f.quote(5)]).snap;
 assert.equal(after.positions[0].shares,400);assert.equal(after.positions[0].pnl,-5);assert.equal(after.totalPnl,7.34);
});
test('Repeated cash read cannot preserve top-level availability after the ledger revision changes',t=>{
 const f=fixture(t),{snap,book,account,cashContext,now}=f.snapshot();
 const read=(ledger,b)=>paperReadEvidence({key:'pool',snapshot:snap,account,cashContext,book:b,revision:book.revision,now,ledger});
 assert.equal(read(false,book).availableCash,100000);
 f.submit('pending','buy',100);
 for(const ledger of [true,false]){
  const result=read(ledger,f.app.read());
  assert.equal(result.accounting.availableCash,null);assert.equal(result.accounting.cashEvidence.status,'unknown');
  assert.notEqual(result.accounting.status,'reconciled');
  if(!ledger){assert.equal(result.availableCash,null);assert.equal(result.reservedCash,null);assert.equal(result.cashEvidence.status,'unknown');}
 }
});
test('A cent mismatch against the original lots suppresses unrealized results, without rewriting the paper book',t=>{
 const f=fixture(t);f.submit('buy','buy',100);f.fill('buy');
 const {snap}=f.snapshot([f.quote(10)],a=>{a.positions[symbol].basis=1004.99;});
 assert.equal(snap.positions[0].pnl,null);assert.equal(snap.positions[0].pnlPct,null);
});
test('Negative cash and fractional-cent holdings cannot acquire a passed audit label',()=>{
 const v=(cash,basis)=>projectPaperAccount({cash,trades:[],positions:{[symbol]:{code:symbol,shares:100,basis}}},
  {accountId:'pool',initialCash:1000,audit:{ok:true}});
 for(const [cash,basis] of [[-.01,10],[.005,10],[10,-.01],[10,1000.005]])assert.throws(()=>v(cash,basis));
 assert.equal(v(0,0).accounting.cash,0);
 assert.equal(paperPositionPnl({shares:100,basis:1000},10.001).pnl,null);
});
test('Settlement day, publication time and unique statement are required before projecting historical income',t=>{
 const f=fixture(t);f.submit('buy','buy',200);f.fill('buy');f.nextDay();f.settle('cash-dividend',12.34);
 const {paperRealizedSeries}=require('../src/core/paper-realized-series');
 const {account,book,now}=f.snapshot([f.quote()]);
 const [event]=book.corporateEvents;
 for(const events of [[{...event,effectiveDate:null}],[{...event,publishedAt:null}],
  [{...event,publishedAt:new Date(now+1).toISOString()}],[event,event]]){
  const copy={...account,[Symbol.for('fayo.paper.settlements')]:events};
  assert.deepEqual(paperRealizedSeries(copy,now),[]);
 }
});
test('A declaration and the simulated position retain separate costs, stale prices and permissions',t=>{
 const f=fixture(t);f.submit('buy','buy',200);f.fill('buy');
 const measured=f.snapshot([f.quote(10)]);
 const declaration={schemaVersion:1,mode:'manual-holding-watch',positions:[{symbol,shares:100,cost:12.5,weightPct:0}],
   quotes:[{symbol,price:10,quoteAt:start,quoteSource:'tencent'}]};
 const current=evaluateManualHoldingRisks(declaration,{now:start});
 assert.equal(current.positions[0].drawdownFromCostPct,-20);assert.equal(current.positions[0].weightPct,0);
 assert.equal(current.canTrade,false);assert.equal(current.canNotify,false);assert.equal(current.writesAccount,false);
 for(const patch of [{code:'000001'},{sourceConflict:true},{quoteAt:start-15001},{receivedAt:start-1}]){
  const result=evaluateManualHoldingRisks({...declaration,quotes:[{...declaration.quotes[0],...patch}]},{now:start});
  assert.equal(result.positions[0].drawdownFromCostPct,null);assert.equal(result.positions[0].price,null);
 }
 assert.equal(measured.snap.positions[0].basis,2005);assert.equal(measured.snap.positions[0].pnl,-5);
 assert.deepEqual(f.app.read(),measured.book);
});
test('Cents and exact half-basis points use symmetric arithmetic, even for odd-lot remainders',()=>{
 for(const [price,pnl,pnlPct] of [[197.99,-2.01,-1.01],[202.01,2.01,1.01],[200,0,0]])
  assert.deepEqual(paperPositionPnl({basis:200,shares:1},price),{pnl,pnlPct});
 assert.equal(paperPositionPnl({basis:0,shares:1},.29).pnl,.29);
});
test('Midnight and clock rollback cannot carry forward a prior cash receipt',t=>{
 const f=fixture(t),{snap,book,account,cashContext,now}=f.snapshot();
 for(const at of [now-1,now+86400000]){
  const r=paperReadEvidence({key:'pool',snapshot:snap,book,account,cashContext,revision:book.revision,now:at,ledger:false});
  assert.equal(r.availableCash,null);assert.equal(r.accounting.availableCash,null);
 }
});

test('C10/C27 cash projections agree when expiration crosses a GET with unchanged ledger revision',t=>{
 for(const [expiry,extra] of [[start+1,{expiresAt:start+1}],[Date.parse('2026-11-05T15:00:00+08:00'),{timeInForce:'DAY'}]]){
  const f=fixture(t);
  f.app.submit({orderId:'expiring',side:'buy',quantity:9000,limitPrice:10,symbol,tradeDate:aShareCalendarDate(start),...extra});
  const {snap,book,account,cashContext}=f.snapshot();
  const read=(ledger,now,context=cashContext)=>paperReadEvidence({key:'pool',snapshot:snap,book,account,
   cashContext:context,revision:book.revision,now,ledger});
  assert.equal(snap.reservedCash,90022.5);
  for(const ledger of [true,false]){
   assert.equal(read(ledger,expiry-1).accounting.reservedCash,90022.5);
  }
  for(const ledger of [false,true]){
   const r=read(ledger,expiry);
   assert.equal(r.accounting.reservedCash,0);
   assert.equal(r.accounting.availableCash,100000);
   assert.equal(r.accounting.cashEvidence.checkedAt,expiry);
   if(ledger)assert.equal(r.accounting.checkedAt,expiry);
   else{
    assert.equal(r.availableCash,r.accounting.availableCash);
    assert.equal(r.reservedCash,r.accounting.reservedCash);
    assert.deepEqual(r.cashEvidence,r.accounting.cashEvidence);
   }
   assert.equal(read(ledger,expiry,{...cashContext,accountId:'pre'}).accounting.availableCash,null);
  }
  assert.equal(snap.reservedCash,90022.5);
  assert.deepEqual(f.app.read(),book);
 }
});
