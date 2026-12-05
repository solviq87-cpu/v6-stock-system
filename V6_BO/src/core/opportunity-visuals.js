'use strict';
const {createHash}=require('node:crypto');
const {aShareCalendarDate}=require('./a-share-calendar');
const {fundsObservationView}=require('./quote-observation-view');
const finite=Number.isFinite;
const identity=members=>createHash('sha256').update(members.sort().join('|')).digest('hex').slice(0,24);

// Compare the same supplier population between publications. Reclassification,
// missing members or provider switches start a new trail.
function marketFrame(quotes,at){
 const groups=new Map(),population=[],counts=new Map();
 const day=aShareCalendarDate(at);
 const rows=Array.isArray(quotes)?quotes:[];
 const codeOK=x=>typeof x==='string'&&/^\d{6}$/.test(x);
 for(const q of rows)if(codeOK(q?.code))counts.set(q.code,(counts.get(q.code)||0)+1);
 let sum=0,excluded=0;
 for(const q of rows){
  // The owning opportunity-study already filters quotes by its original
  // permission gate. Recheck declared identities/times at this aggregate too;
  // older value-only research inputs remain descriptive, never verified live.
  const timeOK=t=>Number.isSafeInteger(t)&&t>0&&t<=at&&aShareCalendarDate(t)===day;
  if(!codeOK(q?.code)||counts.get(q.code)!==1||typeof q.quoteSource!=='string'||!q.quoteSource.trim()||!finite(q.pct)||q.pct< -100||
     (q.tradeDate!=null&&q.tradeDate!==day)||(q.quoteAt!=null&&!timeOK(q.quoteAt))||
     (q.receivedAt!=null&&(!timeOK(q.receivedAt)||(q.quoteAt!=null&&q.receivedAt<q.quoteAt)))){excluded++;continue;}
  const member=q.code+':'+q.quoteSource;
  population.push(member);sum+=q.pct;
  if(typeof q.sector!=='string'||!q.sector.trim())continue;
  const name=q.sector.trim().slice(0,80);
  if(!groups.has(name))groups.set(name,{name,members:[],sum:0,up:0,leaders:[],flows:new Map()});
  const g=groups.get(name);g.members.push(member);g.sum+=q.pct;if(q.pct>0)g.up++;
  if(g.leaders.length<3||q.pct>=g.leaders.at(-1).pct){
   g.leaders.push({code:q.code,pct:q.pct});g.leaders.sort((a,b)=>b.pct-a.pct||a.code.localeCompare(b.code));g.leaders.length=Math.min(3,g.leaders.length);
  }
  if(finite(q.mainInflow)){
   const flow=fundsObservationView(q,at);
   if(flow.analysisEligible){
    const key=flow.source+'/'+flow.mode;
    const total=g.flows.get(key)||{amount:0,count:0,source:flow.source,method:flow.mode};total.amount+=flow.value;total.count++;g.flows.set(key,total);
   }
  }
 }
 const mean=population.length?sum/population.length:null;
 return {at,day,population:identity(population),count:population.length,mean,excludedRows:excluded,
  groups:[...groups.values()].slice(0,300).map(g=>({name:g.name,members:identity(g.members),count:g.members.length,
   up:g.up,leaders:g.leaders,flow:g.flows.size===1?[...g.flows.values()][0]:null,mean:g.sum/g.members.length,relative:g.sum/g.members.length-mean}))};
}

function scoreObservation(candidate,quote,at){
 if(candidate?.code!==quote.code||candidate.quoteAt!==quote.quoteAt||candidate.quoteSource!==quote.quoteSource||
    candidate.price!==quote.price||candidate.revoked===true||candidate.canNotify===false||
    ['rejected','expired','invalidated'].includes(candidate.status)||!finite(candidate.bazi?.total)||!candidate.baziDims)return null;
 const axes={};
 for(const key of ['trend','fund','position','support']){
  const n=candidate.baziDims[key];axes[key]=finite(n)&&n>=0&&n<=100?n:null;
 }
 return {at,quoteAt:quote.quoteAt,source:quote.quoteSource,model:candidate.bazi.version||null,weights:candidate.bazi.scoreWeights||null,cap:candidate.bazi.scoreCap??null,why:Object.fromEntries(Object.keys(axes).map(k=>[k,typeof candidate.baziWhy?.[k]==='string'?candidate.baziWhy[k].slice(0,140):null])),total:candidate.bazi.total,axes,stage:candidate.bazi.stage||null};
}

function qualityOf(all){
 const rows=all.filter(r=>r.firstLiveAt!==null);
 const frozen=rows.filter(r=>r.events.at(-1)?.status==='observing'),withdrawn=rows.filter(r=>r.events.at(-1)?.status==='invalidated');
 const average=values=>values.length?Math.round(values.reduce((a,b)=>a+b,0)/values.length):null;
 const latency=(start,end)=>rows.map(r=>[start(r),end(r)]).filter(([a,b])=>Number.isSafeInteger(a)&&Number.isSafeInteger(b)&&b>=a).map(([a,b])=>b-a);
 const quoteLag=latency(r=>r.discoveryQuote?.quoteAt,r=>r.discoveryQuote?.receivedAt);
 const discoveryLag=latency(r=>r.discoveryQuote?.receivedAt,r=>r.firstLiveAt);
 return {discovered:rows.length,referenceOnly:all.length-rows.length,lastObserving:frozen.length,invalidated:withdrawn.length,queued:rows.filter(r=>r.queue).length,
  invalidReasons:[...new Set(withdrawn.map(r=>r.events.at(-1).reason||'未知'))],
  meanQuoteMs:average(quoteLag),quoteSamples:quoteLag.length,meanIdentificationMs:average(discoveryLag),identificationSamples:discoveryLag.length};
}
module.exports={marketFrame,scoreObservation,qualityOf};
