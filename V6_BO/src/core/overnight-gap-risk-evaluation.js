'use strict';
/*
 * Independent next-day low-open risk evaluation. Research-only: no network,
 * orders, notifications, portfolio writes, and no changes to official
 * strategy weights or thresholds. The "next-day limit-up opportunity" model
 * (analysis.js:1150 nextDayLimitProb) is a separate, single logit scalar;
 * this module never converts an opportunity score into a risk score and never
 * folds a risk conclusion back into an opportunity score.
 *
 * All thresholds below are borrowed from already numbered evidence in the
 * original chain (stock-risk-evidence.mjs:621-623 显著低开, recognize.mjs:89
 * 竞价低开, dtl-nextbatch2-consumers.test.js:87/95 auctionGapPct /
 * maxFadeFromOpenPct). No new strategy weight, threshold or return is defined.
 */
const {QUOTE_NOTIFY_MAX_AGE_MS,quoteSourceIsLiveObservation,baseQuoteEligibility}=require('./quote-observation-view');
const {cacheAction}=require('./quote-publication-order');
const {projectAuctionIntradayWindows}=require('./market-mechanism-risk');
const CN_OFFSET=8*3600000;
const validCode=x=>typeof x==='string'&&/^(?:60|68|00|30)\d{4}$/.test(x);
const validDay=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&
 Number.isFinite(Date.parse(x+'T00:00:00Z'))&&
 new Date(Date.parse(x+'T00:00:00Z')).toISOString().slice(0,10)===x;
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const round=x=>finite(x)?Math.round(x*10000)/10000:null;
const dayOf=t=>new Date(t+CN_OFFSET).toISOString().slice(0,10);
const minuteOf=t=>{const d=new Date(t+CN_OFFSET);return d.getUTCHours()*60+d.getUTCMinutes()+d.getUTCSeconds()/60;};

const PHASES=Object.freeze(['pre-close','auction-0925','post-open']);
// Distinct, mutually exclusive move classes with their own reference price.
const CATEGORIES=Object.freeze({
 'overnight-gap-down':{basis:'prevClose',label:'隔夜低开'},
 'intraday-adverse':{basis:'openPrice',label:'开盘后不利波动'},
 'rebound':{basis:'spike.price',label:'低开/下探后反弹'}
});
// Single declared unit for the historically ambiguous `openGap` name.
// -3.5 means -3.5%; a fraction (-0.035) must enter through unifyOpenGap.
const OPEN_GAP_UNIT='percent';
const MAX_ABS_OPEN_GAP_PCT=21; // A-share ±20% price limit plus 1% tolerance.
const SIGNIFICANT_LOW_OPEN_PCT=-5; // stock-risk-evidence.mjs:623 显著低开(≤-5)
const ELEVATED_LOW_OPEN_PCT=-3;    // explicit 3% band named in the task book
const FLAGS=Object.freeze({researchOnly:true,canTrade:false,canNotify:false,
 certifiedLive:false,weightsChanged:false,probability:null});

function phaseCutoff(day,phase){
 const base=Date.parse(day+'T00:00:00+08:00');
 if(!Number.isFinite(base))return null;
 if(phase==='pre-close')return base+15*3600000;          // T15:00 close
 if(phase==='auction-0925')return base+9*3600000+26*60000; // T09:26 (566 min)
 return base+10*3600000;                                  // T10:00 intraday window
}
function phaseFloor(day,phase){
 const base=Date.parse(day+'T00:00:00+08:00');
 if(!Number.isFinite(base))return null;
 if(phase==='pre-close')return base;
 if(phase==='auction-0925')return base+9.25*3600000;     // T09:15 (555 min)
 return base+9.5*3600000;                                 // T09:30 (570 min)
}
function unknown(reason,extra={}){
 return {status:'insufficient-data',reason,phase:null,level:'unknown',
  category:null,openGapPct:null,openGapUnit:OPEN_GAP_UNIT,factors:{},
  evidenceClock:null,knownAt:null,evidence:null,
  riskTarget:'lowOpenNext',opportunityScoreInfluence:null,
  allowOpportunityUpgrade:false,thresholdsBasis:null,limitations:[],...FLAGS,...extra};
}
// Explicit-unit normalisation entry: an undeclared `openGap` is rejected rather
// than guessed. This is the single place where percent/fraction is reconciled.
function unifyOpenGap(value,unit){
 if(!finite(value))return null;
 if(unit==='percent')return Math.abs(value)<=MAX_ABS_OPEN_GAP_PCT?round(value):null;
 if(unit==='fraction')return Math.abs(value*100)<=MAX_ABS_OPEN_GAP_PCT?round(value*100):null;
 return null;
}
function clockValid(t,day,phase,asOf){
 if(!Number.isSafeInteger(t)||t<=0||t>8640000000000000-CN_OFFSET||dayOf(t)!==day)return false;
 const floor=phaseFloor(day,phase),cutoff=phaseCutoff(day,phase);
 if(t<floor||t>cutoff||phase==='auction-0925'&&t===cutoff)return false;
 return !Number.isSafeInteger(asOf)||t<=asOf;
}

// A single post-open tick can prove an adverse move against the open, but
// cannot prove the session minimum or a reversal from a volume spike. Verify
// those declarations against the existing minute-window producer, not scores.
function postMovement(source, factors, tradeDate){
 const {price,open,windowRows:rows}=source;
 const tickMove=(price/open-1)*100;
 if(!finite(tickMove))return null;
 let fade=Math.min(0,tickMove),reversal=null;
 if(rows!==undefined){
  const lastMinute=Math.floor(minuteOf(source.quoteAt));
  if(!Array.isArray(rows)||rows.length!==lastMinute-570+1||
     rows.at(-1)?.price!==price)return null;
  for(let i=0;i<rows.length;i++){
   const r=rows[i];
   if(!r||r.symbol!==source.code||r.date!==tradeDate||r.quoteSource!==source.quoteSource||
      r.minute!==570+i||r.phase!==(i===0?'open':'minute')||r.prevClose!==source.preClose||
      !quoteSourceIsLiveObservation(r)||r.halt||r.suspended||
      !clockValid(r.knownAt,tradeDate,'post-open',source.knownAt))return null;
  }
  const result=projectAuctionIntradayWindows(rows,{thresholds:{volumeSpikeMultiple:source.volumeSpikeMultiple}});
  const row=result.symbols[0];
  if(!row||row.openPrice!==open||!finite(row.maxFadeFromOpenPct))return null;
  fade=row.maxFadeFromOpenPct;
  reversal=row.reversalAfterSpikePct;
 }
 for(const input of [source,factors]){
  for(const [key,value] of [['maxFadeFromOpenPct',fade],['reversalAfterSpikePct',reversal]]){
   if(input[key]==null)continue;
   if(!rows||!finite(input[key])||!finite(value)||round(input[key])!==round(value))return null;
  }
 }
 return {fade,reversal};
}

function evaluateOvernightGapRisk({code,tradeDate,asOf,phase='pre-close',prevClose,
 openPrice,openGap,openGapPct,openGapUnit,knownAt,factors={},auctionEvidence,
 postOpenEvidence,announcements,previous}={}){
 if(!validCode(code)||!validDay(tradeDate)||!Number.isSafeInteger(asOf)||
    asOf<=0||asOf>8640000000000000-CN_OFFSET||dayOf(asOf)!==tradeDate||
    !PHASES.includes(phase))return unknown('invalid-clock-security-or-phase',{code:code??null,tradeDate:tradeDate??null});
 if(!finite(prevClose)||prevClose<=0)return unknown('缺少独立核验的前收盘价',{code,tradeDate,phase});
 const cutoff=phaseCutoff(tradeDate,phase);
 if(cutoff===null)return unknown('invalid-phase-cutoff',{code,tradeDate,phase});
 // Future functions are rejected before any risk fact is admitted.
 if(phase!=='pre-close'&&!clockValid(asOf,tradeDate,phase,asOf))
  return unknown('评估不在本阶段时段内',{code,tradeDate,phase});
 if(!Number.isSafeInteger(knownAt)||!clockValid(knownAt,tradeDate,phase,asOf)||
    knownAt>asOf)return unknown('已知时点超出该阶段允许窗口或晚于评估时刻',{code,tradeDate,phase});
 if(previous&&PHASES.indexOf(previous.phase)>=PHASES.indexOf(phase))
  return unknown('阶段不得回退或重复迁移',{code,tradeDate,phase});
 if(previous&&Number.isSafeInteger(previous.knownAt)&&previous.knownAt>knownAt)
  return unknown('证据时钟不得倒退',{code,tradeDate,phase});
 const reject=reason=>unknown(reason,{code,tradeDate,phase,knownAt,evidenceClock:knownAt});
 const sessions=require('./learning-outcome-integrity');
 if(!sessions.tradeDay(tradeDate))return reject('非已核交易日');
 if(previous&&(previous.code!==code||!PHASES.includes(previous.phase)||!validDay(previous.tradeDate)||!Number.isSafeInteger(previous.knownAt)||!clockValid(previous.knownAt,previous.tradeDate,previous.phase,knownAt)||
    (previous.phase==='pre-close'?sessions.nextDay(previous.tradeDate)!==tradeDate:previous.tradeDate!==tradeDate)))
  return reject('证券或阶段交易日不一致');
 if(!factors||typeof factors!=='object'||Array.isArray(factors))return reject('缺有效因子');
 // There is no calibrated pre-close predictor. Never import the following day's outcomes.
 if(phase==='pre-close')return reject('收盘阶段没有经过验证的前夜预测，不得默认低风险，仅保留观察时钟');
 if(openGap!=null&&openGapPct!=null)return reject('重复缺口声明');
 if(phase==='auction-0925'&&(openPrice!=null||factors.maxFadeFromOpenPct!=null||factors.reversalAfterSpikePct!=null))
  return reject('竞价阶段不得使用连续交易数据');
 const source=phase==='auction-0925'?auctionEvidence:postOpenEvidence;
 if(!source||source.code!==code||source.preClose!==prevClose||
    source.day!=null&&source.day!==tradeDate||
    source.eastmoneyMarketId!=null&&source.eastmoneyMarketId!==(code.startsWith('6')?1:0)||
    source.sourceAt!=null&&(!Number.isSafeInteger(source.sourceAt)||source.sourceAt<source.quoteAt||source.sourceAt>source.receivedAt)||
    !['eastmoney','tencent'].includes(source.quoteSource)||source.suspended||source.halt||
    !quoteSourceIsLiveObservation(source)||source.tradeDate!=null&&source.tradeDate!==tradeDate||
    source.knownAt!=null&&(!Number.isSafeInteger(source.knownAt)||source.knownAt<source.receivedAt||source.knownAt>knownAt)||
    !clockValid(source.quoteAt,tradeDate,phase,asOf)||!clockValid(source.receivedAt,tradeDate,phase,asOf)||
    source.quoteAt>source.receivedAt||source.receivedAt>knownAt)return reject('缺同股、同阶段原始报价和接收证据');
 if(phase==='auction-0925'&&minuteOf(source.quoteAt)<565)
  return reject('竞价原始时点/采集时点不可信');
 if(asOf-source.quoteAt>QUOTE_NOTIFY_MAX_AGE_MS)return reject('原始报价已过即时使用期');
 // Keep the actual opening field and positive auction turnover required by
 // auctionSourceRows. A copied phase tag is not a substitute for those fields.
 if(phase==='auction-0925'&&(source.open!==source.price||!finite(source.amount)||source.amount<=0||
    !finite(source.volume)||source.volume<=0))
  return reject('开盘撮合价与原始开盘价冲突');
 if(phase==='auction-0925'&&source.auctionEvidenceKind!=='provider-opening-field-before-continuous')
  return reject('缺开盘撮合证据');
 const observedOpen=phase==='auction-0925'?source.price:source.open;
 if(!finite(observedOpen)||observedOpen<=0||phase==='post-open'&&(observedOpen!==openPrice||
    source.receivedAt>source.knownAt||!finite(source.price)||source.price<=0||!finite(source.volume)||source.volume<=0))
  return reject('缺真实开盘或承接记录');
 // The vendor's reported daily change describes the current tick, not the
 // opening price after 09:30. Apply the same two-decimal reconciliation as
 // the declared gap; an optional missing range does not imply a zero range.
 if((source.priceConflict!=null&&source.priceConflict!==false)||
    (source.pct!=null&&(!finite(source.pct)||Math.abs((source.price/prevClose-1)*100-source.pct)>0.00500001))||
    (source.high!=null&&(!finite(source.high)||source.high<Math.max(source.price,observedOpen)))||
    (source.low!=null&&(!finite(source.low)||source.low<=0||source.low>Math.min(source.price,observedOpen))))
  return reject('同一报价的涨跌幅或高低价与开盘、现价和前收不一致');
 if(previous?.phase==='auction-0925'&&previous.status==='evaluated'&&
    (previous.evidence?.observedOpen!==observedOpen||previous.evidence?.prevClose!==prevClose))
  return reject('竞价与开盘后证据的开盘价或前收不一致');
 const actual=(observedOpen-prevClose)/prevClose*100;
 if(!finite(actual)||Math.abs(actual)>MAX_ABS_OPEN_GAP_PCT)return reject('开盘缺口超出有效范围');
 // Unit reconciliation: a bare `openGap` without an explicit unit is ambiguous.
 let gap=null;
 if(openGapPct!==undefined&&openGapPct!==null){
  if(!finite(openGapPct)||openGapUnit!==undefined&&openGapUnit!==OPEN_GAP_UNIT||
     Math.abs(openGapPct)>MAX_ABS_OPEN_GAP_PCT)
   return unknown('openGapPct 单位声明或范围无效',{code,tradeDate,phase});
  gap=round(openGapPct);
 }else if(openGap!==undefined&&openGap!==null){
  gap=unifyOpenGap(openGap,openGapUnit);
  if(gap===null)return unknown('openGap 缺少显式单位声明或超出合理范围',{code,tradeDate,phase});
 }
 if(phase!=='pre-close'&&gap===null&&openGapPct!==undefined&&openGapPct===null)
  return unknown('竞价/开盘后阶段缺少真实竞价缺口',{code,tradeDate,phase});
 if(gap===null||Math.abs(actual-gap)>0.00500001)return reject('开盘缺口与原价不一致');
 gap=round(actual);
 const f={};
 const TEXT_FACTORS=new Set(['firstSealTime','lastSealTime','announcementType']);
 for(const [key,value] of Object.entries(factors)){
  if(value===undefined||value===null)continue;
  if(TEXT_FACTORS.has(key)){
   if(typeof value!=='string'||value.length>64)return unknown('时间/公告因子格式无效：'+key,{code,tradeDate,phase});
   f[key]=value;continue;
  }
  if(!finite(value))return unknown('风险因子必须为有限数或缺失：'+key,{code,tradeDate,phase});
  f[key]=round(value);
 }
 // Announcements are time-known risk facts only, never an opportunity bonus.
 const notices=Array.isArray(announcements)?announcements.filter(a=>a&&
  Number.isSafeInteger(a.publishedAt)&&a.publishedAt>0&&Number.isSafeInteger(a.knownAt)&&
  a.publishedAt<=a.knownAt&&a.knownAt<=knownAt&&typeof a.id==='string'&&a.id.trim()&&
  // Keep market-wide notices. An explicitly different issuer, withdrawn
  // notice or a later receipt cannot be evidence for this evaluation.
  [a.code,a.symbol,a.secCode].every(v=>v==null||v===code)&&
  (a.securities==null||Array.isArray(a.securities)&&(a.securities.length===0||a.securities.includes(code)))&&
  [a.receivedAt,a.recordedAt,a.firstKnownAt,a.availableAt].every(t=>t==null||
   Number.isSafeInteger(t)&&t>=a.publishedAt&&t<=knownAt)&&
  ['withdrawn','revoked','superseded','retracted','invalidated','conflict'].every(k=>
   (a[k]==null||a[k]===false)&&(a[k+'At']==null||Number.isSafeInteger(a[k+'At'])&&a[k+'At']>knownAt))&&
  !/^(withdrawn|revoked|superseded|retracted|invalidated|conflict)$/i.test(String(a.status??'').trim())&&
  typeof a.source==='string'&&a.source.trim()).slice(0,10):[];
 if(announcements!=null&&(!Array.isArray(announcements)||notices.length!==announcements.length))
  return unknown('公告时点或来源不可信',{code,tradeDate,phase});
 if(auctionEvidence!==undefined&&auctionEvidence!==null){
  const a=auctionEvidence;
  if(phase!=='auction-0925'||!Number.isSafeInteger(a.quoteAt)||
     !Number.isSafeInteger(a.receivedAt)||a.quoteAt>a.receivedAt||
     a.receivedAt>knownAt||a.quoteAt>knownAt||
     !clockValid(a.quoteAt,tradeDate,phase,asOf)||
     !clockValid(a.receivedAt,tradeDate,phase,asOf)||
     minuteOf(a.quoteAt)<565||minuteOf(a.quoteAt)>=566)
   return unknown('竞价原始时点/采集时点不可信',{code,tradeDate,phase});
 }
 if(postOpenEvidence!==undefined&&postOpenEvidence!==null){
  const p=postOpenEvidence;
  if(phase!=='post-open'||!Number.isSafeInteger(p.knownAt)||
     p.knownAt>knownAt||!clockValid(p.knownAt,tradeDate,phase,asOf)||
     !finite(openPrice)||openPrice<=0)
   return unknown('开盘后承接证据或开盘价不可信',{code,tradeDate,phase});
 }
 // Three mutually exclusive move classes, each measured against its own basis.
 let category=null;
 const movement=phase==='post-open'?postMovement(source,f,tradeDate):null;
 if(phase==='post-open'&&!movement)return reject('承接原始价格或分钟窗口不足以核实波动因子');
 const maxFade=movement?.fade??null,reversal=movement?.reversal??null;
 if(reversal!==null&&finite(reversal)&&reversal>0)category='rebound';
 else if(maxFade!==null&&finite(maxFade)&&maxFade<0)category='intraday-adverse';
 else if(gap!==null&&gap<0)category='overnight-gap-down';
 // A previous-day (or any) evaluation without a real auction gap and without
 // an observed adverse/rebound move is evidence-insufficient. It must never
 // default to a "low risk" verdict that could later be read as a clearance.
 if(gap===null&&category===null)
  return unknown('缺少真实低开/竞价风险证据，不得默认低风险',{code,tradeDate,phase,
   knownAt,evidenceClock:knownAt,
   limitations:['独立风险评价，不与次日触板机会分相互折算或抵消',
    '收盘前只使用当时已知证据；9:25 用真实竞价更新；开盘后用量价承接确认',
    '证据不足保持 unknown，不得默认低风险，也不否决机会分',
    '研究结论不证明因果、收益或实盘预测能力，未取得合法历史样本外验证前不调整正式规则']});
 let level='low';
 if(gap!==null){
  if(actual<=SIGNIFICANT_LOW_OPEN_PCT+1e-10)level='high';
  else if(actual<=ELEVATED_LOW_OPEN_PCT+1e-10)level='elevated';
 }
 if(finite(maxFade)&&maxFade<=-9&&level!=='high')level='elevated';
 const evidence={observationOnly:true,quoteAt:source.quoteAt,receivedAt:source.receivedAt,
  quoteSource:source.quoteSource,prevClose,observedOpen,
  ...(movement?{price:source.price,volume:source.volume,observedFadePct:round(maxFade),
   reversalAfterSpikePct:round(reversal),windowMinutes:source.windowRows?.length??null}:{}),
  firstSealTime:f.firstSealTime??null,lastSealTime:f.lastSealTime??null,
  breakCount:f.breakCount??null,sealStrengthPct:f.sealStrengthPct??null,
  turnoverPct:f.turnoverPct??null,cumulativeGainPct:f.cumulativeGainPct??null,
  sectorLinkage:f.sectorLinkage??null,marketMood:f.marketMood??null,
  announcementType:f.announcementType??null,
  announcements:notices.map(a=>({id:a.id,source:a.source,publishedAt:a.publishedAt,knownAt:a.knownAt}))};
 return {status:'evaluated',reason:null,code,tradeDate,asOf,phase,
  level,category,categoryBasis:category?CATEGORIES[category].basis:null,
  openGapPct:gap,openGapUnit:OPEN_GAP_UNIT,factors:f,
  evidenceClock:knownAt,knownAt,evidence,riskTarget:'lowOpenNext',
  opportunityScoreInfluence:null,allowOpportunityUpgrade:level!=='high',
  thresholdsBasis:['stock-risk-evidence.mjs:621-623 显著低开(≤-5)',
   'recognize.mjs:89 竞价低开','任务书点名的 3%/5% 低开分档（仅评价分档，非策略阈值）'],
  limitations:['独立风险评价，不与次日触板机会分相互折算或抵消',
   '收盘前只使用当时已知证据；9:25 用真实竞价更新；开盘后用量价承接确认',
   '公告只作时点已知的风险事实，不转为机会加分，不新建采集通道',
   '研究结论不证明因果、收益或实盘预测能力，未取得合法历史样本外验证前不调整正式规则'],
  ...FLAGS};
}
// A high independent downside risk forbids upgrading or listing on the sole
// basis of a high opportunity score. The opportunity score is returned intact.
function riskOverridesOpportunity(risk){
 return !!risk&&risk.status==='evaluated'&&risk.level==='high'&&
  risk.allowOpportunityUpgrade===false;
}
function gateOpportunity(opportunityScore,risk){
 const blocked=riskOverridesOpportunity(risk);
 // 'allowed' retains the original score. Unknown evidence cannot certify an upgrade.
 const evaluated=risk?.status==='evaluated'&&['low','elevated','high'].includes(risk.level);
 return {allowed:!blocked,allowOpportunityUpgrade:!!(evaluated&&risk.level!=='high'&&risk.allowOpportunityUpgrade===true),
  reason:blocked?'独立次日低开风险否决：高机会分不得上调或出榜':
   evaluated?'未触发独立风险否决':'证据不足，保留原机会分，不据此上调',
  opportunityScore,riskLevel:risk?.level??'unknown',riskTarget:'lowOpenNext'};
}
// Read only the committed, same-day universe. The existing strong-auction
// winners omit declines by design. Never join a newer tick with an old open.
function declaredOpeningRisk({positions,rows,now,tradeDate,receipt,ticks,comparisons}){
 const codes=new Set(positions.map(p=>p?.code));
 if(!codes.size||codes.size!==positions.length||!Number.isSafeInteger(now)||
    !validDay(tradeDate)||dayOf(now)!==tradeDate)return null;
 const minute=minuteOf(now);
 const phase=minute>=565&&minute<566?'auction-0925':
  minute>=570&&now<=phaseCutoff(tradeDate,'post-open')?'post-open':null;
 if(!phase)return null;
 const result={mode:'declared-opening-observation',phase,asOf:now,tradeDate,total:codes.size,
  rows:[],researchOnly:true,canTrade:false,canNotify:false};
 if(!receipt||!Array.isArray(rows)||receipt.received!==rows.length||
    receipt.canTrade!==false||receipt.canNotify!==false||
    !Number.isSafeInteger(receipt.startedAt)||receipt.startedAt<=0||
    !Number.isSafeInteger(receipt.stockSnapshotAt)||receipt.stockSnapshotAt>now||
    receipt.startedAt>receipt.stockSnapshotAt||dayOf(receipt.startedAt)!==tradeDate)return result;
 const held=new Map();
 for(const q of rows)if(codes.has(q?.code))held.set(q.code,held.has(q.code)?null:q);
 const auction=phase==='auction-0925';
 const rowsForPhase=auction?require('./auction-source-rows').auctionSourceRows([...held.values()],3,now):held.values();
 for(const q of rowsForPhase){
  if(!q||!validCode(q.code)||q.priceBasis!=='unadjusted'||q.listingSupplement||
     q.symbol!=null&&q.symbol!==q.code||q.receivedAt<receipt.startedAt||q.receivedAt>receipt.stockSnapshotAt||
     ![q.open,q.preClose,q.volume,q.amount].every(v=>finite(v)&&v>0)||
     !auction&&!baseQuoteEligibility(q,now).screeningEligible)continue;
  const tick=ticks?.get(q.code),comparison=comparisons?.get(q.code);
  if(tick&&(!Number.isSafeInteger(tick.quoteAt)||['hold','conflict'].includes(cacheAction(tick,q))||
     tick.quoteAt===q.quoteAt&&(tick.incompleteWire||
      tick.wireQuote?.open!=null&&tick.wireQuote.open!==q.open||
      tick.wireQuote?.preClose!=null&&tick.wireQuote.preClose!==q.preClose)))continue;
  if(/conflict|ambiguous/i.test(comparison?.status))continue;
  const observed=evaluateOvernightGapRisk({code:q.code,tradeDate,phase,asOf:now,knownAt:now,
   prevClose:q.preClose,openGapPct:(q.open-q.preClose)/q.preClose*100,openGapUnit:OPEN_GAP_UNIT,
   ...(auction?{auctionEvidence:q}:{openPrice:q.open,postOpenEvidence:{...q,knownAt:q.knownAt??q.receivedAt}})});
  if(observed.status!=='evaluated')continue;
  result.rows.push({code:q.code,open:q.open,prevClose:q.preClose,gapPct:observed.openGapPct,
   level:observed.level,quoteSource:q.quoteSource,quoteAt:q.quoteAt,receivedAt:q.receivedAt,
   validUntil:Math.min(q.quoteAt+QUOTE_NOTIFY_MAX_AGE_MS,phaseCutoff(tradeDate,phase)-(auction?1:0)),
   ...(auction?{}:{moveFromOpenPct:round((q.price/q.open-1)*100)})});
 }
 result.rows.sort((a,b)=>a.gapPct-b.gapPct||a.code.localeCompare(b.code));
 return result;
}
module.exports={evaluateOvernightGapRisk,riskOverridesOpportunity,gateOpportunity,declaredOpeningRisk,
 unifyOpenGap,PHASES,CATEGORIES,OPEN_GAP_UNIT,MAX_ABS_OPEN_GAP_PCT,
 SIGNIFICANT_LOW_OPEN_PCT,ELEVATED_LOW_OPEN_PCT};
