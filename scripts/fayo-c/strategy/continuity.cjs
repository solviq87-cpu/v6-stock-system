'use strict';
// Historical formula continuity, no inference of a scan, publication or real recommendation.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {evidence,sha,loadWb122}=require('./candidate.cjs');
const {readDetail}=require('./exposure.cjs');
const {projectRecoveryOrder}=require('../../../V6_BO/src/core/observed-market-regime');
const at='2026-12-28'; // Actual day of 2e156886, the derived daily file, not the source quote time.
const average=xs=>xs.length?xs.reduce((a,x)=>a+x,0)/xs.length:null;
function recovery(series,dates,anchor,end,key,version,receiptHash){
  const i=dates.indexOf(anchor),j=dates.indexOf(end);
  assert.ok(i>=4&&i<j&&dates.every((d,n)=>n===0||dates[n-1]<d));
  assert.equal(series.length,dates.length);
  const window=series.slice(i-4,j+1);
  if(window.some(x=>!['+','-'].includes(x)))return {status:'gap'};
  if(!window.slice(0,4).includes('+'))return {status:'no-prior'};
  if(series[i]==='+')return {status:'still-present'};
  const points=dates.slice(i,j+1).map((date,t)=>({date,knownAt:at,value:Number(series[i+t]==='+'),
    scope:key,unit:'count',version,source:'WB122 retrospective condition calculation',receiptHash}));
  const data=projectRecoveryOrder({tradeDates:dates.slice(0,j+1),troughDate:anchor,asOf:at,
    thresholds:{strategySignals:{value:1,direction:'at-or-above'}},dimensions:{strategySignals:points}});
  const v=data.dimensions.strategySignals;
  assert.ok(v.seriesFingerprint&&!data.canTrade);
  const first=series.findIndex((x,n)=>n>i&&n<j&&x==='+'&&series[n+1]==='+');
  assert.equal(v.recoveredDate,dates[first]??null);
  return {status:v.status,first:v.recoveredDate,confirmed:first<0?null:dates[first+1],fingerprint:v.seriesFingerprint};
}
// A known miss must precede an identifiable new run. Dropping the left
// edge of the dataset or losing a session cannot create a new signal.
function runs(series,hold) {
  const events=[];
  for(let i=1;i<series.length;i++){
    if(series[i]!=='+'||series[i-1]!=='-')continue;
    const next=series.slice(i+1,i+hold+1);
    const stop=next.find(x=>x!=='+');
    const status=stop==='-'?'ended':stop!==undefined?'gap':next.length<hold?'pending':'repeat';
    events.push({i,status});
  }
  return events;
}
function run(){
  const s=JSON.parse(fs.readFileSync(path.join(evidence,'summary.json')));
  const days=readDetail(s,fs.readFileSync(path.join(evidence,'daily.json.gz')));
  const a=loadWb122(),dates=days.map(d=>d.date),syms=a.stocks.map(r=>r.symbol);
  assert.equal(s.archiveSha,a.sha256);
  assert.deepEqual(dates,a.tradeDates.slice(a.splitDay));
  for(const d of days)assert.deepEqual(d.rows.map(r=>r.symbol),syms);
  const plan=sha(JSON.stringify([s.registrySha,s.patchSha,s.formationSha]));
  const terms=[];
  for(const [k,r] of s.matrix.entries()){
    if(r.scope!=='declared'||r.status!=='formula-only')continue;
    const book=syms.map((symbol,n)=>({symbol,series:days.map(d=>d.rows[n].status[k])}));
    const windows=[];
    for(const anchor of ['2026-11-20','2026-12-04'])for(const end of ['2026-12-07','2026-12-25']){
      const rows=book.map(({symbol,series})=>({symbol,...recovery(series,dates,anchor,end,
        symbol+'/'+r.key,plan,s.formationSha)}));
      const counts={};for(const x of rows)counts[x.status]=(counts[x.status]||0)+1;
      windows.push({anchor,end,counts,rows});
    }
    const firsts=book.flatMap(({symbol,series},n)=>runs(series,s.hold).map(({i,status})=>{
      const base={symbol,first:dates[i],status};
      if(status!=='repeat')return base;
      const start=days[i].rows[n],later=days[i+s.hold].rows[n];
      return {...base,repeat:dates[i+s.hold],firstNetBp:start.netBp?.[0]??null,
        repeatNetBp:later.netBp?.[0]??null,firstGap:start.reason??null,repeatGap:later.reason??null};
    }));
    const pairs=firsts.filter(x=>Number.isFinite(x.firstNetBp)&&Number.isFinite(x.repeatNetBp));
    terms.push({key:r.key,windows,starts:firsts.length,repeat:firsts.filter(x=>x.status==='repeat').length,
      paired:pairs.length,meanRepeatMinusFirstBp:average(pairs.map(x=>x.repeatNetBp-x.firstNetBp)),firsts});
  }
  return {ids:['14.b','30.g'],source:s.dailySha,version:plan,historyCommit:'2e156886c7d82bc8a759379305b8eea1f8c99367',
    knownAt:at,role:'historical formula only',canTrade:false,canTrain:false,actualScan:null,
    actualRecommendation:null,hold:s.hold,terms};
}
module.exports={recovery,runs,run};
if(require.main===module){
 const report=run();
 fs.writeFileSync(path.join(evidence,'continuity.json'),JSON.stringify(report)+'\n');
 console.log('starts, repeats, pairs',...['starts','repeat','paired'].map(k=>report.terms.reduce((n,r)=>n+r[k],0)));
 for(const r of report.terms)if(r.paired)console.log(r.key,r.paired,r.meanRepeatMinusFirstBp);
 for(let i=0;i<4;i++){
   const {anchor,end}=report.terms[0].windows[i];
   const xs=report.terms.flatMap(r=>r.windows[i].rows),totals={};
   for(const x of xs)totals[x.status]=(totals[x.status]||0)+1;
   console.log(anchor,end,totals,[...new Set(xs.map(x=>x.first).filter(Boolean))].sort()[0]);
 }
}
