'use strict';
// Owner-only synthetic fixture adapted from tests/radar-public-review-clock.test.js. All local dates are Beijing.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url');
const req=require('node:module').createRequire(path.resolve('server.js')),hash=b=>crypto.createHash('sha256').update(b).digest('hex'),sha=p=>hash(fs.readFileSync(p));
const load=x=>import(pathToFileURL(path.resolve('public/nova',x+'.mjs')).href);
const pin=process.argv[2];
const files=['public/nova/radar-card-check.mjs','public/nova/tianshu.html','public/nova/opportunity-radar.js','tests/fayo-quant-radar-clock.test.mjs','src/server/opportunity-radar.js','src/core/radar-public-strategy-review.js','public/nova/radar-receipt-view.mjs','public/nova/radar-cohort-view.mjs','src/core/radar-next-session-review.js','src/core/radar-strategy-cohort.js','config/research-calendar-2026.json'];
const sources=Object.fromEntries(files.map(p=>[p,sha(p)]));
const paths=[];
process.on('exit',()=>{for(const p of paths)fs.rmSync(p,{force:true,recursive:true})});
const {createOpportunityRadar}=req('./src/server/opportunity-radar');
const {projectPublicStrategyReview}=req('./src/core/radar-public-strategy-review');
const day='2026-12-04',target='2026-12-07',start=Date.parse(day+'T10:30:00+08:00'),second=start+10000,
 end=Date.parse(target+'T16:00:00+08:00'),code='600001';
const version='live-signal-v3:complete:'+'f'.repeat(64);
function fixture(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-review-rollback-'));
 paths.push(dir);
 const root=path.join(dir,'signals'),workspaceRoot=path.join(dir,'reviews');
 let now=start;
 const radar=createOpportunityRadar({root,clock:()=>now,canWrite:()=>true,activeVersion:version});
 function observe(ts,id){
  now=ts;
  const q={code,name:'样本股份',price:10,quoteAt:ts-500,receivedAt:ts-200,quoteSource:'tencent',quoteMode:'public-live-unverified',priceBasis:'unadjusted',pct:0,canNotify:true,canTrade:true};
  const s={...q,ts,type:'趋势票',publicMarketDiscovery:true,signalId:id.repeat(64),evidenceArchiveStatus:'archived',qualityEvidence:{canNotify:true},
   logic:'原条件',strategyVersion:version,matchedStrategies:[{id:'radar/flow-trend',label:'A',family:'funds'},{id:'radar/limit-observation',label:'B',family:'relay'}]};
  radar.observe({signals:[s],quotes:[q]});
  return q;
 }
 observe(start,'a');const q=observe(second,'b');
 return time=>radar.view({day,quotes:[q],now:time,publicOnly:false,actor:'edit'});
}
const vm=require('node:vm');
(async()=>{
const {checkedRadarResult,radarRowClock}=await load('radar-card-check'),{radarEmptyMessage}=await load('discovery-map');
const {fastObservationWindow}=await import(pathToFileURL(path.resolve('public/nova/market.js')).href);
const R=await load('radar-receipt-view'),view=fixture(),base=view(second);
const html=fs.readFileSync('public/nova/tianshu.html','utf8');
const body=(from,to)=>{const a=html.indexOf(from),b=html.indexOf(to,a+1);assert.ok(a>0&&b>a);return html.slice(a,b);};
// Use the C38 map, renderer and stock registration hooks exactly as in fayo-quant-radar-clock.test.mjs.
const project=new vm.Script(body('function num(v){','function sourceAtOf(')+body('function evidenceText(','function statusText(')+body('function mapRadar(','var SIX_FORMS=')+body('var radarDeadline,radarSince','\nrenderRadar();'));
function screen(frame,now){
 const box={},registered=[];
 const ui=vm.createContext({Date:class extends Date{static now(){return now}},isLive:()=>true,
  nativeMarket:{fastObservationWindow},radarEmptyMessage,radarRowClock,esc:String,$:()=>box,chKey:{fails:0},paused:false,
  receiptAhead:()=>false,regStock:(stock,pool)=>registered.push({stock,pool})});
 project.runInContext(ui);ui.RADAR=ui.mapRadar({trading:true,marketClock:{trading:true,day},opportunityRadar:frame});ui.renderRadar();
 return {green:/dot ok/.test(box.innerHTML),liveRegistration:registered.some(x=>x.stock.price!=null),tradeOrNotify:registered.some(x=>x.stock.canTrade===true||x.stock.canNotify===true)};
}
function inspect(frame,now){
 const row=frame.items[0],guard=radarRowClock(row,frame),checked=!!checkedRadarResult({ok:true,result:frame},day);
 const uncertain=!guard||row.currentValid===true&&!Number.isSafeInteger(row.observedAt);
 const raw=R.strategyReadout(row,day,now);
 const review=projectPublicStrategyReview(row,{day,now});
 const x={serverFlag:row.currentValid,stage:row.stage,backendAligned:review.currentAlignedRuleCount,guard,checked,
  detailCanRender:!uncertain,rawDetailAligned:raw.some(s=>/同股同价共振.*2 条原规则/.test(s)),
  ...screen(frame,now)};
 x.guardedDetailAligned=x.detailCanRender&&x.rawDetailAligned;
 assert.equal(x.tradeOrNotify,false);
 return x;
}
const reverse=[-201,-200,-1,0,14500,14501,86400000].map(ms=>({ms,native:inspect(view(second+ms),second+ms),prior:inspect(base,second+ms)}));
for(const x of reverse){
 const expected=x.ms===0||x.ms===14500;
 assert.equal(x.native.green,expected);assert.equal(x.native.liveRegistration,expected);
}
const changed={
 revisionBeforeQuote:r=>r.observedAt=second-501,
 ruleSeenAfterRevision:r=>r.strategyEvidence[0].firstSeenAt=second+1,
 firstDiscoveryNextDay:r=>r.firstDiscoveredAt=second+86400000,
 firstQuoteAfterDiscovery:r=>r.firstQuoteAt=start+1,
 hitTomorrow:r=>r.strategyEvidence[0].quoteAt=second+86400000,
 hitPriceConflict:r=>r.strategyEvidence[0].price=11,
 hitVersionConflict:r=>r.strategyEvidence[0].version='v2',
 sourceCodeConflict:r=>r.strategyEvidence[0].code='000001',
 noHitPrice:r=>delete r.strategyEvidence[0].price,
 noRevisionTime:r=>delete r.observedAt,
 nullRevisionTime:r=>r.observedAt=null,
 topTimeFuture:(r,v)=>v.observedAt=second+11,
 topQuoteChanged:(r,v)=>v.currentQuoteAt=second-1,
 topSourceChanged:(r,v)=>v.currentQuoteSource='other',
 noNestedButRealTopFuture:(r,v)=>{delete r.observedAt;v.observedAt=second+11},
 staleTopPrice:(r,v)=>v.currentPrice=999
};
const cached=[];
for(const [id,mutate] of Object.entries(changed)){
 const v=structuredClone(base),row=v.items[0];mutate(row.sourceConclusions[0],row);
 cached.push({id,...inspect(v,second+10)});
}
const merged=[];
for(const [name,fn] of Object.entries({
 same:r=>r.sourceConclusions.push({...r.sourceConclusions[0],scope:'private'}),
 validEarlier:r=>r.sourceConclusions.push({...r.sourceConclusions[0],scope:'private',observedAt:second-1000}),
 future:r=>r.sourceConclusions.push({...r.sourceConclusions[0],scope:'private',observedAt:second+1}),
 noScopeRevision:r=>delete r.sourceConclusions[0].observedAt
})){
 const v=structuredClone(base);fn(v.items[0]);merged.push({name,...inspect(v,second+10)});
}
assert(merged[0].green&&merged[1].green&&!merged[2].green&&merged[3].green);
const result={pin,sources,asOf:second,fixture:'Local controlled synthetic public radar, single temporary owner. Historical receipt layer and renderer only, no external actions.',reverse,cached,merged};
fs.writeFileSync(process.argv[3],JSON.stringify(result,null,2)+'\n');
console.log({reverse:reverse.map(r=>[r.ms,r.native.green,r.native.checked,r.native.serverFlag]),cached:cached.map(r=>[r.id,r.green,r.checked,r.guardedDetailAligned]).filter(a=>a[1]||a[2]||a[3]),merged:merged.map(r=>[r.name,r.green,r.checked])});
})().catch(e=>{console.error(e);process.exitCode=1;});
