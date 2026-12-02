'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {discoveryRuleFacts}=require('../core/discovery-rule-facts');
const journal = require('../core/production-signal-journal');
const evidence = require('../core/signal-evidence-chain');
const {quoteUseEligibility} = require('../core/quote-observation-view');
const {publicSignals} = require('../core/intraday-discoveries');
const dayOf = at => new Date(at + 28800000).toISOString().slice(0, 10);
const finite = Number.isFinite;
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const entryKey=row=>(row.publicMarketDiscovery===true?'public:':'private:')+row.code;
const CATEGORIES = ['刚刚发现','即将触发','提前观察','重点机会','信号增强','盘中突破','连板接力','潜在龙头','趋势牛股','资金异动','基本面改善','事件催化','机会减弱','已失效','风险警报'];

function conditionView(condition, now) {
  const {id, label, value, threshold, operator, updatedAt, source} = condition || {};
  const known = finite(value) && finite(threshold) && Number.isSafeInteger(updatedAt) && updatedAt <= now && !!source;
  const operations = {'>':(a,b)=>a>b, '>=':(a,b)=>a>=b, '<':(a,b)=>a<b, '<=':(a,b)=>a<=b, '===':(a,b)=>a===b, '!==':(a,b)=>a!==b};
  return {id, label:label || id, value:known ? value : null, threshold:known ? threshold : null, operator,
    satisfied:known && operations[operator] ? operations[operator](value, threshold) : null,
    gap:known ? Number((value-threshold).toFixed(6)) : null, updatedAt:updatedAt || null, source:source || null};
}

// This is a view of the original signal journal. State changes append observations
// to that same journal and retain the original trigger and signal identity.
function createOpportunityRadar({root, clock=Date.now, canWrite=()=>false}={}) {
  let loadedDay=null, entries=new Map(), latestQuotes=new Map(), error=null;
  function restore(day) {
    if (loadedDay === day) return;
    loadedDay=day; entries=new Map(); latestQuotes=new Map(); error=null;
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
            if(!old||(saved.revision||0)>(old.revision||0))entries.set(entryKey(saved),saved);
          }
        }
      }
    } catch { error='原信号档案部分不可读，覆盖待核验'; }
  }
  function commit(next, quote) {
    if(!canWrite())return;
    const row=evidence.createProductionSignalEvidence({code:next.code,type:'机会雷达状态',recordKind:'observation',
      triggerAt:next.observedAt,capturedAt:clock(),strategyVersion:next.strategyVersion||'original-candidate-observation',
      supersedes:next.rootSignalId,quote:quote||{},conditions:[],inputs:{metrics:{opportunityRadar:next}},
      risk:{invalidWhen:next.invalidWhen||'原条件失效、证据撤回或过期时停止确认'},
      supportingReasons:next.support,opposingReasons:next.opposition});
    journal.appendEvidence(root,row,{clock});
    entries.set(entryKey(next),next);
  }
  function observe({signals=[],candidates=[],quotes=[],newsReview=()=>({status:'unknown'}),now=clock()}={}) {
    const day=dayOf(now);restore(day);
    const byQuote=new Map(),duplicates=new Set();
    for(const quote of quotes){if(byQuote.has(quote?.code))duplicates.add(quote.code);else byQuote.set(quote?.code,quote);}
    const sources=new Map();
    for(const row of candidates)if(/^\d{6}$/.test(row?.code)&&row.conditionEvidence?.length) sources.set('public:'+row.code,{...row,publicMarketDiscovery:true,waiting:true});
    for(const signal of [...signals].reverse())if((publicSignals([signal]).length||signal.watchCondition&&signal.evidenceArchiveStatus==='archived')&&dayOf(signal.ts)===day) sources.set(entryKey(signal),signal);
    for(const [key,old] of entries)if(!sources.has(key))sources.set(key,{...old,restored:true});
    for(const [key,source] of sources) {
      const code=source.code,old=entries.get(key),quote=byQuote.get(code),rawTime=source.ts||source.quoteAt;
      if(!old&&(!Number.isSafeInteger(rawTime)||rawTime>now||dayOf(rawTime)!==day||!finite(source.price)||source.price<=0))continue;
      if(quote)latestQuotes.set(code,quote);
      const rawConditions=source.conditionEvidence||old?.rawConditions||[];
      const use=quoteUseEligibility(quote||{},now),conditions=rawConditions.map(c=>conditionView(c,now));
      const recentTrigger=Number.isSafeInteger(source.ts)&&now-source.ts<=15000;
      if(source.watchCondition&&use.canNotify&&source.watchCondition.expiresAt>now){
        const c=conditions.find(c=>c.id==='user-price');
        if(c)Object.assign(c,{value:quote.price,updatedAt:use.quoteAt,satisfied:source.watchCondition.direction==='above'?quote.price>=source.watchCondition.price:quote.price<=source.watchCondition.price,gap:Number((quote.price-source.watchCondition.price).toFixed(6))});
      }
      const confirmed=conditions.length?conditions.every(c=>c.satisfied===true&&now-c.updatedAt<=15000):recentTrigger;
      const review=newsReview({code,name:source.name},now);
      const invalid=source.retracted===true||source.status==='withdrawn'||review.status==='blocked'||source.watchCondition?.state==='waiting'||
        source.watchCondition?.expiresAt<=now||(old?.kind==='invalid'&&(!source.signalId||old.signalIds.includes(source.signalId)));
      const first=old?.firstDiscoveredAt||rawTime;
      const kind=invalid?'invalid':duplicates.has(code)?'conflict':!use.canNotify?'unknown':source.waiting||source.watchCondition?.state==='near'||!confirmed?'waiting':'observed';
      const categories=invalid?['已失效','风险警报']:source.watchCondition?.state==='near'?['即将触发']:source.waiting?['提前观察']:['刚刚发现'];
      if(/大单|流入/.test(source.type||''))categories.push('资金异动');
      if(/趋势/.test(source.type||''))categories.push('信号增强');
      const support=[...new Set([...(old?.support||[]),source.logic,source.msg].filter(Boolean))].slice(0,12);
      const opposition=[source.risk,invalid?'原新闻避险或信号撤回已触发':null,review.status==='unknown'?'当前新闻证据待核验':null].filter(Boolean);
      const rootSignalId=old?.rootSignalId||source.signalId||hash(['original-candidate',code,first,source.strategyVersion,source.conditionEvidence]);
      const previousIds=old?.signalIds||[];
      const signalIds=[...new Set([...previousIds,source.signalId].filter(Boolean))];
      const signature=hash([kind,source.signalId||old?.signalIds?.at(-1)||null,conditions.map(c=>[c.id,c.satisfied]),review.status]);
      if(old?.signature===signature)continue;
      if(old?.kind==='invalid'&&invalid&&(!source.signalId||old.signalIds.includes(source.signalId)))continue;
      const current=use.canNotify&&!duplicates.has(code)?quote.price:null;
      const next={version:1,revision:(old?.revision||0)+1,code,name:source.name||old?.name||code,rootSignalId,signalIds,signature,publicMarketDiscovery:source.publicMarketDiscovery===true,watchCondition:source.watchCondition||old?.watchCondition||null,
        firstDiscoveredAt:first,firstPrice:old?.firstPrice||source.price,firstQuoteAt:old?.firstQuoteAt||source.quoteAt,
        firstSource:old?.firstSource||source.quoteSource,observedAt:now,lastConfirmedAt:kind==='observed'?now:old?.lastConfirmedAt||null,
        invalidAt:invalid?(old?.invalidAt||now):null,kind,categories,stage:invalid?'失效':kind==='waiting'?'等待确认':'原条件确认',
        strategyVersion:source.strategyVersion||old?.strategyVersion||null,sector:source.sector||old?.sector||null,
        support,opposition,unknown:['策略收益尚待实证',...(!use.canNotify?['当前行情不可用于确认']:[]),...(conditions.some(c=>c.satisfied===null)?['部分原条件缺少原值']:[])],
        invalidWhen:source.invalidWhen||old?.invalidWhen||null,rawConditions:source.conditionEvidence||old?.rawConditions||[],conditions,
        history:[...(old?.history||[]),{at:now,kind,signalId:source.signalId||rootSignalId,quoteAt:use.quoteAt,price:current}].slice(-100)};
      const priorChecks=new Map((old?.conditions||[]).map(c=>[c.id,c]));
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
      try{commit(next,quote);}catch{error='状态未保存，原记录保留';}
    }
  }
  function view({day,quotes=[],publicOnly=true,now=clock(),monitor=null,listing=null,pushes=[],queue=null}={}) {
    restore(day);
    const byCode=new Map(),conflicts=new Set();
    for(const q of quotes){if(byCode.has(q.code))conflicts.add(q.code);else byCode.set(q.code,q);}
    for(const [code,q] of latestQuotes)if(!byCode.has(code)||q.quoteAt>byCode.get(code).quoteAt)byCode.set(code,q);
    const projected=[...entries.values()].filter(row=>!publicOnly||row.publicMarketDiscovery===true).map(row=>{
      const q=byCode.get(row.code),use=quoteUseEligibility(q||{},now),fresh=use.canNotify&&!conflicts.has(row.code)&&dayOf(use.quoteAt)===day;
      const price=fresh?q.price:null;
      const watch=row.watchCondition,watchConfirmed=watch&&watch.expiresAt>now&&fresh&&
        (watch.direction==='above'?price>=watch.price:price<=watch.price);
      const currentConfirmed=watch?watchConfirmed:now-row.lastConfirmedAt<=15000;
      const kind=row.kind==='invalid'||watch&&watch.expiresAt<=now?'invalid':fresh?(row.kind==='observed'&&!currentConfirmed?'waiting':row.kind):'unknown';
      const conditions=row.conditions.map(c=>watch&&fresh&&c.id==='user-price'?{...c,value:price,updatedAt:use.quoteAt,source:use.quoteSource,
        gap:Number((price-watch.price).toFixed(6)),satisfied:watch.direction==='above'?price>=watch.price:price<=watch.price}:c);
      const notifications=pushes.filter(p=>(p.signalRefs||p.extra?.signalRefs||[]).some(ref=>row.signalIds.includes(ref.signalId)));
      return {...row,kind,stage:kind==='invalid'?'失效':kind==='waiting'?'等待确认':row.stage,conditions,currentPrice:price,currentQuoteAt:fresh?use.quoteAt:null,currentQuoteSource:fresh?use.quoteSource:null,currentDayChangePct:fresh&&Number.isFinite(q.pct)?q.pct:null,
        changeSinceDiscoveryPct:price===null?null:Number(((price/row.firstPrice-1)*100).toFixed(3)),
        currentValid:kind==='observed'&&fresh&&currentConfirmed,canTrade:false,probability:null,performanceScope:'observed-price-change-only',
        maxFavorablePct:null,maxAdversePct:null,extremaReason:'完整后续价格路径尚未取得',
        notifications:notifications.map(p=>{const n=require('../core/notification-delivery-view').projectPushLogDelivery(p);return {at:p.ts,status:n.deliveryLabel,id:p.id||null,receiverConfirmed:n.receiverConfirmed};}),
        waiting:conditions.filter(c=>c.satisfied!==true),timeInObservationMs:now-row.firstDiscoveredAt};
    }).sort((a,b)=>(b.kind==='invalid')-(a.kind==='invalid')||b.observedAt-a.observedAt);
    const merged=new Map();
    for(const row of projected){
      const old=merged.get(row.code);
      if(!old){merged.set(row.code,row);continue;}
      const first=old.firstDiscoveredAt<=row.firstDiscoveredAt?old:row;
      merged.set(row.code,{...old,firstDiscoveredAt:first.firstDiscoveredAt,firstPrice:first.firstPrice,firstQuoteAt:first.firstQuoteAt,firstSource:first.firstSource,
        sourceConclusions:[...(old.sourceConclusions||[{rootSignalId:old.rootSignalId,kind:old.kind}]),{rootSignalId:row.rootSignalId,kind:row.kind}],
        signalIds:[...new Set([...old.signalIds,...row.signalIds])],support:[...new Set([...old.support,...row.support])],
        opposition:[...new Set([...old.opposition,...row.opposition])],conditions:[...old.conditions,...row.conditions]});
    }
    const sectors=new Map();
    for(const row of merged.values())if(row.sector){const peers=sectors.get(row.sector)||[];peers.push(row.code);sectors.set(row.sector,peers);}
    const items=[...merged.values()].map(row=>({...row,peerCount:row.sector?sectors.get(row.sector).length:null,
      peerCodes:row.sector?sectors.get(row.sector).filter(code=>code!==row.code):[]}));
    return {schemaVersion:1,day,items,total:items.length,categories:CATEGORIES,error,
      scope:'original-journal-observed-candidates',status:error?'partial':items.length?'observed':'not-yet-observed',
      system:{monitor,listing,lastSuccessfulScanAt:monitor?.checkedAt||null,queue,unreadCount:null,unreadReason:'原接收端已读证据尚未取得'},canTrade:false};
  }
  function watchState(code){restore(dayOf(clock()));const row=entries.get('private:'+code);return row?.watchCondition||null;}
  return {observe,view,watchState};
}
module.exports={createOpportunityRadar,conditionView,CATEGORIES};
