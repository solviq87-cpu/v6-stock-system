'use strict';
// Bounded projection of existing public observations. This is neither a second
// feed nor a strategy/permission authority. All delivery still uses P03.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {privateRoot}=require('./research-workspace-store');
const {withAccountLock}=require('./account-process-lock');
const {writePrivateSettings}=require('../server/settings-paths');
const {readBoundedJsonEvidence}=require('./bounded-evidence-json');
const {quoteUseEligibility,quoteObservationView}=require('./quote-observation-view');
const {aShareCalendarDate}=require('./a-share-calendar');
const MAX_ITEMS=1200,MAX_BYTES=8*1024*1024;
const FAMILIES=Object.freeze({intraday:'盘中新发现',latent:'潜伏启动',auction:'竞价强势',relay:'连板接力',leader:'潜在龙头',repair:'弱转强与反包',trend:'趋势突破',funds:'资金异动',sector:'板块轮动',event:'事件驱动',resonance:'多策略共振'});
const defaults=()=>({popup:true,sound:false,desktop:false,minimumPriority:3,families:Object.keys(FAMILIES),focus:[]});
const initial=()=>({schemaVersion:1,revision:0,items:[],receipt:null,actors:{}});
const text=(x,n=500)=>typeof x==='string'?x.slice(0,n):'';
const freeze=x=>{if(x&&typeof x==='object'&&!Object.isFrozen(x)){for(const v of Object.values(x))freeze(v);Object.freeze(x);}return x;};
const safeQuote=q=>Object.freeze(Object.fromEntries(['code','name','price','pct','quoteAt','receivedAt','quoteSource','quoteMode','mode','canNotify','canTrade','tradable','suspended'].filter(k=>q[k]!==undefined&&(q[k]===null||typeof q[k]==='number'&&Number.isFinite(q[k])||typeof q[k]==='boolean'||typeof q[k]==='string'&&q[k].length<=240)).map(k=>[k,q[k]])));
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const day=t=>aShareCalendarDate(t);
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const validCode=x=>typeof x==='string'&&/^\d{6}$/.test(x);
const key=(d,c)=>d+':'+c;
function signalFamily(type){return /竞价/.test(type)?'auction':/连板|一进二|二进三|反包/.test(type)?'relay':/龙头/.test(type)?'leader':/资金|大单|流入/.test(type)?'funds':/回踩|修复|弱转强/.test(type)?'repair':/趋势|突破/.test(type)?'trend':/板块|轮动/.test(type)?'sector':/公告|事件|业绩/.test(type)?'event':/潜伏|连阳|涨停前/.test(type)?'latent':'intraday';}
function bindOriginalResearchQuotes(results,inputs){
 const source=new Map(),duplicate=new Set();for(const row of inputs||[]){if(source.has(row?.code))duplicate.add(row.code);source.set(row?.code,row);}
 return (results||[]).map(result=>{const raw=source.get(result?.code);if(!raw||duplicate.has(result.code)||raw.code!==result.code||!finite(result.price)||result.price!==raw.price)return result;
  const provenance={};for(const k of ['quoteAt','receivedAt','quoteSource','quoteMode','mode','priceBasis','pct','sector','source','quoteProvider','tradeDate','sourceConflict','quoteSourceConflict','conflict','evidenceStatus','quoteStatus','simulated','readOnlyBackup','imported','fixture','mock','synthetic','tradable','suspended'])if(Object.hasOwn(raw,k))provenance[k]=raw[k];
  return {...result,...provenance,canTrade:false,canNotify:false};});
}
function createOpportunityRadar({file,clock=Date.now,quoteFor=()=>null,session=()=>({trading:false}),publish=()=>{},deliveryFor=()=>null,archive=()=>null}={}){
 if(typeof file!=='string'||!path.isAbsolute(file))throw Error('机会档案需要私有绝对路径');
 const root=path.dirname(file);privateRoot(root);let cache=null,identity=null;const observedQuotes=new Map();
 const stat=()=>{try{const s=fs.lstatSync(file,{bigint:true});return [s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs].join(':');}catch(e){if(e.code==='ENOENT')return null;throw e;}};
 function load(){
  const id=stat();if(cache&&id===identity)return cache;
  if(id===null){if(cache?.revision>0)throw Error('机会档案缺失，禁止用空结果覆盖');cache=freeze(initial());identity=null;return cache;}
  const r=readBoundedJsonEvidence(file,{maxBytes:MAX_BYTES,rejectPublic:true});
  if((r.stat.mode&0o077n)!==0n||r.stat.nlink!==1n)throw Error('机会档案权限异常');
  const {integrity,...d}=r.data;if(integrity!==hash(d))throw Error('机会档案完整性校验失败');
  if(cache&&d.revision<cache.revision)throw Error('机会档案修订回退');
  if(d.schemaVersion!==1||!Number.isSafeInteger(d.revision)||d.revision<0||!Array.isArray(d.items)||d.items.length>MAX_ITEMS||!d.actors||typeof d.actors!=='object'||Array.isArray(d.actors)||
   d.items.some(x=>!validCode(x.code)||x.id!==key(x.day,x.code)||!Number.isSafeInteger(x.version)||!Number.isSafeInteger(x.discoveredAt)||!Number.isSafeInteger(x.updatedAt)||!Array.isArray(x.matches)||!Array.isArray(x.history))||new Set(d.items.map(x=>x.id)).size!==d.items.length||Object.keys(d.actors).some(x=>!['edit','view'].includes(x)))throw Error('机会档案结构异常');
  cache=freeze(d);identity=id;return cache;
 }
 function change(run){
  privateRoot(root,true);
  return withAccountLock(file,()=>{const d=structuredClone(load()),result=run(d);if(!result.changed)return result;
   d.revision++;if(d.items.length>MAX_ITEMS)d.items=d.items.sort((a,b)=>b.updatedAt-a.updatedAt).slice(0,MAX_ITEMS);
   const ids=new Set(d.items.map(x=>x.id));for(const a of Object.values(d.actors)){a.read=Object.fromEntries(Object.entries(a.read||{}).filter(([k])=>ids.has(k)));}
   const raw=JSON.stringify({...d,integrity:hash(d)});if(Buffer.byteLength(raw)>MAX_BYTES)throw Error('机会档案容量上限');
   writePrivateSettings(file,raw);cache=freeze(d);identity=stat();try{publish({revision:d.revision});}catch{/* A committed result is not rolled back by a transport failure. */}return result;
  });
 }
 const stats={quoteBatches:0,evaluated:0,reused:0,transitions:0};
 const seen=new Map(),validated=new Map();
 function transition(d,item,matches,q,now,reason,referencesOnly=false){
  const combined=[...matches,...(item?.references||[])],priorProof=item&&validated.get(q.code);
  const retainLiveProof=referencesOnly&&priorProof?.shape===item?.shape;
  const shape=hash(combined.map(x=>[x.id,x.family,x.label,x.kind==='native-observation'?x.conditionShape:x.reason,x.risk,x.importance,x.invalidWhen]));
  const status=matches.length?'observing':combined.length?'awaiting-revalidation':'invalidated';
  if(!referencesOnly&&item&&item.lastEvidenceAt>q.quoteAt)return false;
  if(!referencesOnly)validated.set(q.code,{shape,quoteAt:q.quoteAt,price:q.price,pct:q.pct,quoteSource:q.quoteSource});
  else if(retainLiveProof)validated.set(q.code,{...priorProof,shape}); // Reference metadata cannot renew the original evaluated quote time.
  if(item&&item.shape===shape&&item.status===status)return false;
  if(!item){item={id:key(day(now),q.code),day:day(now),code:q.code,name:text(q.name,80)||q.code,sector:text(q.sector,80)||null,discoveryKind:'live-observation',discoveredAt:now,discoveryQuote:{price:q.price,pct:finite(q.pct)?q.pct:null,quoteAt:q.quoteAt,receivedAt:q.receivedAt,quoteSource:q.quoteSource},version:0,history:[]};d.items.push(item);}
  if(!referencesOnly&&matches.length&&!item.firstLiveAt){item.firstLiveAt=now;item.firstLiveQuote={price:q.price,pct:finite(q.pct)?q.pct:null,quoteAt:q.quoteAt,receivedAt:q.receivedAt,quoteSource:q.quoteSource};}
  item.version++;item.updatedAt=now;item.shape=shape;item.status=status;item.matches=combined;item.lastEvidenceAt=Math.max(item.lastEvidenceAt||0,q.quoteAt);item.reason=reason||null;
  item.priority=combined.some(x=>x.importance===2)?2:3; // No count/score creates level one, probability or trade authority.
  let evidence=null;try{evidence=archive({code:item.code,name:item.name,matches:referencesOnly?(item.references||[]):combined,status:referencesOnly?'research-reference':status,now,quote:q});}catch{/* Missing archival proof remains explicit; no notification permission is granted. */}
  const archiveProof={signalId:/^[a-f0-9]{64}$/.test(evidence?.signalId||'')?evidence.signalId:null,status:evidence?.evidenceArchiveStatus==='archived'?'archived':'unavailable',quality:evidence?.evidenceStatus||'unknown'};
  if(referencesOnly){item.referenceEvidence=archiveProof;if(!item.evidence)item.evidence=archiveProof;}else item.evidence=archiveProof;
  item.history.push({at:now,version:item.version,status:referencesOnly?'research-reference':status,evidence:archiveProof,quoteAt:q.quoteAt,price:q.price,families:[...new Set(combined.map(x=>x.family))],reason:reason||null});if(item.history.length>24)item.history.shift();
  stats.transitions++;return true;
 }
 function observe({quotes=[],evaluate,scope='public-quote-batch',now=clock()}={}){
  if(!Array.isArray(quotes)||quotes.length>10000||typeof evaluate!=='function')throw Error('机会观测输入无效');
  if(!Number.isSafeInteger(now)||now<=0)throw Error('机会观测时钟无效');
  if(load().receipt?.checkedAt>now)throw Error('机会时钟回退，保留原档案');
  const s=session(now);if(s.trading!==true)return {changed:false,reason:'not-continuous-session'};
  stats.quoteBatches++;const duplicates=new Set(),codes=new Set();for(const q of quotes){if(codes.has(q?.code))duplicates.add(q.code);codes.add(q?.code);}
  const planned=[];let qualified=0;const prior=new Map(load().items.map(x=>[x.id,x]));
  for(const q of quotes){
   if(!validCode(q?.code))continue;
   if(duplicates.has(q.code)){seen.delete(q.code);observedQuotes.delete(q.code);const old=prior.get(key(day(now),q.code));if(old&&old.status!=='invalidated')planned.push({q:{...q,quoteAt:Math.max(old.lastEvidenceAt,q.quoteAt||0)},matches:[],reason:'duplicate-security-identity'});continue;}
   const use=quoteUseEligibility(q,now),good=use.canNotify===true;
   const old=prior.get(key(day(now),q.code));
   const latest=Math.max(old?.lastEvidenceAt||0,observedQuotes.get(q.code)?.quoteAt||0,quoteFor(q.code)?.quoteAt||0);
   if(Number.isSafeInteger(q.quoteAt)&&q.quoteAt<latest)continue;
   if(good){qualified++;const prev=observedQuotes.get(q.code);if(!prev||prev.quoteAt<=q.quoteAt)observedQuotes.set(q.code,safeQuote(q));}else observedQuotes.delete(q.code);
   if(!good){seen.delete(q.code);if(old&&old.status!=='invalidated')planned.push({q,matches:[],reason:use.missingReason||'quote-or-security-unavailable'});continue;}
   const fingerprint=hash([evaluate.contextFor?.(q)||evaluate.contextVersion||null,q.code,q.name,q.sector,q.quoteAt,q.quoteSource,q.quoteMode,q.priceBasis,q.price,q.pct,q.speed,q.amount,q.turnover,q.volume,q.floatCap,q.mainInflow,q.mainPct,q.sourceConflict,q.suspended]);
   if(seen.get(q.code)===fingerprint){stats.reused++;continue;}
   const matches=evaluate(q,now);stats.evaluated++;
   if(!Array.isArray(matches)||matches.length>24||matches.some(x=>!Object.hasOwn(FAMILIES,x.family)||typeof x.id!=='string'||typeof x.reason!=='string'))throw Error('机会策略回执无效');
   planned.push({q,matches,reason:matches.length?null:'original-conditions-no-longer-match',fingerprint});
  }
  const receipt={day:day(now),checkedAt:now,scope,received:quotes.length,qualified,duplicateCodes:duplicates.size,status:qualified?'observed':'data-unavailable',fullMarketCertified:false};
  const needsReceipt=scope==='all-market-publication'||!load().receipt||load().receipt.day!==receipt.day||load().receipt.status!==receipt.status;
  if(!planned.length&&!needsReceipt)return {changed:false};
  const result=change(d=>{let changed=false;for(const p of planned){let item=d.items.find(x=>x.id===key(day(now),p.q.code));if(item||p.matches.length)changed=transition(d,item,p.matches,p.q,now,p.reason)||changed;}
   // Persist coverage on new source batches, not each UI read or every quote tick.
   if(scope==='all-market-publication'||!d.receipt||d.receipt.day!==receipt.day||d.receipt.status!==receipt.status){d.receipt=receipt;changed=true;}
   return {changed};});
  for(const p of planned)if(p.fingerprint)seen.set(p.q.code,p.fingerprint);if(seen.size>6500){seen.clear();}if(observedQuotes.size>6500)observedQuotes.clear();
  return result;
 }
 // Completed original producers may publish dated research references without
 // receiving real-time eligibility from a later unrelated price cache.
 function recordResearch({producer,label,family,rows,now=clock()}={}){
  if(typeof producer!=='string'||!/^[-a-z0-9]{1,64}$/.test(producer)||typeof label!=='string'||label.length>100||!Object.hasOwn(FAMILIES,family)||!Array.isArray(rows)||rows.length>1000||!Number.isSafeInteger(now)||now<=0)throw Error('原研究发布回执无效');
  const unique=new Map(),duplicates=new Set();for(const row of rows){if(!validCode(row?.code))continue;if(unique.has(row.code))duplicates.add(row.code);unique.set(row.code,row);}
  for(const [code,row]of unique){const view=quoteObservationView(row,now);if(duplicates.has(code)||!['stale','recent-unverified'].includes(view.quoteStatus)||view.receivedAt===null||['simulated','readOnlyBackup','imported','fixture','mock','synthetic'].some(k=>row[k]===true)||/simulat|mock|fixture|synthetic|(?:^|[-_:])test(?:$|[-_:])/i.test((row.quoteSource||'')+' '+(row.quoteMode||'')+' '+(row.mode||'')))unique.delete(code);}
  if(!unique.size)return {changed:false};
  if(load().receipt?.checkedAt>now||load().items.some(x=>x.discoveredAt>now))throw Error('机会时钟回退，保留原研究记录');
  return change(d=>{let changed=false;for(const [code,row]of unique){
   if(duplicates.has(code)||!finite(row.price)||row.price<=0||!Number.isSafeInteger(row.quoteAt)||row.quoteAt<=0||row.quoteAt>now||typeof row.quoteSource!=='string'||!row.quoteSource||row.quoteSource.length>100)continue;
   const id=key(day(now),code),old=d.items.find(x=>x.id===id),reason=text(row.radarReason||row.logic||row.reason||row.selectionWhy||[...(Array.isArray(row.pathWhy)?row.pathWhy:Object.values(row.pathWhy||{})),...(Array.isArray(row.reasons)?row.reasons:[]),...(Array.isArray(row.items)?row.items.filter(x=>x?.ok===true).map(x=>'条件'+x.i+'：'+(x.note||x.label||'原条件命中')):[])].filter(x=>typeof x==='string').join('；'))||'原模块返回的研究记录；完整条件与反面证据须打开原研究核验。';
   const reference={id:'reference/'+producer,family,label,kind:'dated-reference',reason,risk:text(row.risk)||'原研究记录不代表当前参与资格；数据、独立风险和可成交性待核验',invalidWhen:'原模块撤回、数据修订或证据失效；日期与原始报价不能由新价格续期',importance:3,source:row.quoteSource,originalAt:row.quoteAt,originalPrice:row.price,originalReceivedAt:row.receivedAt,knownAt:now,producer};
   const previous=old?.references?.find(x=>x.id===reference.id);if(previous&&['family','label','reason','risk'].every(k=>previous[k]===reference[k]))continue;
   let item=old;if(!item){item={id,day:day(now),code,name:text(row.name,80)||code,sector:text(row.sector,80)||null,discoveryKind:'dated-reference',firstLiveAt:null,discoveredAt:now,discoveryQuote:{price:row.price,pct:finite(row.pct)?row.pct:null,quoteAt:row.quoteAt,receivedAt:Number.isSafeInteger(row.receivedAt)?row.receivedAt:null,quoteSource:row.quoteSource},version:0,history:[]};d.items.push(item);}
   item.references=[...(item.references||[]).filter(x=>x.id!==reference.id),reference].slice(-12);
   const current=(item.matches||[]).filter(x=>x.kind!=='dated-reference');changed=transition(d,item,current,row,now,'original-research-reference-published',true)||changed;
  }return {changed};});
 }
 function recordQueue(signal,now=clock()){
  if(signal?.publicMarketDiscovery!==true||signal.evidenceArchiveStatus!=='archived'||!/^[a-f0-9]{64}$/.test(signal.signalId||'')||!validCode(signal.code)||!Number.isSafeInteger(signal.ts)||signal.ts>now||day(signal.ts)!==day(now))return {changed:false};
  return change(d=>{const item=d.items.find(x=>x.id===key(day(now),signal.code));if(!item||item.status==='invalidated'||item.delivery?.signalId===signal.signalId)return {changed:false};
   item.delivery={stage:'original-queue',signalId:signal.signalId,queuedAt:now,originalTriggerAt:signal.ts,deviceDelivery:'unknown'};return {changed:true};});
 }
 function actor(d,name){return d.actors[name]||(d.actors[name]={preferences:defaults(),read:{}});}
 function view({actor:name,day:requestedDay,limit=100,query='',family='',state='',sort='important',offset=0,now=clock()}={}){
  const d=load(),today=day(now),selectedDay=requestedDay||today;
  if(d.receipt?.checkedAt>now||d.items.some(x=>x.discoveredAt>now))throw Error('机会时钟回退，不能展示未来记录');
  if((family&&!Object.hasOwn(FAMILIES,family))||!['','observing','invalidated','expired','historical','awaiting-revalidation','unread','focus'].includes(state)||!['important','latest'].includes(sort))throw Error('机会筛选无效');
  if(typeof query!=='string'||query.length>100||!Number.isSafeInteger(offset)||offset<0||offset>MAX_ITEMS)throw Error('机会搜索范围无效');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(selectedDay)||selectedDay>today||new Date(selectedDay+'T00:00:00Z').toISOString().slice(0,10)!==selectedDay||!Number.isSafeInteger(limit)||limit<1||limit>300)throw Error('机会查询范围无效');
  const personal=['edit','view'].includes(name)?(d.actors[name]||{preferences:defaults(),read:{}}):{preferences:defaults(),read:{}};
  const rows=d.items.filter(x=>x.day===selectedDay).map(item=>{
   const external=quoteFor(item.code),observed=observedQuotes.get(item.code),q=observed&&(!external||observed.quoteAt>external.quoteAt)?observed:external,use=quoteUseEligibility(q,now),live=q?.code===item.code&&item.updatedAt<=now&&item.day===today&&session(now).trading===true&&use.canNotify===true&&q.quoteAt>=item.lastEvidenceAt;
   const proof=validated.get(item.code),conditionsCurrent=proof&&proof.shape===item.shape&&proof.quoteAt===q?.quoteAt&&proof.price===q?.price&&proof.pct===q?.pct&&proof.quoteSource===q?.quoteSource&&now-proof.quoteAt<=15000;
   const status=item.status==='invalidated'?'invalidated':item.day!==today?'historical':item.status==='awaiting-revalidation'?'awaiting-revalidation':!live?(Number.isSafeInteger(q?.quoteAt)&&q.quoteAt<=now&&now-q.quoteAt>15000?'expired':'awaiting-revalidation'):!conditionsCurrent?'awaiting-revalidation':'observing';
   const firstLiveAt=item.firstLiveAt||(item.discoveryKind!=='dated-reference'?item.discoveredAt:null);
   return {...item,firstLiveAt,status,currentQuote:live?{price:q.price,pct:finite(q.pct)?q.pct:null,quoteAt:use.quoteAt,receivedAt:use.receivedAt,quoteSource:use.quoteSource}:null,
    delivery:item.delivery?{...item.delivery,receipt:deliveryFor(item.delivery)||null}:null,
    unread:['edit','view'].includes(name)&&(personal.read[item.id]||0)<item.version,focused:personal.preferences.focus.includes(item.code),
    probability:null,executionStatus:'unknown',canTrade:false,canNotify:false,independence:'同一上游/相关技术条件不计独立事实',timing:{originalQuoteAt:item.discoveryQuote.quoteAt,receivedAt:item.discoveryQuote.receivedAt,identifiedAt:firstLiveAt,alertGeneratedAt:item.updatedAt,renderedAt:null},
    missing:[...(!live?[q?.code!==item.code?'当前报价证券标识不匹配':use.missingReason||'当前报价或交易时段不允许实时使用']:[]),'可成交性、独立风险/反面证据和正式决策资格须按原流程核验'],scope:'research-observation-not-trade-instruction'};
  }).sort((a,b)=>a.priority-b.priority||b.updatedAt-a.updatedAt);
  const receipt=d.receipt?.day===selectedDay?d.receipt:null;
  const needle=query.trim().toLowerCase(),filtered=rows.filter(x=>(!needle||[x.code,x.name,x.sector,...x.matches.map(m=>m.label)].join(' ').toLowerCase().includes(needle))&&(!family||x.matches.some(m=>m.family===family))&&(!state||(state==='unread'?x.unread:state==='focus'?x.focused:x.status===state)));
  if(sort==='latest')filtered.sort((a,b)=>(b.firstLiveAt||b.discoveredAt)-(a.firstLiveAt||a.discoveredAt));
  return {schemaVersion:1,revision:d.revision,day:selectedDay,asOf:now,status:rows.length?'observed':!receipt?(selectedDay===today?'not-scanned':'history-unavailable'):receipt.status==='data-unavailable'?'data-unavailable':'valid-empty',receipt,
   items:filtered.slice(offset,offset+limit),liveDiscovered:rows.filter(x=>x.firstLiveAt!==null).length,referenceOnly:rows.filter(x=>x.firstLiveAt===null).length,offset,limit,totalMatches:filtered.length,total:rows.length,unread:rows.filter(x=>x.unread).length,active:rows.filter(x=>x.status==='observing').length,invalidated:rows.filter(x=>x.status==='invalidated').length,expired:rows.filter(x=>x.status==='expired').length,
   preferences:['edit','view'].includes(name)?structuredClone(personal.preferences):null,historyDays:[...new Set(d.items.map(x=>x.day))].sort().reverse(),retention:{maxItems:MAX_ITEMS,historyTransitionsPerStock:24,completeLifetimeHistory:false},stats:{...stats},families:FAMILIES};
 }
 function update(name,payload){
  if(!['edit','view'].includes(name)||!payload||typeof payload!=='object'||Array.isArray(payload))throw Error('机会偏好权限或格式无效');
  if(Object.keys(payload).some(k=>!['action','revision','items','preferences'].includes(k)))throw Error('机会操作包含未知字段');
  return change(d=>{
   if(!Number.isSafeInteger(payload.revision)||payload.revision!==d.revision)throw Object.assign(Error('机会状态已更新，请重新读取再操作'),{statusCode:409});
   const a=actor(d,name);
   if(payload.action==='read'){
    if(!Array.isArray(payload.items)||payload.items.length>100)throw Error('已读范围无效');
    for(const mark of payload.items){const item=d.items.find(x=>x.id===mark?.id);if(!item||mark.version!==item.version)throw Object.assign(Error('提醒版本已变化'),{statusCode:409});a.read[item.id]=item.version;}
   }else if(payload.action==='preferences'){
    const p=payload.preferences;if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).some(k=>!Object.keys(defaults()).includes(k)))throw Error('提醒偏好字段无效');
    for(const [k,v]of Object.entries(p)){
     if(['popup','sound','desktop'].includes(k)){if(typeof v!=='boolean')throw Error('提醒方式无效');}
     else if(k==='minimumPriority'){if(![1,2,3].includes(v))throw Error('提醒级别无效');}
     else if(k==='families'){if(!Array.isArray(v)||v.length>12||v.some(x=>!Object.hasOwn(FAMILIES,x))||new Set(v).size!==v.length)throw Error('提醒类别无效');}
     else if(k==='focus'){if(!Array.isArray(v)||v.length>100||v.some(x=>!validCode(x))||new Set(v).size!==v.length)throw Error('重点关注范围无效');}
     a.preferences[k]=structuredClone(v);
    }
   }else throw Error('机会操作无效');
   return {changed:true};
  });
 }
 return {observe,recordResearch,recordQueue,view,update,FAMILIES,stats};
}
module.exports={createOpportunityRadar,FAMILIES,signalFamily,bindOriginalResearchQuotes};
