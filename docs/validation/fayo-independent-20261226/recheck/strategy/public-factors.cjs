'use strict';
// Conditional no-action windows only. Identity adjustment over each window under explicitly limited event checks.
// Apply the official public-factor module at the true late vintage, never at an invented historical receipt.
const req=require('node:module').createRequire(require('node:path').resolve('server.js'));
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto'),path=require('node:path'),z=require('node:zlib');
const F=req('./src/strategy/public-factor-features.js'),D=process.env.FAYO_PRIVATE;
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),read=p=>fs.readFileSync(p);
const X=JSON.parse(z.gunzipSync(read(path.join(D,'extended.json.gz')))),days=X.calendar;
const plan=sha(read(path.join(__dirname,'ablation-plan.json')));assert.equal(plan,'ba36d5f86b293b38d4bd642195a7bfc1df30b7505917460471adefb13504896c');
const memoBytes=read(process.argv[2]),memo=JSON.parse(memoBytes),receipt=JSON.parse(read(process.argv[3]));
const partial=Number(process.argv[4])||0;
assert.equal(receipt.events,sha(memoBytes));
if(!partial)assert.deepEqual(memo.days,days);
const clocks=Object.fromEntries(days.map(d=>{
 const q=X.sources.filter(x=>x.name.startsWith('quotes')&&x.name.slice(6,16)<=d&&x.name.slice(16,26)>=d);
 assert.equal(q.length,1);return [d,Date.parse(q[0].knownAt)];
}));
const vintage=Date.now(),events=Object.fromEntries(memo.days.map(d=>[d,new Set(memo.events[d])]));
const source='SZSE1815 plus late ex-date memo and prior-reference screen. Local no-event identity scenario only.';
const id='audit-'+sha(memoBytes).slice(0,16);
const meta={source,datasetVersion:id,priceAdjustment:'split-dividend-adjusted',volumeAdjustment:'split-adjusted',adjustmentAsOf:vintage,volumeUnit:'shares',amountUnit:'CNY',amountBasis:'actual-unadjusted-turnover',amountMethod:'reported'};
const controls={},state={},rows=[],cells={},known=new Set();let sampleDate=null,sampleCode=null,ids=null,stored=null;
const count=(o,v)=>o[v]=(o[v]??0)+1;
const res=(w)=>({status:w.status,reasons:w.reasons,amountPresent:Number.isFinite(w.values.amihud_illiq20_rmb)});
function check(bo,o){
 const run=(stock=bo,opts=o)=>F.featureObservation(stock,opts);
 const baseline=run(),first=bo.bars[0];
 const replace=(j,delta)=>{const a=structuredClone(bo);Object.assign(a.bars.at(j),delta);return a;};
 const revision=replace(-1,{volume:bo.bars.at(-1).volume+100});
 const shift=replace(-1,{close:(bo.bars.at(-1).high+bo.bars.at(-1).low)/2});
 controls.noAmountUnit=res(run(bo,{...o,metadata:{...meta,amountUnit:null}}));
 controls.amountEstimated=res(run(replace(-2,{amountMethod:'estimated'})));
 controls.amountWrongUnit=res(run(replace(-1,{amountUnit:'wan'})));
 controls.amountMissing=res(run(replace(-1,{amount:null})));
 controls.noAdjustment=res(run(bo,{...o,metadata:{...meta,priceAdjustment:'unadjusted'}}));
 controls.early=res(run(bo,{...o,observedAt:vintage-1}));
 controls.clockAfterCutoff=res(run(replace(0,{availableAt:vintage+1})));
 controls.conflictingSymbol=res(run(replace(0,{symbol:bo.symbol==='000001'?'000002':'000001'})));
 controls.missingDay=res(run({...bo,bars:bo.bars.filter((_,i)=>i!==13)}));
 for(const k of ['noAmountUnit','amountEstimated','amountWrongUnit','amountMissing'])assert.equal(controls[k].amountPresent,false);
 for(const k of ['noAdjustment','early','clockAfterCutoff','conflictingSymbol','missingDay'])assert.equal(controls[k].status,'unavailable');
 for(const [k,scenario]of [['priceRevision',shift],['volumeRevision',revision]]){
   const q=run(scenario);const names=Object.keys(q.values).filter(id=>q.values[id]!==baseline.values[id]);
   assert.ok(names.length&&q.provenance.inputSha256!==baseline.provenance.inputSha256);
   controls[k]={changed:names,hashChanged:true};
 }
 const future={date:days[days.indexOf(o.asOf)+1],open:-1,close:-1,volume:-1,amount:-1,availableAt:vintage+1000};
 const altered=run({...bo,bars:[...bo.bars,future]});
 assert.deepEqual(altered,baseline);
 controls.futureSame=true;
 controls.earlyReceiptVenue={symbol:bo.symbol,asOf:o.asOf,actual:new Date(vintage).toISOString(),historical:res(run(bo,{...o,observedAt:Date.parse(o.asOf+'T16:00:00+08:00')}))};
}
const codes=X.codes.slice(0,partial||undefined),t0=performance.now();let n=0;
for(const code of codes){
 let prefix=[];
 const all=X.prices[code];
 for(let i=0;i<days.length;i++){
  const d=days[i],r=all[i];
  const issue=!r||!events[d]||events[d].has(code)||!(r[7]>0&&r[8]>0)||/ST|退/i.test(r[0])||!(r[1]>0&&r[3]>=Math.max(r[2],r[5])&&r[4]<=Math.min(r[2],r[5])&&r[4]>0)||
  r[3]>Math.floor((11*r[1]+5)/10)||r[4]<Math.floor((9*r[1]+5)/10)||!!all[i-1]&&all[i-1][5]!==r[1];
  if(issue)prefix=[];
  else{
   prefix.push({symbol:code,date:d,open:r[2]/100,high:r[3]/100,low:r[4]/100,close:r[5]/100,volume:r[7],amount:r[8],amountMethod:'reported',complete:true,availableAt:clocks[d]});
   if(prefix.length>21)prefix.shift();
  }
  if(i<24)continue;
  if(prefix.length<21){count(state,'short_or_flagged');continue}
  const bo={symbol:code,bars:prefix},o={metadata:meta,tradingDates:days,observedAt:vintage,asOf:d,includeTrend:true};
  if(!sampleDate&&i<83&&prefix.at(-1).high+prefix.at(-1).low!==2*prefix.at(-1).close){
   check(bo,o);sampleDate=d;sampleCode=code;
  }
  const p=F.featureObservation(bo,o);
  if(!ids)ids=Object.keys(p.values);
  assert.equal(ids.length,5);
  assert.ok(p.provenance?.verification==='declared-unverified'&&!p.canTrade&&!p.autoPromotion&&!p.productionWeightsChanged&&!p.verifiedLive);
  count(state,p.status);
  for(const id of ids){cells[id]??={};count(cells[id],Number.isFinite(p.values[id])?'finite':'null');}
  assert.ok(p.values.amihud_illiq20_rmb>0);
  known.add(p.provenance.inputSha256);
  rows.push([code,i,...ids.map(x=>p.values[x])]);
 }
 if(++n%300===0)console.log('private',n);
}
assert.equal(known.size,rows.length);
const summary={plan,source,adjustmentScope:'Identity multiplied by one over local 21-session no-event windows only, not certified or vendor-adjusted. Original receipts not modified.',method:'SZSE all-transaction CNY and shares, public report granularity. Original public-factor-features, includeTrend=true, retrospective',native:sha(read('src/strategy/public-factor-features.js')),archive:sha(read(path.join(D,'extended.json.gz'))),memo:sha(memoBytes),windowCount:60*codes.length,identities:known.size,state,cells,ids,vintage:new Date(vintage).toISOString(),controls,canTrade:false,promoted:false};
const data=z.gzipSync(JSON.stringify({summary,rows}));
fs.writeFileSync(path.join(D,partial?'public-pilot.json.gz':'public-factors.json.gz'),data);
console.log({seconds:(performance.now()-t0)/1000,hash:sha(data),state,controls});
