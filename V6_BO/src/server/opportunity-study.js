'use strict';
const {isPublicDiscovery}=require('../core/intraday-discoveries');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {privateRoot}=require('../core/research-workspace-store');
const {withAccountLock}=require('../core/account-process-lock');
const {readBoundedJsonEvidence}=require('../core/bounded-evidence-json');
const {writePrivateSettings}=require('./settings-paths');
const journal=require('../core/production-signal-journal');
const {projectPushLogDelivery}=require('../core/notification-delivery-view');
const {marketFrame,scoreObservation,qualityOf}=require('../core/opportunity-visuals');
const {quoteUseEligibility}=require('../core/quote-observation-view');
const {validateWatch,applyWatch}=require('../core/opportunity-watch');
const {aShareCalendarDate:dayOf}=require('../core/a-share-calendar');
const {readResearchCalendar,symbolExchange}=require('../core/research-calendar-source');
const {projectPublicLifecycle}=require('../core/radar-public-lifecycle');
const codeOk=c=>typeof c==='string'&&/^\d{6}$/.test(c);
const dayOk=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const digest=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const maxBytes=8*1024*1024;
const feedbackKinds=['valuable','late','frequent','evidence','uninterested','track','quiet'];

// Only the original journal owns discoveries. This bounded sidecar contains
// observations that journal never held, plus editor-private settings.
function createOpportunityStudy({root,file,clock=Date.now,canWrite=()=>false,readGroups=()=>[]}){
 const dir=path.dirname(file),historyCache=new Map();let snapshot,identity;
 function identityOf(f){try{const s=fs.lstatSync(f,{bigint:true});return [s.ino,s.ctimeNs,s.mtimeNs,s.size].join('/');}catch(e){if(e.code==='ENOENT')return '';throw e;}}
 function load(){
  const id=identityOf(file);if(snapshot&&identity===id)return snapshot;
  if(!id){if(snapshot?.revision)throw Error('研究档案缺失');return {revision:0,frames:[],scores:[],watches:[],feedback:{}};}
  const r=readBoundedJsonEvidence(file,{maxBytes,rejectPublic:true}),{hash,...data}=r.data;
  if(hash!==digest(data)||r.stat.nlink!==1n||!Number.isSafeInteger(data.revision)||data.revision<0||!Array.isArray(data.frames)||!Array.isArray(data.scores)||!Array.isArray(data.watches)||!data.feedback)throw Error('研究资料完整性异常');
  identity=id;snapshot=data;return data;
 }
 function write(edit){
  if(!canWrite())throw Error('研究写入需要原主实例');
  privateRoot(dir,true);
  return withAccountLock(file,()=>{const data=structuredClone(load());if(!edit(data))return false;
   data.revision++;const dataText=JSON.stringify({...data,hash:digest(data)});if(Buffer.byteLength(dataText)>maxBytes)throw Error('研究资料超过容量');
   writePrivateSettings(file,dataText);snapshot=data;identity=identityOf(file);return true;});
 }
 function addScores(data,scores){
  let changed=false;
  if(!scores.length)return false;
  const latest=new Map(data.scores.map(score=>[score.code,score]));
  for(const score of scores){
   const prior=latest.get(score.code);
   if(prior&&(score.at<prior.at||score.quoteAt<prior.quoteAt))continue;
   if(prior&&prior.total===score.total&&prior.model===score.model&&prior.stage===score.stage&&prior.cap===score.cap&&JSON.stringify(prior.weights)===JSON.stringify(score.weights)&&JSON.stringify(prior.axes)===JSON.stringify(score.axes)&&JSON.stringify(prior.why)===JSON.stringify(score.why))continue;
   data.scores.push(score);latest.set(score.code,score);changed=true;
  }
  if(data.scores.length>1800)data.scores=data.scores.slice(-1800);
  return changed;
 }
 function recordScores(candidates,quotes,now=clock()){
  if(!canWrite()||!candidates.length)return;
  const byCode=new Map(),seen=new Set(),repeated=new Set(),scores=[];
  for(const q of quotes){if(byCode.has(q.code))repeated.add(q.code);byCode.set(q.code,q);}
  for(const candidate of candidates){if(seen.has(candidate.code))repeated.add(candidate.code);seen.add(candidate.code);}
  for(const candidate of candidates){
   const q=byCode.get(candidate.code);if(!q||repeated.has(q.code)||!quoteUseEligibility(q,now).canNotify)continue;
   const score=scoreObservation(candidate,q,now);if(score)scores.push({...score,code:q.code});
  }
  if(scores.length)write(d=>addScores(d,scores));
 }
 function publish({quotes=[],candidates=[],focus=[],now=clock(),full=false}){
  if(!canWrite()||!Array.isArray(quotes)||quotes.length>10000)return;
  const data=load();if(!full&&!data.watches.length)return;
  const by=new Map(),duplicates=new Set();for(const q of quotes){if(!codeOk(q?.code))continue;if(by.has(q.code))duplicates.add(q.code);by.set(q.code,q);}
  const usable=q=>!duplicates.has(q.code)&&quoteUseEligibility(q,now).canNotify;
  const valid=full?[...by.values()].filter(usable):[];
  const frame=full?marketFrame(valid,now):null;
  const ids=new Set(),repeated=new Set();for(const c of candidates){if(ids.has(c.code))repeated.add(c.code);ids.add(c.code);}
  const scores=[];
  if(full)for(const candidate of candidates){const q=by.get(candidate.code);if(!q||repeated.has(q.code)||!usable(q))continue;const score=scoreObservation(candidate,q,now);if(score)scores.push({...score,code:q.code});}
  write(d=>{
   let changed=false;
   if(frame){if(d.frames.at(-1)?.at>now)throw Error('行情时钟回退');if(d.frames.at(-1)?.at===now)d.frames.pop();d.frames.push(frame);
    const recent=d.frames.slice(-32),older=new Map();
    for(const f of d.frames.slice(0,-32))older.set(Math.floor(f.at/900000),f);
    d.frames=[...[...older.values()].slice(-64),...recent];changed=true;}
   changed=addScores(d,scores)||changed;
   const tracked=Object.entries(d.feedback).filter(([,records])=>records.some(r=>r.kind==='track')).map(([id])=>id.split('/')[1]);
   const group=d.watches.some(w=>w.scope==='focus')?(typeof focus==='function'?focus():focus):[];
   let members=new Map();
   if(d.watches.some(w=>w.scope==='group'&&w.end>now)){
    try{members=new Map(readGroups(now).map(g=>[g.id,new Set(g.symbols)]));}catch{/* Missing group authority immediately withdraws membership. */}
   }
   const context={now,focus:new Set([...group,...tracked]),candidates:ids,duplicates,full,groups:members};
   for(const w of d.watches)changed=applyWatch(w,quotes,context)||changed;
   return changed;
  });
 }
 function settings(now=clock()){
  const {revision,watches,feedback}=load();
  return {revision:load().settingsRevision||0,feedback,watches:watches.map(({states,fired,cutoffs,...w})=>({...w,log:w.log.slice(-12),active:Object.values(states).filter(st=>st.phase==='active'&&now>=st.last&&now-st.last<=15000&&now<w.end).length}))};
 }
 function update(input,authorize){
  if(!input||typeof input!=='object'||!authorize())throw Error('研究权限已改变');
  return write(d=>{
   if(!authorize())throw Error('研究权限已改变');
   if(input.revision!==(d.settingsRevision||0))throw Object.assign(Error('研究状态已改变，请重读'),{statusCode:409});
   if(input.action==='watch-save'){
    const rule=validateWatch(input.watch,clock());if(rule.scope==='group'&&!readGroups(clock()).some(g=>g.id===rule.target))throw Error('自选分组已移除');
    if(d.watches.length>=12)throw Error('条件上限为12个');
    d.watches.push({...rule,id:crypto.randomUUID(),states:{},log:[],sequence:0});
   }else if(input.action==='watch-remove'){
    if(!d.watches.some(w=>w.id===input.id))throw Error('未找到条件');d.watches=d.watches.filter(w=>w.id!==input.id);
   }else if(input.action==='feedback'){
    if(!feedbackKinds.includes(input.feedback)||!codeOk(input.code)||!dayOk(input.day)||input.day>dayOf(clock()))throw Error('反馈无效');
    if(!readCode(input.day,input.code,clock(),false))throw Error('缺少原机会记录');
    const key=input.day+'/'+input.code,prior=d.feedback[key]||[];
    if(prior.at(-1)?.kind===input.feedback)return false;
    d.feedback[key]=[...prior,{at:clock(),kind:input.feedback}].slice(-12);
    if(Object.keys(d.feedback).length>1200)delete d.feedback[Object.keys(d.feedback)[0]];
   }else throw Error('不支持的操作');
   d.settingsRevision=(d.settingsRevision||0)+1;return true;
  });
 }
 function records(date,code){
  privateRoot(root);const directory=path.join(root,date,code),id=identityOf(directory);
  if(!id)return [];
  const prior=historyCache.get(directory);if(prior?.id===id)return prior.rows;
  const rows=journal.readRadarHistory(root,date,code).map(record=>{
   const {inputs,signalId,capturedAt,quote}=record.evidence,original=inputs.metrics.opportunityRadar;
   const {history,rawConditions,support,...state}=original;
   state.eventTypes=history?.at(-1)?.eventTypes;
   return {recordedAt:record.recordedAt,evidence:{inputs:{metrics:{opportunityRadar:state}},signalId,capturedAt,quote}};
  }).sort((a,b)=>a.recordedAt-b.recordedAt||a.evidence.inputs.metrics.opportunityRadar.revision-b.evidence.inputs.metrics.opportunityRadar.revision);
  const bytes=Buffer.byteLength(JSON.stringify(rows));
  let occupied=bytes;for(const entry of historyCache.values())occupied+=entry.bytes;
  while(historyCache.size&&(historyCache.size>=160||occupied>maxBytes)){const key=historyCache.keys().next().value;occupied-=historyCache.get(key).bytes;historyCache.delete(key);}
  if(bytes<=maxBytes)historyCache.set(directory,{id,rows,bytes});return rows;
 }
 function readCode(date,code,until,publicOnly,calendarCache=new Map()){
  const time=t=>Number.isSafeInteger(t)&&t>0&&t<8e15;
  const visible=records(date,code).filter(record=>{const e=record.evidence,s=e.inputs.metrics.opportunityRadar;
   return [record.recordedAt,e.capturedAt,s.observedAt].every(t=>time(t)&&t<=until)&&(!publicOnly||isPublicDiscovery(s));});
  if(!visible.length)return null;
  const first=visible[0],item=first.evidence.inputs.metrics.opportunityRadar,quote=first.evidence.quote;
  const events=visible.flatMap(record=>{
   const e=record.evidence,s=e.inputs.metrics.opportunityRadar,q=e.quote,valid=Number.isSafeInteger(q.quoteAt)&&q.quoteAt<=s.observedAt;
   const clocks=[record.recordedAt,e.capturedAt,s.observedAt],knownAt=clocks.every(time)?Math.max(...clocks):null;
   const rootSignalId=/^[a-f0-9]{64}$/.test(s.rootSignalId||'')?s.rootSignalId:null;
   const firstDiscovery=rootSignalId&&s.code===code&&time(s.firstDiscoveredAt)&&time(s.firstQuoteAt)&&
    s.firstQuoteAt<=s.firstDiscoveredAt&&s.firstDiscoveredAt<=knownAt&&dayOf(s.firstDiscoveredAt)===date&&dayOf(s.firstQuoteAt)===date&&
    Number.isFinite(s.firstPrice)&&s.firstPrice>0&&typeof s.firstSource==='string'&&s.firstSource.trim()?
    {rootSignalId,code,day:date,at:s.firstDiscoveredAt,quoteAt:s.firstQuoteAt,price:s.firstPrice,source:s.firstSource}:null;
   const transitions={near:'near',confirmed:'observed',strengthened:'enhanced',weakened:'weakened',risk:'risk',invalidated:'invalidated'};
   const kinds=new Set(s.revision===1?['discovery']:[]);
   for(const type of s.eventTypes||[])if(transitions[type])kinds.add(transitions[type]);
   if(!kinds.size)kinds.add(s.kind==='invalid'?'invalidated':Array.isArray(s.eventTypes)?'update':s.kind);
   return [...kinds].map(kind=>({at:record.recordedAt,observedAt:s.observedAt,knownAt,rootSignalId,firstDiscovery,version:s.revision,kind,status:s.kind==='observed'?'observing':s.kind==='invalid'?'invalidated':s.kind,
    quoteAt:valid?q.quoteAt:null,price:valid?q.price:null,reason:s.opposition.join('、')||s.invalidWhen,families:s.categories,strategies:s.strategies,funds:s.fundsEvidence||null,
    evidence:{signalId:e.signalId},conditions:s.conditions.map(c=>({label:c.label,reason:[c.value??'未知',c.operator,c.threshold??'未知'].join(' '),invalidWhen:s.invalidWhen}))}));
  });
  const firstLiveAt=item.firstDiscoveredAt;
  const sameTrigger=quote.quoteAt===item.firstQuoteAt&&quote.price===item.firstPrice&&quote.quoteSource===item.firstSource;
  const discoveryQuote={price:item.firstPrice,quoteAt:item.firstQuoteAt??null,receivedAt:sameTrigger?quote.receivedAt:null,
   source:item.firstSource??null,pct:Number.isFinite(item.firstPct)?item.firstPct:null};
  const last=visible.at(-1).evidence.quote;
  const eligible=Number.isSafeInteger(last.quoteAt)&&last.quoteAt>0&&last.quoteAt<=last.receivedAt&&last.receivedAt<=until&&
   last.price>0&&last.quoteSource&&!last.negativeEvidence?.length;
  const liveQuote=eligible?{price:last.price,quoteAt:last.quoteAt,receivedAt:last.receivedAt,source:last.quoteSource,pct:last.pct}:
   {price:null,quoteAt:null,receivedAt:null,source:null,pct:null};
  const exchange=symbolExchange(code),calendarKey=exchange&&exchange+':'+until;
  if(calendarKey&&!calendarCache.has(calendarKey))calendarCache.set(calendarKey,readResearchCalendar({asOf:until,symbol:code}));
  const calendar=calendarKey?calendarCache.get(calendarKey):null;
  const publicLifecycle=projectPublicLifecycle(visible,{day:date,code,until,calendar});
  return {code,name:item.name,day:date,sector:item.sector,concepts:item.concepts||[],discoveredAt:firstLiveAt,firstLiveAt,discoveryQuote,liveQuote,events,queues:[],queue:null,scores:load().scores.filter(s=>s.code===code&&dayOf(s.at)===date&&s.at<=until),publicLifecycle};
 }
 function research({day,fromDay,code,until=clock(),step,publicOnly=true,pushes=[]}){
  const now=clock();day ||= dayOf(until);
  if(!dayOk(day)||!Number.isSafeInteger(until)||until<=0||until>now||day>dayOf(until)||code&&!codeOk(code)||fromDay&&(!code||!dayOk(fromDay)||fromDay>day||Date.parse(day)-Date.parse(fromDay)>366*86400000)||step&&!['next','previous'].includes(step))throw Error('研究日期或范围无效');
  privateRoot(root);const dates=fromDay&&fs.existsSync(root)?fs.readdirSync(root).filter(d=>dayOk(d)&&d>=fromDay&&d<=day).sort():[day];
  const selected=[];
  for(const d of dates){const directory=path.join(root,d);if(!fs.existsSync(directory))continue;privateRoot(directory);
   const codes=code?[code]:fs.readdirSync(directory).filter(codeOk);if(codes.length>6000)throw Error('超过原雷达读取上限');
   for(const c of codes)selected.push([d,c]);
  }
  const data=load(),allFrames=data.frames.filter(f=>f.day===day&&f.at<=now);
  if(step){
   const times=allFrames.map(f=>f.at);
   for(const [d,c] of selected){const r=readCode(d,c,now,publicOnly);if(r)times.push(...r.events.map(e=>e.at),...r.scores.map(s=>s.at));}
   const next=times.filter(t=>step==='next'?t>until:t<until);if(next.length)until=next.reduce((v,t)=>step==='next'?Math.min(t,v):Math.max(t,v));
  }
  const calendarCache=new Map();
  const rows=selected.map(([d,c])=>readCode(d,c,until,publicOnly,calendarCache)).filter(Boolean);
  // Only a recorded P03 message referencing an already visible original signal
  // may appear. A channel submission cannot certify receipt at a device.
  if(!publicOnly)for(const row of rows){
   const known=new Map();
   for(const record of records(row.day,row.code)){
    const state=record.evidence.inputs.metrics.opportunityRadar;
    const at=Math.max(record.recordedAt,record.evidence.capturedAt,state.observedAt);
    if(at<=until)for(const id of state.signalIds)if(!known.has(id))known.set(id,at);
   }
   row.queues=pushes.filter(p=>Number.isSafeInteger(p.ts)&&p.ts<=until&&dayOf(p.ts)===row.day).flatMap(p=>{
    const ref=(p.signalRefs||p.extra?.signalRefs||[]).find(r=>known.has(r.signalId)&&known.get(r.signalId)<=p.ts);
    if(!ref)return [];
    const delivery=projectPushLogDelivery(p);
    return [{at:p.ts,signalId:ref.signalId,status:delivery.deliveryStatus,label:delivery.deliveryLabel,gatewayAccepted:delivery.gatewayAccepted}];
   });row.queue=row.queues.at(-1)||null;
  }
  return {day,until,rows,frames:fromDay?[]:allFrames.filter(f=>f.at<=until),quality:qualityOf(rows),historyLimit:2000};
 }
 function marketSnapshot(day){
  if(!dayOk(day)||day>dayOf(clock()))throw Error('研究日期无效');
  return load().frames.findLast(f=>f.day===day&&f.at<=clock())||null;
 }
 return {publish,recordScores,research,settings,update,marketSnapshot,frameAt:()=>load().frames.at(-1)?.at||0};
}
module.exports={createOpportunityStudy};
