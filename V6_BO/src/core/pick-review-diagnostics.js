'use strict';
// Compare original simultaneous decision receipts. Multiple stocks in a session do not become independent days.
function dailyDiagnostics(frozen,rows,prior=null){
 const warnings=[],first=frozen[0],last=frozen.at(-1);
 const coverage=e=>e?.data.scan?.examined>0?e.data.scan.validQuotes/e.data.scan.examined:null;
 const start=coverage(first),end=coverage(last);
 const add=(reason,e)=>warnings.push({reason,at:e.data.at,rule:e.data.rule,freezeHash:e.hash});
 if(start!==null&&end!==null&&end<start)add('留存时段有效报价覆盖下降',last);
 const incomplete=frozen.filter(e=>e.data.scan?.status!=='finished');
 if(incomplete.length)add('有未取得完整扫描证据的时段',incomplete.at(-1));
 const picked=rows.filter(r=>r.role==='selected');
 if(!picked.length)add('留存时段没有入选记录，需核对采集连续性',last);
 const firstSectors=picked.map(r=>r.sector).filter(Boolean),sectorCount=new Set(firstSectors).size;
 if(firstSectors.length>=2&&sectorCount===1)add('有行业身份的入选样本集中于同一行业',last);
 const comparisons=[],byFreeze=new Map();
 for(const row of rows){
  if(!byFreeze.has(row.freezeHash))byFreeze.set(row.freezeHash,new Map());
  byFreeze.get(row.freezeHash).set(row.code,row);
 }
 for(const event of frozen){
  const study=event.data.study;
  if(!study||!event.data.selected.length)continue;
  const codes=event.data.selected.map(x=>x.code),eligible=byFreeze.get(event.hash);
  function describe(alternative){
   const relevant=new Set([...codes,...alternative]),members=[...relevant].map(code=>eligible?.get(code));
   const paired=members.length>0&&members.every(row=>row?.windows[0].status==='observed');
   const mean=list=>paired&&list.length?list.reduce((sum,code)=>sum+members.find(row=>row.code===code).windows[0].changePct/list.length,0):null;
   return {changed:codes.length!==alternative.length||codes.some(code=>!alternative.includes(code)),
    paired,selectedCount:codes.length,comparisonCount:alternative.length,selectedGross:mean(codes),comparisonGross:mean(alternative)};
  }
  comparisons.push({at:event.data.at,freezeHash:event.hash,weather:event.data.weather,baseline:describe(study.baseline),
   without:study.without.map(s=>({remove:s.remove,...describe(s.codes)}))});
 }
 const lags=picked.map(r=>r.receivedAt-r.quoteAt).filter(t=>Number.isFinite(t)&&t>=0).sort((a,b)=>a-b);
 const peakLagMs=lags.at(-1)??null,priced=picked.filter(row=>row.windows[0].status==='observed');
 const currentDown=priced.filter(r=>r.windows[0].changePct<0).length;
 const screenedEmpty=frozen.every(e=>e.data.status==='screened-empty');
 const priorZeros=prior?.zeroBasis==='completed-source-scan'&&Number.isSafeInteger(prior.zeroObservedSessions)?prior.zeroObservedSessions:0;
 const recent={day:last.data.day,zeroBasis:'completed-source-scan',zeroObservedSessions:picked.length?0:screenedEmpty?1+priorZeros:null,
  peakLagMs,coverage:end,selected:picked.length,down:currentDown,observed:priced.length};
 if(prior?.coverage!=null&&end!==null&&end<prior.coverage)add('有效报价覆盖低于上一交易日最后留存时段',last);
 if(prior?.peakLagMs!=null&&peakLagMs!==null&&peakLagMs>prior.peakLagMs)add('最大报价接收延迟高于上一交易日已冻结样本',last);
 if(recent.zeroObservedSessions>1)add('连续 '+recent.zeroObservedSessions+' 个相邻交易日的留存时段零入选',last);
 if(currentDown&&prior?.down>0)add('相邻交易日均有入选后收低样本，需复核原判断',last);
 const controls=rows.filter(r=>r.role==='blocked'||r.role==='near'),observed=controls.filter(r=>r.windows[0].status==='observed');
 const pairedDay=require('./pick-review-protocol').pairedDay(frozen,comparisons);
 return {warnings,recent,pairedDay,coverage:{first:start,last:end},sectorsKnown:firstSectors.length,distinctSectors:sectorCount,
  controls:{total:controls.length,observed:observed.length,up:observed.filter(r=>r.windows[0].changePct>0).length,
   down:observed.filter(r=>r.windows[0].changePct<0).length},comparisons,
  cohortDays:1,independentEffect:null,netEffect:null,changesWeights:false};
}
module.exports={dailyDiagnostics};
