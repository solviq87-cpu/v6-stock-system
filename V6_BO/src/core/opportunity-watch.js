'use strict';
const {quoteUseEligibility}=require('./quote-observation-view');
const metrics={price:{unit:'元',min:0,max:1e6},pct:{unit:'%',min:-100,max:1000},turnover:{unit:'%',min:0,max:1000}};
const code=c=>typeof c==='string'&&/^\d{6}$/.test(c);
const finite=Number.isFinite;
function validateWatch(raw,now){
 if(!raw||typeof raw!=='object'||Object.keys(raw).some(k=>!['name','scope','target','metric','op','value','unit','band','seconds','end','rearm'].includes(k)))throw Error('提醒字段无效');
 const {name,scope,target,metric,op,value,unit,band,seconds,end,rearm}=raw,spec=Object.hasOwn(metrics,metric)&&metrics[metric];
 if(typeof name!=='string'||!name.trim()||name.length>36||!spec||!['>=','<='].includes(op)||unit!==spec.unit||
    !finite(value)||value<spec.min||value>spec.max||!finite(band)||band<0||band>spec.max||
    !Number.isSafeInteger(seconds)||seconds<0||seconds>300||!Number.isSafeInteger(end)||end<=now||end-now>90*86400000||typeof rearm!=='boolean')throw Error('提醒数值、单位或期限无效');
 if(!['stock','focus','sector','candidate','group'].includes(scope)||scope==='stock'&&!code(target)||
    scope==='group'&&(typeof target!=='string'||!/^[A-Za-z0-9_-]{1,40}$/.test(target))||
    scope==='sector'&&(typeof target!=='string'||!target.trim()||target.length>80)||['candidate','focus'].includes(scope)&&target!=='')throw Error('股票范围无效');
 return {name:name.trim(),scope,target,metric,op,value,unit,band,seconds,end,rearm};
}
function applyWatch(w,quotes,{now,focus,candidates,duplicates,full,groups=new Map()}){
 let changed=false;
 // Once a state is removed, retain its cutoff while a late quote could
 // still satisfy the original 15-second gate, including across restarts.
 const cutoffs=w.cutoffs||{};
 for(const [symbol,at] of Object.entries(cutoffs)){
  if(now-at>15000){delete cutoffs[symbol];changed=true;}
 }
 const group=groups.get(w.target);
 const eligible=q=>w.scope==='stock'?q.code===w.target:w.scope==='focus'?focus.has(q.code):w.scope==='candidate'?candidates.has(q.code):w.scope==='group'?group?.has(q.code):q.sector===w.target;
 const record=(symbol,at,kind,q)=>{
  w.sequence++;
  w.log.push({sequence:w.sequence,code:symbol,at,kind,value:finite(q?.[w.metric])?q[w.metric]:null,quoteAt:q?.quoteAt??null});
  if(w.log.length>80)w.log.shift();
 };
 const remove=(c,kind)=>{
  if(!Object.hasOwn(w.states,c))return;
  if(w.states[c].phase==='active')record(c,now,kind,null);
  w.cutoffs=cutoffs;cutoffs[c]=Math.max(now,cutoffs[c]||0);
  delete w.states[c];changed=true;
 };
 if(now>=w.end){for(const c of Object.keys(w.states))remove(c,'expired');return changed;}
 for(const c of Object.keys(w.states)){
  if(w.scope==='candidate'&&!candidates.has(c)||w.scope==='focus'&&!focus.has(c)||w.scope==='group'&&!group?.has(c))remove(c,'removed');
 }
 // Same-batch duplicate codes are contradictory identity even if the caller
 // forgot to precompute them; never let the later copy trigger the watch.
 const batchDuplicates=new Set(),batchSeen=new Set();
 for(const q of quotes){if(!code(q?.code))continue;if(batchSeen.has(q.code))batchDuplicates.add(q.code);batchSeen.add(q.code);}
 const observed=new Set();
 for(const q of quotes){
  if(!code(q?.code))continue;
  observed.add(q.code);
  const c=q.code,prev=w.states[c];
  if(!eligible(q)){remove(c,'removed');continue;}
  const ok=!duplicates.has(c)&&!batchDuplicates.has(c)&&q.revoked!==true&&!['invalidated','expired','rejected'].includes(q.status)&&quoteUseEligibility(q,now).canNotify&&finite(q[w.metric]);
  if(!ok){remove(c,'blocked');continue;}
  if(q.quoteAt<=(cutoffs[c]||0)||prev&&q.quoteAt<=prev.last)continue;
  const gap=w.op==='>='?q[w.metric]-w.value:w.value-q[w.metric];
  if(prev?.phase==='done')continue;
  if(prev?.phase==='active'){
   if(gap>=-w.band){prev.last=q.quoteAt;changed=true;continue;}
   record(c,now,'cleared',q);
   if(!w.rearm)w.states[c]={phase:'done',last:q.quoteAt};
   else{w.cutoffs=cutoffs;cutoffs[c]=q.quoteAt;delete w.states[c];}
   changed=true;continue;
  }
  if(gap<0){remove(c,'cleared');continue;}
  // A missing batch cannot prove continuous confirmation across a data gap.
  const since=prev?.phase==='pending'&&q.quoteAt-prev.last<=15000?prev.since:q.quoteAt;
  const confirmed=q.quoteAt-since>=w.seconds*1000;
  w.states[c]={phase:confirmed?'active':'pending',since,last:q.quoteAt};changed=true;
  if(confirmed&&(w.rearm||!w.fired?.[c])){record(c,now,'entered',q);if(!w.rearm){w.fired ||= {};w.fired[c]=true;}}
 }
 if(full)for(const c of Object.keys(w.states))if(!observed.has(c))remove(c,'missing');
 return changed;
}
module.exports={validateWatch,applyWatch};
