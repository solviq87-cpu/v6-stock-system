'use strict';
/**
 * At-the-time, offline bridge from the EXISTING scored-stock factor evidence to
 * a frozen factor feature episode. It never computes hypothetical factors from
 * price, fills missing scores or edits formal strategy weights.
 */
const pack=require('../../strategies/extended-factor-pack.json');
const {freezeCurrentPicks}=require('./quant-picks-eod-freeze');
const {freezeFeatureEpisode,normalizeFactorObservation}=require('./factor-shadow-evolution');
const {normalizeSizeEvidence}=require('./factor-size-style-evidence');
const {adverse}=require('./factor-capture-provenance');

const DAY=86400000;
const chinaDay=time=>new Date(time+8*3600000).toISOString().slice(0,10);
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const text=x=>typeof x==='string'&&x.trim().length>0&&x.length<=200;
const code=x=>typeof x==='string'&&/^\d{6}$/.test(x);
const isTimestamp=x=>Number.isSafeInteger(x)&&x>0;

function validateFactorFeed(snapshot,cohort,now){
 if(!snapshot||snapshot.schemaVersion!==1||
    snapshot.feed?.source!=='imported'||!text(snapshot.feed.provider)||
    !text(snapshot.feed.datasetId)||!isTimestamp(snapshot.asOf)||
    snapshot.asOf>now||!Array.isArray(snapshot.rows)||
    snapshot.rows.length<1||snapshot.rows.length>500)
  throw Error('因子来源快照必须为明示授权导入的逐票历史时点证据');
 const first=cohort.signals[0].signalAt,day=chinaDay(first);
 if(chinaDay(snapshot.asOf)!==day||snapshot.asOf>first||
    first-snapshot.asOf>DAY||
    !cohort.signals.every(s=>chinaDay(s.signalAt)===day&&s.signalAt>=snapshot.asOf))
  throw Error('因子快照必须早于同日冻结信号，禁止事后回填');
 const bySymbol=new Map();
 for(const row of snapshot.rows){
  const symbol=String(row?.code??row?.symbol??'');
  if(!code(symbol)||bySymbol.has(symbol)||!row.factorEvidence||
     !row.feed||row.feed.source!==snapshot.feed.provider||
     row.feed.simulated===true||row.feed.mode==='simulation'||
     !isTimestamp(row.feed.timestamp)||row.feed.timestamp>snapshot.asOf||
     chinaDay(row.feed.timestamp)!==day)
   throw Error('逐票因子行情来源/代码/时点缺失或重复');
  bySymbol.set(symbol,row);
 }
 for(const signal of cohort.signals){
  if(!bySymbol.has(signal.symbol))throw Error('冻结候选没有对应的逐票因子来源快照');
 }
 return bySymbol;
}
function factorProofValid(row,f,cohortSignal,snapshot){
 const score=row[f.field],e=row.factorEvidence[f.field];
 return finite(score)&&score>=0&&score<=100&&isTimestamp(e?.timestamp)&&
  cohortSignal.signalAt-e.timestamp<=DAY&&chinaDay(e.timestamp)===cohortSignal.signalDate&&
  normalizeFactorObservation(e,{feed:snapshot.feed,symbol:cohortSignal.symbol,
   cutoff:Math.min(snapshot.asOf,cohortSignal.signalAt),observedAt:e.timestamp})!==null;
}
function chooseFactorIds(snapshot,cohort,stocks){
 const firstBySymbol=new Map();
 for(const signal of cohort.signals)if(!firstBySymbol.has(signal.symbol))
  firstBySymbol.set(signal.symbol,signal);
 const available=pack.factors.filter(f=>
  [...firstBySymbol.values()].every(s=>factorProofValid(
   stocks.get(s.symbol),f,s,snapshot)));
 const chosen=snapshot.factorIds===undefined?
  available.map(f=>f.id):snapshot.factorIds;
 if(!Array.isArray(chosen)||chosen.length<2||
    chosen.length>pack.factors.length||new Set(chosen).size!==chosen.length||
    chosen.some(id=>!available.some(f=>f.id===id)))
  throw Error('不足两项全覆盖的有效扩展因子，拒绝补零或填入默认中性分');
 return {ids:chosen,eligibleFactorCount:available.length,
  withheldFactorCount:pack.factors.length-chosen.length};
}
function captureFactorEpisode({candidates,market,factorSnapshot,now=Date.now()}={}){
 if(!isTimestamp(now))throw Error('因子研究时钟无效');
 const cohort=freezeCurrentPicks(candidates,market,{now});
 const stocks=validateFactorFeed(factorSnapshot,cohort,now);
 const selected=chooseFactorIds(factorSnapshot,cohort,stocks);
 const selectedDefs=selected.ids.map(id=>pack.factors.find(f=>f.id===id));
 const sizeStatus=new Map();
 const rows=cohort.signals.map(signal=>{
  const stock=stocks.get(signal.symbol),values={},evidence={};
  for(const f of selectedDefs){
   const proof=stock.factorEvidence[f.field];
   values[f.id]=stock[f.field];
   evidence[f.id]=normalizeFactorObservation(proof,{feed:factorSnapshot.feed,symbol:signal.symbol,
    cutoff:factorSnapshot.asOf,observedAt:proof.timestamp});
  }
  const industrySupplied=stock.industryCode!==undefined||
   stock.industryEvidence!==undefined;
  let industry;
  if(industrySupplied){
   const proof=stock.industryEvidence;
   if(typeof stock.industryCode!=='string'||
      !/^[A-Za-z0-9_.-]{2,32}$/.test(stock.industryCode)||
      !proof||typeof proof!=='object'||Array.isArray(proof)||
      proof.source!==factorSnapshot.feed.provider||
      proof.simulated===true||proof.mode==='simulation'||
      !text(proof.classificationVersion)||!isTimestamp(proof.timestamp)||
      proof.timestamp>factorSnapshot.asOf||
      proof.timestamp>signal.signalAt||
      signal.signalAt-proof.timestamp>DAY||
      chinaDay(proof.timestamp)!==signal.signalDate||
      proof.code!==undefined&&String(proof.code)!==signal.symbol||
      proof.symbol!==undefined&&String(proof.symbol)!==signal.symbol)
    throw Error('行业归属必须来自当时已取得的同票来源和分类版本');
   industry={code:stock.industryCode,source:proof.source,
    observedAt:proof.timestamp,classificationVersion:proof.classificationVersion};
  }
  // Explicit original imported cap evidence, not a bare marketCap/mktcap.
  const proof=stock.sizeEvidence;
  const size=proof&&proof.knownAt<=factorSnapshot.asOf?
   normalizeSizeEvidence(proof,{symbol:signal.symbol,tradeDate:signal.signalDate,signalAt:Math.min(signal.signalAt,factorSnapshot.asOf),
    provider:factorSnapshot.feed.provider,datasetId:factorSnapshot.feed.datasetId}):null;
  sizeStatus.set(signal.symbol,size?'observed':proof===undefined?'missing':'invalid');
  return {signalId:signal.signalId,symbol:signal.symbol,
   signalDate:signal.signalDate,values,evidence,...(industry?{industry}:{}),...(size?{sizeEvidence:size}:{})};
 });
 // Keep existing shape errors and check the original fields before publishing.
 if(adverse(candidates,'picksFile')||adverse(market,'historyFile')||adverse(factorSnapshot,'factorsFile'))
  throw Error('冻结研究的来源、证券、权限或采集时点冲突');
 const features=freezeFeatureEpisode({cohort,feed:factorSnapshot.feed,
  factorIds:selected.ids,rows,marketContext:factorSnapshot.marketContext},{now});
 if(features.cohortFingerprint!==cohort.fingerprint)
  throw Error('冻结的选股信号与因子指纹不一致');
 const coverage={expected:sizeStatus.size,observed:0,missing:0,invalid:0};
 for(const status of sizeStatus.values())coverage[status]++;
 return {cohort,features,...selected,sizeCoverage:coverage};
}
module.exports={captureFactorEpisode,validateFactorFeed,chooseFactorIds};
