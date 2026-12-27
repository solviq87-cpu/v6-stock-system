'use strict';
// Retrospective, read-only. Public receipts from the separate private store. Replayed offline, no remote calls.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const O=__dirname,P=path.join(process.env.FAYO_PRIVATE,'fields'),meta=JSON.parse(fs.readFileSync(path.join(O,'flow-source.json'))),patched=process.argv[2]==='proposed';
const {pathToFileURL}=require('node:url'),req=require('node:module').createRequire(path.resolve('server.js'));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),H=f=>sha(fs.readFileSync(f)),hash=v=>sha(JSON.stringify(v));
const read=p=>fs.readFileSync(path.join(P,p),'utf8'),json=p=>JSON.parse(read(p));
const idx=JSON.parse(fs.readFileSync(path.resolve(O,'../increment-input.json'))),plan=JSON.parse(fs.readFileSync(path.resolve(O,'../increment-plan.json')));
assert.equal(idx.privateBarsSha256,sha(read('bars.json')));const bars=json('bars.json');
for(const [k,v]of Object.entries(meta.raw))assert.equal(v.sha256,H(path.join(P,k)));
for(const file of ['bazi.js','analysis.js','src/core/decision-evidence.js','src/core/native-strategy-daily-runner.js'])assert.equal(H(file),plan.code[file]);
const B=req('./bazi'),{fetchCloseFlow}=req('./src/research/close-stock-details'),{usableFundingEvidence}=req('./src/core/decision-evidence'),{runNativeDaily}=req('./src/core/native-strategy-daily-runner');
const load=n=>import(pathToFileURL(path.resolve('public/nova/muse-'+n+'.mjs')).href);
const files=['src/research/close-stock-details.js',...['source-sina-extra','source-supply','core-chain','pipeline','fund-flow','source-mainflow'].map(k=>'public/nova/muse-'+k+'.mjs')];
const report={pin:meta.pin,isolatedPatch:patched,inputs:H(path.join(O,'flow-source.json')),runAt:new Date().toISOString(),sourceHashes:Object.fromEntries(files.map(f=>[f,H(f)])),symbols:{},negatives:[],pairs:{},fn115:[]};
const count=(arr,fn)=>{const out={};for(const item of arr){const k=fn(item);out[k]=(out[k]??0)+1;}return out;};
const rows=[],snapshots={},dates=Object.keys(bars['000837']).sort();
const primary=plan.tickers,latest=dates.at(-1);assert.equal(latest,'2026-12-25');
const hist={source:'imported',provider:'SZSE',asOf:latest,priceBasis:'unadjusted',datasetId:'SZSE1815-all-methods',stocks:primary.map(symbol=>({symbol,bars:dates.map(d=>bars[symbol][d])}))};
function aggregate(arr){
 const changed=arr.filter(r=>r.after!==r.before);
 const matrix={};
 for(const r of arr){const k=r.before+'→'+r.after;(matrix[k]??={})[r.target]=(matrix[k][r.target]??0)+1;}
 const diff=arr.map(x=>x.delta);
 return {n:arr.length,changed:changed.length,meanFundChange:!arr.length?null:+(diff.reduce((n,v)=>n+v,0)/arr.length).toFixed(6),movement:matrix};
}
(async()=>{
 const {parseSinaFundFlow,fetchSinaFundFlow}=await load('fund-flow');
 const {normalizeMainFlow,fromSinaFundFlow}=await load('source-mainflow');
 const {normalizeMoneyFlowSnapshot,normalizeMoneyFlowDaily}=await load('source-sina-extra');
 const {createMarketSupply}=await load('source-supply');
 for(const code of primary){
  const rf='flow'+code+'.json',mf='muse'+code+'.json',raw=read(rf),publicTwo=read(mf),q=json(rf),bins=json('detail'+code+'.json'),snapshot=json('snap'+code+'.json');
  const at=Date.parse(meta.raw[rf].knownAt)+1,terminal=bars[code][latest];
  const service=async url=>{assert.equal(url,meta.raw[mf].url);return {ok:true,text:async()=>publicTwo};};
  const consumer=createMarketSupply({fetchImpl:service,now:()=>Date.parse(meta.raw[mf].knownAt)+1,sleep:async()=>{}});
  const snap=normalizeMoneyFlowSnapshot(snapshot,{quote:{price:terminal.close,volumeShares:terminal.volume}});
  const dayType=normalizeMoneyFlowDaily(q,{limit:60});
  assert.equal(snap.netCheckOk,patched);assert.equal(snap.asOf,null);
  const record={replayedSuppliedBytes:true,latestRealEndpoint:[],snapshot:{dated:snap.date,sourceTime:snap.time,allTierNetAccepted:snap.netCheckOk,
    ratioMisreadsCompass:snap.mainRatioPct===Number(snapshot.r0x_ratio),turnoverUnit:snap.turnoverUnit},history:{}};report.symbols[code]=record;
  if(patched){assert.equal(snap.mainRatioPct,null);assert.equal(snap.compassDegrees,Number(snapshot.r0x_ratio));assert.equal(snap.turnoverPct,Number(snapshot.turnover)/100);assert(Math.abs(snap.tierNetYuan.r3-Number(bins[0].r3_net))<1e-6);}
  for(const [i,v]of q.slice(0,2).entries()){
   const day=v.opendate,bar=bars[code][day],obj=await fetchSinaFundFlow('sz'+code,{fetchImpl:service,code,expectedDate:day,expectedClose:bar.close,expectedAmountYuan:bar.amount});
   const first=await consumer.mainForceSinaDaily({code,market:'sz',targetDay:day}),second=await consumer.mainForceSinaDaily({code,market:'sz',targetDay:day});
   if(first){assert.equal(first.time,null);assert.equal(first.supply.asOf,null);assert.equal(second.cached,true);assert.equal(first.mainNet,second.mainNet);}
   record.latestRealEndpoint.push({day,priceExact:bar.close===+v.trade,usingExchangePriceAndAmount:obj.status,unpricedSupply:!!first,
    supplyUsesR0:first?first.mainNet===+v.r0_net:null,supplyUsesAll:first?first.mainNet===+v.netamount:null,cacheRead:second?.cached??false,hasSourceTime:first?.time!=null});
   if(first&&patched)assert.equal(first.mainNet,+v.r0_net);
  }
  for(const [j,v]of q.entries()){
   const day=v.opendate,z=bars[code][day],i=dates.indexOf(day),next=bars[code][dates[i+1]],x=Number(v.r0_net),u=Number(v.netamount);
   const desktop=parseSinaFundFlow(raw,{code,expectedDate:day,expectedClose:z.close,expectedAmountYuan:z.amount});
   const bridge=desktop.status==='ok'?normalizeMainFlow(fromSinaFundFlow(desktop)):null;
   if(bridge&&patched){
    assert.equal(bridge.main.netYuan,x);assert.equal(bridge.tiers.large.netYuan,null);
    assert.equal(bridge.main.ratio,Number(v.r0_ratio));assert.equal(bridge.checks.ratioDenominatorOk,null);
    assert.equal(desktop.r1NetYuan,null);assert.equal(desktop.remainingTiersNetYuan,u-x);
   }
   if(patched){assert.equal(dayType[j].turnoverPct,+v.turnover/100);assert.equal(dayType[j].mainRatioRaw,+v.r0_ratio);assert.equal(dayType[j].mainRatioPct,Math.abs(+v.r0_ratio)>1?null:+v.r0_ratio*100);assert.equal(dayType[j].compassDegrees,+v.r0x_ratio);}
   const source=await fetchCloseFlow(code,day,{expectedClose:z.close,clock:()=>at,request:async url=>{
    if(new URL(url).hostname==='push2his.eastmoney.com')return {status:404,raw:Buffer.alloc(0)};
    assert.equal(url.replace('num=6&','num=60&'),meta.raw[rf].url);return {status:200,raw:Buffer.from(raw)};
   }});
   const exact=z.close===+v.trade,overshoot=Math.abs(+v.r0_ratio)>1||Math.abs(x)>z.amount;
   assert.equal(!!source,exact&&!(patched&&overshoot));
   const row={code,day,price:exact?'exact':'different',overshoot,muse:desktop.status,supplyR0:bridge?bridge.main.netYuan===x:null,
    falseLarge:desktop.status==='ok'&&desktop.r1NetYuan!=null&&Math.abs(desktop.r1NetYuan-Number(bins[j].r1_net))>0.005,
    scopeSign:Math.sign(x)*Math.sign(u)===-1,source:!!source,remaining:!next?'unmatured':next.prevClose!==z.close?'action':'ok',
    target:!next?'unmatured':next.prevClose!==z.close?'action':next.close>z.close?'up':next.close===z.close?'flat':'down'};
   if(source){
    assert.equal(source.mainInflow,x);assert(source.flowSource.includes('超大单'));
    snapshots[code+'/'+day]={symbol:code,observedThrough:day,knownAt:at,fundsRetrievedAt:at,fundsTradeDate:day,mainInflow:x};
    row.corroboratedScale=!!bridge&&exact&&!overshoot&&+v.r0_ratio!==0&&desktop.checks.amountOk===true;
    const ctx={code,date:day,name:z.name,rows:dates.slice(i-59,i+1).map(t=>bars[code][t]),price:z.close};assert.equal(ctx.rows.length,60);
    const original=hash(ctx),a=B.evaluate(ctx),b=B.evaluate({...ctx,mainInflow:x});assert.equal(hash(ctx),original);
    for(const key of ['position','support','trend'])assert.deepEqual(a.dims[key],b.dims[key]);
    assert.equal(b.calibrationCertified,false);assert.equal(a.dims.fund.fundsEvidence.observed,false);
    assert(!usableFundingEvidence(b.dims.fund.fundsEvidence,{code,day,now:Date.parse(day+'T23:59:59.999+08:00')}));
    assert.equal(b.evidenceComplete,false);
    const delta=b.dims.fund.score-a.dims.fund.score;
    assert.equal(b.dims.fund.score,Math.min(100,Math.max(0,a.dims.fund.score+(x>0?16:x<0?-18:0))));
    Object.assign(row,{before:a.verdict,after:b.verdict,delta,baseFund:a.dims.fund.score,withR0:b.dims.fund.score});
    if(row.corroboratedScale){
     // Historical counterfactual only. Alternate legacy input misnamed the all-order aggregate.
     const w=B.evaluate({...ctx,mainInflow:u});row.wrongSourceVerdict=w.verdict;
    }
   }
   if(code!=='000837'&&['2026-12-17','2026-12-18'].includes(day))report.fn115.push(row);
   rows.push(row);
  }
 }
 const replay=runNativeDaily(hist,{snapshots,splitDay:59,generatedAt:report.runAt});
 const n=Object.keys(snapshots).length,rejected=replay.details.filter(x=>x.results.bazi.rejectedDataInputs?.includes('snapshot')).length;
 assert.equal(n,rejected);assert.equal(replay.barTiming.unavailable,357);assert.equal(replay.coverage.bazi.evaluated,0);
 const apiCases=rows.filter(r=>r.source),paired=apiCases.filter(r=>r.corroboratedScale);
 const mainLine=rows.filter(q=>q.supplyR0!==null);
 report.replay={rows:180,apiCases:apiCases.length,priceMismatch:rows.filter(r=>r.price==='different').length,ratioAnomalyExcluded:rows.filter(r=>r.overshoot&&!r.source).length,
   frontend:count(rows,q=>q.muse),frontend1FenTolerance:mainLine.filter(r=>r.price==='different').length,bridgeUsesR0:mainLine.filter(q=>q.supplyR0).length,
   bridgeMisnamedResidual:rows.filter(r=>r.falseLarge).length,calendarBars:replay.barTiming,nativeLateRejections:rejected,eligiblePairs:0,approvedChanges:0,canTrade:replay.canTrade};
 report.pairs={allNativeResponsesAsReceived:aggregate(apiCases),confirmedScaleNotTime:aggregate(paired),matchedTargetNoExDate:aggregate(paired.filter(v=>v.remaining==='ok')),
   oppositeSign:paired.filter(r=>r.scopeSign).length,legacyVerdictDiffered:paired.filter(r=>r.after!==r.wrongSourceVerdict).length};
 const code='002045',d=latest,p=bars[code][d],q=json('flow'+code+'.json')[0];assert.equal(+q.trade,p.close);
 const opts={code,expectedDate:d,expectedClose:p.close,expectedAmountYuan:p.amount};
 for(const [k,x]of Object.entries({ratio:{r0_ratio:'1.3'},cross:{daima:'sz000837'},malformed:{turnover:'100%500'},negative:{turnover:'-1'},impossible:{turnover:'1000000'},noTurnover:{turnover:''},wrongClose:{trade:'13.0000'},zero:{r0_net:'0.0000',r0_ratio:'0.0000'}})){
  const s=parseSinaFundFlow(JSON.stringify([{...q,...x}]),opts).status;report.negatives.push([k,s]);
  if(patched)assert.equal(s,['noTurnover','zero'].includes(k)?'ok':'invalid',k);
 }
 const file='flow-'+(patched?'after':'before'),columns=['code','day','price','source','overshoot','muse','supplyR0','falseLarge','scopeSign','corroboratedScale','baseFund','withR0','delta','before','after','wrongSourceVerdict','target'];
 const table=path.join(O,file+'.csv');fs.writeFileSync(table,[columns.join(','),...rows.map(r=>columns.map(k=>r[k]??'').join(','))].join('\n')+'\n');
 report.rowsSha256=H(table);fs.writeFileSync(path.join(O,file+'.json'),JSON.stringify(report,null,2)+'\n');console.log(report.replay);
})().catch(error=>{console.error(error);process.exitCode=1;});
