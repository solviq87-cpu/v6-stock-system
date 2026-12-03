'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {discoveryRuleFacts}=require('../core/discovery-rule-facts');
const journal = require('../core/production-signal-journal');
const evidence = require('../core/signal-evidence-chain');
const {quoteUseEligibility,fundsObservationView} = require('../core/quote-observation-view');
const {publicSignals} = require('../core/intraday-discoveries');
const dayOf = at => new Date(at + 28800000).toISOString().slice(0, 10);
const finite = Number.isFinite;
const {MAX_MARKET_INSTANT}=require('../core/a-share-calendar');
const validInstant=t=>Number.isSafeInteger(t)&&t>0&&t<=MAX_MARKET_INSTANT;
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const entryKey=row=>(row.publicMarketDiscovery===true?'public:':'private:')+row.code;
const signalFamily=type=>/竞价/.test(type)?'auction':/连板|涨停|反包/.test(type)?'relay':/龙头/.test(type)?'leader':/资金|大单|流入/.test(type)?'funds':/回踩|修复|弱转强/.test(type)?'repair':/趋势|突破/.test(type)?'trend':/板块|轮动/.test(type)?'sector':/公告|事件|业绩/.test(type)?'event':'intraday';
const CATEGORIES = ['刚刚发现','即将触发','提前观察','重点机会','信号增强','盘中突破','连板接力','潜在龙头','趋势牛股','资金异动','基本面改善','原策略观察','板块轮动','弱转强','多策略共振','事件催化','机会减弱','已失效','风险警报'];

// Merge provenance only when both original observations refer to the same
// raw quote. Their count never votes on probability or trading permission.
function mergeSameQuote(left,right,now){
 if(!left||left.quoteAt!==right.quoteAt||left.quoteSource!==right.quoteSource||![left.ts,right.ts].every(t=>Number.isSafeInteger(t)&&t<=now&&now-t<=15000))return right;
 const hits=row=>row.matchedStrategies||[{id:'native/'+row.type,label:row.type||'原候选研究',family:signalFamily(row.type||'')}];
 const matchedStrategies=[...new Map([...hits(left),...hits(right)].map(hit=>[hit.id,hit])).values()].slice(0,24);
 return {...right,matchedStrategies,mergedSignalIds:[...new Set([...(left.mergedSignalIds||[]),left.signalId,...(right.mergedSignalIds||[]),right.signalId].filter(Boolean))],
  logic:[...new Set([left.logic,right.logic].filter(Boolean))].join('；'),risk:[...new Set([left.risk,right.risk].filter(Boolean))].join('；')};
}

function conditionView(condition, now) {
  const {id, label, value, threshold, operator, updatedAt, source} = condition || {};
  const known = finite(value) && finite(threshold) && Number.isSafeInteger(updatedAt) && updatedAt <= now && !!source;
  const operations = {'>':(a,b)=>a>b, '>=':(a,b)=>a>=b, '<':(a,b)=>a<b, '<=':(a,b)=>a<=b, '===':(a,b)=>a===b, '!==':(a,b)=>a!==b};
  return {id, label:label || id, value:known ? value : null, threshold:known ? threshold : null, operator,
    satisfied:known && Object.hasOwn(operations,operator) ? operations[operator](value, threshold) : null,
    gap:known ? Number((value-threshold).toFixed(6)) : null, updatedAt:updatedAt || null, source:source || null};
}

// This is a view of the original signal journal. State changes append observations
// to that same journal and retain the original trigger and signal identity.
function createOpportunityRadar({root, clock=Date.now, canWrite=()=>false}={}) {
  let loadedDay=null, entries=new Map(), latestQuotes=new Map(), error=null,scanReceipt=null;const confirmations=new Map();let publicWork=null;
  const receiverFile=path.join(root,'receiver-preferences.json');let receiverCache=null,receiverIdentity=null;
  const receiverDefault=()=>({revision:0,actors:{}});
  const defaultPreferences=()=>({popup:false,sound:false,desktop:false,minimumPriority:3});
  function receiverRead(){
    require('../core/research-workspace-store').privateRoot(root);let st;try{st=fs.lstatSync(receiverFile,{bigint:true});}catch(e){if(e.code!=='ENOENT'||receiverCache?.revision>0)throw e;return receiverDefault();}
    const identity=[st.ino,st.size,st.mtimeNs,st.ctimeNs].join(':');if(receiverIdentity===identity)return receiverCache;
    const receipt=require('../core/bounded-evidence-json').readBoundedJsonEvidence(receiverFile,{maxBytes:512*1024,rejectPublic:true}),data=receipt.data;
    if((receipt.stat.mode&0o077n)!==0n||receipt.stat.nlink!==1n||data.schemaVersion!==1||!Number.isSafeInteger(data.revision)||data.revision<0||receiverCache&&data.revision<receiverCache.revision||!data.actors||Object.keys(data.actors).some(k=>!['edit','view'].includes(k)))throw Error('接收状态不可用');
    for(const a of Object.values(data.actors)){
      if(!a||!a.read||Array.isArray(a.read)||Object.keys(a.read).length>1200||Object.entries(a.read).some(([k,v])=>!/^[-a-f0-9]{64}$/.test(k)||typeof v!=='string'||v.length>300)||!Array.isArray(a.focus)||a.focus.length>100||a.focus.some(x=>!/^\d{6}$/.test(x))||!a.preferences||Object.keys(a.preferences).length!==4||Object.entries(defaultPreferences()).some(([k])=>k==='minimumPriority'?![1,2,3].includes(a.preferences[k]):typeof a.preferences[k]!=='boolean'))throw Error('接收状态结构无效');
    }
    receiverIdentity=identity;receiverCache=data;return data;
  }
  function receiverProjection(items,actor){
    try{const data=receiverRead(),a=data.actors[actor]||{read:{},focus:[],preferences:defaultPreferences()};
      return {items:items.map(row=>({...row,readVersion:(row.sourceConclusions||[{rootSignalId:row.rootSignalId,revision:row.revision}]).map(v=>v.rootSignalId+':'+v.revision).sort().join('|'),focused:a.focus.includes(row.code)})).map(row=>({...row,unread:a.read[row.rootSignalId]!==row.readVersion})),receiver:{status:'available',revision:data.revision,preferences:{...a.preferences},focus:[...a.focus]}};
    }catch{return {items:items.map(row=>({...row,unread:null,focused:null})),receiver:{status:'unavailable',revision:null,preferences:null,focus:null}};}
  }
  function updateReceiver(actor,payload,visible){
    if(!canWrite()||!['edit','view'].includes(actor)||!payload||Object.keys(payload).some(k=>!['revision','action','items','preferences','focus'].includes(k)))throw Error('接收状态权限或格式无效');
    require('../core/research-workspace-store').privateRoot(root,true);
    return require('../core/account-process-lock').withAccountLock(receiverFile,()=>{const data=structuredClone(receiverRead());
      if(payload.revision!==data.revision)throw Object.assign(Error('接收状态已变化，请重新读取'),{statusCode:409});
      const a=data.actors[actor]||={read:{},focus:[],preferences:defaultPreferences()};
      if(payload.action==='read'){const current=Array.isArray(visible)?visible:view({day:dayOf(clock()),publicOnly:actor!=='edit',actor}).items;
        if(!Array.isArray(payload.items)||payload.items.length>100)throw Error('已读范围无效');
        for(const mark of payload.items){const row=current.find(r=>r.rootSignalId===mark?.id);if(!row||mark.version!==row.readVersion)throw Object.assign(Error('观察状态已变化'),{statusCode:409});a.read[row.rootSignalId]=row.readVersion;}
        a.read=Object.fromEntries(Object.entries(a.read).slice(-1200));
      }else if(payload.action==='preferences'){
        if(payload.focus!==undefined){if(!Array.isArray(payload.focus)||payload.focus.length>100||payload.focus.some(x=>!/^\d{6}$/.test(x))||new Set(payload.focus).size!==payload.focus.length)throw Error('关注范围无效');a.focus=payload.focus;}
        if(payload.preferences!==undefined){const prefs=payload.preferences;if(!prefs||Object.keys(prefs).some(k=>!Object.keys(defaultPreferences()).includes(k)))throw Error('提醒设置无效');for(const[k,v]of Object.entries(prefs)){if(k==='minimumPriority'?![1,2,3].includes(v):typeof v!=='boolean')throw Error('提醒设置无效');a.preferences[k]=v;}}
      }else throw Error('接收状态操作无效');
      data.schemaVersion=1;data.revision++;require('./settings-paths').writePrivateSettings(receiverFile,JSON.stringify(data));receiverIdentity=null;return data.revision;
    });
  }
  function restore(day) {
    if (loadedDay === day) return;
    loadedDay=day; entries=new Map(); latestQuotes=new Map(); confirmations.clear(); error=null;
    const directory=path.join(root,day);
    try {
      if (!fs.existsSync(directory)) return;
      const codes=fs.readdirSync(directory).filter(code=>/^\d{6}$/.test(code));
      if(codes.length>6000)throw Error('journal scope exceeds safe bound');
      for(const code of codes) {
        const records=journal.readEvidence(root,{date:day,code,limit:200}).records.reverse();
        for(const record of records) {
          const saved=record.evidence.inputs?.metrics?.opportunityRadar;
          if(saved?.version===1 && saved.code===code && saved.observedAt<=clock() && saved.rootSignalId){
            const old=entries.get(entryKey(saved));
            if(!old||(saved.revision||0)>(old.revision||0))entries.set(entryKey(saved),{...saved,stateEvidenceId:record.evidence.signalId});
          }
        }
      }
    } catch { error='原信号档案部分不可读，覆盖待核验'; }
  }
  function commit(next, quote) {
    if(!canWrite())return false;
    const row=evidence.createProductionSignalEvidence({code:next.code,type:'机会雷达状态',recordKind:'observation',
      triggerAt:next.observedAt,capturedAt:clock(),strategyVersion:next.strategyVersion||'original-candidate-observation',
      supersedes:next.rootSignalId,quote:quote||{},conditions:[],inputs:{metrics:{opportunityRadar:next}},
      risk:{invalidWhen:next.invalidWhen||'原条件失效、证据撤回或过期时停止确认'},
      supportingReasons:next.support,opposingReasons:next.opposition});
    journal.appendEvidence(root,row,{clock});
    entries.set(entryKey(next),{...next,stateEvidenceId:row.signalId});
    return true;
  }
  function observe({signals=[],candidates=[],observations=[],quotes=[],publicOnly=false,newsReview=()=>({status:'unknown'}),now=clock()}={}) {
    const day=dayOf(now);restore(day);let changed=false;
    const byQuote=new Map(),duplicates=new Set();
    for(const quote of quotes){if(byQuote.has(quote?.code))duplicates.add(quote.code);else byQuote.set(quote?.code,quote);}
    const sources=new Map();
    for(const row of candidates)if(/^\d{6}$/.test(row?.code)&&row.conditionEvidence?.length) sources.set('public:'+row.code,{...row,publicMarketDiscovery:true,waiting:true});
    for(const observation of observations)if(observation.publicMarketDiscovery===true)sources.set('public:'+observation.code,observation);
    for(const signal of [...signals].reverse())if((publicSignals([signal]).length||signal.watchCondition&&signal.evidenceArchiveStatus==='archived')&&validInstant(signal.ts)&&signal.ts<=now&&dayOf(signal.ts)===day) {const prior=sources.get(entryKey(signal));if(!prior||!prior.observationSignature||signal.ts>=prior.ts||signal.retracted===true||signal.status==='withdrawn')sources.set(entryKey(signal),mergeSameQuote(prior,signal,now));}
    const restoring=publicOnly?[...new Set(quotes.map(q=>q.code))].map(code=>['public:'+code,entries.get('public:'+code)]).filter(([,row])=>row):entries;
    for(const [key,old] of restoring)if(!sources.has(key))sources.set(key,{...old,restored:true});
    for(const [key,source] of sources) {
      const code=source.code,old=entries.get(key),quote=byQuote.get(code),rawTime=source.ts||source.quoteAt;
      if(!source.restored&&(!validInstant(rawTime)||rawTime>now))continue;
      if(!old&&(!validInstant(rawTime)||rawTime>now||dayOf(rawTime)!==day||!finite(source.price)||source.price<=0))continue;
      // A delayed batch cannot replace a newer original price or its confirmation.
      const lastAt=Math.max(old?.confirmedQuote?.quoteAt||0,latestQuotes.get(code)?.quoteAt||0);
      if(validInstant(quote?.quoteAt)&&quote.quoteAt<lastAt&&!source.retracted&&source.status!=='withdrawn')continue;
      if(quote&&validInstant(quote.quoteAt)&&quote.quoteAt<=now&&quote.quoteAt>=lastAt)latestQuotes.set(code,quote);
      if(source.observationSignature&&!source.retracted&&(!quote||quote.quoteAt!==source.quoteAt||quote.price!==source.price||quote.quoteSource!==source.quoteSource))continue;
      const rawConditions=source.conditionEvidence||old?.rawConditions||[];
      const use=quoteUseEligibility(quote||{},now),conditions=rawConditions.map(c=>conditionView(c,now));
      const recentTrigger=validInstant(source.ts)&&source.ts<=now&&now-source.ts<=15000;
      if(source.watchCondition&&use.canNotify&&source.watchCondition.expiresAt>now){
        const c=conditions.find(c=>c.id==='user-price');
        if(c)Object.assign(c,{value:quote.price,updatedAt:use.quoteAt,satisfied:source.watchCondition.direction==='above'?quote.price>=source.watchCondition.price:quote.price<=source.watchCondition.price,gap:Number((quote.price-source.watchCondition.price).toFixed(6))});
      }
      const confirmed=conditions.length?conditions.every(c=>c.satisfied===true&&now-c.updatedAt<=15000):recentTrigger;
      const review=newsReview({code,name:source.name},now);
      const invalid=source.retracted===true||source.status==='withdrawn'||review.status==='blocked'||source.watchCondition?.state==='waiting'||
        source.watchCondition?.expiresAt<=now||(old?.kind==='invalid'&&!(use.canNotify&&source.quoteAt>old.invalidAt&&source.ts>old.invalidAt&&
          (source.observationSignature||source.signalId&&!old.signalIds.includes(source.signalId))));
      const first=old?.firstDiscoveredAt||rawTime;
      const kind=invalid?'invalid':duplicates.has(code)?'conflict':!use.canNotify?'unknown':source.waiting||source.watchCondition?.state==='near'||!confirmed?'waiting':'observed';
      const categories=invalid?['已失效','风险警报']:source.watchCondition?.state==='near'?['即将触发']:source.waiting?['提前观察']:['刚刚发现'];
      if(/大单|流入/.test(source.type||''))categories.push('资金异动');
      if(/趋势/.test(source.type||''))categories.push('信号增强');
      const families={intraday:'盘中突破',latent:'提前观察',relay:'连板接力',leader:'潜在龙头',trend:'趋势牛股',funds:'资金异动',sector:'板块轮动',event:'事件催化',resonance:'原策略观察',repair:'弱转强'};for(const hit of source.matchedStrategies||[])if(families[hit.family]&&!categories.includes(families[hit.family]))categories.push(families[hit.family]);
      const support=[...new Set([...(source.restored?old?.support||[]:[]),source.logic,source.msg].filter(Boolean))].slice(0,12);
      const opposition=[source.risk,invalid?'原新闻避险或信号撤回已触发':null,review.status==='unknown'?'当前新闻证据待核验':null].filter(Boolean);
      const rootSignalId=old?.rootSignalId||source.signalId||hash(['original-candidate',code,first,source.strategyVersion,source.conditionEvidence]);
      const previousIds=old?.signalIds||[];
      const signalIds=[...new Set([...previousIds,...(source.mergedSignalIds||[]),source.signalId].filter(Boolean))];
      const signature=hash([kind,source.signalId||old?.signalIds?.at(-1)||null,conditions.map(c=>[c.id,c.satisfied]),review.status,source.observationSignature||null,(source.matchedStrategies||[]).map(x=>x.id)]);
      if(kind==='observed'&&use.canNotify&&!duplicates.has(code))confirmations.set(key,{quoteAt:use.quoteAt,price:quote.price,source:use.quoteSource});else confirmations.delete(key);
      if(old?.signature===signature)continue;
      if(old?.kind==='invalid'&&invalid&&(!source.signalId||old.signalIds.includes(source.signalId)))continue;
      const current=use.canNotify&&!duplicates.has(code)?quote.price:null;
      const next={version:1,revision:(old?.revision||0)+1,code,name:source.name||old?.name||code,rootSignalId,signalIds,signature,publicMarketDiscovery:source.publicMarketDiscovery===true,watchCondition:source.watchCondition||old?.watchCondition||null,
        observationSignature:source.observationSignature||null,confirmedQuote:kind==='observed'?{quoteAt:use.quoteAt,price:quote?.price,source:use.quoteSource}:old?.confirmedQuote||null,
        firstDiscoveredAt:first,firstPrice:old?.firstPrice||source.price,firstQuoteAt:old?.firstQuoteAt||source.quoteAt,
        concepts:old?.concepts||((Array.isArray(quote?.concepts)?quote.concepts:[]).filter(x=>typeof x==='string').slice(0,12)),firstPct:old?old.firstPct??null:use.canNotify&&quote.quoteAt===source.quoteAt&&finite(quote.pct)?quote.pct:null,
        firstSource:old?.firstSource||source.quoteSource,observedAt:now,lastConfirmedAt:kind==='observed'?now:old?.lastConfirmedAt||null,
        invalidAt:invalid?(old?.invalidAt||now):null,kind,categories,stage:invalid?'失效':kind==='waiting'?'蓄势':'确认',
        strategies:source.matchedStrategies?.map(m=>m.label)||source.strategies||[source.type||'原候选研究'],riskLevel:invalid?'原风险触发':'待独立核验',strategyVersion:source.strategyVersion||old?.strategyVersion||null,sector:source.sector||old?.sector||null,
        support,opposition,unknown:['策略收益尚待实证','同上游或相关策略不按命中数量提高事实置信度',...(!use.canNotify?['当前行情不可用于确认']:[]),...(conditions.some(c=>c.satisfied===null)?['部分原条件缺少原值']:[])],
        invalidWhen:source.invalidWhen||old?.invalidWhen||null,rawConditions:source.conditionEvidence||old?.rawConditions||[],conditions,
        history:[...(old?.history||[]),{at:now,kind,signalId:source.signalId||rootSignalId,quoteAt:use.quoteAt,price:current}].slice(-100)};
      const priorChecks=new Map((old?.conditions||[]).map(c=>[c.id,c]));
      if(use.canNotify&&!duplicates.has(code)&&quote.quoteAt===source.quoteAt&&quote.quoteSource===source.quoteSource&&finite(quote.mainInflow)){
        const flow=fundsObservationView(quote,now);
        if(flow.analysisEligible)next.fundsEvidence={amount:flow.value,unit:flow.unit,source:flow.source,at:flow.quoteAt,receivedAt:flow.receivedAt,method:flow.mode};
      }
      const comparable=old&&source.type&&old.scoreReview?.type===source.type&&source.strategyVersion&&old.strategyVersion===source.strategyVersion;
      const changes=[];
      if(comparable){
        for(const c of conditions){
          const prior=priorChecks.get(c.id);
          if(prior&&prior.satisfied!==c.satisfied)changes.push({label:c.label,from:prior.satisfied,to:c.satisfied});
          else if(!prior&&c.satisfied!==null)changes.push({label:c.label,from:null,to:c.satisfied});
          priorChecks.delete(c.id);
        }
        for(const c of priorChecks.values())if(c.satisfied!==null)changes.push({label:c.label,from:c.satisfied,to:null});
      }
      const score=source.probKind==='score'&&finite(source.prob)?source.prob:null;
      next.scoreReview={at:now,type:source.type||null,value:score,
        prior:comparable?old.scoreReview.value:null,
        changes:changes.slice(0,128),riskAdded:opposition.filter(v=>!(old?.opposition||[]).includes(v))};
      const eventTypes=[];
      if(source.watchCondition?.state==='near'&&old?.watchCondition?.state!=='near')eventTypes.push('near');
      if(kind==='observed'&&old?.kind!=='observed')eventTypes.push('confirmed');
      if(kind==='observed'&&finite(score)&&finite(next.scoreReview.prior)&&score!==next.scoreReview.prior)
        eventTypes.push(score>next.scoreReview.prior?'strengthened':'weakened');
      if(review.status==='blocked'&&old?.kind!=='invalid')eventTypes.push('risk');
      if(kind==='invalid'&&old?.kind!=='invalid')eventTypes.push('invalidated');
      next.history.at(-1).eventTypes=eventTypes;
      if(source.publicMarketDiscovery===true&&source.qualityEvidence?.canNotify===true&&source.evidenceArchiveStatus==='archived'&&source.signalId&&source.originalQuote){
        next.labEvidence=old?.labEvidence?.signalId===source.signalId?old.labEvidence:
          {version:1,signalId:source.signalId,at:source.ts,source:source.quoteSource,quoteAt:source.quoteAt,
           receivedAt:source.receivedAt,facts:discoveryRuleFacts(source)};
      }else if(old?.labEvidence)next.labEvidence=old.labEvidence;
      try{if(commit(next,quote))changed=true;}catch{error='状态未保存，原记录保留';}
    }
    scanReceipt={day,checkedAt:now,received:quotes.length,qualified:quotes.filter(q=>!duplicates.has(q.code)&&quoteUseEligibility(q,now).canNotify).length,scope:'original-monitor-input',fullMarketCertified:false};
    return changed;
  }
  function view({day,quotes=[],publicOnly=true,now=clock(),monitor=null,listing=null,pushes=[],queue=null,actor=publicOnly?'view':'edit'}={}) {
    restore(day);
    const byCode=new Map(),conflicts=new Set();
    for(const q of quotes){if(byCode.has(q.code))conflicts.add(q.code);else byCode.set(q.code,q);}
    for(const [code,q] of latestQuotes)if(!byCode.has(code)||q.quoteAt>byCode.get(code).quoteAt)byCode.set(code,q);
    const projected=[...entries.values()].filter(row=>!publicOnly||row.publicMarketDiscovery===true).map(row=>{
      const q=byCode.get(row.code),use=quoteUseEligibility(q||{},now),fresh=use.canNotify&&!conflicts.has(row.code)&&dayOf(use.quoteAt)===day;
      const price=fresh?q.price:null;
      const watch=row.watchCondition,watchConfirmed=watch&&watch.expiresAt>now&&fresh&&
        (watch.direction==='above'?price>=watch.price:price<=watch.price);
      const proof=confirmations.get(entryKey(row));
      const currentConfirmed=watch?watchConfirmed:proof&&now-proof.quoteAt<=15000&&proof.quoteAt===use.quoteAt&&proof.price===price&&proof.source===use.quoteSource;
      const conditions=row.conditions.map(c=>watch&&fresh&&c.id==='user-price'?{...c,value:price,updatedAt:use.quoteAt,source:use.quoteSource,gap:Number((price-watch.price).toFixed(6)),satisfied:watch.direction==='above'?price>=watch.price:price<=watch.price}:c);
      const notifications=pushes.filter(p=>(p.signalRefs||p.extra?.signalRefs||[]).some(ref=>row.signalIds.includes(ref.signalId)));
      const kind=row.kind==='invalid'||watch&&watch.expiresAt<=now?'invalid':fresh?(row.kind==='observed'&&!currentConfirmed?'waiting':row.kind):'unknown';
      return {...row,kind,stage:kind==='invalid'?'失效':kind==='observed'?'原条件确认':kind==='waiting'?'等待确认':'待核验',conditions,currentQuoteSource:fresh?use.quoteSource:null,currentDayChangePct:fresh&&Number.isFinite(q.pct)?q.pct:null,currentPrice:price,currentPct:fresh&&finite(q.pct)?q.pct:null,currentQuoteAt:fresh?use.quoteAt:null,
        currentValid:kind==='observed'&&fresh&&currentConfirmed,canTrade:false,probability:null,performanceScope:'observed-price-change-only',
        maxFavorablePct:null,maxAdversePct:null,extremaReason:'完整后续价格路径尚未取得',
        notifications:notifications.map(p=>{const n=require('../core/notification-delivery-view').projectPushLogDelivery(p);return {at:p.ts,status:n.deliveryLabel,id:p.id||null,receiverConfirmed:n.receiverConfirmed};}),
        waiting:conditions.filter(c=>c.satisfied!==true)};
    }).sort((a,b)=>(b.kind==='invalid')-(a.kind==='invalid')||b.observedAt-a.observedAt);
    const merged=new Map();
    for(const row of projected){
      const old=merged.get(row.code);
      if(!old){merged.set(row.code,row);continue;}
      const first=old.firstDiscoveredAt<=row.firstDiscoveredAt?old:row;
      merged.set(row.code,{...old,firstDiscoveredAt:first.firstDiscoveredAt,firstPrice:first.firstPrice,firstQuoteAt:first.firstQuoteAt,firstSource:first.firstSource,
        sourceConclusions:[...(old.sourceConclusions||[{rootSignalId:old.rootSignalId,kind:old.kind,revision:old.revision}]),{rootSignalId:row.rootSignalId,kind:row.kind,revision:row.revision}],
        signalIds:[...new Set([...old.signalIds,...row.signalIds])],support:[...new Set([...old.support,...row.support])],
        opposition:[...new Set([...old.opposition,...row.opposition])],conditions:[...old.conditions,...row.conditions]});
    }
    const sectors=new Map();
    for(const row of merged.values())if(row.sector){const peers=sectors.get(row.sector)||[];peers.push(row.code);sectors.set(row.sector,peers);}
    const rawItems=[...merged.values()].map(row=>({...row,
      changeSinceDiscoveryPct:row.currentPrice===null?null:Number(((row.currentPrice/row.firstPrice-1)*100).toFixed(3)),
      timeInObservationMs:now-row.firstDiscoveredAt,peerCount:row.sector?sectors.get(row.sector).length:null,
      peerCodes:row.sector?sectors.get(row.sector).filter(code=>code!==row.code):[]}));
    const {items,receiver}=receiverProjection(rawItems,actor);
    return {schemaVersion:1,day,asOf:now,items,receiver,scanReceipt:scanReceipt?.day===day?scanReceipt:null,total:items.length,categories:CATEGORIES,error,
      scope:'original-journal-observed-candidates',status:error?'partial':items.length?'observed':publicWork?.failed?'data-unavailable':publicWork?.pending>0?'scanning':scanReceipt?.day===day?(scanReceipt.qualified?'valid-empty':'data-unavailable'):'not-yet-observed',
      system:{publicWork,monitor,listing,lastSuccessfulScanAt:monitor?.checkedAt||null,queue,unreadCount:receiver.status==='available'?items.filter(x=>x.unread).length:null,unreadReason:receiver.status==='available'?null:'接收状态不可用，不能当作零未读'},canTrade:false};
  }
  function watchState(code){restore(dayOf(clock()));const row=entries.get('private:'+code);return row?.watchCondition||null;}
  return {observe,view,watchState,updateReceiver,setWork(work){if(!Number.isSafeInteger(work?.pending)||work.pending<0||work.pending>6500)throw Error('公开观察批次无效');publicWork={...work,asOf:clock()};}};
}
module.exports={createOpportunityRadar,conditionView,CATEGORIES,signalFamily};
