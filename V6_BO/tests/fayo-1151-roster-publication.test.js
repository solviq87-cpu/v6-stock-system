'use strict';
// Real parser, controlled workbook and observation clock. No market requests.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const {quoteCounts,createExchangeRoster,readRoster,quoteTurnover,exchangeTurnover}=require('../src/server/exchange-roster');
const day='2026-12-02',at=Date.parse(day+'T10:30:00+08:00'),end=Date.parse(day+'T15:15:00+08:00');
function verified(t){
 // Reuse the original untouched miniature three-exchange archive generator.
 const file=fs.readFileSync(path.join(__dirname,'product-market-scope.test.js'),'utf8');
 const prepare=file.match(/const prepare=String\.raw`([\s\S]*?)\n`;/)[1];
 const app=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-current-denominators-'));
 const root=path.join(app,'data','exchange-roster');
 t.after(()=>fs.rmSync(app,{recursive:true,force:true}));
 fs.mkdirSync(root,{recursive:true,mode:0o700});
 const script=path.resolve(__dirname,'../scripts/exchange-roster.py');
 execFileSync(process.env.V6_MODEL_PYTHON||'python3',['-I','-B','-c',prepare,script,root,day]);
 const roster=readRoster(root,day);
 assert.equal(roster?.identity.verifiedMembership,true);
 assert.equal(roster.codes.size,5);
 return {roster,display:createExchangeRoster(app).display};
}
const tick=(code,when=at)=>({code,quoteSource:'tencent',tradeDate:day,priceBasis:'unadjusted',price:10,
 quoteAt:when-9000,receivedAt:when,volumeUnit:'shares',volume:101,turnover:0.51,pct:3});
const read=(display,rows,now=at)=>display(day,rows,at,now).quotes;
const rows=()=>['000586','920001','600000'].map(code=>tick(code));
const count=(quotes,eligible,expired,unverified)=>{
 const b=quotes.base10m;
 assert.deepEqual([b.eligible,b.expired,b.unverified],[eligible,expired,unverified]);
 assert.equal(b.expected,b.eligible+b.expired+b.unverified);
 assert.equal(b.maxAgeMs,600000);
 assert.equal(quotes.absent+quotes.conflict+quotes.unknown+quotes.priorDay+quotes.dated,b.expected);
};
test('MD13 reading coverage retains original ages and the earliest supplier deadline without changing publication totals',t=>{
 const {display}=verified(t);
 const batch=rows();
 batch[0].sourceReceipt={quality:{validUntil:at+5}};
 batch[0].expiresAt=at+15;
 batch[1].feed={expiresAt:new Date(at+10).toISOString()};
 count(read(display,batch,at+5),3,0,2);
 const first=read(display,batch,at+6);
 count(first,2,0,3);
 assert.equal(first.measurements[0].baseAtPublication.within10m,3);
 assert.equal(first.dated,3);
 count(read(display,batch,at+10),2,0,3);
 count(read(display,batch,at+11),1,0,4);
 count(read(display,batch,at+591000),1,0,4);
 count(read(display,batch,at+591001),0,3,2);
});
test('MD02 MD13 same-array corrections do not reuse earlier source or board totals',t=>{
 const {display}=verified(t);
 const batch=rows();
 batch[0].feed={quality:{withdrawn:false}};
 const prior=read(display,batch);
 count(prior,3,0,2);
 batch[0].feed.quality.withdrawn=true;
 const next=read(display,batch);
 count(next,2,0,3);
 assert.equal(next.dated,2);
 assert.equal(next.measurements[0].boardCoverage.rows.find(x=>x.board==='深市主板').dated,0);
 assert.equal(prior.dated,3);
 batch[0].feed.quality.withdrawn=false;
 count(read(display,batch),3,0,2);
 batch[1]=tick('000586');
 const conflict=read(display,batch);
 count(conflict,1,0,4);
 assert.equal(conflict.conflict,1);
 assert.equal(conflict.absent,3);
});
test('MD02 MD13 late or withdrawn declarations cannot contribute to dated breadth, even for a retained old tick',t=>{
 const {roster}=verified(t);
 const invalid=[];
 for(const age of [1000,18000]){
  for(const layer of ['quality','feed','sourceReceipt']){
   for(const patch of [{firstKnownAt:at+1},{knownAt:at+1},{publishedAt:at+1},{validUntil:at-1},{revoked:true}]){
    const sample=rows();Object.assign(sample[0],{quoteAt:at-age,[layer]:patch});
    const {totals,measurements}=quoteCounts(roster,sample,at);
    if(totals.dated!==2||totals.unknown!==1||totals.rising!==2||measurements[0].dated!==2)
     invalid.push([age,layer,...Object.keys(patch)]);
   }
  }
 }
 assert.deepEqual(invalid,[]);
});
test('MD23 SZSE and BSE compare with the applicable float shares, never a market value or an invalid receipt',t=>{
 const {roster}=verified(t);
 const invalid=[];
 for(const [code,key] of [['000586','szseTurnover'],['920001','bseTurnover']]){
  const q=tick(code,end), summary=x=>quoteCounts(roster,[x],end).measurements[0]?.[key];
  for(const marketValue of [29e8,200e8,500e8]){
   const row={...q,mktcap:marketValue,floatCap:13e8};
   const comparison=quoteTurnover(roster,row,end);
   assert.equal(comparison.floatShares,20000);
   assert.equal(comparison.recomputedTurnover,.51);
   assert.equal(comparison.canTrade||comparison.canNotify||comparison.canTrain,false);
   assert.equal(summary(row).consistent,1);
  }
  for(const patch of [{feed:{quality:{revoked:true}}},{sourceReceipt:{quality:{firstKnownAt:end+1}}},
   {publishedAt:end+1},{validUntil:end-1},{symbol:'600099'},{quoteAt:at},{receivedAt:end+1},
   {volumeStatus:'estimated'},{volumeConflict:true},{turnoverConflict:true},{fieldIssues:{f5:'malformed'}}]){
   const row={...q,...patch};
   const direct=quoteTurnover(roster,row,end);
   if(direct||summary(row)?.consistent)invalid.push([code,...Object.keys(patch),!!direct,!!summary(row)?.consistent]);
  }
  assert.equal(quoteTurnover(roster,{...q,validUntil:end},end).comparison,'consistent');
  assert.equal(summary({...q,validUntil:end}).consistent,1);
 }
 assert.equal(quoteTurnover(roster,tick('600000',end),end),null);
 assert.deepEqual(invalid,[]);
});
test('MD23 dated closing evidence cannot be reassigned, revoked or first known after its declared availability',t=>{
 const {roster}=verified(t);
 const m={tradeDate:day,code:'000586',availableAt:end,checkedAt:end+3000,scope:'market-close',source:'tencent',
  canTrade:false,canTrain:false,canNotify:false,retrospective:true,turnoverUnit:'percent',turnover:0.51,volumeShares:101};
 assert.equal(exchangeTurnover(m,roster).comparison,'consistent');
 assert.equal(exchangeTurnover({...m,quality:{knownAt:end,validUntil:end}},roster).comparison,'consistent');
 const invalid=[];
 for(const patch of [{revoked:true},{symbol:'920001'},{volumeStatus:'estimated'},{turnoverConflict:true},
  {reportedAt:end+1},{sourceReceipt:{quality:{firstKnownAt:end+1}}},{feed:{quality:{withdrawn:true}}},
  {quoteAt:at},{validUntil:end-1},{availableAt:at}]){
  if(exchangeTurnover({...m,...patch},roster))invalid.push(Object.keys(patch));
 }
 assert.deepEqual(invalid,[]);
});
test('MD23 retained intraday turnover uses the original batch without becoming a close claim',t=>{
 const {roster}=verified(t);
 for(const code of ['000586','920001']){
  const sample=tick(code);
  const measured=quoteTurnover(roster,sample,at);
  assert.equal(measured?.recomputedTurnover,.51);
  assert.equal(measured.availableAt,at);
  assert.equal(measured.canTrade||measured.canNotify||measured.canTrain,false);
  const group=quoteCounts(roster,[sample],at).measurements[0];
  assert.equal(group.szseTurnover,undefined);
  assert.equal(group.bseTurnover,undefined);
  for(const patch of [{tradeDate:'2026-12-01'},{quoteAt:at-86400000},{quoteAt:at+1},{receivedAt:at+1},
   {quoteAt:null},{currentSourceConfirmed:false},{sourceReceipt:{quality:{withdrawn:true}}},{volumeKnownAt:at+1}]){
    assert.equal(quoteTurnover(roster,{...sample,...patch},at),null);
  }
  assert.equal(quoteTurnover(roster,sample,end),null);
 }
});
function closingPair(){
 const gate=require('../src/core/live-fourteen-evidence');
 const code='600000',date='2026-11-26',at=t=>Date.parse(date+'T'+t+'+08:00'),now=at('16:00:00');
 const raw={date,open:9,high:10,low:9,close:10,volume:100000,amount:1e8,turnover:null};
 const history={code,src:'tx',frequency:'1d',adjust:'qfq',receivedAt:at('15:20:00'),volumeUnit:'lots',sharesPerLot:100,
  amountUnit:'CNY',amountMethod:'close-times-volume-estimate',rows:[{...raw,date:'2026-11-25',close:9},raw]};
 const session=d=>!['2026-11-21','2026-11-22'].includes(d);
 const bar=require('../src/core/stock-measurements').chartSeries(history,{code,session,now}).rows.at(-1);
 const row={quoteSource:'tencent',code,tradeDate:date,priceBasis:'unadjusted',quoteMode:'public-live-unverified',
  quoteAt:at('15:14:00'),receivedAt:at('15:14:04'),price:10,preClose:9,low:9,open:9,high:10,volumeUnit:'lots',
  volume:100000,amountMethod:'reported',amount:99e6,amountUnit:'CNY',turnover:2,floatCap:5e9};
 const batch={rows:[row],at:at('15:14:05'),snapshotVersion:'a'.repeat(64)};
 const check=(patch={},h=history,b=bar,p={})=>
  gate.marketCloseMeasures(code,h,b,{...batch,rows:[{...row,...patch}],...p},now,session);
 return {history,bar,batch,check};
}
test('MD23 original daily bars and quote rows are checked at their own cutoff before the closing projection',()=>{
 const {history,bar,batch,check}=closingPair();
 assert.equal(check().turnover,2);
 assert.equal(check({feed:{firstKnownAt:batch.at}}).turnover,2);
 const invalid=[];
 for(const [source,cutoff] of [['quote',batch.at],['batch',batch.at],['history',history.receivedAt],['bar',history.receivedAt],
  ['row',history.receivedAt],['prior',history.receivedAt]]){
  for(const patch of [{feed:{quality:{withdrawn:true}}},{sourceReceipt:{quality:{publishedAt:cutoff+1}}},
    {sourceReceipt:{quality:{firstKnownAt:cutoff+1}}},{quality:{validUntil:cutoff-1}}]){
   const [q,h,b,p]=structuredClone([{},history,bar,{}]);
   Object.assign({quote:q,history:h,bar:b,batch:p,row:h.rows[1],prior:h.rows[0]}[source],patch);
   if(check(q,h,b,p))invalid.push([source,patch]);
  }
 }
 assert.deepEqual(invalid,[]);
});
test('MD02 MD13 a damaged source clock with a dated envelope cannot abort another instrument',()=>{
 const roster={codes:new Set(['600000','000586']),day};
 for(const quoteAt of [null,undefined,0,Infinity,-1,'n/a',Number.MAX_SAFE_INTEGER]){
  const broken={...tick('600000'),quoteAt,feed:{quality:{tradeDate:day}}};
  const {totals,baseTimes}=quoteCounts(roster,[broken,tick('000586')],at);
  assert.deepEqual([totals.dated,totals.unknown,totals.rising,baseTimes.length],[1,1,1,1]);
 }
});
test('MD02 MD13 negative source receipts survive projection, feed and provenance nesting',()=>{
 const {quoteSnapshotFields,quoteUseEligibility,baseQuoteEligibility}=require('../src/core/quote-observation-view');
 const original={...tick('600000'),canTrade:true,canNotify:true};
 const roster={codes:new Set([original.code]),day};
 assert.equal(quoteUseEligibility(original,at).canNotify,true);
 const bad=[];
 for(const key of ['quality','feed','sourceReceipt','provenance']){
  for(const patch of [{authorized:false},{ok:false},{success:false},{available:false},{currentSourceConfirmed:false},{revoked:true},
      {rc:2},{state:'rejected'},{status:'error'},{sourceTradeDate:'2026-12-01'},{sourceTimestamp:at+1},
      {quoteProvider:'sina'},{provider:'sina'},{source:'sina'},{quality:{feed:{revoked:true}}}]){
   const sample={...original,[key]:patch};
   const {totals,baseTimes}=quoteCounts(roster,[sample],at);
   const projected={code:sample.code,price:sample.price,...quoteSnapshotFields(sample)};
   if(totals.dated||baseTimes.length||baseQuoteEligibility(sample,at).eligible||quoteUseEligibility(sample,at).canNotify||
      quoteUseEligibility(projected,at).canTrade)bad.push([key,Object.keys(patch)[0]]);
  }
 }
 assert.deepEqual(bad,[]);
 const good={...original,sourceReceipt:{available:true,provider:'tencent',authorized:true,sourceTradeDate:day,
  sourceTimestamp:original.quoteAt,rc:0,quality:{ok:true,success:true,canNotify:false}}};
 assert.equal(quoteCounts(roster,[good],at).totals.dated,1);
 assert.equal(quoteUseEligibility(good,at).canTrade,true);
 assert.equal(quoteUseEligibility(good,at).canNotify,false);
 assert.equal(baseQuoteEligibility(good,at).screeningEligible,false);
});
test('MD13 an invalid nested receipt cannot contribute breadth and does not erase the other dated observations',()=>{
 const roster={codes:new Set(['600000','000586']),day};
 const cycle={};cycle.quality=cycle;
 for(const layer of [[],false,'no',cycle,{quality:{quality:{quality:{quality:{quality:{ok:true}}}}}}]){
  const invalid={...tick('600000'),feed:layer};
  const {totals}=quoteCounts(roster,[invalid,tick('000586')],at);
  assert.deepEqual([totals.dated,totals.unknown],[1,1]);
 }
});

test('MD13 a deeper receipt may restrict screening without becoming a trade veto and cannot claim a later observation',()=>{
 const {baseQuoteEligibility,quoteUseEligibility,nestedScreeningVeto}=require('../src/core/quote-observation-view');
 const row=patch=>({...tick('000586'),canTrade:true,canNotify:true,provenance:{sourceReceipt:{quality:patch}}});
 for(const patch of [{canNotify:false},{quoteScreeningVeto:true}]){
  const sample=row(patch);
  assert.equal(nestedScreeningVeto(sample),true);
  assert.equal(baseQuoteEligibility(sample,at).screeningEligible,false);
  assert.equal(quoteUseEligibility(sample,at).canTrade,true);
 }
 const good=row({sourceTimestamp:at-200,receivedAt:at-100});
 assert.equal(baseQuoteEligibility(good,at).screeningEligible,true);
 for(const bad of [{receivedAt:at-9001},{firstObservedAt:at+1},{receivedAt:at-1,sourceTimestamp:at},{sourceAt:at-9001}]){
  assert.equal(baseQuoteEligibility(row(bad),at).eligible,false,JSON.stringify(bad));
 }
});
test('MD23 decimal comparison at half a hundredth matches exchange whole shares, above and below remain distinct',t=>{
 const {roster}=verified(t);
 for(const [code,key] of [['000586','szseTurnover'],['920001','bseTurnover']]){
  const close={tradeDate:day,code,availableAt:end,checkedAt:end+3000,scope:'market-close',source:'tencent',
   canTrade:false,canTrain:false,canNotify:false,retrospective:true,turnoverUnit:'percent'};
  for(const [volume,rate,expected,equal] of [[201,1.005,1.01,true],[201,1.0049999999999997,1.01,false],
    [201,1.0050000000000001,1.01,true],[200,1.005,1,false],[1,.005,.01,true],
    [1,1e-7,.01,false],[101,.505,.51,true],[201,1.02,1.01,false]]){
   const row={...tick(code,end),volume,turnover:rate};
   const packet={...close,turnover:rate,volumeShares:volume};
   for(const result of [quoteTurnover(roster,row,end),exchangeTurnover(packet,roster)]){
    assert.equal(result.recomputedTurnover,expected);
    assert.equal(result.comparison,equal?'consistent':'different',String(rate));
    assert.equal(result.canTrade||result.canTrain||result.canNotify,false);
   }
   const measure=quoteCounts(roster,[row],end).measurements[0][key];
   assert.equal(measure.consistent,+equal);
   assert.equal(measure.different,+!equal);
   assert.equal(row.turnover,rate);
  }
  assert.equal(exchangeTurnover({...close,volumeShares:201,turnover:1.01,fieldIssues:{f8:'invalid'}},roster),null);
 }
});
test('MD02 MD13 MD23 individual declared measurement errors stay unavailable across projections and board counts',t=>{
 const {roster,display}=verified(t);
 const {quoteMeasureFields,quoteScreenMeasures}=require('../src/core/quote-observation-view');
 const {quoteNumbers}=require('../src/core/stock-measurements');
 const clean={...tick('000586'),amount:1010,amountMethod:'reported',amountUnit:'CNY',floatCap:13e8,mktcap:200e8};
 const rows=[{...clean,fieldIssues:{}}];
 const expected={volumeShares:101,amountYuan:1010,turnover:.51,floatCap:13e8};
 const fields={f5:'volumeShares',f6:'amountYuan',f8:'turnover',f21:'floatCap'};
 const readBoard=()=>read(display,rows).measurements[0];
 assert.equal(readBoard().fields.turnover.present,1);
 for(const [raw,field]of Object.entries(fields)){
  rows[0].fieldIssues[raw]='malformed';
  const row=structuredClone(rows[0]);
  const projected={...clean,...quoteMeasureFields(row)};
  for(const candidate of [row,projected]){
   const values=quoteNumbers(candidate);
   for(const [k,v]of Object.entries(expected))assert.equal(values[k],k===field?null:v,raw+' '+k);
   assert.equal(values.mktcap,200e8);
   const screen=quoteScreenMeasures(candidate);
   if(raw!=='f5')assert.equal(screen[raw==='f6'?'amount':field],null);
   const compared=quoteTurnover(roster,candidate,at);
   if(raw==='f5'||raw==='f8')assert.equal(compared,null);
   else assert.equal(compared.comparison,'consistent');
  }
  const summary=readBoard();
  assert.equal(summary.fields[field].invalid,1);
  assert.equal(summary.fields[field].present,0);
  const board=summary.boardCoverage.rows.find(r=>r.board==='深市主板');
  assert.deepEqual([board.withVolume,board.withAmount,board.withTurnover],[+(raw!=='f5'),+(!['f5','f6'].includes(raw)),+(raw==='f21')]);
  assert.deepEqual(rows[0],row);
  delete rows[0].fieldIssues[raw];
  assert.equal(readBoard().fields[field].present,1);
 }
});
