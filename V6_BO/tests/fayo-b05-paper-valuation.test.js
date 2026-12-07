'use strict';
// Original account/plan/report consumers in the existing isolated HTTP fixture.
// Synthetic observations never certify a supplier, real fill or production return.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {createFixture}=require('./helpers/v6-studio-fixture');
const serverFile=require.resolve('../server'),source=fs.readFileSync(serverFile,'utf8'),serverRequire=require('node:module').createRequire(serverFile);
const day='2026-11-16',stamp=time=>Date.parse(day+'T'+time+'+08:00');
function marksHarness(){
 const from=source.indexOf('function paperPrices() {'),to=source.indexOf('// ⛔ 2026-10-28 补（用户「买卖都按正常 A 股逻辑」收口 · 买卖对称）',from);
 assert.ok(from>=0&&to>from);const now=stamp('14:00:20'),context={S:{stocks:[],candidatePool:[],trendPool:[],lastPx:new Map()},Date:{now:()=>now},Map,require:serverRequire};
 vm.createContext(context);vm.runInContext(source.slice(from,to),context);return {...context,now};
}

test('B05 original valuation selector rejects adjusted and withdrawn marks, preserves legacy unknowns and never grants execution',()=>{
 const h=marksHarness(),raw={code:'600000',price:12,quoteSource:'tencent',quoteAt:h.now-1000,receivedAt:h.now-500,priceBasis:'unadjusted',canTrade:true};
 for(const patch of [{adjust:'qfq'},{adjustment:'hfq'},{priceAdjustment:{mode:'qfq'}},{withdrawn:true},{quoteRetractedAt:h.now},{quoteAt:h.now+1,receivedAt:h.now+1},{receivedAt:h.now-2000},{sourceConflict:true}]){
  h.S.stocks=[raw];h.S.candidatePool=[{...raw,price:8,...patch}];assert.equal(h.paperPrices().get(raw.code),12,JSON.stringify(patch));
 }
 h.S.stocks=[raw];h.S.candidatePool=[{...raw,price:8,quoteAt:h.now-60000,receivedAt:h.now-59000}];
 assert.equal(h.paperPrices().get(raw.code),12,'an older signal cannot overwrite a newer same-basis observation');
 h.S.stocks=[];h.S.candidatePool=[{code:'600001',price:9}];const legacy=h.paperPrices();assert.equal(legacy.get('600001'),9);
 const contract=serverRequire('./src/core/quote-observation-view');
 const unknown=contract.quoteObservationView(legacy.valuationObservations.get('600001').row,h.now);
 assert.equal(unknown.quoteStatus,'unknown');assert.equal(unknown.canTrade,false);
 const cache={p:10,t:h.now,quoteAt:h.now-1000,quoteSource:'tencent'};h.S.lastPx.set('600002',cache);
 const cached=h.paperPrices();assert.equal(cached.get('600002'),10);assert.equal(contract.quoteObservationView(cached.valuationObservations.get('600002').row,h.now).canTrade,false);
 assert.deepEqual(h.S.lastPx.get('600002'),cache,'a valuation read cannot populate missing execution fields');
});

test('B05 approved original HTTP plan fill, account valuation and persisted daily report retain separate prices',{timeout:45000},async t=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-b05-valuation-')),clockFile=path.join(temp,'clock');let now=stamp('14:00:00');fs.writeFileSync(clockFile,String(now));
 const entry='function handle(req, res, u, body) {',projection="sharedMarketRead('state',includePrivate)";
 assert.equal(source.split(entry).length,2);assert.equal(source.split(projection).length,2);
 const seeded=source.replace(entry,entry+`
  if(!S.b05ValuationSeeded){
   S.b05ValuationSeeded=true;const at=Date.now(),day='2026-11-16';
   const row={code:'600000',name:'隔离价格归属验证',price:10.4,pct:4,preClose:10,open:10.3,high:10.4,low:10.2,
    volume:1000000,amount:10400000,score:88,paths:['横盘放量'],pathWhy:{横盘放量:'原策略已有量价条件'},poolDay:day,
    sector:'芯片',quoteSource:'tencent',quoteMode:'public-live-unverified',priceBasis:'unadjusted',canTrade:true,canNotify:true,quoteAt:at-1000,receivedAt:at-500};
   S.stocks=[row];S.stocksAt=at-500;S.candidatePool=[row];ingestPx([row]);
   const rows=Array.from({length:30},(_,i)=>({date:new Date(Date.parse(day)-(29-i)*86400000).toISOString().slice(0,10),open:10.2,high:i===29?10.4:11.6,low:10,close:10.2,volume:100000,amount:1020000}));
   klineSet(row.code,{rows,src:'tencent',adjust:'qfq',receivedAt:at-2000});
  }
  const fixtureMarks=path.join(__dirname,'b05-readonly-marks.json');
  if(fs.existsSync(fixtureMarks)){const input=JSON.parse(fs.readFileSync(fixtureMarks,'utf8'));S.stocks=input.stocks;S.candidatePool=input.candidates;S.stocksAt=input.publishedAt;}
 `).replace(projection,`({...sharedMarketRead('state',includePrivate),marketDistribution:{kind:'market-distribution-intraday',source:'打板客',scope:'沪深京 A 股',day:'2026-11-16',quoteAt:Date.now()-30000,knownAt:Date.now()-20000,adv:3000,dec:1000,flat:100,observed:4100,total:4100,upLimit:70,downLimit:10},dabanke:{day:'2026-11-16',knownAt:Date.now()-20000,ecology:[{label:'当日封板',success:70,total:90}]}})`);
 let f;try{f=await createFixture({count:0,clockFile,serverSource:seeded});}catch(error){fs.rmSync(temp,{recursive:true,force:true});throw error;}
 t.after(async()=>{await f.close();fs.rmSync(temp,{recursive:true,force:true});});
 fs.copyFileSync(path.join(f.root,'config/intelligence-center.json'),path.join(f.tmp,'config/intelligence-center.json'));
 const decision=await f.request('/api/decision-center');assert.equal(decision.body.ok,true,JSON.stringify(decision.body));
 const card=decision.body.cards[0];assert.ok(card);const prepared=await f.request('/api/paper','POST',{action:'preparePlan',account:'pool',code:card.code,day:card.day,decisionId:card.decisionId});
 assert.equal(prepared.body.ok,true,JSON.stringify(prepared.body));const plan=prepared.body.plan;
 const executed=await f.request('/api/paper','POST',{action:'executePlan',account:'pool',planId:plan.id});
 assert.equal(executed.body.status,'executed',JSON.stringify(executed.body));assert.equal(executed.body.price,10.4);
 const file=path.join(f.tmp,'data/order-accounts/pool.json'),committed=fs.readFileSync(file),book=JSON.parse(committed),fill=book.account.events[0],quantity=fill.quantity;
 assert.equal(fill.price,10.4);assert.equal(fill.fillEvidence.quotePrice,10.4);
 now+=20000;fs.writeFileSync(clockFile,String(now));
 const raw={code:'600000',price:12,quoteAt:now-1000,receivedAt:now-500,quoteSource:'tencent',priceBasis:'unadjusted',canTrade:true,canNotify:true};
 const record={code:'600000',price:8,quoteAt:stamp('13:59:00'),receivedAt:stamp('13:59:01'),quoteSource:'tencent',quoteMode:'historical',adjust:'qfq'};
 const writeMarks=(stocks,candidates)=>fs.writeFileSync(path.join(f.tmp,'b05-readonly-marks.json'),JSON.stringify({stocks,candidates,publishedAt:now}));
 writeMarks([raw],[record]);
 const marked=await f.request('/api/paper');assert.equal(marked.body.ok,true);const position=marked.body.paper.pool.positions[0];
 assert.equal(position.lastPrice,12,'adjusted signal price cannot value actual raw shares');assert.equal(marked.body.paper.pool.marketValue,12*quantity);
 assert.equal(position.buyPrice,10.4);assert.equal(position.valuationQuote.quoteAt,raw.quoteAt);assert.equal(position.valuationQuote.canTrade,false);
 const ledger=await f.request('/api/paper/ledger');assert.equal(ledger.body.paper.pool.events[0].price,10.4);
 const score=await f.request('/api/paper/execution-score?date='+day);assert.equal(score.body.ok,true,JSON.stringify(score.body));
 const checklist=score.body.checklist.items.find(row=>row.planId===plan.id);assert.equal(checklist.entry.price,10.4);assert.equal(checklist.entry.eventId,fill.eventId);
 // Equal numeric values still require the selected row's original provenance.
 writeMarks([raw],[{...record,price:12}]);const same=await f.request('/api/paper');assert.equal(same.body.paper.pool.positions[0].valuationQuote.quoteAt,raw.quoteAt);
 writeMarks([{...raw,withdrawn:true}],[record]);const rejected=await f.request('/api/paper');
 assert.equal(rejected.body.paper.pool.positions[0].lastPrice,10.4,'missing market mark remains a labelled carried value, never the adjusted record');
 assert.equal(rejected.body.paper.pool.positions[0].valuationQuote.quoteAt,null);assert.equal(rejected.body.paper.pool.positions[0].valuationQuote.canTrade,false);
 assert.deepEqual(fs.readFileSync(file),committed,'read-only valuation and daily consumers cannot alter the original fill, cost or account');
 now=stamp('15:16:00');fs.writeFileSync(clockFile,String(now));
 const login=await f.request('/api/lock/unlock','POST',{role:'edit',password:f.password,fp:'studio-fixture-admin',name:'fixture-admin'},'');
 assert.equal(login.body?.ok,true,'advancing beyond the original editor session requires its normal password renewal');
 const store=require('../src/core/paper-execution-report-store').createPaperExecutionReportStore({root:path.join(f.tmp,'data/shortline-research/execution-reports'),clock:()=>now,canWrite:()=>true});
 const saved=store.save({day,now,book,plans:[plan],observations:[],conditionalOrders:[],sources:{ledgerReadAt:now}});
 const report=await f.request('/api/paper/execution-report?date='+day,'GET',null,login.body.token);assert.equal(report.body.ok,true,JSON.stringify(report.body));
 assert.equal(report.body.dailyReport.reportHash,saved.reportHash);assert.equal(report.body.dailyReport.checklist.items[0].entry.price,10.4);
 assert.equal(report.body.dailyReport.report.sources.ledger.fingerprint,book.fingerprint);assert.deepEqual(fs.readFileSync(file),committed);
});
