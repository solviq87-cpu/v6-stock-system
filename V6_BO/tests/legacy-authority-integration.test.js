'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createPaperApplicationService}=require('../src/core/paper-application-service');
function setup(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-legacy-authority-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const file=path.join(dir,'pool.json');let now=Date.parse('2026-11-05T02:00:00Z');const app=createPaperApplicationService({file,clock:()=>now,maxParticipationPct:1,calendar:{isOpen:d=>['2026-11-05','2026-11-06'].includes(d)}});app.adoptLegacy({initial:100000,cash:100000,realized:0,enabled:true,positions:{},trades:[]});const quote=()=>({symbol:'600000',source:'simulated',tradeDate:new Date(now+8*3600000).toISOString().slice(0,10),timestamp:now,volumeUnit:'shares',volume:1000000,price:10,upperLimit:11,lowerLimit:9,suspended:false,tradable:true});return {app,file,quote,now:()=>now,advance:()=>{now+=86400000;}};}
test('legacy automatic fill and new pending/partial/cancel share cash, batches and events',t=>{
 const x=setup(t),base=x.app.read(),legacy=x.app.legacy();
 const buy={t:x.now(),side:'买入',code:'600000',name:'研究样本',price:10,shares:200,amount:2000,fee:5,pnl:null,reason:'test-only'};
 const proposed={...legacy,cash:97995,positions:{'600000':{code:'600000',name:'研究样本',shares:200,buyPrice:10,buyTs:x.now(),basis:2005}},trades:[buy]};
 const imported=x.app.saveLegacy(proposed,base.revision,{quotes:{'600000':x.quote()}});assert.equal(imported.account.cash,97995);assert.equal(imported.account.events.length,1);assert.equal(Object.values(imported.orders)[0].state.status,'filled');
 x.advance();x.app.submit({orderId:'sell-partial',symbol:'600000',side:'sell',quantity:200,limitPrice:9,tradeDate:'2026-11-06'});
 const q={...x.quote(),volume:10000};const sold=x.app.fill('sell-partial','partial-fill',q);assert.equal(sold.orders['sell-partial'].state.status,'partial');assert.equal(sold.account.positions['600000'].quantity,100);assert.equal(sold.account.positions['600000'].lots[0].cost,1002.5);
 const projected=x.app.legacy();assert.equal(projected.positions['600000'].shares,100);assert.equal(projected.positions['600000'].basis,1002.5);assert.equal(projected.cash,sold.account.cash);assert.equal(projected.realized,-8);
 x.app.cancel('sell-partial','cancel');assert.equal(x.app.read().orders['sell-partial'].state.remainingQuantity,100);
});
test('stale legacy state cannot overwrite newly committed order account; reset archives prior book',t=>{
 const x=setup(t),before=x.app.read(),legacy=x.app.legacy();x.app.submit({orderId:'pending',symbol:'600000',side:'buy',quantity:100,limitPrice:10,tradeDate:'2026-11-05'});const raw=fs.readFileSync(x.file);assert.throws(()=>x.app.saveLegacy(legacy,before.revision),/版本冲突/);assert.deepEqual(fs.readFileSync(x.file),raw);
 const current=x.app.read();const reset=x.app.saveLegacy({...legacy,cash:50000,initial:50000},current.revision,{action:'setInitial'});assert.equal(reset.account.cash,50000);assert.equal(reset.archives[0].orders.pending.state.status,'pending');
});
test('legacy buy respects pending cash reservations and rejects inconsistent projection atomically',t=>{
 const x=setup(t);x.app.submit({orderId:'pending',symbol:'600001',side:'buy',quantity:9000,limitPrice:10,tradeDate:'2026-11-05'});const state=x.app.read(),legacy=x.app.legacy(),raw=fs.readFileSync(x.file);const trade={t:x.now(),side:'买入',code:'600000',price:10,shares:2000,fee:5};assert.throws(()=>x.app.saveLegacy({...legacy,cash:79995,trades:[trade],positions:{}},state.revision,{quotes:{'600000':x.quote()}}),/冻结资金/);assert.deepEqual(fs.readFileSync(x.file),raw);
});
test('failure before publishing the authoritative snapshot never exposes half a legacy fill',t=>{
 const x=setup(t),book=x.app.read(),legacy=x.app.legacy(),raw=fs.readFileSync(x.file),rename=fs.renameSync;
 const trade={t:x.now(),side:'买入',code:'600000',name:'fixture',price:10,shares:100,amount:1000,fee:5};
 const proposed={...legacy,cash:98995,positions:{'600000':{code:'600000',shares:100,buyTs:x.now(),buyPrice:10,basis:1005}},trades:[trade]};
 t.mock.method(fs,'renameSync',(from,to)=>{if(to===x.file)throw Object.assign(Error('test injected disk failure'),{code:'EIO'});return rename(from,to);});
 assert.throws(()=>x.app.saveLegacy(proposed,book.revision,{quotes:{'600000':x.quote()}}),/disk failure/);assert.deepEqual(fs.readFileSync(x.file),raw);assert.equal(x.app.read().account.events.length,0);assert.equal(x.app.legacy().cash,100000);
});
test('metadata updates preserve financial state and share restart state with the new order service',t=>{
 const x=setup(t),before=x.app.read();x.app.saveLegacy({...x.app.legacy(),enabled:false},before.revision);const reopened=createPaperApplicationService({file:x.file});assert.equal(reopened.legacy().enabled,false);assert.equal(reopened.read().account.cash,100000);assert.deepEqual(reopened.read().account.events,[]);
});
test('legacy position repair rejects a cost reconstruction that the authoritative lots cannot persist',t=>{
 const x=setup(t),trade={t:x.now()-86400000,side:'买入',code:'600001',name:'隔离期初',price:11,shares:200,amount:2200,fee:5,pnl:null,reason:'synthetic historical opening'};
 const opening={initial:500000,cash:497795,realized:0,enabled:false,positions:{'600001':{code:'600001',shares:200,buyPrice:11,buyTs:trade.t,basis:2000}},trades:[trade],tradesArchive:[{...trade,code:'600002',archivedAt:trade.t,archivedReason:'prior synthetic evidence'}]};
 x.app.saveLegacy(opening,x.app.read().revision,{action:'setInitial'});
 const before=x.app.read(),raw=fs.readFileSync(x.file),legacy=x.app.legacy();
 for(const basis of [2205,2000.01]){
  const proposed={...legacy,positions:{'600001':{...legacy.positions['600001'],basis,buyPrice:+(basis/200).toFixed(2)}}};
  assert.throws(()=>x.app.saveLegacy(proposed,before.revision,{action:'repairPositions'}),/成本与权威账本不符/);
  assert.deepEqual(fs.readFileSync(x.file),raw,'rejected repair must not publish a revision or rewrite any archive');
  assert.deepEqual(x.app.read(),before);
 }
 const reopened=createPaperApplicationService({file:x.file});assert.deepEqual(reopened.read(),before);assert.deepEqual(reopened.legacy(),legacy);
});
test('legacy position repair accepts a matching nonempty projection without changing authoritative cash or lots',t=>{
 const x=setup(t),trade={t:x.now()-86400000,side:'买入',code:'600001',name:'隔离期初',price:11,shares:200,amount:2200,fee:5,pnl:null,reason:'synthetic historical opening'};
 const opening={initial:500000,cash:497795,realized:0,enabled:false,positions:{'600001':{code:'600001',shares:200,buyPrice:11,buyTs:trade.t,basis:2205}},trades:[trade]};
 x.app.saveLegacy(opening,x.app.read().revision,{action:'setInitial'});
 const before=x.app.read(),legacy=x.app.legacy(),proposed={...legacy,positions:{'600001':{...legacy.positions['600001'],lastPrice:10.7,peak:.2}}};
 const saved=x.app.saveLegacy(proposed,before.revision,{action:'repairPositions'});
 assert.equal(saved.revision,before.revision+1);assert.deepEqual(saved.account,before.account);assert.deepEqual(saved.orders,before.orders);assert.deepEqual(saved.archives,before.archives);assert.deepEqual(saved.legacyOpeningTrades,before.legacyOpeningTrades);
 assert.equal(saved.legacy.positions['600001'].basis,2205);assert.equal(saved.legacy.positions['600001'].lastPrice,10.7);assert.equal(saved.legacy.positions['600001'].peak,.2);
 const reopened=createPaperApplicationService({file:x.file});assert.deepEqual(reopened.read(),saved);assert.deepEqual(reopened.legacy(),saved.legacy);
});
test('unchanged authority revision preserves unflushed stop-loss peak metadata; force reload rolls back',()=>{
 const vm=require('node:vm'),source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');const start=source.indexOf('function refreshPaperAuthority('),end=source.indexOf('function paperAuthorityQuotes(',start);const book={revision:1,fingerprint:'a'.repeat(64)};const legacy={initial:100000,cash:100000,positions:{'600000':{peak:.1}},trades:[]};
 const context={isReplica:()=>false,PAPER_CFG:{pool:{initial:100000}},PAPER:{pool:{positions:{'600000':{peak:.25}}}},_paperAuthority:{pool:{read:()=>book}},_paperAuthorityRevision:{pool:1},_paperAuthorityFingerprint:{pool:book.fingerprint},fs:{existsSync:()=>true},path,process:{env:{}},__dirname:'/test',require:()=>({projectLegacy:()=>structuredClone(legacy)})};vm.runInNewContext(source.slice(start,end)+'\nthis.refresh=refreshPaperAuthority;',context);context.refresh();assert.equal(context.PAPER.pool.positions['600000'].peak,.25);book.fingerprint='b'.repeat(64);context.refresh();assert.equal(context.PAPER.pool.positions['600000'].peak,.1);context.PAPER.pool.positions['600000'].peak=.2;context.refresh(true);assert.equal(context.PAPER.pool.positions['600000'].peak,.1);
});
test('CLI and legacy/new services use the identical authoritative account snapshot',t=>{
 const x=setup(t),request=path.join(path.dirname(x.file),'request.json');fs.writeFileSync(request,JSON.stringify({action:'submit',order:{orderId:'cli-order',symbol:'600000',side:'buy',quantity:100,limitPrice:10,tradeDate:'2026-11-05'}}));const result=require('node:child_process').spawnSync(process.execPath,[path.join(__dirname,'../scripts/paper-account.js'),x.file,request],{encoding:'utf8'});assert.equal(result.status,0,result.stderr);assert.equal(x.app.read().orders['cli-order'].state.status,'pending');assert.equal(JSON.parse(result.stdout).result.account.cash,x.app.legacy().cash);
});

test('corporate cash and shares survive restart without invented fills or duplicate income',t=>{
 const {settlementTotals}=require('../src/core/corporate-settlements');
 const {app,file,now}=setup(t);
 const event={eventId:'cash1',actionId:'test',provider:'test',source:'imported',sourceRecordId:'provider-1',
   symbol:'600000',publishedAt:'2026-11-04T15:00:00+08:00',effectiveDate:'2026-11-05',kind:'cash-dividend',
   expectedQuantity:0,expectedCostBasis:0,shareDelta:0,basisDelta:0,cashDelta:12.34};
 const cash=app.settle(event,app.read().revision);
 const grant={...event,eventId:'share1',sourceRecordId:'provider-2',kind:'share-distribution',cashDelta:0,shareDelta:100};
 const next=app.settle(grant,cash.revision);
 const restart=createPaperApplicationService({file,clock:now});
 assert.equal(restart.settle(event,next.revision).revision,next.revision);
 const projected=restart.legacy();
 assert.equal(projected.realized,12.34);
 assert.equal(projected.cash,100012.34);
 assert.equal(projected.positions['600000'].shares,100);
 assert.deepEqual(projected.trades,[]);
 const rows=restart.read().corporateEvents;
 assert.deepEqual(settlementTotals(rows),{count:2,cash:12.34,realized:12.34,shares:new Map([['600000',100]])});
 assert.equal(settlementTotals([...rows,rows[0]]),null);
 assert.equal(settlementTotals([{...rows[0],realizedPnl:0}]),null);
 assert.equal(settlementTotals([{...rows[0],cashDelta:0.001}]),null);
});

test('C27/C28 refuse cross-book identity, mixed revisions and incomplete risk results',async()=>{
 const {ledgerAccountFacts,paperAuthorityResult,checkedRiskCoverage}=await import('../public/nova/account-readout.mjs');
 const receipt={ok:true,accountId:'pre',paperOnly:true,brokerConnected:false,verifiedLive:false,
   result:{revision:4,fingerprint:'4'.repeat(64),account:{cash:40}}};
 const proof={accountId:'pre',status:'reconciled',revision:3,fingerprint:'3'.repeat(64),canTrade:false};
 const ledger={ok:true,paper:{pre:{accountId:'pre',paperOnly:true,brokerConnected:false,authoritative:true,
   accounting:{auditStatus:'passed',audit:{settlementCount:0},cashEvidence:proof,cash:40,positions:[]},events:[]}}};
 const facts=ledgerAccountFacts(ledger,receipt,'pre');
 assert.match(facts.issue,/未核平/);
 assert.equal(facts.rows.length,2);
 assert.throws(()=>paperAuthorityResult(receipt,'pool'));
 assert.throws(()=>paperAuthorityResult({...receipt,brokerConnected:true},'pre'));
 const query={symbol:'600000',tradeDate:'2026-12-18'};
 const checks=['sector','previous-close'].map(kind=>({kind,required:true,ready:true}));
 const coverage={...query,accountRevision:3,paperOnly:true,verifiedLive:false,checks,evidenceReady:true};
 assert.equal(checkedRiskCoverage(coverage,query),checks);
 for(const patch of [{checks:checks.slice(1)},{checks:[checks[0],checks[0]]},{symbol:'600001'},{evidenceReady:false}])
  assert.throws(()=>checkedRiskCoverage({...coverage,...patch},query));
});
test('opening archive removes one identical occurrence and refuses stale content at the same revision',t=>{
 const x=setup(t),app=createPaperApplicationService({file:x.file+'.duplicate'});
 const trade={t:x.now(),side:'买入',code:'600000',price:10,shares:100,amount:1000,fee:5};
 const before=app.adoptLegacy({initial:100000,cash:98995,realized:0,enabled:false,
  positions:{'600000':{code:'600000',shares:100,buyPrice:10,buyTs:x.now(),basis:1005}},trades:[trade,trade]});
 const proposed={...app.legacy(),trades:[trade],tradesArchive:[{...trade,archivedAt:x.now(),archivedReason:'test'}]};
 const options={action:'archivePhantomTrades',expectedFingerprint:before.fingerprint};
 assert.throws(()=>app.saveLegacy(proposed,before.revision,{...options,expectedFingerprint:'0'.repeat(64)}),/内容已变化/);
 assert.throws(()=>app.saveLegacy({...proposed,tradesArchive:[]},before.revision,options),/期初重复流水/);
 assert.deepEqual(app.read(),before);
 const saved=app.saveLegacy(proposed,before.revision,options);
 assert.deepEqual(saved.account,before.account);
 assert.deepEqual(saved.legacyOpeningTrades,[trade]);
 assert.deepEqual(app.legacy().trades,[trade]);
 assert.equal(app.legacy().tradesArchive.length,1);
});
test('maintenance honors distributed shares and dividend cash in both repair directions',t=>{
 const x=setup(t);
 const event={eventId:'shares',actionId:'shares',sourceRecordId:'fixture',symbol:'600000',kind:'share-distribution',
  source:'imported',provider:'fixture-not-official',effectiveDate:'2026-11-05',publishedAt:'2026-11-04T16:00:00+08:00',
  expectedQuantity:0,expectedCostBasis:0,shareDelta:100,cashDelta:0,basisDelta:0};
 const shares=x.app.settle(event,x.app.read().revision);
 const book=x.app.settle({...event,eventId:'cash',actionId:'cash',kind:'cash-dividend',expectedQuantity:100,
  cashDelta:12.34,shareDelta:0},shares.revision);
 const acc=x.app.legacy();
 Object.defineProperty(acc,Symbol.for('fayo.paper.settlements'),{value:book.corporateEvents});
 const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
 const fn=name=>source.slice(source.indexOf('function '+name+'('),source.indexOf('\n}',source.indexOf('function '+name+'('))+2);
 const context={PAPER:{pool:acc},PAPER_CFG:{pool:{initial:100000}},PAPER_AUDIT_TOL:.02,
  require:require('node:module').createRequire(path.join(__dirname,'../server.js'))};
 require('node:vm').runInNewContext(['paperMaintenanceSettlement','paperTradeFlow','paperTol','paperArchivePhantomTrades','paperRepairPositions'].map(fn).join('\n'),context);
 assert.equal(context.paperRepairPositions('pool',book).changed,0);
 acc.trades.push({code:'600000',t:x.now(),price:10,amount:1000,fee:5,shares:100,side:'买入'});
 assert.equal(context.paperArchivePhantomTrades('pool').changed,1);
 assert.equal(acc.cash,100012.34);
 assert.equal(acc.positions['600000'].shares,100);
 assert.equal(acc.trades.length,0);
});
