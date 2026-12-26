'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process'),{setTimeout:delay}=require('node:timers/promises');
const root=path.resolve(process.argv[2]),out=path.resolve(process.argv[3]);
const {createFixture}=require(path.join(root,'V6_BO/tests/helpers/v6-studio-fixture'));
const at=Date.parse('2026-12-02T10:30:00+08:00');
function history(streak){
 const dates=[];for(let d=Date.parse('2026-12-01T00:00:00Z');dates.length<35;d-=86400000)if(![0,6].includes(new Date(d).getUTCDay()))dates.unshift(new Date(d).toISOString().slice(0,10));
 let close=10;return dates.map((date,i)=>{const before=close;if(i>=dates.length-streak)close=Math.round(close*1.1*100)/100;return {date,open:before,close,high:close,low:before,pct:Math.round((close/before-1)*10000)/100,volume:1000000-i*1000,amount:100000000,priceBasis:'unadjusted',complete:true,closed:true};});
}
const injection=`
const riskOracleTimer=setInterval(async()=>{
 const marker=path.join(__dirname,'risk-oracle-command.json');if(!fs.existsSync(marker))return;clearInterval(riskOracleTimer);
 try{
  const command=JSON.parse(fs.readFileSync(marker,'utf8')),code='600000',rows=command.rows,previous=rows.at(-1).close,now=Date.now();
  const parse=require('./src/core/public-market').parse;
  const quote=(price,age=1000)=>{const q=parse('eastmoney',JSON.stringify({rc:0,data:{f57:code,f43:price,f60:previous,f47:5000,f86:(now-age)/1000}}),code);return {code,name:'明确合成板高对照',price:q.price,preClose:q.previousClose,pct:Math.round((price/previous-1)*10000)/100,speed:1,speedStatus:'reported',priceBasis:'unadjusted',volume:q.volume,turnover:5,amount:5e8,floatCap:5e9,mktcap:8e9,mainInflow:3e7,mainPct:6,quoteSource:'eastmoney',quoteMode:'public-live-unverified',canNotify:true,canTrade:true,tradeDate:'2026-12-02',quoteAt:q.timestamp,receivedAt:now};};
  const q=quote(Math.round(previous*1.05*100)/100);
  // Only this disposable replay supplies a synthetic vendor funds clock independent of price.
  Object.assign(q,{fundsSource:'eastmoney',fundsMethod:'vendor-order-size-estimate',fundsUnit:'CNY',
   fundsRetrievedAt:now-500,fundsSourceTimestamp:command.missingFundsTime?null:now-2000});
  S.candidatePool=[];S.stocks=[quote(Math.round(previous*1.03*100)/100,3000)];S.stocksAt=now;
  S.klines.set(code,{rows,name:q.name,code,src:'eastmoney',adjust:'unadjusted',receivedAt:Date.parse('2026-12-01T15:10:00+08:00')});// Synthetic control only. Keep the three amounts, binding each to its completed bar.
  S.fundDays.set(code,rows.slice(-3).map(({date},i)=>({code,date,main:(i+1)*10000000,source:'eastmoney',
   fundsMethod:'vendor-order-size-estimate',fundsUnit:'CNY',retrievedAt:Date.parse(date+'T15:10:00+08:00'),sourceTimestamp:null})));
  const observedStreak=A.limitUpStreak(rows,rows.length-1,code,q.name,.5,1),trend=A.trendCheck({rows,price:q.price,fundDays:S.fundDays.get(code)});
  em.fetchBatchSnapshot=async (codes,options)=>{if(!codes.includes(code))return [];options.dispatches.set(q,Date.now());return [q];};
  fetchNewsPage=async()=>({data:{fastNewsList:[]}});await refreshNews();await tick();
  const denial=command.streak>=4?govTake(code,'trendsig',true,99.9,{...q,type:'趋势票'}):null;
  const evidence=S.signals.filter(r=>r.code===code).map(r=>({type:r.type,id:r.signalId,publicMarketDiscovery:r.publicMarketDiscovery,canTrade:r.canTrade,evidenceReview:r.evidenceReview,governanceEvidence:r.governanceEvidence}));
  fs.writeFileSync(path.join(__dirname,'risk-oracle-done.tmp'),JSON.stringify({streak:command.streak,observedStreak,quote:q,trend,monitored:monitorCodes.includes(code),signals:evidence,denial,queue:[...INTRADAY.buf.values()].map(x=>({code:x.row.code,id:x.row.signalId})),learning:S.learn.signals.filter(r=>r.code===code).map(r=>({type:r.type,code:r.code,date:r.date,price:r.price}))}));
  fs.renameSync(path.join(__dirname,'risk-oracle-done.tmp'),path.join(__dirname,'risk-oracle-done.json'));
 }catch(e){fs.writeFileSync(path.join(__dirname,'risk-oracle-error.tmp'),JSON.stringify({error:e.message,stack:e.stack}));fs.renameSync(path.join(__dirname,'risk-oracle-error.tmp'),path.join(__dirname,'risk-oracle-error.json'));}
},15).unref();
`;
(async()=>{
 fs.mkdirSync(out,{recursive:true});const records=[];let missingFundsTimeControl;
 for(const {streak,missingFundsTime} of [{streak:3},{streak:4},{streak:5},{streak:3,missingFundsTime:true}]){
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-risk-oracle-')),clock=path.join(temp,'clock');fs.writeFileSync(clock,String(at));let f;
  try{
   const source=fs.readFileSync(path.join(root,'V6_BO/server.js'),'utf8'),anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';assert.equal(source.split(anchor).length,2);
   f=await createFixture({count:1,clockFile:clock,serverSource:source.replace(anchor,anchor+injection)});
   fs.writeFileSync(path.join(f.tmp,'risk-oracle-command.tmp'),JSON.stringify({streak,missingFundsTime,rows:history(streak)}));
   fs.renameSync(path.join(f.tmp,'risk-oracle-command.tmp'),path.join(f.tmp,'risk-oracle-command.json'));
   const done=path.join(f.tmp,'risk-oracle-done.json'),err=path.join(f.tmp,'risk-oracle-error.json');
   for(let i=0;i<500&&!fs.existsSync(done);i++){if(fs.existsSync(err))throw Error(fs.readFileSync(err,'utf8'));await delay(20);}
   assert.ok(fs.existsSync(done),'original tick completed');const receipt=JSON.parse(fs.readFileSync(done));
   const state=(await f.request('/api/state')).body;
   const viewer=(await f.request('/api/state','GET',null,f.viewerToken)).body;
   receipt.radar=state.opportunityRadar.items.map(r=>({code:r.code,signalIds:r.signalIds,kind:r.kind,currentValid:r.currentValid,opposition:r.opposition}));
   receipt.viewerRadar=viewer.opportunityRadar.items.map(r=>({code:r.code,signalIds:r.signalIds,kind:r.kind,currentValid:r.currentValid,opposition:r.opposition}));
   const Journal=require(path.join(root,'V6_BO/src/core/production-signal-journal'));receipt.archivedTriggers=Journal.readEvidence(path.join(f.tmp,'data','signal-evidence'),{date:'2026-12-02',code:'600000'}).records.filter(r=>r.evidence.recordKind==='trigger').map(r=>({id:r.evidence.signalId,code:r.evidence.code,kind:r.evidence.recordKind,boardRisk:r.evidence.governanceEvidence?.review?.boardRisk}));
   if(missingFundsTime)missingFundsTimeControl=receipt;
   else records.push(receipt);
  }finally{if(f)await f.close();fs.rmSync(temp,{recursive:true,force:true});}
 }
 const result={sha:execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),synthetic:true,gitStatus:execFileSync('git',['-C',root,'status','--porcelain'],{encoding:'utf8'}).trim(),node:process.version,scope:'original whole disposable backend parser/tick/trendsig/governance/P03/learning and public radar; no external sending',records,missingFundsTimeControl};
 fs.writeFileSync(path.join(out,'board-risk-oracle.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2));
 if(process.argv.includes('--assert-veto')){
  for(const record of records){
   assert.equal(record.observedStreak,record.streak);
   assert.equal(record.monitored,true);
   if(record.streak>=4){
    assert.equal(record.signals.length,0,'four/five boards cannot produce a formal new event');
    assert.equal(record.queue.length,0);
    assert.equal(record.learning.length,0);
    assert.equal(record.archivedTriggers.length,0);
    assert.equal(record.denial.ok,false);
    assert.equal(record.denial.governanceEvidence.review.boardRisk.maximumKnownConsecutive,record.streak);
    for(const row of [...record.radar,...record.viewerRadar]){
     assert.equal(row.signalIds.length,0);
     assert.match(row.opposition.join('；'),/四连板.*排除正式推荐/);
    }
   }else{
    assert.equal(record.signals.length,1);
    assert.equal(record.queue.length,1);
    assert.equal(record.learning.length,1);
    assert.equal(record.archivedTriggers.length,1);
    assert.equal(record.signals[0].id,record.archivedTriggers[0].id);
    assert.equal(record.archivedTriggers[0].boardRisk.maximumKnownConsecutive,3);
    assert.equal(record.archivedTriggers[0].boardRisk.evidence[0].source,'eastmoney');
    assert.deepEqual(record.viewerRadar,record.radar);
   }
  }
  const {quote,observedStreak,monitored,trend,signals,queue,learning,archivedTriggers}=missingFundsTimeControl;
  assert.equal(observedStreak,3);
  assert.equal(monitored,true);
  assert.deepEqual(trend,records[0].trend);
  assert.deepEqual(quote,{...records[0].quote,fundsSourceTimestamp:null});
  assert.equal(signals.length,0,'a recent receipt without original funds time cannot produce a formal trend event');
  assert.equal(queue.length,0);
  assert.equal(learning.length,0);
  assert.equal(archivedTriggers.length,0);
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
