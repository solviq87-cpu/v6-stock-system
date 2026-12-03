'use strict';
// Usage: node joint-replay.cjs /path/to/checkout > receipt.json
// The ordinary server, source parser, monitor, journal, both permission projections and P03 queue do the work.
// Only the disposable test server receives fixture inputs and a one-time in-process measurement.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {performance} = require('node:perf_hooks');
const {execFileSync} = require('node:child_process');
const crypto = require('node:crypto');
const {setTimeout:delay} = require('node:timers/promises');
const root=path.resolve(process.argv[2] || '.');
const app=path.join(root,'V6_BO');
const mod=name=>require(path.join(app,name));
const {createFixture}=mod('tests/helpers/v6-studio-fixture');
const hash=value=>crypto.createHash('sha256').update(typeof value==='string'?value:JSON.stringify(value)).digest('hex');
const security='600000',day='2026-12-02',begin=Date.parse(day+'T10:30:00+08:00');
const input={code:security,day,previousClose:10,initial:10.5,trigger:11,rawLots:5000,
  turnover:5,amount:5e8,floatCap:5e9,mainInflow:3e7,mainPct:6};
const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
const injection=`
const jointTimer=setInterval(async()=>{
 const marker=path.join(__dirname,'joint-command.json');if(!fs.existsSync(marker))return;
 clearInterval(jointTimer);
 try {
 const {clock,initialAt,confirmAt,stock}=JSON.parse(fs.readFileSync(marker,'utf8'));
 const {performance}=require('node:perf_hooks'),used=process.cpuUsage(),start=performance.now(),loopStart=performance.eventLoopUtilization();
 const setClock=(v)=>{fs.writeFileSync(clock+'.next',String(v));fs.renameSync(clock+'.next',clock)};
 const parse=require('./src/core/public-market').parse;
 const quote=(now,price,lag)=>{
  const d=parse('eastmoney',JSON.stringify({rc:0,data:{f57:stock.code,f43:price,f60:stock.previousClose,f47:stock.rawLots,f86:(now-lag)/1000}}),stock.code);
  return {code:d.code,name:'联动回放样本',price:d.price,pct:Math.round((d.price/d.previousClose-1)*100),speed:1,
    volume:d.volume,turnover:stock.turnover,amount:stock.amount,floatCap:stock.floatCap,mktcap:8e9,
    mainInflow:stock.mainInflow,mainPct:stock.mainPct,quoteSource:'eastmoney',
    quoteMode:'public-live-unverified',canNotify:true,canTrade:true,tradeDate:stock.day,quoteAt:d.timestamp,receivedAt:now};
 };
 const feed=now=>{
   setClock(now);const old=quote(now,stock.initial,2000);
   S.stocks=[old];S.stocksAt=now;
   em.fetchBatchSnapshot=async codes=>codes.includes(stock.code)?[quote(now,stock.trigger,1000)]:[];
 };
 S.candidatePool=[];feed(initialAt);await tick();const withMissingNews=S.signals.length;
 fetchNewsPage=async()=>({data:{fastNewsList:[]}});setClock(confirmAt);await refreshNews();
 feed(confirmAt);await tick();const usedNow=process.cpuUsage(used);
 const queue=[...INTRADAY.buf.values()].map(x=>({code:x.row.code,id:x.row.signalId}));
 const save={withMissingNews,code:stock.code,monitored:monitorCodes.includes(stock.code),queue,
   signals:S.signals.filter(s=>s.code===stock.code).map(s=>({code:s.code,id:s.signalId,origin:s.publicMarketDiscovery,ts:s.ts})),
   news:S.news.riskSnapshot.status,tickWallMs:performance.now()-start,tickCpuMs:(usedNow.user+usedNow.system)/1000,
   loopActiveMs:performance.eventLoopUtilization(loopStart).active,processPeakRssKiB:process.resourceUsage().maxRSS};
 fs.writeFileSync(path.join(__dirname,'joint-done.json'),JSON.stringify(save));
 }catch(error){fs.writeFileSync(path.join(__dirname,'joint-error'),String(error.message).slice(0,200));}
},15).unref();
`;
function paperProjection(state){
 return Object.fromEntries(['pool','pre','mirror'].filter(k=>state.paper?.[k]).map(k=>{
  const a=state.paper[k];return [k,{cash:a.cash,equity:a.equity,realized:a.realized,marketValue:a.marketValue}];
 }));
}
function fileTotals(dir){
 let bytes=0,files=0;
 for(const entry of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,entry.name);
  if(entry.isDirectory()){const t=fileTotals(p);bytes+=t.bytes;files+=t.files;}
  else if(entry.isFile()){files++;bytes+=fs.statSync(p).size;}}
 return {files,bytes};
}
async function intraday(){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-join-')),clock=path.join(tmp,'clock');
 fs.writeFileSync(clock,String(begin));
 let f;
 try{
  const source=fs.readFileSync(path.join(app,'server.js'),'utf8');assert.equal(source.split(anchor).length,2);
  const started=performance.now();
  f=await createFixture({count:1,clockFile:clock,serverSource:source.replace(anchor,anchor+injection)});
  const bootMs=performance.now()-started;
  const before=(await f.request('/api/state')).body,preBalance=paperProjection(before);
  assert.ok(Object.hasOwn(preBalance,'pool'));
  const store=path.join(f.tmp,'data','signal-evidence');
  const preSize=fs.existsSync(store)?fileTotals(store):{files:0,bytes:0};
  const wall=performance.now(),command=path.join(f.tmp,'joint-command.json');
  fs.writeFileSync(command+'.next',JSON.stringify({clock,initialAt:begin+2000,confirmAt:begin+4000,stock:input}));
  fs.renameSync(command+'.next',command);
  const done=path.join(f.tmp,'joint-done.json'),err=path.join(f.tmp,'joint-error');
  for(let i=0;i<500&&!fs.existsSync(done);i++){if(fs.existsSync(err))throw Error(fs.readFileSync(err,'utf8'));await delay(20);}
  assert.ok(fs.existsSync(done),'fixture journal and queue completed');
  const t=JSON.parse(fs.readFileSync(done));
  const [editor,viewer]=await Promise.all([f.request('/api/state'),f.request('/api/state','GET',null,f.viewerToken)]);
  const httpVisibleMs=performance.now()-wall;
  assert.equal(editor.status,200);assert.equal(viewer.status,200);
  assert.equal(t.withMissingNews,0);assert.equal(t.news,'available');assert.ok(t.monitored);
  const archived=editor.body.intradayDiscoveries.items.find(r=>r.code===security);
  assert.ok(archived,'public monitor discovered stock outside empty preselection pool');
  const id=archived.signalId;assert.match(id,/^[a-f0-9]{64}$/);
  assert.ok(t.queue.some(r=>r.id===id&&r.code===security),'P03 queue identity');
  assert.ok(t.signals.some(s=>s.id===id&&s.origin===true),'original committed signal');
  for(const response of [editor,viewer]){
   assert.ok(response.body.opportunityRadar.items.some(r=>r.code===security&&r.signalIds.includes(id)),'role-visible radar linked to journal');
   assert.ok(response.body.intradayDiscoveries.items.some(r=>r.signalId===id));
  }
  assert.equal(viewer.body.systemReadiness,undefined);assert.deepEqual(paperProjection(editor.body),preBalance);
  const event=mod('src/core/production-signal-journal').readEvidence(store,{date:day,code:security,id}).records[0];
  const evidence=event.evidence;
  assert.equal(evidence.signalId,id);assert.equal(evidence.code,security);assert.equal(evidence.canTrade,false);
  const after=fileTotals(store);
  return {code:security,day,rawInputHash:hash(input),triggerId:id,editorAndViewerSamePublicTrigger:true,
    originalAt:archived.quoteAt,receivedAt:archived.receivedAt,discoveredAt:archived.discoveredAt,capturedAt:evidence.capturedAt??null,archivedAt:event.recordedAt,
    referencePrice:archived.price,archiveFieldDigests:Object.fromEntries(Object.entries(evidence).filter(([k])=>k!=='signalId'&&k!=='evidenceFingerprint').map(([k,v])=>[k,hash(v)])),riskMissingVeto:t.withMissingNews===0,newsAfterRefresh:t.news,queueLength:t.queue.length,
    queuedSameId:true,providerAcceptedAt:null,deviceDeliveredAt:null,financialAccountDigest:hash(preBalance),
    paperAccountMutated:false,scope:'synthetic frozen provider transport, original parser, complete loopback server and private P03 queue',
    timings:{bootMs,tickWallMs:t.tickWallMs,tickCpuMs:t.tickCpuMs,eventLoopActiveMs:t.loopActiveMs,confirmedVisibleHttpMs:httpVisibleMs,quoteToDiscoveryMarketMs:archived.discoveredAt-archived.quoteAt,processPeakRssKiB:t.processPeakRssKiB},
    journalDelta:{files:after.files-preSize.files,bytes:after.bytes-preSize.bytes}};
 }finally{if(f)await f.close();fs.rmSync(tmp,{recursive:true,force:true});}
}
function daily(){
 const bytes=fs.readFileSync(path.join(root,'docs/validation/fayo-strategy-comparison-20261128/history.json'));
 const history=JSON.parse(bytes);assert.equal(history.stocks[0].symbol,security);
 const report=mod('src/core/native-strategy-daily-runner').runNativeDaily(history);
 const plan=mod('src/core/strategy-paper-intent-plan').buildPaperIntentPlan(report.replay,{capital:100000,maxPositionPct:10});
 assert.equal(report.canTrade,false);assert.equal(plan.datasetFingerprint,report.replay.datasetFingerprint);
 const systems=[...new Set(report.signals.map(s=>s.system))].sort();
 assert.deepEqual(systems,['bazi','fourteen','gpt','python']);assert.equal(report.signals.length,history.stocks[0].bars.length*4);
 const snapshot={datasetFingerprint:plan.datasetFingerprint,asOf:history.asOf,symbols:[]};
 const account={cash:100000,positions:{},ledger:[]},before=hash(account);
 const simulate=mod('src/core/paper-intent-simulator').simulatePaperIntents;
 const applied=simulate(plan,snapshot,account);
 assert.equal(applied.accountMutated,false);assert.equal(applied.brokerConnected,false);assert.equal(hash(account),before);
 assert.equal(plan.intentCount,0);assert.equal(applied.fills.length,0);assert.equal(applied.cash,account.cash);
 return {security,asOf:history.asOf,source:history.source,fileSha256:hash(bytes.toString('utf8')),
  rawProviderResponseSha256:history.rawHash,recordCount:history.stocks[0].bars.length,decisions:report.signals.length,systems,
  evaluation:report.coverage,decisionDigest:hash(report.signals.map(s=>[s.system,s.symbol,s.date,s.verdict])),
  fingerprint:plan.datasetFingerprint,proposalCount:plan.intentCount,fills:applied.fills.length,accountDigestBeforeAndAfter:before,
  canTrade:report.canTrade,accountMutated:applied.accountMutated};
}
(async()=>{const receipt={sha:execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),node:process.version,
  daily:daily(),intraday:await intraday(),identityBoundary:'real historical daily decisions use dataset fingerprint and trading date; the synthetic intraday event uses the archived signal ID. Same symbol alone does not join separate observation windows.'};
 process.stdout.write(JSON.stringify(receipt,null,2)+'\n');
})().catch(e=>{console.error(e);process.exitCode=1;});
