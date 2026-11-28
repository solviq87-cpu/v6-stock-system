'use strict';
const fs=require('node:fs');
const {atomicWrite}=require('../core/market-data-center');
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
// Every retained display value carries its own session and receipt clock.
function mergePublicRows(state,rows,day,now){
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
      metrics[key]={value:r[key],source,date:r.date,knownAt:at,...(typeof origin?.scope==='string'?{scope:origin.scope.slice(0,120)}:{})};
    }
    if(Object.keys(metrics).length)merged.set(r.date,{date:r.date,previousDay:r.previousDay||previous.previousDay,metrics});
  }
  state.history=[...merged.values()].sort((a,b)=>a.date.localeCompare(b.date)).slice(-20);
}
function marketValues(history){
  return history.map(r=>({...Object.fromEntries(Object.entries(r.metrics).map(([k,v])=>[k,v.value])),date:r.date,previousDay:r.previousDay,
    knownAt:Math.max(...Object.values(r.metrics).map(v=>v.knownAt))}));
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
        Object.assign(state,saved.state);
        readMtime=stat.mtimeMs;
      }
    }catch{ /* A fresh host can obtain public market measurements directly. */ }
  }
  loadPublic();
  if(!isReplica())state.nextRetryAt=0;
  let cachedRows=[],cachedDay=null;
  function display(){
    const day=getDay()||state.referenceDay,metrics={};
    for(const r of state.history)if(r.date<=day)Object.assign(metrics,r.metrics);
    const {history,...status}=state;
    const referenceDay=day||status.referenceDay;
    return {...status,referenceDay,phase:referenceDay!==status.referenceDay?'scheduled':status.phase,metrics,
      closeWatch:state.closeWatch?.day===referenceDay?state.closeWatch:null,
      thsBrief:state.thsBrief?.day===referenceDay?state.thsBrief:null,
      ...(state.emotion?.date>referenceDay?{emotion:null}:{})};
  }
  async function emotionForDay(day){
    const asOf=clock();
    const rows=marketValues(state.history.filter(r=>r.date<=day)).filter(r=>r.knownAt<=asOf);
    if(!rows.length||rows.at(-1).date!==day)return null;
    const {emotion}=await import('../../public/nova/shortline/market.mjs');
    const proof=emotion(rows,day,asOf);
    return {...proof,value:proof.stage,source:'V6 多日收盘证据',date:day,knownAt:Math.max(...rows.map(r=>r.knownAt))};
  }
  let detailJob=null,detailRetryAfter=0,retryDay='',retryDelay=30000;
  function needsFlags(r){return typeof r.aboveMa5!=='boolean'||typeof r.breakHigh!=='boolean';}
  function warmDetails(){
    const watch=state.closeWatch,day=getDay(),replicaAtStart=Boolean(isReplica()),authority=getAuthorityVersion();
    const currentRole=()=>getDay()===day&&Boolean(isReplica())===replicaAtStart&&getAuthorityVersion()===authority;
    if(replicaAtStart&&!replicaPublicReads)return;
    if(retryDay!==day){retryDay=day;detailRetryAfter=0;retryDelay=30000;}
    if(detailJob||!watch||watch.day!==day||clock()<detailRetryAfter)return;
    const todo=watch.items.filter(r=>readFlow&&!Number.isFinite(r.mainInflow)||readFlags&&needsFlags(r));
    if(!todo.length)return;
    detailJob=(async()=>{
      for(let i=0;i<todo.length&&currentRole();i+=3){
        const writes=new Map();
        await Promise.all(todo.slice(i,i+3).map(async row=>{
          const [flow,flags]=await Promise.allSettled([
            readFlow&&!Number.isFinite(row.mainInflow)?Promise.resolve().then(()=>currentRole()?readFlow(row.code,day):null):null,
            readFlags&&needsFlags(row)?Promise.resolve().then(()=>currentRole()?readFlags(row.code,day):null):null
          ]);
          const same=(x,time)=>x?.day===day&&x.code===row.code&&Number.isSafeInteger(x[time])&&x[time]>=Date.parse(day+'T15:00:00+08:00')&&x[time]<=clock();
          const f=flow.value,b=flags.value,fields={};
          if(same(f,'flowKnownAt')&&Number.isFinite(f.mainInflow)&&f.flowSource)Object.assign(fields,{mainInflow:f.mainInflow,flowSource:f.flowSource,flowKnownAt:f.flowKnownAt});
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
          if(incoming.flowKnownAt&&(!Number.isSafeInteger(row.flowKnownAt)||incoming.flowKnownAt>row.flowKnownAt))
            Object.assign(fields,{mainInflow:incoming.mainInflow,flowSource:incoming.flowSource,flowKnownAt:incoming.flowKnownAt});
          if(incoming.barKnownAt&&(!Number.isSafeInteger(row.barKnownAt)||incoming.barKnownAt>row.barKnownAt))
            Object.assign(fields,{aboveMa5:incoming.aboveMa5,breakHigh:incoming.breakHigh,barSource:incoming.barSource,barKnownAt:incoming.barKnownAt});
          if(!Object.keys(fields).length)return row;
          changed=true;return {...row,...fields};
        });
        if(!changed)continue;
        state.closeWatch={...current,items,knownAt:Math.max(current.knownAt,...items.map(x=>Math.max(x.flowKnownAt||0,x.barKnownAt||0)))};
        if(file&&!replicaAtStart)atomicWrite(file,JSON.stringify({format:1,state}));
        onCollected(day);
      }
    })().catch(()=>{}).finally(()=>{if(currentRole()){detailRetryAfter=clock()+retryDelay;retryDelay=Math.min(300000,retryDelay*2);}detailJob=null;});
  }
  async function run(day){
    const attempt=clock(),replicaAtStart=Boolean(isReplica()),authority=getAuthorityVersion();
    const stillCurrent=()=>getDay()===day&&Boolean(isReplica())===replicaAtStart&&getAuthorityVersion()===authority;
    const discard=()=>{state.phase='scheduled';state.nextRetryAt=0;return [];};
    const checkClock=minimum=>{const at=clock();if(!Number.isSafeInteger(at)||at<minimum)throw Error('invalid collection clock');return at;};
    state={...state,referenceDay:day,phase:'searching',lastAttemptAt:attempt};
    try{
      const result=await collect(day);
      if(!stillCurrent())return discard();
      if(!Number.isSafeInteger(attempt)||attempt<=0)throw Error('invalid collection clock');
      const now=checkClock(attempt);
      const rows=(result.rows||[]).filter(r=>dayOk(r?.date)&&r.date<=day&&Number.isSafeInteger(r.knownAt)&&r.knownAt>0&&r.knownAt<=now);
      const {emotion}=await import('../../public/nova/shortline/market.mjs');
      if(!stillCurrent())return discard();
      const beforeSave=checkClock(now);
      // Archive acknowledgement precedes publication. A rejected or late receipt
      // must not refresh the last-success clock or replace earlier visible data.
      if(rows.length&&!replicaAtStart){
        const durable=await save(rows,day);
        if(!stillCurrent())return discard();
        if(!durable)throw Error('等待研究归档');
      }
      checkClock(beforeSave);
      // All remaining projection work is synchronous; publish only after the
      // original archive and optional local projection have both succeeded.
      const next={...state};
      mergePublicRows(next,rows,day,now);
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
          return out;
        })};
      }
      const brief=result.thsBrief;
      if(brief?.day===day&&brief.source==='同花顺每日复盘'&&brief.knownAt<=now&&brief.knownAt>=Date.parse(day+'T15:00:00+08:00'))next.thsBrief=brief;
      if(result.indexSeries?.length){
        const series=new Map((next.indexSeries||[]).filter(r=>r.day===day).map(r=>[r.code,r]));
        for(const r of result.indexSeries)if(r.day===day&&r.knownAt<=now)series.set(r.code,r);
        next.indexSeries=[...series.values()];
      }
      next.sources=(result.sources||[]).slice(0,36).map(s=>({name:sourceName(s,'V6 原始数据'),status:s.status==='available'?'available':'retrying'}));
      if(Array.isArray(result.coverage)){
        const retained=new Map();
        const rows=[...(next.coverage||[]),...result.coverage].filter(x=>x&&dayOk(x.day)&&x.day<=day&&Number.isSafeInteger(x.knownAt)&&x.knownAt<=now)
          .sort((a,b)=>a.day.localeCompare(b.day)||a.knownAt-b.knownAt);
        for(const x of rows)retained.set(x.kind+'/'+x.scope,Object.fromEntries(['kind','scope','source','day','observed','total','adv','dec','flat','upLimit','downLimit','buckets','quoteAt','amountCny','change','meanChange','knownAt','complete']
          .filter(k=>x[k]!=null).map(k=>[k,x[k]])));
        next.coverage=[...retained.values()].sort((a,b)=>b.day.localeCompare(a.day)||b.knownAt-a.knownAt).slice(0,12);
      }
      next.emotion=null;
      const available=marketValues(next.history),last=next.history.find(r=>r.date===day);
      for(const row of available.slice().reverse()){
        const mood=emotion(available,row.date,now);
        if(mood.stage!=='未判定'){
          next.emotion={value:mood.stage,confidence:mood.confidence,date:row.date,source:'V6 多日收盘证据',knownAt:now};
          break;
        }
      }
      if(rows.some(r=>r.date===day&&fields.some(k=>valueOk(k,r[k]))))next.lastSuccessAt=now;
      const currentCoverage=(next.coverage||[]).filter(x=>x.day===day&&x.complete&&x.observed===x.total);
      const hasBreadth=last?.metrics.adv&&last.metrics.dec||currentCoverage.some(x=>x.kind==='breadth'&&x.scope.startsWith('沪深两市交易股票')&&numeric(x.adv)&&numeric(x.dec));
      const hasAmount=last?.metrics.amount||currentCoverage.some(x=>x.kind==='amount'&&x.scope==='沪深两市成交额'&&numeric(x.amountCny));
      const sessions=available.slice(-3);
      const continuous=sessions.length===3&&sessions.at(-1).date===day&&sessions.every((r,i)=>
        (!i||!r.previousDay||r.previousDay===sessions[i-1].date)&&['upLimit','downLimit','breakRate','height','leader','diffusion'].every(k=>numeric(r[k])));
      const complete=hasBreadth&&hasAmount&&last&&continuous&&essential.filter(k=>!['adv','dec','amount'].includes(k)).every(k=>last.metrics[k]);
      next.phase=complete?'ready':'partial';
      const nextMisses=complete?0:misses+1;
      const covered=next.coverage?.some(r=>r.kind==='market-distribution'&&r.day===day);
      const published=next.thsBrief?.day===day&&next.closeWatch?.day===day&&next.closeWatch.items.every(r=>r.reasonRaw);
      next.nextRetryAt=now+(complete&&covered&&published?4*3600000:Math.min(30,2**Math.min(nextMisses||1,5))*60000);
      if(file&&!replicaAtStart)atomicWrite(file,JSON.stringify({format:1,state:next}));
      state=next;misses=nextMisses;cachedDay=day;cachedRows=rows;
      warmDetails();
      if(rows.length||result.coverage?.length||watch||brief?.day===day)onCollected(day);
      return rows;
    }catch{
      if(!stillCurrent())return discard();
      misses++;state.phase='partial';state.nextRetryAt=clock()+Math.min(30,2**Math.min(misses,5))*60000;
      return cachedDay===day?cachedRows:[];
    }
  }
  function tick(){
    const day=getDay();
    if(isReplica()&&clock()-lastDiskRead>=60000){lastDiskRead=clock();loadPublic();}
    if(isReplica()&&!replicaPublicReads||!dayOk(day))return Promise.resolve([]);
    if(busy)return busy;
    warmDetails();
    if(state.referenceDay===day&&state.phase==='ready'&&state.closeWatch?.day===day&&
       state.closeWatch.items.every(r=>(r.reasonSource==='同花顺涨停聚焦'||r.reasonSource==='同花顺 F10')&&Number.isFinite(r.turnover)&&Number.isFinite(r.sealAmount)&&Number.isFinite(r.floatCap))&&
       state.thsBrief?.day===day&&['1.000001','0.399001','0.399006'].every(code=>state.indexSeries?.some(v=>v.day===day&&v.code===code))&&state.coverage?.some(r=>r.kind==='market-distribution'&&r.day===day))
      return Promise.resolve(cachedDay===day?cachedRows:[]);
    if(state.referenceDay===day&&clock()<state.nextRetryAt)return Promise.resolve(cachedDay===day?cachedRows:[]);
    if(state.referenceDay!==day)misses=0;
    busy=run(day).finally(()=>{busy=null;});
    return busy;
  }
  return {display,tick,emotionForDay,rows:day=>day===cachedDay?cachedRows:[]};
}
module.exports={createMarketRecovery,mergePublicRows,fields,wall};
