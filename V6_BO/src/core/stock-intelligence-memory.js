'use strict';
// Historical frequencies and immutable research decisions, never execution scores.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {detectPatterns}=require('../strategy/a-share-patterns');
const {readBoundedJson}=require('./bounded-evidence-json');
const {hasQuoteConflict}=require('../strategy/feed-quality');
const VERSION='stock-trend-momentum20-eod-v2',MAX_EVENTS=500,MAX_FILE=512*1024;
const flags={researchOnly:true,verifiedLive:false,canTrade:false,canNotify:false};
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const stamp=x=>{const t=typeof x==='number'?x:typeof x==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(x)&&day(x.slice(0,10))&&+x.slice(11,13)<24&&+x.slice(14,16)<60&&+x.slice(17,19)<60?Date.parse(x):NaN;return Number.isSafeInteger(t)&&t>0&&t<8640000000000000?t:NaN;};
const closeAt=d=>Date.parse(d+'T15:00:00+08:00');
const researchAt=d=>Date.parse(d+'T16:00:00+08:00');
const endAt=d=>Date.parse(d+'T23:59:59.999+08:00');
const chinaDay=t=>new Date(t+8*3600000).toISOString().slice(0,10);
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
function canonical(x){if(Array.isArray(x))return x.map(canonical);if(x&&typeof x==='object')return Object.fromEntries(Object.keys(x).sort().filter(k=>x[k]!==undefined).map(k=>[k,canonical(x[k])]));return x;}
const encode=x=>JSON.stringify(canonical(x));
const hash=x=>crypto.createHash('sha256').update(encode(x)).digest('hex');
function calendar(dates){if(!Array.isArray(dates)||dates.length<2||dates.length>1000||dates.some((d,i)=>!day(d)||(i&&d<=dates[i-1])))throw Error('需要明确、递增且无重复的交易日历');return new Map(dates.map((d,i)=>[d,i]));}
// Reject adverse provenance before reducing inputs to the memory schema.
const adverseHistoryEvidence=row=>row!=null&&typeof row==='object'&&(
 hasQuoteConflict(row)||['retracted','withdrawn','revoked','superseded','invalidated','expired','mock','fixture','simulated','synthetic','testSample'].some(k=>Object.hasOwn(row,k)&&row[k]!==false)||
 ['retractedAt','withdrawnAt','revokedAt','invalidatedAt','supersededAt','expiredAt'].some(k=>row[k]!=null)||
 ['status','evidenceStatus','quoteStatus','qualityStatus','mode'].some(k=>typeof row[k]==='string'&&/^(?:conflict|conflicting|retracted|withdrawn|revoked|superseded|invalidated|expired|simulated|simulation|synthetic|mock|fixture)$/i.test(row[k].trim())));
const adverseHistoryRow=row=>[row,row?.quality,row?.feed].some(adverseHistoryEvidence);
function normalizeStock(stock){
 if(!stock||!/^\d{6}$/.test(String(stock.symbol||stock.code||''))||!Array.isArray(stock.bars)||stock.bars.length>500)throw Error('股票代码或历史上限无效');
 if(adverseHistoryRow(stock))throw Error('历史来源或研究证据存在冲突');
 const security=String(stock.symbol||stock.code);
 if(['symbol','code'].some(k=>stock[k]!=null&&stock[k]!==security))throw Error('历史证券身份不一致');
 const fields=['date','open','high','low','close','volume','amount','knownAt','statusKnownAt','suspended','tradable','isST','corporateAction','corporateActionKnownAt','priceBasis','limitUpPrice','limitReferencePrice','limitKnownAt','noPriceLimit','market','limitPct','ipoNoLimit'];
 let previous='';const bars=stock.bars.map(b=>{
  if(!b||!day(b.date)||b.date<=previous)throw Error('K线日期无效、重复或倒序');previous=b.date;
  if(['symbol','code'].some(k=>b[k]!=null&&b[k]!==security))throw Error('历史证券身份不一致');
  if(adverseHistoryRow(b)||
    ['closed','isClosed','complete','final'].some(k=>Object.hasOwn(b,k)&&b[k]!==true))throw Error('历史K线来源或完成状态存在冲突');
  if(!['open','high','low','close','volume'].every(k=>finite(b[k]))||Math.min(b.open,b.low,b.close)<=0||b.high<Math.max(b.open,b.close)||b.low>Math.min(b.open,b.close)||b.high<b.low||!Number.isSafeInteger(b.volume)||b.volume<0)throw Error('OHLCV无效');
  if(b.amount!=null&&(!finite(b.amount)||b.amount<0))throw Error('成交额无效');
  if(b.priceBasis!==undefined&&b.priceBasis!==stock.priceBasis)throw Error('价格口径不一致');
  if(b.source!==undefined&&b.source!==stock.source||b.provider!==undefined&&b.provider!==(stock.provider||stock.source))throw Error('历史提供者不一致');
  // Amount belongs to this dated bar and its knownAt, never today's snapshot.
  return Object.fromEntries(fields.filter(k=>b[k]!==undefined&&(k!=='amount'||b[k]!==null)).map(k=>[k,b[k]]));
 });
 return {symbol:String(stock.symbol||stock.code),name:String(stock.name||'').slice(0,64),source:typeof stock.source==='string'?stock.source.trim().slice(0,160):'',...(stock.provider?{provider:String(stock.provider).slice(0,160)}:{}),priceBasis:typeof stock.priceBasis==='string'?stock.priceBasis.trim().slice(0,80):'',observedAt:stock.observedAt??null,bars};
}
function interval(w,n){if(!n)return null;const z=1.95996398454,p=w/n,d=1+z*z/n,c=(p+z*z/(2*n))/d,r=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;return [Math.max(0,c-r),Math.min(1,c+r)];}
const laplace=(wins,n)=>(wins+1)/(n+2);
function estimate(samples,minSamples){const wins=samples.reduce((s,x)=>s+x.y,0),n=samples.length;return {status:n>=minSamples?'empirical-research':'insufficient-samples',probability:n>=minSamples?laplace(wins,n):null,samples:n,wins,confidenceInterval:n>=minSamples?interval(wins,n):null,confidenceLevel:.95,trainedThrough:samples.at(-1)?.targetDate||null,method:'laplace-conditional-frequency',sampleDependence:'same-stock daily observations may overlap'};}
// This is EOD research eligibility, never evidence of availability at the open.
// A later status/action correction becomes usable only when actually received.
function evidenceAt(b){return Math.max(stamp(b.knownAt),stamp(b.statusKnownAt),stamp(b.corporateActionKnownAt));}
function eligibleAt(b){
 if(!(b.volume>0&&b.suspended===false&&b.tradable===true&&b.isST===false&&b.corporateAction===false))return NaN;
 return Math.max(researchAt(b.date),evidenceAt(b));
}
function tradable(b,at){return eligibleAt(b)<=at;}
function limitLabel(b,basis,reference){
 const known=stamp(b.limitKnownAt),open=Date.parse(b.date+'T09:30:00+08:00');
 if(basis!=='unadjusted'||b.noPriceLimit!==false||!finite(b.limitUpPrice)||!finite(b.limitReferencePrice)||b.limitReferencePrice<=0||b.limitUpPrice<=b.limitReferencePrice||b.limitUpPrice/b.limitReferencePrice>1.5||b.high>b.limitUpPrice+.011||finite(reference)&&Math.abs(reference-b.limitReferencePrice)>.011||!finite(known)||known>open)return null;
 return Math.round(b.close*100)===Math.round(b.limitUpPrice*100)?1:0;
}
function stateAt(bars,i,cut,indices,eligible){
 if(i<20)return null;const rows=bars.slice(i-20,i+1),start=indices.get(rows[0].date);
 // bars passed the original close-time check. NaN eligibility must fail closed.
 if(rows.some((b,j)=>indices.get(b.date)!==start+j||!(eligible[i-20+j]<=cut)))return null;
 const ma=mean(rows.slice(1).map(b=>b.close));
 return (bars[i].close>=ma?'above':'below')+'-'+(bars[i].close>=bars[i-5].close?'up':'down');
}
/*! Numeric specialization of d3-array src/bisector.js left (24c015e).
Copyright 2010-2026 Mike Bostock

Permission to use, copy, modify, and/or distribute this software for any purpose
with or without fee is hereby granted, provided that the above copyright notice
and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
THIS SOFTWARE.
*/
// First subsequent decision that can see this outcome, even if evidence
// arrived out of target-date order. cuts are nondecreasing by normalizeStock.
function firstVisible(cuts,knownAt,lo){
 let hi=cuts.length;
 while(lo<hi){
  const mid=(lo+hi)>>>1;
  if(cuts[mid]<knownAt)lo=mid+1;
  else hi=mid;
 }
 return lo;
}
function causalStats(bars,states,labels,minSamples,asOf,currentState){
 const matured=[],oos=[],byState=new Map(),pending=[];
 const cuts=bars.map(b=>Math.min(asOf,endAt(b.date)));
 let count=0,wins=0;
 for(let i=20;i<bars.length;i++){
  for(const sample of pending[i]||[]){
   const group=byState.get(sample.state)||{count:0,wins:0};
   group.count++;group.wins+=sample.y;byState.set(sample.state,group);
   count++;wins+=sample.y;
  }
  const state=states[i],label=labels[i];
  if(!state||!label)continue;
  const group=byState.get(state);
  if(group&&group.count>=minSamples){
   oos.push({signalDate:bars[i].date,targetDate:label.targetDate,knownAt:label.knownAt,
    p:laplace(group.wins,group.count),baseline:laplace(wins,count),y:label.y});
  }
  // Keep signal order for trainedThrough, independent of receipt order.
  const sample={...label,state};
  matured.push(sample);
  const index=firstVisible(cuts,label.knownAt,i+1);
  if(index<cuts.length)(pending[index]??=[]).push(sample);
 }
 const current=currentState,usable=matured.filter(s=>s.knownAt<=asOf),selected=current?usable.filter(s=>s.state===current):[];
 const evaluated=oos.filter(s=>s.knownAt<=asOf);
 const brier=evaluated.length?mean(evaluated.map(s=>(s.p-s.y)**2)):null,baselineBrier=evaluated.length?mean(evaluated.map(s=>(s.baseline-s.y)**2)):null;
 return {...estimate(selected,minSamples),state:current,outOfSample:{evaluated:evaluated.length,brier,baselineBrier,brierSkill:baselineBrier>0?1-brier/baselineBrier:null,method:'rolling-prediction-before-next-session-label',prospective:false}};
}
function analyzeStockHistory(stock,{asOf=Date.now(),tradeDates,minSamples=20}={}){
 if(!Number.isSafeInteger(asOf)||asOf<=0||!Number.isSafeInteger(minSamples)||minSamples<20||minSamples>200)throw Error('决策时间或最少样本数无效');
 const indices=calendar(tradeDates),s=normalizeStock(stock),observed=stamp(s.observedAt),missing=[];
 if(!s.source)missing.push('MISSING_SOURCE');if(!s.priceBasis)missing.push('MISSING_PRICE_BASIS');
 if(!finite(observed)||observed>asOf)missing.push('MISSING_OR_FUTURE_OBSERVATION_TIME');
 if(s.bars.some(b=>b.priceBasis!==undefined&&b.priceBasis!==s.priceBasis))throw Error('价格口径不一致');
 if(s.bars.some(b=>!indices.has(b.date)))throw Error('K线日期不在显式交易日历');
 const bars=s.bars.filter(b=>finite(observed)&&observed<=asOf&&b.date<=chinaDay(asOf)&&closeAt(b.date)<=asOf&&finite(stamp(b.knownAt))&&stamp(b.knownAt)<=Math.min(asOf,observed)&&stamp(b.knownAt)>=closeAt(b.date));
 if(s.bars.length!==bars.length)missing.push('UNAVAILABLE_OR_UNCLOSED_BARS_EXCLUDED');
 const eligible=bars.map(eligibleAt);
 const states=bars.map((b,i)=>missing.some(x=>x!=='UNAVAILABLE_OR_UNCLOSED_BARS_EXCLUDED')?null:stateAt(bars,i,Math.min(asOf,observed,endAt(b.date)),indices,eligible));
 const directionLabels=bars.map((b,i)=>{const next=bars[i+1];return next&&indices.get(next.date)===indices.get(b.date)+1&&tradable(b,Math.min(asOf,observed))&&tradable(next,Math.min(asOf,observed))?{y:next.close>b.close?1:0,targetDate:next.date,knownAt:Math.max(evidenceAt(b),evidenceAt(next))}:null;});
 const limitLabels=directionLabels.map((label,i)=>{if(!label)return null;const y=limitLabel(bars[i+1],s.priceBasis,bars[i].close);return y===null?null:{...label,y};});
 // A newly received prior-session bar may inform a decision made now. It must
 // still never manufacture the formation that was unavailable on that old day.
 const currentState=missing.some(x=>x!=='UNAVAILABLE_OR_UNCLOSED_BARS_EXCLUDED')||!bars.length?null:stateAt(bars,bars.length-1,Math.min(asOf,observed),indices,eligible);
 const last=bars.at(-1),direction=causalStats(bars,states,directionLabels,minSamples,asOf,currentState),limitUp=causalStats(bars,states,limitLabels,minSamples,asOf,currentState);
 const nextSession=last?tradeDates[indices.get(last.date)+1]||null:null;
 const patterns=detectPatterns({...s,bars});
 const currentFormation={status:patterns.usable?'price-only-unverified':'insufficient-price-evidence',date:last?.date||null,availableAt:bars.length?Math.max(...bars.map(b=>stamp(b.knownAt))):null,historicalEligible:currentState!=null,patterns,...flags};
 return {schemaVersion:1,mode:'stock-history-intelligence',featureVersion:VERSION,...flags,symbol:s.symbol,asOf,source:s.source,priceBasis:s.priceBasis,lastBarDate:last?.date||null,targetDate:nextSession,tradeDates:[...tradeDates],minSamples,
  coverage:{provided:s.bars.length,closedKnown:bars.length,eligibleFormationStates:states.filter(Boolean).length,missing,latestFormationUsable:currentState!=null},
  evidenceProtocol:'post-close-research-v2',currentFormation,patterns,direction,limitUp,
  uncertainty:'历史条件频率与Wilson区间；同股样本相关，非统计独立认证。样本不足不输出概率。',
  limitations:['方向标签为下个明确交易日收盘相对本日收盘，不是可成交净收益','涨停标签仅使用未复权价格和逐日预先已知的涨停价/参考价','当前市场、情绪、板块和资金上下文不回填历史样本'],inputFingerprint:hash(s)};
}
function safePath(value){
 if(typeof value!=='string'||!path.isAbsolute(value)||value.includes('\0'))throw Error('存储需要私有绝对路径');
 const full=path.resolve(value);if(full===path.parse(full).root||full.split(path.sep).includes('public'))throw Error('禁止公开存储路径');
 let current=path.parse(full).root;for(const part of full.slice(current.length).split(path.sep).filter(Boolean)){current=path.join(current,part);try{if(fs.lstatSync(current).isSymbolicLink())throw Error('存储路径禁止符号链接');}catch(e){if(e.code!=='ENOENT')throw e;}}
 return full;
}
function readEvents(root,symbol){
 if(!/^\d{6}$/.test(String(symbol)))throw Error('股票代码无效');
 const dir=safePath(path.join(safePath(root),String(symbol)));if(!fs.existsSync(dir))return [];
 // Only published numbered files are evidence. A killed writer may leave its
 // strictly named unpublished temporary file; that cannot hide a committed chain.
 const names=fs.readdirSync(dir).filter(n=>n!=='.lock'&&!/^\d{6}\.json\.[a-f0-9]{16}\.tmp$/.test(n));if(names.length>MAX_EVENTS||names.some(n=>!/^\d{6}\.json$/.test(n)))throw Error('历史事件目录损坏或超过上限');
 let previousHash=null,previousDecision=0,previousRecorded=0,total=0;
 const statOptions={bigint:true},identityFields=['dev','ino','mode','nlink','size','mtimeNs','ctimeNs'];
 return names.sort().map((name,i)=>{
  if(name!==String(i+1).padStart(6,'0')+'.json')throw Error('历史链缺失');const file=safePath(path.join(dir,name));
  // Reject special files BEFORE opening, bound the read, and reuse
  // the original evidence reader's UTF-8/descriptor/path identity checks.
  const expected=fs.lstatSync(file,statOptions),remaining=Math.min(MAX_FILE,128*1024*1024-total);
  if(!expected.isFile()||expected.size<=0n||expected.size>BigInt(remaining))throw Error('历史文件类型或大小无效');
  const event=readBoundedJson(file,{maxBytes:Number(expected.size),rejectPublic:true});
  const actual=fs.lstatSync(file,statOptions);
  if(identityFields.some(k=>expected[k]!==actual[k]))throw Error('历史文件在读取期间发生变化');
  total+=Number(expected.size);
  if(!event||typeof event!=='object'||Array.isArray(event))throw Error('历史链完整性校验失败');
  const {eventHash,...payload}=event,observed=stamp(event.stock?.observedAt);
  const invalidProbability=['direction','limitUp'].some(kind=>{
   const p=event.forecast?.[kind]?.probability;
   return p!==undefined&&p!==null&&(!finite(p)||p<0||p>1);
  });
  // Hash consistency is not source authenticity. Check the writer's
  // time/authority invariants again even for a re-sealed record.
  if(eventHash!==hash(payload)||event.schemaVersion!==1||event.revision!==i+1||event.previousHash!==previousHash||
   event.stock?.symbol!==String(symbol)||adverseHistoryRow(event.stock)||
   event.stock.code!=null&&event.stock.code!==String(symbol)||
   !Array.isArray(event.stock?.bars)||event.stock.bars.length>500||
   event.stock.bars.some(b=>!b||typeof b!=='object'||adverseHistoryRow(b)||
    ['symbol','code'].some(k=>b[k]!=null&&b[k]!==String(symbol))||
    b.source!==undefined&&b.source!==event.stock.source||
    b.provider!==undefined&&b.provider!==(event.stock.provider||event.stock.source)||
    b.priceBasis!==undefined&&b.priceBasis!==event.stock.priceBasis)||
   !Number.isSafeInteger(event.decisionAt)||event.decisionAt<=0||event.decisionAt<previousDecision||
   !Number.isSafeInteger(event.recordedAt)||event.recordedAt<event.decisionAt||event.recordedAt<previousRecorded||
   !finite(observed)||observed>event.decisionAt||Object.keys(flags).some(k=>event[k]!==flags[k])||invalidProbability)
   throw Error('历史链完整性校验失败：时点、来源或研究权限无效');
  previousHash=eventHash;previousDecision=event.decisionAt;previousRecorded=event.recordedAt;return event;
 });
}
function frozenOutcomes(events,asOf){
 const outcomes=[],scoredTargets=new Set(),pendingLimits=[],recoveredLimits=new Map();
 // Preserve the existing first-outcome scores. A second pass can fill only
 // an unresolved v2 limit label, without replacing any previously scored target.
 for(const recoverMissingLimit of [false,true])for(const frozen of recoverMissingLimit?pendingLimits:events){
  const f=frozen.forecast;if(!f||!f.targetDate)continue;
  const legacy=f.featureVersion==='stock-trend-momentum20-v1';
  if(!legacy&&f.featureVersion!==VERSION)continue;
  const targetKey=kind=>JSON.stringify([f.featureVersion,kind,f.targetDate,frozen.stock.source,frozen.stock.provider,frozen.stock.priceBasis]);
  if(recoverMissingLimit&&(legacy||!finite(f.limitUp?.probability)||scoredTargets.has(targetKey('limitUp'))))continue;
  if(legacy){
   if(f.lastBarDate!==chinaDay(frozen.decisionAt)||frozen.recordedAt>Math.min(endAt(f.lastBarDate),frozen.decisionAt+60000))continue;
  }else{
   const dates=f.tradeDates,index=Array.isArray(dates)?dates.indexOf(f.lastBarDate):-1,targetOpen=Date.parse(f.targetDate+'T09:30:00+08:00');
   // Genuine overnight/weekend decisions precede the next declared session.
   // Local publication time prevents a late historical import backdating one.
   if(index<0||dates[index+1]!==f.targetDate||!finite(targetOpen)||frozen.decisionAt<closeAt(f.lastBarDate)||frozen.decisionAt>=targetOpen||
      !Number.isSafeInteger(frozen.recordedAt)||frozen.recordedAt<frozen.decisionAt||frozen.recordedAt>=targetOpen||frozen.recordedAt>frozen.decisionAt+60000)continue;
  }
  const entry=frozen.stock.bars.find(b=>b.date===f.lastBarDate);if(!entry)continue;
  for(const later of events){
   if(later.revision<=frozen.revision||later.recordedAt<=frozen.recordedAt||later.decisionAt>asOf||later.stock.priceBasis!==frozen.stock.priceBasis||later.stock.source!==frozen.stock.source||later.stock.provider!==frozen.stock.provider)continue;
   if(!legacy&&(!Number.isSafeInteger(later.recordedAt)||later.recordedAt<later.decisionAt))continue;
   const b=later.stock.bars.find(b=>b.date===f.targetDate),known=b?(legacy?stamp(b.knownAt):evidenceAt(b)):NaN,observed=stamp(later.stock.observedAt);
   // Preserve an explicitly versioned historical protocol's reported score.
   // Its absence of an action-availability clock is disclosed, never upgraded
   // to v2 evidence or used by analyzeStockHistory's current training path.
   const eligible=b&&(legacy?(b.volume>0&&b.suspended===false&&b.tradable===true&&b.isST===false&&finite(stamp(b.statusKnownAt))&&stamp(b.statusKnownAt)<=Math.min(asOf,closeAt(b.date))&&b.corporateAction===false):tradable(b,Math.min(asOf,later.decisionAt,observed)));
   if(!b||!finite(known)||!finite(observed)||known>observed||known<=frozen.decisionAt||known>later.decisionAt||known>asOf||stamp(b.knownAt)<closeAt(b.date)||!eligible)continue;
   let recoveredHere=false;
   for(const kind of recoverMissingLimit?['limitUp']:['direction','limitUp']){
    const p=f[kind]?.probability,y=kind==='direction'?(b.close>entry.close?1:0):limitLabel(b,later.stock.priceBasis,entry.close);
    const key=targetKey(kind);
    if(!legacy&&!recoverMissingLimit&&kind==='limitUp'&&finite(p)&&y===null&&!scoredTargets.has(key))pendingLimits.push(frozen);
    // Re-saving context or correcting the same forecast is not a new outcome.
    // Keep every revision, but score the first frozen prediction once per target.
    if(finite(p)&&y!==null&&!scoredTargets.has(key)){
     const record={revision:frozen.revision,labelRevision:later.revision,kind,targetDate:b.date,probability:p,outcome:y,brier:(p-y)**2,knownAt:known,featureVersion:f.featureVersion,evidenceProtocol:legacy?'legacy-v1-action-clock-unproven':'post-close-research-v2',legacyEvidenceUnproven:legacy,researchOnly:true,canTrade:false};
     if(recoverMissingLimit){
      // Choose the earliest complete local receipt across unresolved forecasts,
      // then the first frozen revision. A later correction cannot take its place.
      const prior=recoveredLimits.get(key);
      if(!prior||record.labelRevision<prior.labelRevision||record.labelRevision===prior.labelRevision&&record.revision<prior.revision)recoveredLimits.set(key,record);
      recoveredHere=true;
     }else{scoredTargets.add(key);outcomes.push(record);}
    }
   }
   // Preserve the first eligible outcome for existing scores. Only an
   // as-yet-unscored v2 limit label can use a later complete receipt.
   if(!recoverMissingLimit||recoveredHere)break;
  }
 }
 return outcomes.concat([...recoveredLimits.values()].sort((a,b)=>a.labelRevision-b.labelRevision||a.revision-b.revision));
}
// Keep first-score compatibility unchanged. A separate revision review tells
// downstream knowledge readers when the original label is no longer current.
function reviewOutcomeEvidence(events,outcomes){
 const fields=['open','high','low','close','volume','suspended','tradable','isST','corporateAction','priceBasis','limitUpPrice','limitReferencePrice','noPriceLimit','market','limitPct','ipoNoLimit'];
 // Original availability clocks belong to label evidence, not just prices.
 // Equivalent ISO and millisecond representations are not a correction.
 const clockFields=['knownAt','statusKnownAt','corporateActionKnownAt','limitKnownAt'];
 const clockValue=v=>{if(v==null)return null;const n=stamp(v);return finite(n)?n:encode(v);};
 const byRevision=new Map(events.map(e=>[e.revision,e]));
 const key=(stock,date)=>JSON.stringify([stock.symbol,stock.source,stock.provider??null,stock.priceBasis,date]);
 const wanted=new Set(outcomes.map(o=>{const e=byRevision.get(o.labelRevision);return e?key(e.stock,o.targetDate):null;}));
 const history=new Map();
 for(const e of events)for(const b of e.stock.bars){const k=key(e.stock,b.date);if(!wanted.has(k))continue;
  const rows=history.get(k)||[];rows.push({event:e,bar:b});history.set(k,rows);
 }
 return outcomes.map(o=>{
  const frozen=byRevision.get(o.revision),label=byRevision.get(o.labelRevision),original=label?.stock.bars.find(b=>b.date===o.targetDate);
  const newer=label?(history.get(key(label.stock,o.targetDate))||[]).filter(x=>x.event.revision>label.revision):[];
  const changed=!!original&&newer.some(x=>fields.some(k=>!Object.is(x.bar[k]??null,original[k]??null))||clockFields.some(k=>!Object.is(clockValue(x.bar[k]),clockValue(original[k]))));
  const latest=newer.at(-1)?.event??label;
  return {kind:o.kind,targetDate:o.targetDate,forecastRevision:o.revision,labelRevision:o.labelRevision,
   forecastEventHash:frozen?.eventHash??null,originalLabelEventHash:label?.eventHash??null,latestLabelEventHash:latest?.eventHash??null,
   latestLabelRevision:latest?.revision??null,revisionConflictSeen:changed,
   currentEvidenceStatus:!original?'unknown':changed?'revised-observation-review-required':'original-label-retained-unverified',
   originalScorePreserved:true,canTrain:false,canTrade:false};
 });
}
function readStockMemory(root,symbol,{asOf=Date.now(),limit=100}={}){
 if(!Number.isSafeInteger(asOf)||asOf<=0||!Number.isSafeInteger(limit)||limit<1||limit>MAX_EVENTS)throw Error('历史查询上限或时间无效');
 const events=readEvents(root,symbol).filter(e=>e.decisionAt<=asOf&&e.recordedAt<=asOf),outcomes=frozenOutcomes(events,asOf);
 const summarize=records=>Object.fromEntries(['direction','limitUp'].map(kind=>{const rows=records.filter(o=>o.kind===kind);return [kind,{evaluated:rows.length,brier:rows.length?mean(rows.map(o=>o.brier)):null}];}));
 const legacy=outcomes.filter(o=>o.legacyEvidenceUnproven),current=outcomes.filter(o=>!o.legacyEvidenceUnproven),forwardValidation=summarize(outcomes);
 for(const kind of ['direction','limitUp'])Object.assign(forwardValidation[kind],{legacyEvaluated:legacy.filter(o=>o.kind===kind).length,newProtocolEvaluated:current.filter(o=>o.kind===kind).length,evidenceScope:'historical-protocol-compatibility-summary'});
 return {schemaVersion:1,mode:'stock-intelligence-memory',...flags,symbol:String(symbol),asOf,totalRevisions:events.length,revisions:events.slice(-limit),frozenPredictionOutcomes:outcomes,outcomeEvidenceReview:reviewOutcomeEvidence(events,outcomes),forwardValidation,legacyForwardValidation:summarize(legacy),newProtocolForwardValidation:summarize(current)};
}
function appendSnapshot(root,{stock,context={},forecast=null,decisionAt}={},assertCurrent){
 if(!Number.isSafeInteger(decisionAt)||decisionAt<=0||decisionAt>Date.now())throw Error('决策时点无效或位于未来');
 const s=normalizeStock(stock),observed=stamp(s.observedAt);if(!finite(observed)||observed>decisionAt||!s.source||!s.priceBasis)throw Error('历史来源、口径或原始采集时间缺失');
 if(encode(context).length>32768)throw Error('上下文超过上限');
 if(forecast){const calculated=analyzeStockHistory(s,{asOf:decisionAt,tradeDates:forecast.tradeDates,minSamples:forecast.minSamples});if(hash(forecast)!==hash(calculated))throw Error('冻结预测与历史输入不一致');forecast=calculated;}
 const privateRoot=safePath(root);fs.mkdirSync(privateRoot,{recursive:true,mode:0o700});
 if((fs.statSync(privateRoot).mode&0o077)!==0)throw Error('存储根目录必须为私有0700目录');
 const dir=safePath(path.join(privateRoot,s.symbol));fs.mkdirSync(dir,{recursive:true,mode:0o700});fs.chmodSync(dir,0o700);
 const events=readEvents(root,s.symbol),intakeHash=hash({stock:s,context,forecast,decisionAt});
  const same=events.find(e=>e.intakeHash===intakeHash);if(same){assertCurrent?.();return {revision:same.revision,eventHash:same.eventHash,reused:true,...flags};}
  if(events.length>=MAX_EVENTS||decisionAt<(events.at(-1)?.decisionAt||0))throw Error('历史达到上限或决策时点倒退');
  const recordedAt=Date.now();
  if(!Number.isSafeInteger(recordedAt)||recordedAt<decisionAt||recordedAt<(events.at(-1)?.recordedAt??0))throw Error('历史记录时钟倒退或无效');
  const payload={schemaVersion:1,...flags,revision:events.length+1,previousHash:events.at(-1)?.eventHash||null,intakeHash,recordedAt,decisionAt,stock:s,context,forecast},event={...payload,eventHash:hash(payload)},raw=encode(event);
  if(Buffer.byteLength(raw)>MAX_FILE)throw Error('历史快照超过大小上限');
  const file=path.join(dir,String(event.revision).padStart(6,'0')+'.json'),temp=file+'.'+crypto.randomBytes(8).toString('hex')+'.tmp';let dest;
  // Atomic no-overwrite publication is the compare-and-swap: concurrent writers
  // can build the same next revision, but only one may link it into the chain.
  // The loser gets EEXIST and can retry against the newly committed revision.
  try{dest=fs.openSync(temp,'wx',0o600);fs.writeFileSync(dest,raw);fs.fsyncSync(dest);fs.closeSync(dest);dest=undefined;assertCurrent?.();fs.linkSync(temp,file);}finally{if(dest!==undefined)fs.closeSync(dest);try{fs.unlinkSync(temp);}catch{}}
  const d=fs.openSync(dir,'r');try{fs.fsyncSync(d);}finally{fs.closeSync(d);}
  return {revision:event.revision,eventHash:event.eventHash,reused:false,...flags};
}
module.exports={analyzeStockHistory,appendSnapshot,readStockMemory,VERSION};
