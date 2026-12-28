'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {discoveryRuleFacts}=require('../core/discovery-rule-facts');
const journal = require('../core/production-signal-journal');
const evidence = require('../core/signal-evidence-chain');
const {quoteUseEligibility,baseQuoteEligibility,quoteSourceIsLiveObservation,fundsObservationView} = require('../core/quote-observation-view');
const {publicSignals,hasUserCondition,isPublicDiscovery} = require('../core/intraday-discoveries');
const {projectRadarScan,createRadarRunLog}=require('../core/radar-scan-readout');
const {projectPublicStrategyReview}=require('../core/radar-public-strategy-review');
const {validateScanEvidence}=require('../core/candidate-scan-coverage');
const {marketEvidenceAdverse}=require('../core/market-evidence-quality');
const {freezeReviewAnchor}=require('../core/radar-next-session-review');
const dayOf = at => new Date(at + 28800000).toISOString().slice(0, 10);
const finite = Number.isFinite;
const {MAX_MARKET_INSTANT}=require('../core/a-share-calendar');
const validInstant=t=>Number.isSafeInteger(t)&&t>0&&t<=MAX_MARKET_INSTANT;
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const idOK=id=>typeof id==='string'&&/^[a-f0-9]{64}$/.test(id);
const entryKey=row=>(row.publicMarketDiscovery===true?'public:':'private:')+row.code;
const {signalFamily}=require('../core/radar-rule-execution');
const CATEGORIES = ['刚刚发现','即将触发','提前观察','重点机会','信号增强','盘中突破','连板接力','潜在龙头','趋势牛股','资金异动','基本面改善','原策略观察','板块轮动','弱转强','多策略共振','事件催化','机会减弱','已失效','风险警报'];

// Merge provenance only when both original observations refer to the same
// raw quote. Their count never votes on probability or trading permission.
function mergeSameQuote(left,right,now){
 if(!left||!validInstant(left.quoteAt)||left.quoteAt!==right.quoteAt||
  typeof left.quoteSource!=='string'||!left.quoteSource.trim()||left.quoteSource!==right.quoteSource||
  ![left.ts,right.ts].every(t=>validInstant(t)&&left.quoteAt<=t&&t<=now&&now-t<=15000))return right;
 // Common source/time alone is insufficient for public rule attribution.
 // Never transfer an older rule version or a withdrawn/waiting observation.
 // Two legacy unversioned observations may retain their source IDs and labels;
 // their null versions remain unknown to the independent confluence projection.
 const sameVersion=left.strategyVersion==null&&right.strategyVersion==null||
  typeof left.strategyVersion==='string'&&left.strategyVersion.trim()!==''&&left.strategyVersion===right.strategyVersion;
 if(right.publicMarketDiscovery===true&&(
  left.publicMarketDiscovery!==true||left.code!==right.code||!finite(left.price)||left.price<=0||left.price!==right.price||
  !sameVersion||
  left.priceBasis!==right.priceBasis||left.retracted===true||right.retracted===true||left.status==='withdrawn'||right.status==='withdrawn'||
  left.waiting===true||right.waiting===true))return right;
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
function createOpportunityRadar({root, clock=Date.now, canWrite=()=>false, activeVersion, receiverHead={}}={}) {
  const completeVersion=v=>typeof v==='string'&&/^live-signal-v3:complete:[a-f0-9]{64}$/.test(v);
  function versionState(row){
    if(!completeVersion(activeVersion)||!completeVersion(row.strategyVersion))return 'unknown';
    return row.strategyVersion===activeVersion?'same':'different';
  }
  let loadedDay=null, entries=new Map(), latestQuotes=new Map(), error=null,scanReceipt=null,publicScanReceipt=null;const confirmations=new Map();let publicWork=null;
  // Codes whose journal could not be fully restored today. Creating a fresh
  // root for them would flip history (new first price/identity over an
  // unreadable original), so new roots fail closed until a clean restore.
  const restoreFailed=new Set();let restoreFailedAll=false;
  const runLog=createRadarRunLog();
  const failedWrites={public:new Set(),private:new Set()};
  const receiverFile=path.join(root,'receiver-preferences.json');
  // Historical and current journals have separate caches. The owner preference
  // file has one head, shared only by readers of that same private path.
  const receiverDigest=raw=>createHash('sha256').update(raw).digest('hex');
  const fileKey=st=>[st.dev,st.ino,st.size,st.mtimeNs,st.ctimeNs,st.mode,st.nlink].join(':');
  function rememberReceiver(data,raw,identity){
    Object.assign(receiverHead,{file:receiverFile,data,digest:receiverDigest(raw),identity});
  }
  const receiverDefault=()=>({revision:0,actors:{}});
  const defaultPreferences=()=>({popup:false,sound:false,desktop:false,minimumPriority:3});
  const objectRecord=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
  const validFocus=xs=>Array.isArray(xs)&&xs.length<=100&&xs.every(x=>typeof x==='string'&&/^\d{6}$/.test(x))&&new Set(xs).size===xs.length;
  const receiverMaxBytes=512*1024;
  function receiverRead(){
    if(receiverHead.file&&receiverHead.file!==receiverFile)throw Error('接收状态路径不一致');
    const receiverCache=receiverHead.data;
    require('../core/research-workspace-store').privateRoot(root);let st;try{st=fs.lstatSync(receiverFile,{bigint:true});}catch(e){if(e.code!=='ENOENT'||receiverCache?.revision>0)throw e;return receiverDefault();}
    const identity=fileKey(st);if(receiverHead.identity===identity)return receiverCache;
    const receipt=require('../core/bounded-evidence-json').readBoundedJsonEvidence(receiverFile,{maxBytes:receiverMaxBytes,rejectPublic:true}),data=receipt.data;
    if(identity!==fileKey(receipt.stat)||receiverCache&&data?.revision===receiverCache.revision&&receiverDigest(receipt.raw)!==receiverHead.digest)
      throw Error('接收状态版本内容不一致');
    if((receipt.stat.mode&0o077n)!==0n||receipt.stat.nlink!==1n||data.schemaVersion!==1||!Number.isSafeInteger(data.revision)||data.revision<0||receiverCache&&data.revision<receiverCache.revision||!objectRecord(data.actors)||Object.keys(data.actors).some(k=>!['edit','view'].includes(k)))throw Error('接收状态不可用');
    for(const a of Object.values(data.actors)){
      if(!objectRecord(a)||!objectRecord(a.read)||Object.keys(a.read).length>1200||Object.entries(a.read).some(([k,v])=>!/^[-a-f0-9]{64}$/.test(k)||typeof v!=='string'||v.length>300)||!validFocus(a.focus)||!objectRecord(a.preferences)||Object.keys(a.preferences).length!==4||Object.entries(defaultPreferences()).some(([k])=>k==='minimumPriority'?![1,2,3].includes(a.preferences[k]):typeof a.preferences[k]!=='boolean'))throw Error('接收状态结构无效');
    }
    rememberReceiver(data,receipt.raw,identity);return data;
  }
  function unreadChanges(code,parts,readVersion){
    if(!readVersion)return {status:'first',complete:null,kinds:[]};
    const marks=new Map(readVersion.split('|').map(part=>part.split(':')));
    const kinds=new Set();let complete=true;
    for(const part of parts){
      const from=Number(marks.get(part.rootSignalId)||0);
      if(from===part.revision)continue;
      const source=entries.get((part.scope==='public'?'public:':'private:')+code);
      if(!source||source.rootSignalId!==part.rootSignalId||!Number.isSafeInteger(from)||from<0||from>part.revision){complete=false;continue;}
      if(!from)kinds.add('discovery');
      const events=source.history.filter(e=>Number.isSafeInteger(e.revision)&&e.revision>from&&e.revision<=part.revision);
      if(events.length!==part.revision-from)complete=false;
      for(const event of events)for(const kind of event.eventTypes||[])kinds.add(kind);
    }
    return {status:'changed',complete,kinds:[...kinds]};
  }
  function receiverProjection(items,actor){
    // The market scope never selects an identity. Keep historical records
    // intact on disk without projecting their focus, preferences or revisions.
    const unavailable=()=>({items:items.map(row=>({...row,unread:null,focused:null})),receiver:{status:'unavailable',revision:null,preferences:null,focus:null}});
    if(actor!=='edit')return unavailable();
    try{const data=receiverRead(),a=data.actors.edit||{read:{},focus:[],preferences:defaultPreferences()};
      const projected=items.map(row=>{
        const parts=row.sourceConclusions;
        const readVersion=parts.map(v=>v.rootSignalId+':'+v.revision).sort().join('|');
        // The display's primary source can change after a risk event. Compare
        // each still-visible source with this actor's persisted revisions.
        const known=new Map();
        for(const part of parts){
          const mark=a.read[part.rootSignalId];
          if(!mark)continue;
          for(const token of mark.split('|')){
            const [id,raw]=token.split(':'),rev=Number(raw);
            if(Number.isSafeInteger(rev)&&rev>0)known.set(id,Math.max(known.get(id)||0,rev));
          }
        }
        const previous=parts.filter(p=>known.has(p.rootSignalId)).map(p=>p.rootSignalId+':'+known.get(p.rootSignalId)).sort().join('|');
        const unread=previous!==readVersion;
        return {...row,readVersion,unread,focused:a.focus.includes(row.code),sinceRead:unread?unreadChanges(row.code,parts,previous):null};
      });
      return {items:projected,receiver:{status:'available',revision:data.revision,preferences:{...a.preferences},focus:[...a.focus]}};

    }catch{return unavailable();}
  }
  function updateReceiver(actor,payload,visible){
    if(!canWrite()||actor!=='edit'||!payload||Object.keys(payload).some(k=>!['revision','action','items','preferences','focus'].includes(k)))throw Error('接收状态权限或格式无效');
    require('../core/research-workspace-store').privateRoot(root,true);
    return require('../core/account-process-lock').withAccountLock(receiverFile,()=>{const data=structuredClone(receiverRead());
      if(payload.revision!==data.revision)throw Object.assign(Error('接收状态已变化，请重新读取'),{statusCode:409});
      const a=data.actors.edit||={read:{},focus:[],preferences:defaultPreferences()};
      if(payload.action==='read'){const current=Array.isArray(visible)?visible:view({day:dayOf(clock()),publicOnly:false,actor}).items;
        if(payload.focus!==undefined||payload.preferences!==undefined||!Array.isArray(payload.items)||!payload.items.length||payload.items.length>100)throw Error('已读范围无效');
        for(const mark of payload.items){const row=current.find(r=>r.rootSignalId===mark?.id);if(!row||mark.version!==row.readVersion)throw Object.assign(Error('观察状态已变化'),{statusCode:409});a.read[row.rootSignalId]=row.readVersion;}
        a.read=Object.fromEntries(Object.entries(a.read).slice(-1200));
      }else if(payload.action==='preferences'){
        if(payload.items!==undefined||(payload.focus===undefined&&!Object.keys(payload.preferences||{}).length))
          throw Error('缺少明确的接收设置');
        if(payload.focus!==undefined){if(!validFocus(payload.focus))throw Error('关注范围无效');a.focus=payload.focus;}
        if(payload.preferences!==undefined){const prefs=payload.preferences;if(!objectRecord(prefs)||Object.keys(prefs).some(k=>!Object.keys(defaultPreferences()).includes(k)))throw Error('提醒设置无效');for(const[k,v]of Object.entries(prefs)){if(k==='minimumPriority'?![1,2,3].includes(v):typeof v!=='boolean')throw Error('提醒设置无效');a.preferences[k]=v;}}
      }else throw Error('接收状态操作无效');
      data.schemaVersion=1;data.revision++;
      const raw=JSON.stringify(data);
      if(!Number.isSafeInteger(data.revision)||Buffer.byteLength(raw)>receiverMaxBytes||
         Object.values(a.read).some(value=>typeof value!=='string'||value.length>300))throw Error('接收状态超过保存上限');
      require('./settings-paths').writePrivateSettings(receiverFile,raw);
      rememberReceiver(data,raw,null);
      return data.revision;
    });
  }
  function restore(day) {
    if (loadedDay === day) return;
    loadedDay=day; entries=new Map(); latestQuotes=new Map(); confirmations.clear(); failedWrites.public.clear(); failedWrites.private.clear(); error=null;
    restoreFailed.clear(); restoreFailedAll=false;
    const directory=path.join(root,day);
    try {
      if (!fs.existsSync(directory)) return;
      const codes=fs.readdirSync(directory).filter(code=>/^\d{6}$/.test(code));
      if(codes.length>6000)throw Error('journal scope exceeds safe bound');
      // Per-code isolation: one corrupt journal must not abandon every other
      // code's restored history. The failed code itself stays fail-closed.
      for(const code of codes) {
        try {
          const records=journal.readRadarHistory(root,day,code).reverse();
          const staged=new Map();
          for(const record of records) {
            const saved=record.evidence.inputs?.metrics?.opportunityRadar;
            if(saved?.version===1 && saved.code===code && saved.rootSignalId){
              if(!validInstant(saved.observedAt)||dayOf(saved.observedAt)!==day||
                 !validInstant(saved.firstDiscoveredAt)||dayOf(saved.firstDiscoveredAt)!==day||
                 !validInstant(record.evidence.capturedAt)||!validInstant(record.recordedAt)||
                 saved.firstDiscoveredAt>saved.observedAt||saved.observedAt>record.evidence.capturedAt||
                 record.evidence.capturedAt>record.recordedAt||record.recordedAt>clock()||
                 saved.strategyVersion!=null&&saved.strategyVersion!==record.evidence.strategyVersion)
                throw Error('雷达原记录日期或版本不符');
              if(saved.publicMarketDiscovery===true&&!isPublicDiscovery(saved))
                throw Error('公开雷达档案混入私密条件');
              const old=staged.get(entryKey(saved));
              if(!old||(saved.revision||0)>(old.revision||0))staged.set(entryKey(saved),{...saved,stateEvidenceId:record.evidence.signalId});
            }
          }
          for(const [key,value] of staged)entries.set(key,value);
        } catch { restoreFailed.add(code); error='原信号档案部分不可读，覆盖待核验'; }
      }
    } catch { restoreFailedAll=true; error='原信号档案部分不可读，覆盖待核验'; }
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
  function observe({signals=[],candidates=[],observations=[],quotes=[],publicOnly=false,newsReview=()=>({status:'unknown'}),now=clock(),ruleExecution=null,scanEvidence=null,baseCodes=null}={}) {
    const day=dayOf(now);restore(day);let changed=false;
    const byQuote=new Map(),duplicates=new Set();
    for(const quote of quotes){
      if(!/^\d{6}$/.test(quote?.code||''))continue;
      const prior=byQuote.get(quote.code);
      if(prior)duplicates.add(quote.code);
      // Use the newest in-day timestamp only to bound a duplicate conflict.
      // No price from the conflicting set may enter the live cache.
      if(!prior||validInstant(quote.quoteAt)&&quote.quoteAt<=now&&
          (!validInstant(prior.quoteAt)||prior.quoteAt>now||quote.quoteAt>prior.quoteAt))byQuote.set(quote.code,quote);
    }
    const sources=new Map();
    for(const row of candidates)if(/^\d{6}$/.test(row?.code)&&row.conditionEvidence?.length&&row.publicMarketDiscovery!==false&&!hasUserCondition(row)) sources.set('public:'+row.code,{...row,publicMarketDiscovery:true,waiting:true});
    for(const observation of observations)if(isPublicDiscovery(observation))sources.set('public:'+observation.code,observation);
    // Keep original archive identities separate from the winning market
    // observation. Only a strict same-quote match may combine rule evidence.
    const archived=new Map();
    for(const input of [...signals].reverse()){
      const signal=input?.publicMarketDiscovery===true&&hasUserCondition(input)?{...input,publicMarketDiscovery:false}:input;
      if(!(publicSignals([signal]).length||signal?.watchCondition&&signal.evidenceArchiveStatus==='archived')||
        !validInstant(signal.ts)||signal.ts>now||dayOf(signal.ts)!==day)continue;
      if(publicOnly&&signal.publicMarketDiscovery!==true)continue;
      const key=entryKey(signal),prior=sources.get(key);
      if(idOK(signal.signalId)){
        if(!archived.has(key))archived.set(key,new Map());
        archived.get(key).set(signal.signalId,signal.ts);
      }
      if(!prior?.observationSignature||signal.ts>=prior.ts||signal.retracted===true||signal.status==='withdrawn')
        sources.set(key,mergeSameQuote(prior,signal,now));
    }
    const restoring=publicOnly?[...new Set(quotes.map(q=>q.code))].map(code=>['public:'+code,entries.get('public:'+code)]).filter(([,row])=>row):entries;
    for(const [key,old] of restoring)if(!sources.has(key))sources.set(key,{...old,restored:true});
    for(const [key,source] of sources) {
      const code=source.code,old=entries.get(key),rawTime=source.ts||source.quoteAt;
      // Incomplete restore for this code: never mint a replacement root over
      // unreadable history. A successfully restored entry may still update.
      if(!old&&(restoreFailedAll||restoreFailed.has(code)))continue;
      let quote=byQuote.get(code);
      const failures=source.publicMarketDiscovery===true?failedWrites.public:failedWrites.private;
      if(!source.restored&&(!validInstant(rawTime)||rawTime>now))continue;
      if(!old&&(!validInstant(rawTime)||rawTime>now||dayOf(rawTime)!==day||!finite(source.price)||source.price<=0))continue;
      // A delayed batch cannot replace a newer original price or its confirmation.
      const lastAt=Math.max(old?.lastAcceptedQuoteAt||old?.confirmedQuote?.quoteAt||0,latestQuotes.get(code)?.quoteAt||0);
      const review=newsReview({code,name:source.name,sector:source.sector||old?.sector},now);
      const riskVeto=review.status==='blocked';
      const archivedWithdrawal=source.evidenceArchiveStatus==='archived' && (source.retracted===true||source.status==='withdrawn');
      if(validInstant(quote?.quoteAt)&&quote.quoteAt<lastAt){
        // A newer risk decision remains actionable, but the delayed price is not its evidence.
        if(!riskVeto&&!archivedWithdrawal)continue;
        quote=undefined;
      }
      const blockedAt=old?.kind==='conflict'?old.history?.at(-1)?.quoteAt:null;
      if(validInstant(blockedAt)&&(!validInstant(quote?.quoteAt)||quote.quoteAt<=blockedAt))duplicates.add(code);
      if(duplicates.has(code)){
        latestQuotes.delete(code);
        confirmations.delete(key);
        quote=undefined;
      }else if(quote&&validInstant(quote.quoteAt)&&quote.quoteAt<=now&&quote.quoteAt>=lastAt)latestQuotes.set(code,quote);
      if(!duplicates.has(code)&&source.observationSignature&&!source.retracted&&!(old&&riskVeto)&&(!quote||quote.quoteAt!==source.quoteAt||quote.price!==source.price||quote.quoteSource!==source.quoteSource))continue;
      const versionChanged=!!old&&!source.restored&&!!source.strategyVersion&&old.strategyVersion!==source.strategyVersion;
      const priorRule=versionChanged?null:old;
      const rawConditions=source.conditionEvidence||priorRule?.rawConditions||[];
      const use=quoteUseEligibility(quote||{},now),conditions=rawConditions.map(c=>conditionView(c,now));
      const recentTrigger=validInstant(source.ts)&&source.ts<=now&&now-source.ts<=15000;
      if(source.watchCondition&&use.canNotify&&source.watchCondition.expiresAt>now){
        const c=conditions.find(c=>c.id==='user-price');
        if(c)Object.assign(c,{value:quote.price,updatedAt:use.quoteAt,satisfied:source.watchCondition.direction==='above'?quote.price>=source.watchCondition.price:quote.price<=source.watchCondition.price,gap:Number((quote.price-source.watchCondition.price).toFixed(6))});
      }
      const confirmed=conditions.length?conditions.every(c=>c.satisfied===true&&now-c.updatedAt<=15000):recentTrigger;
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
      // Never import caller-supplied merged IDs. A losing strategy can have
      // its own push receipt even if the visible state did not change.
      const originals=archived.get(key);
      const signalIds=[...new Set([...previousIds,...(originals?.keys()||[])])];
      const addedSignal=signalIds.length>previousIds.length;
      // An archived ID that lost to a newer observation is not its trigger.
      const triggerId=source.signalId||(source.restored&&!source.observationSignature?old?.history?.at(-1)?.signalId:null);
      const conflictAt=kind==='conflict'?Math.max(blockedAt||0,validInstant(byQuote.get(code)?.quoteAt)&&byQuote.get(code).quoteAt<=now?byQuote.get(code).quoteAt:0)||null:null;
      const signature=hash([kind,triggerId||null,conditions.map(c=>[c.id,c.satisfied]),review.status,source.observationSignature||null,(source.matchedStrategies||[]).map(x=>x.id)]);
      const confirmation=kind==='observed'?{quoteAt:use.quoteAt,price:quote.price,source:use.quoteSource}:null;
      if(!confirmation)confirmations.delete(key);
      if(!versionChanged&&old?.signature===signature&&conflictAt===(blockedAt??null)&&!addedSignal&&!failures.has(code)){
        if(confirmation)confirmations.set(key,confirmation);
        continue;
      }
      // Never let a pending or failed journal revision confirm an old opportunity.
      confirmations.delete(key);
      if(!versionChanged&&old?.kind==='invalid'&&invalid&&!addedSignal&&!failures.has(code)&&(!source.signalId||old.signalIds.includes(source.signalId)))continue;
      const current=use.canNotify&&!duplicates.has(code)?quote.price:null;
      const next={version:1,revision:(old?.revision||0)+1,lastAcceptedQuoteAt:use.canNotify&&!duplicates.has(code)?use.quoteAt:lastAt||null,code,name:source.name||old?.name||code,rootSignalId,signalIds,signature,publicMarketDiscovery:source.publicMarketDiscovery===true,watchCondition:source.watchCondition||old?.watchCondition||null,
        observationSignature:source.observationSignature||null,confirmedQuote:kind==='observed'?{quoteAt:use.quoteAt,price:quote?.price,source:use.quoteSource}:priorRule?.confirmedQuote||null,
        firstDiscoveredAt:first,firstPrice:old?old.firstPrice??null:source.price,firstQuoteAt:old?old.firstQuoteAt??null:source.quoteAt??null,
        concepts:old?old.concepts||[]:((Array.isArray(quote?.concepts)?quote.concepts:[]).filter(x=>typeof x==='string').slice(0,12)),firstPct:old?old.firstPct??null:use.canNotify&&quote.quoteAt===source.quoteAt&&finite(quote.pct)?quote.pct:null,
        firstSource:old?old.firstSource??null:source.quoteSource??null,observedAt:now,lastConfirmedAt:kind==='observed'?now:priorRule?.lastConfirmedAt||null,
        invalidAt:invalid?(old?.invalidAt||now):null,kind,categories,stage:invalid?'失效':kind==='waiting'?'蓄势':'确认',
        strategies:source.matchedStrategies?.map(m=>m.label)||source.strategies||[source.type||'原候选研究'],riskLevel:invalid?'原风险触发':'待独立核验',strategyVersion:source.strategyVersion||old?.strategyVersion||null,sector:source.sector||old?.sector||null,
        support,opposition,unknown:['策略收益尚待实证','同上游或相关策略不按命中数量提高事实置信度',...(!use.canNotify?['当前行情不可用于确认']:[]),...(conditions.some(c=>c.satisfied===null)?['部分原条件缺少原值']:[])],
        invalidWhen:source.invalidWhen||priorRule?.invalidWhen||null,rawConditions,conditions,
        history:[...(old?.history||[]),{at:now,kind,signalId:source.signalId||rootSignalId,quoteAt:conflictAt??use.quoteAt,price:current}].slice(-100)};
      // Parallel to the append-only IDs to avoid duplicating hash strings.
      // A legacy ID with no stored time remains unknown.
      next.signalTriggerTimes=signalIds.map((id,index)=>index<previousIds.length
        ?old.signalTriggerTimes?.[index]??null:originals.get(id));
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
      next.history.at(-1).revision=next.revision;
      if(!source.restored){
        const priorStrategies=new Map((old?.strategyEvidence||[])
          .filter(s=>s.version&&s.version===source.strategyVersion).map(s=>[s.id,s]));
        next.strategyEvidence=(source.matchedStrategies||[]).filter(s=>typeof s.id==='string'&&s.id).slice(0,24).map(s=>({
          id:s.id,label:s.label||s.id,firstSeenAt:priorStrategies.get(s.id)?.firstSeenAt||rawTime,
          quoteAt:validInstant(source.quoteAt)?source.quoteAt:null,source:source.quoteSource||null,
          version:source.strategyVersion||null,targetHorizon:typeof s.targetHorizon==='string'?s.targetHorizon:null,
          ...(source.publicMarketDiscovery===true?{price:finite(source.price)&&source.price>0?source.price:null}: {})
        }));
      }else next.strategyEvidence=old?.strategyEvidence||[];
      // Only revision one can freeze the price basis; never backfill a legacy root.
      if(next.publicMarketDiscovery===true)next.firstReviewAnchor=old?old.firstReviewAnchor??null:
        freezeReviewAnchor(next,quote,{eligible:use.canNotify===true&&!duplicates.has(code)});
      if(source.publicMarketDiscovery===true&&source.qualityEvidence?.canNotify===true&&source.evidenceArchiveStatus==='archived'&&source.signalId&&source.originalQuote){
        next.labEvidence=old?.labEvidence?.signalId===source.signalId?old.labEvidence:
          {version:1,signalId:source.signalId,at:source.ts,source:source.quoteSource,quoteAt:source.quoteAt,
           receivedAt:source.receivedAt,facts:discoveryRuleFacts(source)};
      }else if(old?.labEvidence)next.labEvidence=old.labEvidence;
      try{
        if(commit(next,quote)){
          failures.delete(code);
          if(confirmation)confirmations.set(key,confirmation);
          changed=true;
        }
      }catch{failures.add(code);}
    }
    let qualified=0,baseOnly=0,firstQuoteAt=null,lastQuoteAt=null;
    for(const q of byQuote.values()){
      if(!/^\d{6}$/.test(q?.code||'')||duplicates.has(q.code))continue;
      if(!quoteUseEligibility(q,now).canNotify){
        // This count reconciles research computations only. Never feed the
        // instant quote count, span, notification gate or valid-empty path.
        if(publicOnly&&baseCodes?.has(q.code)&&baseQuoteEligibility(q,now).screeningEligible)baseOnly++;
        continue;
      }
      qualified++;
      firstQuoteAt=firstQuoteAt===null?q.quoteAt:Math.min(firstQuoteAt,q.quoteAt);
      lastQuoteAt=lastQuoteAt===null?q.quoteAt:Math.max(lastQuoteAt,q.quoteAt);
    }
    // Denominator evidence from the candidate scan (scanCoverage funnel),
    // carried verbatim; view() re-validates it before any valid-empty claim.
    scanReceipt={day,checkedAt:now,received:quotes.length,qualified,scope:'original-monitor-input',fullMarketCertified:false,
      scanEvidence:scanEvidence&&typeof scanEvidence==='object'&&!Array.isArray(scanEvidence)?scanEvidence:null,
      ...(publicOnly?{firstQuoteAt,lastQuoteAt,spanMs:qualified?lastQuoteAt-firstQuoteAt:null}:{})};
    if(publicOnly){publicScanReceipt={...scanReceipt,ruleExecution,...(baseOnly?{baseOnly}:{})};try{runLog.recordBatch(publicScanReceipt);}catch{ /* optional readout never blocks observation */ }}
    return changed;
  }
  // Associate only exact original signal identities before public/private card merging.
  // This is a protected read-side view; it never calls the transport or releases dedup.
  function notificationReceipts(rows,pushes,now,day) {
    const byStock=new Map(),owners=new Map();
    const channels=new Map([['飞书','feishu-public'],['飞书·私密','feishu-private'],['飞书(退回)','legacy-public-fallback'],['邮箱','email']]);
    // These are the exact local pushLog outcomes. Never pass arbitrary
    // rejection messages, news contents, configuration or notes to a client.
    const stops=new Map([['副本拦截(不外发)','replica'],['股票订阅未通过·不外发','subscription'],
      ['🚫 条数闸门','quota'],['夜间静默拦截','quiet'],['推荐证据未通过·不外发','evidence'],
      ['🔒 私密未送达·不外发','private-only']]);
    const codeOK=code=>typeof code==='string'&&/^\d{6}$/.test(code);
    const statusLabels={'gateway-accepted':'网关受理 · 接收端未确认',queued:'已排队 · 接收端未确认','not-sent':'本次未外发',unconfirmed:'投递未确认',unknown:'投递状态未知'};
    for(const row of rows){
      if(!codeOK(row.code)||!Array.isArray(row.signalIds)||!validInstant(row.firstDiscoveredAt)||dayOf(row.firstDiscoveredAt)!==day)continue;
      const scope=row.publicMarketDiscovery===true?'public':'private';
      const times=entries.get(entryKey(row))?.signalTriggerTimes;
      for(const [index,id] of row.signalIds.entries()){
        if(!idOK(id))continue;
        const trigger=times?.[index]??null;
        if(trigger!==null&&(!validInstant(trigger)||trigger>now||dayOf(trigger)!==day))continue;
        if(!owners.has(id))owners.set(id,{code:row.code,scope,trigger,first:trigger??row.firstDiscoveredAt});
        else{const prior=owners.get(id);if(prior&&(prior.code!==row.code||prior.scope!==scope))owners.set(id,null);}
      }
    }
    // Both old aliases exist in the original log. If both are present they must
    // describe the same identities, not allow a convenient alias to win.
    const key=refs=>Array.isArray(refs)&&refs.length<=1000?JSON.stringify(refs.map(r=>JSON.stringify([r?.signalId??null,r?.code??null,r?.ts??null])).sort()):null;
    for(const push of pushes){
      if(!validInstant(push?.ts)||push.ts>now)continue;
      const top=push.signalRefs,extra=push.extra?.signalRefs,refs=top??extra;
      if(!Array.isArray(refs)||refs.length>1000||top!=null&&extra!=null&&(!key(top)||key(top)!==key(extra)))continue;
      const stocks=new Map(),variants=new Map(),disputed=new Set();
      for(const ref of refs){
        if(!idOK(ref?.signalId))continue;
        const key=JSON.stringify([ref.code??null,ref.ts??null]);
        if(variants.has(ref.signalId)&&variants.get(ref.signalId)!==key)disputed.add(ref.signalId);
        variants.set(ref.signalId,key);
      }
      for(const ref of refs){
        if(disputed.has(ref?.signalId))continue;
        if(!idOK(ref?.signalId))continue;
        const owner=owners.get(ref.signalId);
        if(!owner||push.ts<owner.first||(ref.code!=null&&ref.code!==owner.code)||
          ref.ts!=null&&(!validInstant(ref.ts)||ref.ts>push.ts||dayOf(ref.ts)!==day||owner.trigger!==null&&ref.ts!==owner.trigger))continue;
        if(!stocks.has(owner.code))stocks.set(owner.code,new Map());
        stocks.get(owner.code).set(ref.signalId,{id:ref.signalId,scope:owner.scope});
      }
      if(!stocks.size)continue;
      const n=require('../core/notification-delivery-view').projectPushLogDelivery(push);
      const channel=channels.get(push.channel)||'unknown';
      const deliveryStatus=Object.hasOwn(statusLabels,n.deliveryStatus)?n.deliveryStatus:'unknown';
      const status=n.attemptFailed?'通道失败记录 · 接收端未确认':statusLabels[deliveryStatus];
      // Never expose titles, notes, URLs, raw error messages, recipient identity
      // or channel configuration through the radar.
      for(const [code,matched] of stocks){
        const signals=[...matched.values()];
        const scopeWarning=signals.some(s=>s.scope==='private')&&['feishu-public','legacy-public-fallback','email'].includes(channel)
          ?'private-signal-nonprivate-channel':'none';
        const receipt={at:push.ts,id:typeof push.id==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(push.id)?push.id:null,
          status,deliveryStatus,gatewayAccepted:n.gatewayAccepted,receiverConfirmed:false,
          channel,signals,scopeWarning,attemptFailed:n.attemptFailed===true,
          triggerTimes:signals.map(s=>owners.get(s.id).trigger),
          ...(deliveryStatus==='not-sent'&&stops.has(push.status)?{stopReason:stops.get(push.status)}:{})};
        if(!byStock.has(code))byStock.set(code,[]);
        byStock.get(code).push(receipt);
      }
    }
    return byStock;
  }
  function view({day,quotes=[],publicOnly=true,now=clock(),monitor=null,listing=null,pushes=[],queue=null,actor=null}={}) {
    if(actor!=='edit')publicOnly=true;
    if(publicOnly)queue=null;
    restore(day);
    const byCode=new Map(),conflicts=new Set();
    for(const q of quotes){if(byCode.has(q.code))conflicts.add(q.code);else byCode.set(q.code,q);}
    for(const [code,q] of latestQuotes)if(!byCode.has(code)||q.quoteAt>byCode.get(code).quoteAt)byCode.set(code,q);
    const projected=[...entries.values()].filter(row=>!publicOnly||row.publicMarketDiscovery===true).map(row=>{
      const conflict=conflicts.has(row.code)||row.kind==='conflict';
      const q=conflict?null:byCode.get(row.code),use=quoteUseEligibility(q||{},now),fresh=use.canNotify&&!conflicts.has(row.code)&&dayOf(use.quoteAt)===day;
      // A negative instrument flag can explain a refusal. A fresh quote alone
      // contains no receipt for queue position, offered size, or a fill.
      const restricted=q?.suspended===true||q?.tradable===false;
      const executionRestriction=restricted&&q.code===row.code&&!conflicts.has(row.code)&&
        use.quoteStatus==='recent-unverified'&&use.receivedAt!==null&&use.tradeDate===day&&
        use.tradeDate===dayOf(now)&&quoteSourceIsLiveObservation(q)
        ?{reason:q.suspended===true?'suspended':'source-untradable',at:use.quoteAt,source:use.quoteSource}:null;
      const price=fresh?q.price:null;
      const watch=row.watchCondition,watchConfirmed=watch&&watch.expiresAt>now&&fresh&&
        (watch.direction==='above'?price>=watch.price:price<=watch.price);
      const proof=confirmations.get(entryKey(row));
      const failures=row.publicMarketDiscovery===true?failedWrites.public:failedWrites.private;
      const versionEligible=activeVersion===undefined||!row.publicMarketDiscovery||versionState(row)==='same';
      const revisionKnown=!row.publicMarketDiscovery||Number.isSafeInteger(row.observedAt)&&
        row.observedAt<=now&&dayOf(row.observedAt)===day;
      const currentConfirmed=revisionKnown&&versionEligible&&!failures.has(row.code)&&(watch?watchConfirmed:proof&&now-proof.quoteAt<=15000&&proof.quoteAt===use.quoteAt&&proof.price===price&&proof.source===use.quoteSource);
      const conditions=row.conditions.map(c=>watch&&fresh&&c.id==='user-price'?{...c,value:price,updatedAt:use.quoteAt,source:use.quoteSource,gap:Number((price-watch.price).toFixed(6)),satisfied:watch.direction==='above'?price>=watch.price:price<=watch.price}:c);
      const kind=row.kind==='invalid'||watch&&watch.expiresAt<=now?'invalid':conflict?'conflict':fresh?(row.kind==='observed'&&!currentConfirmed?'waiting':row.kind):'unknown';
      const sourceConclusions=[{rootSignalId:row.rootSignalId,stateEvidenceId:row.stateEvidenceId||null,kind,revision:row.revision,scope:row.publicMarketDiscovery?'public':'private',
        observedAt:row.observedAt,firstDiscoveredAt:row.firstDiscoveredAt,firstQuoteAt:row.firstQuoteAt,firstSource:row.firstSource,
        strategies:row.strategies||[],strategyVersion:row.strategyVersion||null,strategyEvidence:row.strategyEvidence||[]}];
      const {signalTriggerTimes,...visible}=row;
      return {...visible,kind,sourceConclusions,stage:kind==='invalid'?'失效':kind==='observed'?'原条件确认':kind==='waiting'?'等待确认':'待核验',conditions,currentQuoteRecordId:fresh?require('../core/quote-observation-view').quoteRecordId(q):null,currentQuoteSource:fresh?use.quoteSource:null,currentDayChangePct:fresh&&Number.isFinite(q.pct)?q.pct:null,currentPrice:price,currentPct:fresh&&finite(q.pct)?q.pct:null,currentQuoteAt:fresh?use.quoteAt:null,
        currentValid:kind==='observed'&&fresh&&currentConfirmed,executionRestriction,canTrade:false,probability:null,performanceScope:'observed-price-change-only',
        maxFavorablePct:null,maxAdversePct:null,extremaReason:'完整后续价格路径尚未取得',
        waiting:conditions.filter(c=>c.satisfied!==true)};
    }).sort((a,b)=>(b.kind==='invalid')-(a.kind==='invalid')||b.observedAt-a.observedAt);
    // Review the original public projection before any public/private card merge.
    const publicReviews=new Map(projected.filter(row=>row.publicMarketDiscovery===true).map(row=>[row.code,
      {...projectPublicStrategyReview(row,{day,now,archiveAvailable:!error&&!failedWrites.public.size,quoteConflict:conflicts.has(row.code)}),
        ...(activeVersion===undefined?{}:{versionState:versionState(row),activeVersion:completeVersion(activeVersion)?activeVersion:null})}]));
    const merged=new Map();
    for(const row of projected){
      const old=merged.get(row.code);
      if(!old){merged.set(row.code,row);continue;}
      const first=old.firstDiscoveredAt<=row.firstDiscoveredAt?old:row;
      merged.set(row.code,{...old,firstDiscoveredAt:first.firstDiscoveredAt,firstPrice:first.firstPrice,firstQuoteAt:first.firstQuoteAt,firstSource:first.firstSource,
        sourceConclusions:[...old.sourceConclusions,...row.sourceConclusions],
        signalIds:[...new Set([...old.signalIds,...row.signalIds])],support:[...new Set([...old.support,...row.support])],
        opposition:[...new Set([...old.opposition,...row.opposition])],conditions:[...old.conditions,...row.conditions]});
    }
    const sectors=new Map();
    for(const row of merged.values())if(row.sector){const peers=sectors.get(row.sector)||[];peers.push(row.code);sectors.set(row.sector,peers);}
    const receipts=!publicOnly&&actor==='edit'&&pushes.length?notificationReceipts(projected,pushes,now,day):null;
    const rawItems=[...merged.values()].map(row=>({...row,...(publicReviews.has(row.code)?{publicStrategyReview:publicReviews.get(row.code)}:{}),notifications:receipts?.get(row.code)||[],
      changeSinceDiscoveryPct:row.currentPrice===null?null:Number(((row.currentPrice/row.firstPrice-1)*100).toFixed(3)),
      timeInObservationMs:now-row.firstDiscoveredAt,peerCount:row.sector?sectors.get(row.sector).length:null,
      peerCodes:row.sector?sectors.get(row.sector).filter(code=>code!==row.code):[]}));
    const {items,receiver}=receiverProjection(rawItems,actor);
    const writeError=failedWrites.public.size>0||(!publicOnly&&failedWrites.private.size>0);
    const viewError=error||(writeError?'状态未保存，原记录保留':null);
    // Legitimate zero needs all three: today's receipt, qualified quotes,
    // and a reconciled zero-published scan funnel. Anything missing is
    // data-unavailable with the missing items named, never valid-empty.
    const scanProgress=projectRadarScan({day,now,work:publicWork,receipt:publicScanReceipt,items:viewError?null:rawItems});
    const selectedReceipt=publicOnly?publicScanReceipt:scanReceipt;
    const receipt=selectedReceipt?.day===day&&Number.isSafeInteger(selectedReceipt.checkedAt)&&
      selectedReceipt.checkedAt<=now?selectedReceipt:null;
    // The carried scanEvidence is the same publication denominator receipt
    // re-validated by the neighbouring consumers. Explicit adverse provenance,
    // a withdrawal, or a failed/pending declaration cannot attest a zero.
    const adverseMissing=e=>[
      ...(marketEvidenceAdverse(e)||marketEvidenceAdverse(receipt)?['scan-evidence-adverse']:[]),
      ...(e?.ok===false||receipt.ok===false?['scan-evidence-not-ok']:[]),
      ...(e?.error||receipt.error?['scan-evidence-error']:[]),
      ...(e?.pending||receipt.pending?['scan-evidence-pending']:[])
    ];
    const emptyMissing=receipt&&!items.length
      ?[...(receipt.qualified>0?[]:['qualified-quotes']),
        ...(!validInstant(receipt.checkedAt)||dayOf(receipt.checkedAt)!==day?['receipt-day']:[]),
        ...adverseMissing(receipt.scanEvidence),
        ...validateScanEvidence(receipt.scanEvidence,{day,requireZero:true}).missing]:[];
    const workStatus=scanProgress.work.status;
    const status=viewError?'partial':items.length?'observed':workStatus==='failed'?'data-unavailable':
      workStatus==='pending-reported'?'scanning':workStatus==='pending-unconfirmed'?'data-unavailable':
      receipt?(emptyMissing.length?'data-unavailable':'valid-empty'):'not-yet-observed';
    return {schemaVersion:1,day,asOf:now,items,receiver,scanProgress:{...scanProgress,runtimeLog:runLog.read({day,now})},scanReceipt:receipt,total:items.length,categories:CATEGORIES,error:viewError,
      scope:'original-journal-observed-candidates',statusEvidenceMissing:emptyMissing,status,
      system:{publicWork:workStatus==='unknown'?null:publicWork,monitor,listing,lastSuccessfulScanAt:monitor?.checkedAt||null,queue,unreadCount:receiver.status==='available'?items.filter(x=>x.unread).length:null,unreadReason:receiver.status==='available'?null:'接收状态不可用，不能当作零未读'},canTrade:false};
  }
  function watchState(code){restore(dayOf(clock()));const row=entries.get('private:'+code);return row?.watchCondition||null;}
  return {observe,view,watchState,updateReceiver,setWork(work){if(!Number.isSafeInteger(work?.pending)||work.pending<0||work.pending>6500)throw Error('公开观察批次无效');publicWork={...work,asOf:clock()};try{runLog.recordWork(publicWork);}catch{ /* keep original queue available */ }}};
}
module.exports={createOpportunityRadar,conditionView,CATEGORIES,signalFamily,mergeSameQuote};
