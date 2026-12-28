'use strict';
const fs=require('node:fs');
const {atomicWrite}=require('../core/market-data-center');
const {collectionIssue,adapterIssues,archiveIssues,archiveWorkerIssue,archiveReceiptIssue}=require('./market-collection-issue');
const {safeCapacityState,receiptCapacityState,safeMemoryPressure,receiptMemoryPressure}=require('./shortline-archive-capacity');
const numeric=Number.isFinite;
const fields=['adv','dec','amount','upLimit','downLimit','breakRate','height','leader','diffusion','premium','firstBoardPremium','trend','sh','cy','allAClose','allAChange','shClose','shChange','cyClose','cyChange','indexChange','theme','volume'];
const essential=['adv','dec','amount','upLimit','downLimit','breakRate','height','leader','diffusion','premium','trend','sh','cy'];
const dayOk=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\d$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const wall=t=>new Date(t+8*36e5).toISOString().slice(0,16).replace('T',' ');
const known=v=>numeric(v)||typeof v==='string'&&!!v.trim()&&!['未判定','缺失','未知'].includes(v);
function valueOk(k,v){
  if(['trend','sh','cy'].includes(k))return ['多头','空头','震荡'].includes(v);
  if(k==='volume'||k==='theme')return typeof v==='string'&&known(v)&&v.length<=80;
  if(!numeric(v))return false;
  if(['adv','dec','upLimit','downLimit','height'].includes(k))return Number.isSafeInteger(v)&&v>=0;
  if(['breakRate','diffusion'].includes(k))return v>=0&&v<=100;
  return k!=='amount'||v>0;
}
function sourceName(value,backup){
  const src=typeof value==='string'?value:value?.source||value?.provider||value?.name;
  return typeof src==='string'&&src.trim()?src.trim().slice(0,100):backup;
}
// The archive, shortline consumer and public projection share this input.
// Remove a bad field alone so independently timed measurements stay available.
function admitCloseRows(rows,day,now){
  const accepted=[];
  for(const row of rows){
    if(!dayOk(row?.date)||row.date>day)continue;
    const close=Date.parse(row.date+'T15:00:00+08:00');
    if(!Number.isSafeInteger(row.knownAt)||row.knownAt<close||row.knownAt>now)continue;
    let out=row;
    for(const key of fields){
      if(row[key]==null)continue;
      const origin=row.fieldSources?.[key];
      const at=origin&&Object.hasOwn(origin,'knownAt')?origin.knownAt:row.knownAt;
      if(valueOk(key,row[key])&&Number.isSafeInteger(at)&&at>=close&&at<=row.knownAt)continue;
      if(out===row)out={...row,fieldSources:{...row.fieldSources}};
      delete out[key];delete out.fieldSources[key];
    }
    accepted.push(out);
  }
  return accepted;
}
// Every retained display value carries its own session and receipt clock.
function mergePublicRows(state,rows,day,now){
  let currentReceiptAt=null;
  const merged=new Map(state.history.filter(r=>r.date<=day).map(r=>[r.date,r]));
  for(const r of rows){
    if(!dayOk(r.date)||r.date>day||!Number.isSafeInteger(r.knownAt)||r.knownAt>now)continue;
    const previous=merged.get(r.date)||{date:r.date,metrics:{}};
    const metrics={...previous.metrics};
    for(const key of fields){
      if(!valueOk(key,r[key]))continue;
      const origin=r.fieldSources?.[key],source=sourceName(origin,sourceName(r.source,'V6 收盘数据'));
      const at=Number.isSafeInteger(origin?.knownAt)?origin.knownAt:r.knownAt;
      if(at>now||at<=0||metrics[key]?.knownAt>at)continue;
      if(r.date===day)currentReceiptAt=Math.max(currentReceiptAt??0,at);
      metrics[key]={value:r[key],source,date:r.date,knownAt:at,...(typeof origin?.scope==='string'?{scope:origin.scope.slice(0,120)}:{})};
    }
    if(Object.keys(metrics).length)merged.set(r.date,{date:r.date,previousDay:r.previousDay||previous.previousDay,metrics});
  }
  state.history=[...merged.values()].sort((a,b)=>a.date.localeCompare(b.date)).slice(-20);
  return currentReceiptAt;
}
function marketValues(history){
  return history.map(r=>({...Object.fromEntries(Object.entries(r.metrics).map(([k,v])=>[k,v.value])),date:r.date,previousDay:r.previousDay,
    knownAt:Math.max(...Object.values(r.metrics).map(v=>v.knownAt))}));
}
function missingCloseFields(state,day){
  const sessions=state.history.filter(r=>r.date<=day).slice(-3);
  const last=sessions.at(-1)?.date===day?sessions.at(-1).metrics:{};
  const coverage=Array.isArray(state.coverage)?state.coverage.filter(x=>x?.day===day&&x.complete&&x.observed===x.total):[];
  const width=coverage.some(x=>x.kind==='breadth'&&typeof x.scope==='string'&&x.scope.startsWith('沪深两市交易股票')&&numeric(x.adv)&&numeric(x.dec));
  const amount=coverage.some(x=>x.kind==='amount'&&x.scope==='沪深两市成交额'&&numeric(x.amountCny));
  const missing=essential.filter(k=>!(last[k]||((k==='adv'||k==='dec')&&width)||(k==='amount'&&amount)));
  const continuous=sessions.length===3&&sessions.at(-1).date===day&&sessions.every((r,i)=>
    (!i||!r.previousDay||r.previousDay===sessions[i-1].date)&&
    ['upLimit','downLimit','breakRate','height','leader','diffusion'].every(k=>numeric(r.metrics[k]?.value)));
  if(!continuous)missing.push('continuous-three-session-cohort');
  return missing;
}
// Recheck at publication and on recovery: a later quote revision can
// invalidate a previously matched flow without invalidating the bar flags.
function matchingFlow(row,flow){
 if(!Number.isFinite(flow?.mainInflow))return false;
 // Rounded r0 ratios depend on the same independent turnover at publication and reload.
 if(flow.flowBasisYuan!=null&&(!Number.isFinite(row.amount)||row.amount<=0||
    flow.flowBasisYuan!==row.amount||Math.abs(flow.mainInflow)/row.amount>=5e-9))return false;
 if(row.price==null)return true;
 return Number.isFinite(row.price)&&row.price>0&&flow.flowClose===row.price;
}
function flowFields(flow){
 const {mainInflow,flowSource,flowKnownAt,flowClose,flowBasisYuan}=flow;
 return {mainInflow,flowSource,flowKnownAt,...(flowClose==null?{}:{flowClose}),...(flowBasisYuan==null?{}:{flowBasisYuan})};
}
function reconcileFlow(row){
 if(!Number.isFinite(row.mainInflow)||matchingFlow(row,row))return row;
 const {mainInflow,flowSource,flowKnownAt,flowClose,flowBasisYuan,...other}=row;
 return other;
}
// The collector has already reconciled the dated supplier batches. Share one complete
// population with every screen, preserving board heights and the scope of that batch.
function closeWatchFrom(rows,day,now,reasons,previous){
  const pools=rows.filter(r=>r.date===day).flatMap(r=>r.structurePools||[]);
  const valid=pools.filter(p=>p.date===day&&p.complete===true&&typeof p.source==='string'&&p.source.trim()&&
    typeof p.scope==='string'&&p.scope.trim()&&Number.isSafeInteger(p.knownAt)&&p.knownAt>=Date.parse(day+'T15:00:00+08:00')&&p.knownAt<=now&&
    Array.isArray(p.sealed)&&p.sealed.length===p.totalCount&&p.sealed.length<=1500&&
    p.sealed.every(x=>/^\d{6}$/.test(x?.code))&&new Set(p.sealed.map(x=>x.code)).size===p.totalCount);
  const withLevels=p=>p.sealed.every(r=>Number.isSafeInteger(r.level)&&r.level>0);
  const pool=valid.sort((a,b)=>Number(withLevels(b))-Number(withLevels(a)))[0];
  const prior=previous?.day===day&&previous.complete&&Array.isArray(previous.items)?previous:null;
  if(!pool&&!prior)return null;
  const byCode=new Map((previous?.day===day?previous.items:[]).filter(r=>r.reasonRaw).map(r=>[r.code,r]));
  const priority=source=>source==='同花顺涨停聚焦'?3:source==='同花顺 F10'?2:1;
  const members=new Set((pool?.sealed||prior.items).map(x=>x.code));
  let changed=false;
  for(const r of reasons||[]){
    if(!members.has(r.code)||r.day!==day||!['同花顺涨停聚焦','同花顺 F10','财联社'].includes(r.source)||typeof r.text!=='string'||!r.text.trim()||
       priority(byCode.get(r.code)?.reasonSource)>priority(r.source))continue;
    const text=r.text.trim().slice(0,700),old=byCode.get(r.code);
    if(old?.reasonRaw===text&&old.reasonSource===r.source)continue;
    changed=true;
    byCode.set(r.code,{reasonRaw:text,reasonSource:r.source,reasonDateStatus:'matched',reasonTradeDate:day,reasonKnownAt:now});
  }
  const proof=code=>Object.fromEntries(['reasonRaw','reasonSource','reasonDateStatus','reasonTradeDate','reasonKnownAt'].filter(k=>byCode.get(code)?.[k]!=null).map(k=>[k,byCode.get(code)[k]]));
  if(!pool)return changed?{...prior,knownAt:now,items:prior.items.map(row=>({...row,...proof(row.code)}))}:null;
  return {day,knownAt:changed?now:pool.knownAt,source:pool.source,scope:pool.scope,complete:true,items:pool.sealed.map(r=>({
    code:r.code,name:typeof r.name==='string'?r.name.slice(0,64):r.code,
    level:Number.isSafeInteger(r.level)&&r.level>0?r.level:null,
    sector:r.refs?.find(x=>typeof x?.name==='string')?.name?.slice(0,80)||'',
    firstSeal:typeof r.firstSealTime==='string'?r.firstSealTime.slice(0,8):null,
    breakCount:Number.isSafeInteger(r.breakCount)&&r.breakCount>=0?r.breakCount:null,
    ...proof(r.code)
  }))};
}
function createMarketRecovery({collect,save,getDay,onCollected=()=>{},readFlow,readFlags,isReplica=()=>false,getAuthorityVersion=()=>0,replicaPublicReads=false,file,clock=Date.now}){
  let state={history:[],sources:[],referenceDay:null,phase:'scheduled',lastAttemptAt:null,lastSuccessAt:null,nextRetryAt:0},busy=null,misses=0;
  let readMtime=0,lastDiskRead=-Infinity;
  const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
  function projectionShape(saved){
    if(saved?.format!==1||!object(saved.state))return false;
    const s=saved.state,w=s.closeWatch;
    return Array.isArray(s.history)&&s.history.length<=20&&s.history.every(r=>object(r)&&dayOk(r.date)&&object(r.metrics))&&
      Array.isArray(s.sources)&&s.sources.length<=36&&
      (w==null||object(w)&&dayOk(w.day)&&Array.isArray(w.items)&&w.items.length<=1500&&
        w.items.every(r=>object(r)&&/^\d{6}$/.test(r.code)));
  }
  function loadPublic(){
    if(!file)return;
    try{
      const stat=fs.lstatSync(file);
      if(!stat.isFile()||stat.isSymbolicLink()||stat.size>=524288||stat.mtimeMs<=readMtime)return;
      const saved=JSON.parse(fs.readFileSync(file,'utf8'));
      if(projectionShape(saved)){
        if(saved.state.closeWatch)saved.state.closeWatch.items=saved.state.closeWatch.items.map(reconcileFlow);
        Object.assign(state,saved.state,{lastArchiveCapacityState:safeCapacityState(saved.state.lastArchiveCapacityState),lastArchiveMemoryPressure:safeMemoryPressure(saved.state.lastArchiveMemoryPressure)});
        readMtime=stat.mtimeMs;
      }
    }catch{ /* A fresh host can obtain public market measurements directly. */ }
  }
  loadPublic();
  // A raw successful packet is only in memory. Rebuild it on primary startup.
  // A failed same-day attempt, including an empty response, retains its cooldown.
  if(!isReplica()){
    const remaining=state.nextRetryAt-clock();
    if(!state.lastAttemptIssue||!Number.isSafeInteger(remaining)||remaining<=0||remaining>30*60000)state.nextRetryAt=0;
    misses=Number.isInteger(state.consecutiveMisses)?Math.min(5,Math.max(0,state.consecutiveMisses)):0;
  }
  let cachedRows=[],cachedDay=null;
  function display(){
    const day=getDay()||state.referenceDay,metrics={};
    for(const r of state.history)if(r.date<=day)Object.assign(metrics,r.metrics);
    const {history,...status}=state;
    const referenceDay=day||status.referenceDay;
    const newDay=referenceDay!==status.referenceDay;
    return {...status,referenceDay,phase:newDay?'scheduled':status.phase,metrics,
      missingFields:newDay||!Array.isArray(status.missingFields)?missingCloseFields(state,referenceDay):status.missingFields,
      lastAttemptIssue:newDay?null:status.lastAttemptIssue??null,
      lastArchiveIssue:!newDay&&status.lastAttemptIssue==='archive-failed'&&archiveIssues.has(status.lastArchiveIssue)?status.lastArchiveIssue:null,
      lastArchiveCapacityState:newDay?null:safeCapacityState(status.lastArchiveCapacityState),
      lastArchiveMemoryPressure:!newDay&&status.lastAttemptIssue==='archive-failed'&&status.lastArchiveIssue==='MARKET_ARCHIVE_MEMORY_PRESSURE'?safeMemoryPressure(status.lastArchiveMemoryPressure):null,
      closeWatch:state.closeWatch?.day===referenceDay?state.closeWatch:null,
      thsBrief:state.thsBrief?.day===referenceDay?state.thsBrief:null,
      ...(state.emotion?.date>referenceDay?{emotion:null}:{})};
  }
  async function emotionForDay(day){
    const asOf=clock();
    const rows=marketValues(state.history.filter(r=>r.date<=day)).filter(r=>r.knownAt<=asOf);
    if(!rows.length||rows.at(-1).date!==day)return null;
    const {emotion}=await import('../core/shortline/market.mjs');
    const proof=emotion(rows,day,asOf);
    return {...proof,value:proof.stage,source:'V6 多日收盘证据',date:day,knownAt:Math.max(...rows.map(r=>r.knownAt))};
  }
  let detailJob=null,detailRetryAfter=0,retryDay='',retryDelay=30000,afterCode='';
  const detailBatchSize=12;
  function needsFlags(r){return typeof r.aboveMa5!=='boolean'||typeof r.breakHigh!=='boolean';}
  function warmDetails(){
    const watch=state.closeWatch,day=getDay(),replicaAtStart=Boolean(isReplica()),authority=getAuthorityVersion();
    const currentRole=()=>getDay()===day&&Boolean(isReplica())===replicaAtStart&&getAuthorityVersion()===authority;
    if(replicaAtStart&&!replicaPublicReads)return;
    if(retryDay!==day){retryDay=day;detailRetryAfter=0;retryDelay=30000;afterCode='';}
    if(detailJob||!watch||watch.day!==day||clock()<detailRetryAfter)return;
    const missing=watch.items.filter(r=>readFlow&&!Number.isFinite(r.mainInflow)||readFlags&&needsFlags(r));
    if(!missing.length)return;
    // Limit calls per pass as well as concurrency. Resume after the last
    // attempted symbol so persistent failures at the front cannot starve others.
    missing.sort((a,b)=>a.code.localeCompare(b.code));
    const resume=missing.findIndex(row=>row.code>afterCode);
    const start=resume<0?0:resume;
    const todo=missing.slice(start,start+detailBatchSize);
    if(todo.length<detailBatchSize)todo.push(...missing.slice(0,Math.min(start,detailBatchSize-todo.length)));
    afterCode=todo.at(-1).code;
    detailJob=(async()=>{
      for(let i=0;i<todo.length&&currentRole();i+=3){
        const writes=new Map();
        await Promise.all(todo.slice(i,i+3).map(async row=>{
          const [flow,flags]=await Promise.allSettled([
            readFlow&&!Number.isFinite(row.mainInflow)?Promise.resolve().then(()=>currentRole()?readFlow(row.code,day,{expectedClose:row.price??undefined,expectedAmountYuan:row.amount??undefined}):null):null,
            readFlags&&needsFlags(row)?Promise.resolve().then(()=>currentRole()?readFlags(row.code,day,{canUseHithink:()=>!replicaAtStart&&currentRole()}):null):null
          ]);
          const same=(x,time)=>x?.day===day&&x.code===row.code&&Number.isSafeInteger(x[time])&&x[time]>=Date.parse(day+'T15:00:00+08:00')&&x[time]<=clock();
          const f=flow.value,b=flags.value,fields={};
          if(same(f,'flowKnownAt')&&matchingFlow(row,f)&&f.flowSource)Object.assign(fields,flowFields(f));
          if(same(b,'barKnownAt')&&typeof b.aboveMa5==='boolean'&&typeof b.breakHigh==='boolean'&&b.barSource)Object.assign(fields,{aboveMa5:b.aboveMa5,breakHigh:b.breakHigh,barSource:b.barSource,barKnownAt:b.barKnownAt});
          if(Object.keys(fields).length)writes.set(row.code,fields);
        }));
        if(state.closeWatch?.day!==day||!currentRole())return;
        if(!writes.size)continue;
        const current=state.closeWatch;
        let changed=false;
        const items=current.items.map(row=>{
          const incoming=writes.get(row.code);if(!incoming)return row;
          const fields={};
          // A replica may have loaded a newer durable projection while these
          // provider requests were pending. Compare each independent group.
          if(incoming.flowKnownAt&&matchingFlow(row,incoming)&&(!Number.isSafeInteger(row.flowKnownAt)||incoming.flowKnownAt>row.flowKnownAt))
            Object.assign(fields,flowFields(incoming));
          if(incoming.barKnownAt&&(!Number.isSafeInteger(row.barKnownAt)||incoming.barKnownAt>row.barKnownAt))
            Object.assign(fields,{aboveMa5:incoming.aboveMa5,breakHigh:incoming.breakHigh,barSource:incoming.barSource,barKnownAt:incoming.barKnownAt});
          if(!Object.keys(fields).length)return row;
          changed=true;return {...row,...fields};
        });
        if(!changed)continue;
        // Do not publish detail receipts before the verified writer commits them.
        // A failed write must leave the fields missing so the existing bounded retry can recover.
        const next={...state,closeWatch:{...current,items,knownAt:Math.max(current.knownAt,...items.map(x=>Math.max(x.flowKnownAt||0,x.barKnownAt||0)))}};
        if(file&&!replicaAtStart)atomicWrite(file,JSON.stringify({format:1,state:next}));
        state=next;
        onCollected(day);
      }
    })().catch(()=>{}).finally(()=>{
      if(currentRole()){
        const more=missing.length>todo.length;
        detailRetryAfter=clock()+(more?30000:retryDelay);
        retryDelay=more?30000:Math.min(300000,retryDelay*2);
      }
      detailJob=null;
    });
  }
  const retryDelayMs=failures=>Math.min(30,2**Math.min(failures||1,5))*60000;
  async function run(day){
    const attempt=clock(),replicaAtStart=Boolean(isReplica()),authority=getAuthorityVersion();
    const stillCurrent=()=>getDay()===day&&Boolean(isReplica())===replicaAtStart&&getAuthorityVersion()===authority;
    const discard=()=>{state.phase='scheduled';state.nextRetryAt=0;return [];};
    const checkClock=minimum=>{const at=clock();if(!Number.isSafeInteger(at)||at<minimum)throw Error('invalid collection clock');return at;};
    const sameDay=state.referenceDay===day;
    const priorCapacity=sameDay?safeCapacityState(state.lastArchiveCapacityState):null;
    state={...state,referenceDay:day,phase:'searching',lastAttemptAt:attempt,
      missingFields:sameDay?state.missingFields:undefined,lastAttemptIssue:null,lastArchiveIssue:null,lastArchiveCapacityState:null,lastArchiveMemoryPressure:null};
    let failedStage=null,archiveIssue=null,archiveCapacity=null,archiveMemoryPressure=null;
    try{
      const result=await collect(day);
      if(!stillCurrent())return discard();
      failedStage='invalid-response';
      if(!Array.isArray(result?.rows))throw Error('缺少采集行数组');
      if(!Number.isSafeInteger(attempt)||attempt<=0)throw Error('invalid collection clock');
      const now=checkClock(attempt);
      const rows=admitCloseRows(result.rows,day,now);
      const {emotion}=await import('../core/shortline/market.mjs');
      if(!stillCurrent())return discard();
      const beforeSave=checkClock(now);
      // Archive acknowledgement precedes publication. A rejected or late receipt
      // must not refresh the last-success clock or replace earlier visible data.
      if(rows.length&&!replicaAtStart){
        failedStage='archive-failed';
        const durable=await save(rows,day);
        if(!stillCurrent())return discard();
        archiveIssue=archiveReceiptIssue(durable);
        archiveCapacity=receiptCapacityState(durable);
        archiveMemoryPressure=receiptMemoryPressure(durable);
        if(archiveCapacity&&archiveCapacity!=='normal'&&archiveCapacity!==priorCapacity)
          console.warn('[market-recovery] archive capacity '+archiveCapacity);
        if(archiveIssue)throw Error('等待研究归档');
      }
      failedStage='projection-failed';
      checkClock(beforeSave);
      // All remaining projection work is synchronous; publish only after the
      // original archive and optional local projection have both succeeded.
      const next={...state};
      const currentReceiptAt=mergePublicRows(next,rows,day,now);
      const hasCurrent=currentReceiptAt!==null;
      const watch=closeWatchFrom(rows,day,now,result.closeReasons,next.closeWatch);
      const current=watch||next.closeWatch;
      if(current?.day===day){
        const prior=new Map((next.closeWatch?.day===day?next.closeWatch.items:[]).map(r=>[r.code,r]));
        const details=new Map((result.closeDetails||[]).filter(r=>r.day===day&&r.source&&Number.isSafeInteger(r.knownAt)&&r.knownAt>=Date.parse(day+'T15:00:00+08:00')&&r.knownAt<=now).map(r=>[r.code,r]));
        next.closeWatch={...current,items:current.items.map(row=>{
          const old=prior.get(row.code)||{},d=details.get(row.code),out={...old,...row};
          if(d){
            for(const k of ['price','amount','floatCap','turnover','sealAmount'])if(Number.isFinite(d[k])&&d[k]>=0&&(k!=='turnover'||d[k]<=100))out[k]=d[k];
            if(d.lastSeal)out.lastSeal=d.lastSeal;if(d.firstSeal)out.firstSeal=d.firstSeal;
            out.detailSource=d.source;out.detailKnownAt=d.knownAt;
          }
          return reconcileFlow(out);
        })};
      }
      const brief=result.thsBrief;
      if(brief?.day===day&&brief.source==='同花顺每日复盘'&&brief.knownAt<=now&&brief.knownAt>=Date.parse(day+'T15:00:00+08:00'))next.thsBrief=brief;
      if(result.indexSeries?.length){
        const series=new Map((next.indexSeries||[]).filter(r=>r.day===day).map(r=>[r.code,r]));
        for(const r of result.indexSeries)if(r.day===day&&r.knownAt<=now)series.set(r.code,r);
        next.indexSeries=[...series.values()];
      }
      next.sources=(result.sources||[]).slice(0,36).map(s=>({name:sourceName(s,'V6 原始数据'),status:s.status==='available'?'available':'retrying',
        ...(adapterIssues.has(s.reason)?{reason:s.reason}:{}),
        ...(dayOk(s.day)&&s.day<=day?{day:s.day}:{}),
        ...(Number.isSafeInteger(s.checkedAt)&&s.checkedAt>0&&s.checkedAt<=now?{checkedAt:s.checkedAt}:{}),
        ...(Number.isSafeInteger(s.retainedAt)&&s.retainedAt>0&&s.retainedAt<=s.checkedAt?{retainedAt:s.retainedAt}:{})}));
      if(Array.isArray(result.coverage)){
        const retained=new Map();
        const rows=[...(next.coverage||[]),...result.coverage].filter(x=>x&&dayOk(x.day)&&x.day<=day&&Number.isSafeInteger(x.knownAt)&&x.knownAt<=now)
          .sort((a,b)=>a.day.localeCompare(b.day)||a.knownAt-b.knownAt);
        for(const x of rows)retained.set(x.kind+'/'+x.scope,Object.fromEntries(['kind','scope','source','day','observed','total','adv','dec','flat','upLimit','downLimit','buckets','quoteAt','amountCny','change','meanChange','knownAt','complete']
          .filter(k=>x[k]!=null).map(k=>[k,x[k]])));
        next.coverage=[...retained.values()].sort((a,b)=>b.day.localeCompare(a.day)||b.knownAt-a.knownAt).slice(0,12);
      }
      next.emotion=null;
      const available=marketValues(next.history);
      for(const row of available.slice().reverse()){
        const mood=emotion(available,row.date,now);
        if(mood.stage!=='未判定'){
          next.emotion={value:mood.stage,confidence:mood.confidence,date:row.date,source:'V6 多日收盘证据',knownAt:now};
          break;
        }
      }
      if(hasCurrent)next.lastSuccessAt=Math.max(next.lastSuccessAt??0,currentReceiptAt);
      next.lastAttemptIssue=hasCurrent?null:'no-current-measurements';
      next.lastArchiveCapacityState=archiveCapacity;
      next.lastArchiveMemoryPressure=null;
      next.missingFields=missingCloseFields(next,day);
      const complete=next.missingFields.length===0;
      next.phase=complete?'ready':'partial';
      const nextMisses=complete&&hasCurrent?0:Math.min(5,misses+1);
      next.consecutiveMisses=nextMisses;
      const covered=next.coverage?.some(r=>r.kind==='market-distribution'&&r.day===day);
      const published=next.thsBrief?.day===day&&next.closeWatch?.day===day&&next.closeWatch.items.every(r=>r.reasonRaw);
      next.nextRetryAt=now+(hasCurrent&&complete&&covered&&published?4*3600000:retryDelayMs(nextMisses));
      if(file&&!replicaAtStart)atomicWrite(file,JSON.stringify({format:1,state:next}));
      state=next;misses=nextMisses;
      // An empty retry cannot erase the last archived, dated input for this consumer.
      if(cachedDay!==day||rows.length){cachedDay=day;cachedRows=rows;}
      warmDetails();
      if(rows.length||result.coverage?.length||watch||brief?.day===day)onCollected(day);
      return cachedRows;
    }catch(error){
      if(!stillCurrent())return discard();
      misses=Math.min(5,misses+1);
      state={...state,phase:'partial',consecutiveMisses:misses,lastAttemptIssue:failedStage||collectionIssue(error),
        lastArchiveIssue:failedStage==='archive-failed'?(archiveIssue||archiveWorkerIssue(error)):null,
        lastArchiveCapacityState:failedStage==='archive-failed'&&archiveIssue==='MARKET_ARCHIVE_CAPACITY'?archiveCapacity:null,
        lastArchiveMemoryPressure:failedStage==='archive-failed'&&(archiveIssue||archiveWorkerIssue(error))==='MARKET_ARCHIVE_MEMORY_PRESSURE'?archiveMemoryPressure||safeMemoryPressure(error.archiveMemoryPressure):null,
        nextRetryAt:clock()+retryDelayMs(misses)};
      if(state.lastArchiveIssue)console.warn('[market-recovery] archive '+state.lastArchiveIssue);
      if(file&&!replicaAtStart){
        try{atomicWrite(file,JSON.stringify({format:1,state}));}
        catch{state.lastAttemptIssue='projection-failed';state.lastArchiveIssue=null;state.lastArchiveCapacityState=null;state.lastArchiveMemoryPressure=null;}
      }
      return cachedDay===day?cachedRows:[];
    }
  }
  function tick(){
    const day=getDay();
    if(isReplica()&&clock()-lastDiskRead>=60000){lastDiskRead=clock();loadPublic();}
    if(isReplica()&&!replicaPublicReads||!dayOk(day))return Promise.resolve([]);
    if(busy)return busy;
    warmDetails();
    if(state.referenceDay===day&&clock()<state.nextRetryAt)return Promise.resolve(cachedDay===day?cachedRows:[]);
    if(state.referenceDay!==day)misses=0;
    busy=run(day).finally(()=>{busy=null;});
    return busy;
  }
  return {display,tick,emotionForDay,rows:day=>day===cachedDay?cachedRows:[]};
}
module.exports={createMarketRecovery,mergePublicRows,fields,wall};
