'use strict';
// Compare original simultaneous decision receipts. Multiple stocks in a session do not become independent days.
function dailyDiagnostics(frozen,rows,prior=null){
 const warnings=[],first=frozen[0],last=frozen.at(-1);
 // A duplicate outcome is disputed evidence for one frozen security, not
 // two independent samples or whichever copy appeared last.
 const unique=new Map();let duplicateReviewRows=0;
 for(const [i,row] of rows.entries()){
  const key=typeof row.freezeHash==='string'&&typeof row.code==='string'?JSON.stringify([row.freezeHash,row.code]):i;
  const old=unique.get(key);
  if(!old){unique.set(key,row);continue;}
  duplicateReviewRows++;
  const base=old.role==='selected'?old:row.role==='selected'?row:old;
  unique.set(key,{...base,windows:[{...(base.windows?.[0]||{}),status:'conflict',changePct:null},...(base.windows||[]).slice(1)]});
 }
 rows=[...unique.values()];
 const coverage=e=>{const n=e?.data.scan?.examined,v=e?.data.scan?.validQuotes;
  return Number.isSafeInteger(n)&&n>0&&Number.isSafeInteger(v)&&v>=0&&v<=n?v/n:null;};
 const observed=row=>row?.windows?.[0]?.status==='observed'&&typeof row.windows[0].changePct==='number'&&Number.isFinite(row.windows[0].changePct);
 const start=coverage(first),end=coverage(last);
 const add=(reason,e)=>warnings.push({reason,at:e.data.at,rule:e.data.rule,freezeHash:e.hash});
 if(duplicateReviewRows)add('同一冻结证券存在重复复盘回执，结果按冲突处理',last);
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
   const paired=members.length>0&&members.every(observed);
   const mean=list=>paired&&list.length?list.reduce((sum,code)=>sum+members.find(row=>row.code===code).windows[0].changePct/list.length,0):null;
   return {changed:codes.length!==alternative.length||codes.some(code=>!alternative.includes(code)),
    paired,selectedCount:codes.length,comparisonCount:alternative.length,selectedGross:mean(codes),comparisonGross:mean(alternative)};
  }
  comparisons.push({at:event.data.at,freezeHash:event.hash,weather:event.data.weather,baseline:describe(study.baseline),
   without:study.without.map(s=>({remove:s.remove,...describe(s.codes)}))});
 }
 const lags=picked.map(r=>r.receivedAt-r.quoteAt).filter(t=>Number.isFinite(t)&&t>=0).sort((a,b)=>a-b);
 const peakLagMs=lags.at(-1)??null,priced=picked.filter(observed);
 // Keep unsuccessful and unverified T+1 outcomes separate from losses. These
 // are descriptive failure cohorts, not automatic learning/trade authority.
 const failureCounts={down:0,missing:0,conflict:0,suspended:0,invalid:0,unknown:0,pending:0};
 const failureCases=[];
 for(const row of picked){
  const w=row.windows?.[0],status=w?.status;
  const kind=observed(row)?(w.changePct<0?'down':null):status==='pending-close'?'pending':
   ['missing-bar','awaiting-review'].includes(status)?'missing':status==='conflict'?'conflict':status==='suspended-or-no-volume'?'suspended':
   ['invalid-bar','invalid-return'].includes(status)||status==='observed'?'invalid':'unknown';
  if(kind){failureCounts[kind]++;if(kind!=='pending')failureCases.push({code:row.code,freezeHash:row.freezeHash,target:w?.target??null,kind,status:status??null});}
 }
 const currentDown=priced.filter(r=>r.windows[0].changePct<0).length;
 const screenedEmpty=frozen.every(e=>e.data.status==='screened-empty');
 const priorZeros=prior?.zeroBasis==='completed-source-scan'&&Number.isSafeInteger(prior.zeroObservedSessions)?prior.zeroObservedSessions:0;
 const recent={day:last.data.day,zeroBasis:'completed-source-scan',zeroObservedSessions:picked.length?0:screenedEmpty?1+priorZeros:null,
  peakLagMs,coverage:end,selected:picked.length,down:currentDown,observed:priced.length,failureCounts,duplicateReviewRows};
 if(prior?.coverage!=null&&end!==null&&end<prior.coverage)add('有效报价覆盖低于上一交易日最后留存时段',last);
 if(prior?.peakLagMs!=null&&peakLagMs!==null&&peakLagMs>prior.peakLagMs)add('最大报价接收延迟高于上一交易日已冻结样本',last);
 if(recent.zeroObservedSessions>1)add('连续 '+recent.zeroObservedSessions+' 个相邻交易日的留存时段零入选',last);
 if(currentDown&&prior?.down>0)add('相邻交易日均有入选后收低样本，需复核原判断',last);
 const controls=rows.filter(r=>r.role==='blocked'||r.role==='near'),observedControls=controls.filter(observed);
 const pairedDay=require('./pick-review-protocol').pairedDay(frozen,comparisons);
 return {warnings,recent,pairedDay,coverage:{first:start,last:end},sectorsKnown:firstSectors.length,distinctSectors:sectorCount,
  controls:{total:controls.length,observed:observedControls.length,up:observedControls.filter(r=>r.windows[0].changePct>0).length,
   down:observedControls.filter(r=>r.windows[0].changePct<0).length},comparisons,failureCases,
  cohortDays:1,independentEffect:null,netEffect:null,changesWeights:false};
}
module.exports={dailyDiagnostics};
