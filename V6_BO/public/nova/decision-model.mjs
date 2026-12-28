// Browser contract only. All numbers and judgments originate at the same-origin
// decision endpoint; this file can reject an expired package, never create one.
const AUTHORITY='fayo-decision-center',SCHEMA=1;
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const time=value=>Number.isSafeInteger(value)&&value>0&&value<8e15;
const chinaDay=at=>new Date(at+28800000).toISOString().slice(0,10);
const codeOk=value=>typeof value==='string'&&/^\d{6}$/.test(value);
const forbidden=/simulat|research|readonlybackup|cost|carried|histor|import|fixture|mock|test|synthetic/i;
function continuousAt(at){
 const date=new Date(at+28800000),minute=date.getUTCHours()*60+date.getUTCMinutes();
 return date.getUTCDay()!==0&&date.getUTCDay()!==6&&
  (minute>=570&&minute<690||minute>=780&&minute<897);
}
const fourEvidence=()=>['题材','封单','量价','位置'].map((label,i)=>({kind:['theme','seal','volume','position'][i],label,known:false,text:'等待后台核验'}));

export function decisionDay(value){
 if(typeof value!=='string')return null;
 const day=value.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3'),at=Date.parse(day+'T00:00:00Z');
 return /^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(at)&&new Date(at).toISOString().startsWith(day)?day:null;
}

function emptyBoard(now,reason){
 const day=chinaDay(now);
 return {day,generatedAt:null,calculatedAt:null,sessionOpen:false,cards:[],emptyMessage:'等待有效决策数据',reasons:[reason],blockedCounts:{},qualifiedCount:0,
  weather:{status:'unknown',label:'谨慎',summary:reason,canConsider:false,metrics:{},missing:['后台有效决策包'],basis:[],positionCapPct:null},
  checklist:[{id:'authority',label:'等待后台核验今日计划',status:'waiting',note:reason}],resonanceByCode:{},conclusions:{}};
}

function currentConclusion(value,day,now,code){
 return value&&value.authority===AUTHORITY&&value.schemaVersion===SCHEMA&&decisionDay(value.day)===day&&
  codeOk(code)&&value.code===code&&
  ['可关注','等待回封','回避'].includes(value.label)&&typeof value.reason==='string'&&Array.isArray(value.evidence)&&
  time(value.asOf)&&value.asOf<=now&&now-value.asOf<=15000&&
  !(value.label==='可关注'&&value.riskReward?.status==='insufficient-gross-reward');
}

export function stockConclusion(row={}, {day,now=Date.now()}={}){
 const target=decisionDay(day)||decisionDay(row.day||row.poolDay)||chinaDay(now),value=row.conclusion;
 return currentConclusion(value,target,now,row.code)?value:{label:'回避',reason:'尚未取得有效后台结论，等待核验',day:target,evidence:fourEvidence()};
}

// Independent display verification of the server's existing 1:2 gross
// discipline. No plan, score, authority or risk estimate is created here.
// A legacy receipt lacking both new risk fields is kept only if its own
// frozen numeric plan satisfies the same rule. Never repair an inconsistent
// explicit risk receipt or use a rounded score in place of its price geometry.
function validRewardRisk(plan,conclusion){
 const price=plan.buyHigh,stop=plan.stop,target=plan.target;
 const risk=price-stop,reward=target-price,ratio=reward/risk;
 if(![risk,reward,ratio].every(finite)||risk<=0||reward<=0||
  !(reward>=2*risk||Math.abs(reward-2*risk)<=Number.EPSILON*8*Math.max(price,stop,target)))return false;
 const explicitPlan=Object.hasOwn(plan,'riskReward'),explicitConclusion=!!conclusion&&Object.hasOwn(conclusion,'riskReward');
 if(!explicitPlan&&!explicitConclusion)return true;
 if(!explicitPlan||!explicitConclusion)return false;
 return [plan.riskReward,conclusion.riskReward].every(receipt=>receipt&&typeof receipt==='object'&&!Array.isArray(receipt)&&
  receipt.status==='meets-gross-discipline'&&receipt.minimumGrossRewardRisk===2&&receipt.canTrade===false&&
  receipt.costBasis==='gross-before-fees-slippage-and-T+1-gap-risk'&&finite(receipt.ratio)&&
  Math.abs(receipt.ratio-ratio)<=Number.EPSILON*8*Math.max(1,Math.abs(ratio)));
}
// Admission is tied to the original calculation, while expiry remains
// effective during display. A later paint cannot repair future evidence.
function receiptTime(value){
 if(time(value))return value;
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)||
    !decisionDay(value.slice(0,10)))return null;
 const at=Date.parse(value);
 return time(at)?at:null;
}
function receiptCurrent(row,q,day,calculatedAt,now){
 for(const part of [row,row.quality,row.feed]){
  if(part==null||typeof part!=='object')continue;
  if(Array.isArray(part)||['code','symbol'].some(k=>part[k]!=null&&part[k]!==q.code)||
    ['quoteAt','vendorQuoteAt','quoteTimestamp'].some(k=>part[k]!=null&&part[k]!==q.quoteAt)||
    part.tradeDate!=null&&decisionDay(part.tradeDate)!==day||
    part.quoteSource!=null&&part.quoteSource!==q.source||
    ['canNotify','canTrade','tradable'].some(k=>part[k]!==undefined&&part[k]!==true)||
    ['withdrawn','revoked','retracted','partial','invalidated','superseded','expired','conflict','sourceConflict',
     'quoteSourceConflict','suspended','halt','delayed','isDelayed','stale','isStale'].some(k=>part[k]!==undefined&&part[k]!==false)||
    ['withdrawnAt','revokedAt','retractedAt','invalidatedAt','supersededAt','expiredAt',
     'quoteWithdrawnAt','quoteRevokedAt','quoteRetractedAt','quoteInvalidatedAt'].some(k=>part[k]!=null)||
    ['status','state','feedStatus','evidenceStatus','quoteStatus','quoteFreshness','quoteMissingReason']
     .some(k=>typeof part[k]==='string'&&/^(?:withdrawn|revoked|retracted|partial|conflict(?:ing)?|superseded|invalid(?:ated)?|expired|stale|future|delayed|unavailable|missing|pending|incomplete|failed)$/i.test(part[k].trim())))return false;
  for(const k of ['quoteAvailableAt','firstKnownAt','knownAt','availableAt','receivedAt','recordedAt','retrievedAt','revisedAt','capturedAt']){
   if(part[k]==null)continue;
   const stamp=receiptTime(part[k]);
   if(stamp===null||stamp>calculatedAt||chinaDay(stamp)!==day)return false;
  }
  if(part.firstKnownAt!=null&&part.knownAt!=null&&receiptTime(part.firstKnownAt)>receiptTime(part.knownAt))return false;
  for(const k of ['validUntil','expiresAt'])if(part[k]!=null&&!(receiptTime(part[k])>=now))return false;
 }
 return true;
}
function ledgerMatchesCards(payload,day,now){
 const {decisionLedger:ledger,decisionEntries:entries,cards,calculatedAt}=payload;
 if(!Object.hasOwn(payload,'decisionEntries')&&!Object.hasOwn(payload,'decisionLedger'))return true;
 if(!Array.isArray(entries)||ledger?.status!=='ready'||ledger.kind!=='fayo-complete-decision-ledger-v1'||
   entries.length!==ledger.denominator||payload.scan?.qualified!==ledger.qualified||payload.scan?.unassessed!==ledger.pending||
   payload.scan?.blockedBeforeRanking!==ledger.blockedBeforeRanking||
   ledger.selected!==cards.length||payload.scan?.examined!==entries.length||payload.scan?.selected!==cards.length)return false;
 const codes=new Set(),selected=new Map(),counts={selected:0,rejected:0,pending:0};
 let qualified=0;
 for(const row of entries){
  if(!codeOk(row?.code)||codes.has(row.code)||row.day!==day||!Object.hasOwn(counts,row.status)||
    typeof row.qualified!=='boolean')return false;
  if(row.status==='pending'?row.decisionId!==null||row.identityStatus!=='insufficient-evidence':
    !/^[a-f0-9]{64}$/.test(row.decisionId||'')||row.identityStatus!=='stable')return false;
  codes.add(row.code);counts[row.status]++;if(row.qualified)qualified++;
  if(row.status==='selected')selected.set(row.code,row);
 }
 if(qualified!==ledger.qualified||entries.length-qualified!==ledger.blockedBeforeRanking||
   ledger.identityCoverage?.pendingWithoutIdentity!==counts.pending||ledger.identityCoverage?.identified!==entries.length-counts.pending||
   Object.keys(counts).some(k=>counts[k]!==ledger[k]||counts[k]!==ledger.entryStatusCounts?.[k]))return false;
 return selected.size===cards.length&&cards.every(card=>{
  const entry=selected.get(card?.code),basis=entry?.quoteBasis,q=card?.quoteBasis;
  return entry?.qualified===true&&entry.identityStatus==='stable'&&entry.decisionId===card.decisionId&&
   entry.score===card.score&&entry.strategyAt===card.strategyAt&&entry.exclusionKind==null&&
   ['buyLow','buyHigh','stop','target','positionPct'].every(k=>entry.plan?.[k]===card.plan[k])&&
   entry.priceBasis===(card.priceBasis??null)&&basis&&q&&['code','price','quoteAt','receivedAt','source','mode','validUntil','quoteAvailableAt']
    .every(k=>q[k]===basis[k])&&
   [entry,basis].every(row=>receiptCurrent(row,q,day,calculatedAt,now)&&
    (row.price==null||row.price===q.price)&&(row.source==null||row.source===q.source)&&
    (row.receivedAt==null||row.receivedAt===q.receivedAt));
 });
}
function validCard(card,day,now,calculatedAt){
 if(!card||card.authority!==AUTHORITY||!/^[a-f0-9]{64}$/.test(card.decisionId||'')||!/^\d{6}$/.test(card.code||'')||card.day!==day||card.calculatedAt!==calculatedAt)return false;
 const plan=card.plan,q=card.quoteBasis;
 if(!plan||plan.authority!==AUTHORITY||plan.decisionId!==card.decisionId||!time(plan.asOf)||plan.asOf!==calculatedAt||plan.asOf>now||now-plan.asOf>15000||!plan.lineage)return false;
 if(!['buyLow','buyHigh','stop','target','positionPct'].every(key=>finite(plan[key]))||
  !(plan.stop>0&&plan.stop<plan.buyLow&&plan.buyLow<=plan.buyHigh&&plan.buyHigh<plan.target&&plan.positionPct>0&&plan.positionPct<=100))return false;
 if(!validRewardRisk(plan,card.conclusion))return false;
 if(!['buyLow','buyHigh','stop','target','positionPct'].every(key=>{
  const basis=plan.lineage[key];return basis&&typeof basis.source==='string'&&basis.source.trim()&&
   typeof basis.derivedBy==='string'&&basis.derivedBy.trim()&&time(basis.sourceAt)&&basis.sourceAt<=plan.asOf;
 }))return false;
 if(!q||q.code!==card.code||!finite(q.price)||q.price<=0||q.price!==card.price||!time(q.quoteAt)||q.quoteAt>now||now-q.quoteAt>15000||chinaDay(q.quoteAt)!==day||
  !time(q.receivedAt)||q.receivedAt<q.quoteAt||q.receivedAt>plan.asOf||typeof q.source!=='string'||!q.source.trim()||
  typeof q.mode!=='string'||!q.mode.trim()||forbidden.test(q.source+' '+q.mode)||q.mode!==(card.quoteMode||card.mode)||plan.buyHigh!==q.price||card.receivedAt!==q.receivedAt||
  card.quoteAt!==q.quoteAt||card.quoteSource!==q.source||card.canTrade===false||card.canNotify===false||card.canTrade!==true&&card.canNotify!==true||card.readOnlyBackup===true||card.historicalClose===true||
  ['simulated','imported','fixture','mock','synthetic','sourceConflict','quoteSourceConflict','blocked','suspended'].some(k=>card[k]===true||q[k]===true)||
  card.tradable===false||q.tradable===false)return false;
 if(!receiptCurrent(card,q,day,calculatedAt,now)||!receiptCurrent(q,q,day,calculatedAt,now))return false;
 if(!finite(card.score)||card.score<0||card.score>100||!Number.isInteger(card.resonanceScore)||card.resonanceScore<1||!Array.isArray(card.resonanceStrategies)||
  card.resonanceStrategies.length!==card.resonanceScore||card.resonanceStrategies.some(s=>!s||typeof s.id!=='string'||!s.id||typeof s.label!=='string'||!s.label)||
  new Set(card.resonanceStrategies.map(s=>s.id)).size!==card.resonanceScore)return false;
 return card.conclusion?.label==='可关注'&&card.conclusion.quoteAt===q.quoteAt&&
  currentConclusion(card.conclusion,day,calculatedAt,card.code);
}

export function readDecisionBoard(payload,{now=Date.now()}={}){
 if(!time(now))throw Error('决策包校验时钟无效');
 const day=chinaDay(now);
 if(!payload||payload.authority!==AUTHORITY||payload.schemaVersion!==SCHEMA)return emptyBoard(now,'尚未取得后台权威决策包，等待同步。');
 if(payload.day!==day||!time(payload.calculatedAt)||payload.calculatedAt>now||now-payload.calculatedAt>15000)return emptyBoard(now,'后台决策日期或时点已失效，等待重新核验。');
 if(!Array.isArray(payload.cards)||payload.cards.length>3||!payload.weather||!['green','yellow','red','unknown'].includes(payload.weather.status)||
  payload.weather.day!==day||typeof payload.weather.label!=='string'||typeof payload.weather.summary!=='string'||!Array.isArray(payload.reasons)||
  typeof payload.weather.canConsider!=='boolean'||!Array.isArray(payload.weather.missing)||
  !finite(payload.weather.positionCapPct)||payload.weather.positionCapPct<0||payload.weather.positionCapPct>100)return emptyBoard(now,'后台决策结构不完整，等待重新核验。');
 // One backend package must not contain duplicate securities or mix
 // actionable cards with a risk veto. Recheck exchange-local time on every
 // paint, including the seconds immediately after the closing boundary.
 const cards=payload.cards.filter(card=>validCard(card,day,now,payload.calculatedAt));
 const canDisplay=payload.sessionOpen===true&&continuousAt(now)&&payload.weather.canConsider===true&&['green','yellow'].includes(payload.weather.status)&&!payload.weather.missing.length;
 if(new Set(cards.map(card=>card.code)).size!==cards.length||new Set(cards.map(card=>card.decisionId)).size!==cards.length||
  payload.cards.length&&!canDisplay)return emptyBoard(now,'后台机会与风险状态或当前连续竞价时段不一致，等待重新核验。');
 if(cards.some(card=>card.plan.positionPct>payload.weather.positionCapPct))return emptyBoard(now,'后台仓位计划与天气上限不一致，等待更新。');
 if(cards.length!==payload.cards.length||!ledgerMatchesCards(payload,day,now))return {...emptyBoard(now,'后台候选的原始报价或完整计划未通过复核，等待更新。'),authority:AUTHORITY,schemaVersion:SCHEMA};
 return {...payload,cards:canDisplay?cards:[],reasons:[...payload.reasons],conclusions:{...payload.conclusions},resonanceByCode:{...payload.resonanceByCode}};
}
