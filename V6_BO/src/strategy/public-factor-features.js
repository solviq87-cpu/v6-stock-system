'use strict';
// Independent implementations of attributed mathematical definitions. This
// module neither scores stocks nor evaluates future returns or changes weights.
const {createHash}=require('node:crypto');
const {observedTime}=require('../core/research-calendar-source');
const {barOwnersMatch,completeOHLCV}=require('./kline-bar-validation');
const {dailyModelClock,modelEvidenceClock,clockFields,nullableSourceFields}=require('./model-evidence-clock');
const {researchInstant}=require('../core/observed-market-timing');
const {marketEvidenceAdverse}=require('../core/market-evidence-quality');
const {amountReadout,quoteMeasureFields}=require('../core/quote-observation-view');
const definition=require('../../strategies/public-research-factors.json');
const catalog=Object.freeze(definition.factors.map(f=>Object.freeze({...f,
  requiredFields:Object.freeze([...f.requiredFields])})));
const names=Object.freeze(catalog.map(f=>f.id));
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const text=x=>typeof x==='string'&&x.trim().length>0&&x.length<=256;
const dateOK=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&
  Number.isFinite(Date.parse(x+'T00:00:00Z'))&&
  new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
const timestamp=x=>typeof x==='string'&&/\.\d{4,}/.test(x)?NaN:observedTime(x);
const closeTime=date=>Date.parse(date+'T15:00:00+08:00');
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
// The shared clock owns version/receipt/revision validity. Keep normalized
// original declarations separately for identity/provenance and legacy hashes.
function declaredClocks(record,cutoff,minTime=null){
  const clocks={};
  if(record==null)return {valid:true,clocks};
  if(typeof record!=='object'||Array.isArray(record))return {valid:false,clocks};
  for(const field of clockFields){
    if(!Object.hasOwn(record,field))continue;
    const value=record[field];
    if(nullableSourceFields.includes(field)&&value===null){clocks[field]=null;continue;}
    const t=timestamp(value);
    if(!finite(t)||t>cutoff)return {valid:false,clocks};
    clocks[field]=t;
  }
  const earliest=minTime??Math.min(cutoff,...Object.values(clocks).filter(finite));
  const available=modelEvidenceClock(record,earliest,earliest);
  return {valid:finite(available)&&available<=cutoff,clocks};
}
const declaredIdentity=record=>Object.fromEntries(['code','symbol','market','exchange'].filter(k=>record&&Object.hasOwn(record,k)).map(k=>[k,record[k]]));

// A field-specific receipt can veto an earlier generic availableAt, never
// replace the required daily receipt. Do this only on the causal window.
// The first close supplies a denominator, not a turnover observation.
const priceClocks=['firstObservedAt','priceKnownAt','volumeKnownAt','factorsPublishedAt','timestamp'];
const barDeclarations=['source','datasetVersion','priceAdjustment','volumeAdjustment','volumeUnit'];
function receiptLimit(row,cutoff){
  let limit=cutoff;
  for(const key of ['receivedAt','retrievedAt','recordedAt'])if(row[key]!=null)limit=Math.min(limit,timestamp(row[key]));
  return limit;
}
const volumeFields=['volumeStatus','volumeConflict','volumeUnitConflict','volumeShares'];
const turnoverFields=['amountKnownAt','amountStatus','amountConflict','amountYuan','currency'];
function fieldEvidence(metadata,contexts,window,identity,cutoff){
  const proof=[];
  let amountReason=null;
  const check=(record,scope,index=-1)=>{
    const session=index>=0?closeTime(record.date):null;
    const receipt=receiptLimit(record,cutoff);
    for(const [layer,row] of [['record',record],['feed',record.feed],['quality',record.quality]]){
      if(row==null||layer==='quality'&&typeof row!=='object')continue;
      if(marketEvidenceAdverse(row)||row.usable===false||row.fresh===false)return 'CONTEXT_NOT_AVAILABLE_AT_CUTOFF';
      const extra={};
      if(layer!=='record'){
        const timing=declaredClocks(row,receipt,session);
        if(!timing.valid)return 'CONTEXT_NOT_AVAILABLE_AT_CUTOFF';
        if(!barOwnersMatch({...identity,feed:metadata},[row]))return 'SECURITY_IDENTITY_CONFLICT';
        if(barDeclarations.some(k=>row[k]!==undefined&&row[k]!==metadata[k])||
          row.adjustmentAsOf!==undefined&&timestamp(row.adjustmentAsOf)!==timestamp(metadata.adjustmentAsOf))
          return 'MIXED_BAR_METADATA';
        Object.assign(extra,timing.clocks);
      }
      if(['raw','unadjusted','none'].includes(row.priceBasis))return 'MIXED_BAR_METADATA';
      if(volumeFields.some(k=>Object.hasOwn(row,k))){
        const m=quoteMeasureFields({...row,volume:record.volume,volumeUnit:metadata.volumeUnit});
        if(m.volumeStatus||m.volumeUnitConflict||row.volumeUnitConflict!==undefined&&row.volumeUnitConflict!==false)
          return 'MIXED_BAR_METADATA';
      }
      const latest=layer==='record'?receipt:receiptLimit(row,receipt);
      const timely=(k,v)=>v!==null&&v<=latest&&(session===null||k==='factorsPublishedAt'||v>=session);
      for(const k of priceClocks){
        if(!Object.hasOwn(row,k))continue;
        const v=researchInstant(row[k]);
        if(!timely(k,v))return 'CONTEXT_NOT_AVAILABLE_AT_CUTOFF';
        extra[k]=v;
      }
      if(row.quoteAt!=null&&timestamp(row.quoteAt)>latest)return 'CONTEXT_NOT_AVAILABLE_AT_CUTOFF';
      if(index!==0){
        if(Object.hasOwn(row,'amountKnownAt')&&!timely('amountKnownAt',researchInstant(row.amountKnownAt)))
          amountReason='AMOUNT_NOT_AVAILABLE_AT_CUTOFF';
        if(row.currency!==undefined&&row.currency!=='CNY'||row.amountStatus!==undefined&&row.amountStatus!=='reported'||
           row.amountConflict!==undefined&&row.amountConflict!==false||
           index>0&&row.amountYuan!=null&&amountReadout({...record,amountYuan:row.amountYuan},record.volume,'CNY','reported').amountYuan===null)
          amountReason='ACTUAL_CNY_AMOUNT_REQUIRED';
        const keys=layer==='record'?turnoverFields:[...turnoverFields,'amountUnit','amountMethod','amountBasis'];
        for(const k of keys)if(Object.hasOwn(row,k))extra[k]=k==='amountKnownAt'?researchInstant(row[k])??row[k]:row[k];
        if(layer!=='record'&&(row.amountUnit!==undefined&&row.amountUnit!==metadata.amountUnit||
           row.amountBasis!==undefined&&row.amountBasis!==metadata.amountBasis||
           row.amountMethod!==undefined&&row.amountMethod!=='reported'))amountReason='MIXED_AMOUNT_METADATA';
      }
      if(Object.keys(extra).length)proof.push([scope,layer,extra]);
    }
    return null;
  };
  let reason=check(metadata,'metadata');
  for(let i=0;!reason&&i<contexts.length;i++)reason=check(contexts[i],i?'parent':'stock');
  for(let i=0;!reason&&i<window.length;i++)reason=check(window[i],i,i);
  return {reason,amountReason,proof};
}

/**
 * asOf is an explicit completed China equity session, observedAt is its
 * information cutoff (no Date.now fallback). Supply an exchange tradingDates
 * calendar, not dates inferred from this stock's bars. Source and adjustment
 * declarations are recorded, not independently authenticated by this function.
 * metadata defaults to stock.factorMetadata and requires source, datasetVersion,
 * priceAdjustment='split-dividend-adjusted', volumeAdjustment='split-adjusted',
 * adjustmentAsOf, volumeUnit='shares'. Optional amountUnit='CNY' additionally
 * requires amountBasis='actual-unadjusted-turnover' for the Amihud adaptation.
 * Every used bar needs complete:true and a valid local receipt for this version.
 */
function featureObservation(stock={},options={}){
  stock=stock||{};options=options||{};
  const {asOf,observedAt,tradingDates}=options;
  const metadata=options.metadata??stock.factorMetadata;
  const cutoff=timestamp(observedAt);
  const includeTrend=options.includeTrend===true;
  const activeCatalog=includeTrend?[...catalog,definition.optionalTrendFactor]:catalog;
  const result={schemaVersion:1,catalogVersion:definition.version,
    mode:'public-factor-research',symbol:typeof stock.symbol==='string'?stock.symbol:null,
    asOf:dateOK(asOf)?asOf:null,observedAt:finite(cutoff)?cutoff:null,
    status:'unavailable',reasons:[],values:Object.fromEntries(activeCatalog.map(({id})=>[id,null])),
    factors:[],provenance:null,canTrade:false,verifiedLive:false,
    productionWeightsChanged:false,autoPromotion:false};
  const stop=reason=>({...result,reasons:[reason],factors:activeCatalog.map(f=>({
    id:f.id,version:f.version,value:null,status:'unavailable',reasons:[reason]}))});
  if(!dateOK(asOf)||!finite(cutoff)||cutoff<closeTime(asOf))return stop('INVALID_SESSION_OR_CUTOFF');
  if(!metadata||!text(metadata.source)||!text(metadata.datasetVersion))return stop('SOURCE_METADATA_REQUIRED');
  if(metadata.priceAdjustment!=='split-dividend-adjusted'||metadata.volumeAdjustment!=='split-adjusted'||
    metadata.volumeUnit!=='shares')return stop('ADJUSTMENT_OR_VOLUME_UNIT_UNVERIFIED');
  const adjustmentAt=timestamp(metadata.adjustmentAsOf);
  if(!finite(adjustmentAt)||modelEvidenceClock(metadata,adjustmentAt,adjustmentAt)>cutoff)return stop('ADJUSTMENT_VINTAGE_UNAVAILABLE');
  // A stock or enclosing batch cannot relabel an adjusted factor series.
  const parent=options.parentEvidence;
  const contexts=[stock,parent].filter(x=>x!=null);
  if(contexts.some(x=>barDeclarations.some(k=>x[k]!==undefined&&x[k]!==metadata[k])||
     x.adjustmentAsOf!==undefined&&timestamp(x.adjustmentAsOf)!==adjustmentAt))
    return stop('MIXED_BAR_METADATA');
  const stockTimes=declaredClocks(stock,cutoff),metadataTimes=declaredClocks(metadata,cutoff,adjustmentAt),parentTimes=declaredClocks(parent,cutoff);
  if(!stockTimes.valid||!metadataTimes.valid||!parentTimes.valid)return stop('CONTEXT_NOT_AVAILABLE_AT_CUTOFF');
  if(!Array.isArray(tradingDates)||tradingDates.length<21||tradingDates.length>20000||
    Array.from(tradingDates,(d,i)=>!Object.hasOwn(tradingDates,i)||!dateOK(d)||(i>0&&d<=tradingDates[i-1])).some(Boolean))return stop('INVALID_TRADING_CALENDAR');
  const end=tradingDates.indexOf(asOf);
  if(end<20)return stop('INSUFFICIENT_CALENDAR_HISTORY');
  const requiredDates=tradingDates.slice(end-20,end+1);
  if(!Array.isArray(stock.bars)||stock.bars.length<21||stock.bars.length>10000)return stop('INSUFFICIENT_BAR_HISTORY');
  // Dates establish the causal prefix. Future OHLCV/metadata are never read,
  // so adding or changing a future payload cannot alter an earlier feature.
  const prefix=[];let previous='';
  for(const bar of stock.bars){
    if(!bar||!dateOK(bar.date)||bar.date<=previous)return stop('INVALID_BAR_ORDER');
    if(bar.date>asOf)break;
    previous=bar.date;prefix.push(bar);
  }
  const window=prefix.slice(-21);
  if(window.length!==21||window.some((b,i)=>b.date!==requiredDates[i]))return stop('MISSING_TRADING_SESSION');
  const identity={...stock};for(const key of ['code','symbol'])if(identity[key]!=null)identity[key]=String(identity[key]);
  if(!barOwnersMatch(identity,window)||!barOwnersMatch({...identity,feed:metadata},window)||
    parent!=null&&!barOwnersMatch({...identity,feed:parent},window))return stop('SECURITY_IDENTITY_CONFLICT');
  const barTimes=[],clocks=[];
  for(const b of window){
    if(b.complete!==true||b.closed===false||b.isClosed===false||b.final===false)return stop('INCOMPLETE_BAR');
    if(!completeOHLCV(b)||![b.open,b.high,b.low,b.close,b.volume].every(finite)||
      Math.min(b.open,b.high,b.low,b.close)<=0||b.volume<0||
      b.high<Math.max(b.open,b.close,b.low)||b.low>Math.min(b.open,b.close))return stop('INVALID_OHLCV');
    if(b.suspended===true||b.tradable===false||b.volume===0)return stop('SUSPENDED_OR_ZERO_VOLUME');
    const timing=declaredClocks(b,cutoff,closeTime(b.date)),available=dailyModelClock(b);
    if(!timing.valid||!finite(available)||available>cutoff)return stop('BAR_NOT_AVAILABLE_AT_CUTOFF');
    clocks.push(available);barTimes.push(timing.clocks);
    for(const key of barDeclarations)
      if(b[key]!==undefined&&b[key]!==metadata[key])return stop('MIXED_BAR_METADATA');
    if(b.adjustmentAsOf!==undefined&&timestamp(b.adjustmentAsOf)!==adjustmentAt)return stop('MIXED_BAR_METADATA');
  }
  const fields=fieldEvidence(metadata,contexts,window,identity,cutoff);
  if(fields.reason)return stop(fields.reason);
  const returns=[],changes=[],logChanges=[],weighted=[];
  for(let i=1;i<window.length;i++){
    const b=window[i],prior=window[i-1],r=b.close/prior.close-1;
    returns.push(r);changes.push(b.volume-prior.volume);
    logChanges.push(Math.log1p(b.volume/prior.volume));weighted.push(Math.abs(r)*b.volume);
  }
  const rMean=mean(returns),vMean=mean(logChanges);
  const centeredR=returns.map(r=>r-rMean),centeredV=logChanges.map(v=>v-vMean);
  const rSS=centeredR.reduce((s,r)=>s+r*r,0),vSS=centeredV.reduce((s,v)=>s+v*v,0);
  const cov=centeredR.reduce((s,r,i)=>s+r*centeredV[i],0);
  const totalChange=changes.reduce((s,v)=>s+Math.abs(v),0),wMean=mean(weighted);
  const wSD=Math.sqrt(weighted.reduce((s,v)=>s+(v-wMean)**2,0)/19);
  const entries=[
    ['qlib_cord20',rSS>0&&vSS>0?Math.max(-1,Math.min(1,cov/Math.sqrt(rSS)/Math.sqrt(vSS))):null,'CONSTANT_CORRELATION_INPUT'],
    ['qlib_vsumd20',totalChange>0?changes.reduce((s,v)=>s+v,0)/totalChange:null,'NO_VOLUME_CHANGE'],
    ['qlib_wvma20',wMean>0?wSD/wMean:null,'NO_WEIGHTED_PRICE_CHANGE']
  ];
  // A batch-level CNY declaration never overrides an estimated amount.
  const estimatedAmount=[metadata,...contexts,...window.slice(1)].some(x=>x.amountMethod!==undefined&&x.amountMethod!=='reported');
  const amountConflicts=['amountUnit','amountBasis'].filter(k=>contexts.some(x=>x[k]!==undefined&&x[k]!==metadata[k]));
  const amountReason=fields.amountReason||(estimatedAmount||metadata.amountUnit!=='CNY'||metadata.amountBasis!=='actual-unadjusted-turnover'?
    'ACTUAL_CNY_AMOUNT_REQUIRED':window.slice(1).some(b=>!finite(b.amount)||b.amount<=0)?
    'MISSING_OR_INVALID_AMOUNT':amountConflicts.length||window.slice(1).some(b=>
      (b.amountUnit!==undefined&&b.amountUnit!==metadata.amountUnit)||
      (b.amountBasis!==undefined&&b.amountBasis!==metadata.amountBasis))?'MIXED_AMOUNT_METADATA':null);
  entries.push(['amihud_illiq20_rmb',amountReason?null:
    mean(returns.map((r,i)=>Math.abs(r)/window[i+1].amount)),amountReason]);
  if(includeTrend){
    let distance=0;
    for(let i=1;i<window.length;i++)distance+=Math.abs(window[i].close-window[i-1].close);
    entries.push([definition.optionalTrendFactor.id,finite(distance)&&distance>0?
      (window.at(-1).close-window[0].close)/distance:null,'UNDEFINED_PRICE_PATH']);
  }
  result.factors=entries.map(([id,value,reason])=>({id,version:activeCatalog.find(f=>f.id===id).version,
    value:finite(value)?value:null,status:finite(value)?'available':'unavailable',
    reasons:finite(value)?[]:[reason||'NONFINITE_CALCULATION']}));
  // Overflow is not evidence: no clamping nonfinite calculations into a signal.
  if([...returns,...changes,...logChanges,...weighted,rSS,vSS,cov,totalChange,wMean,wSD].some(x=>!finite(x))){
    return stop('NONFINITE_CALCULATION');
  }
  result.values=Object.fromEntries(result.factors.map(f=>[f.id,f.value]));
  const available=result.factors.filter(f=>f.status==='available').length;
  result.status=available===activeCatalog.length?'available':available?'partial':'unavailable';
  result.reasons=[...new Set(result.factors.flatMap(f=>f.reasons))];
  // Preserve the original availableAt-only hash shape and bind any additional
  // clock declarations to the actual factor version used in the comparison.
  const clockProvenance=(row,hasCanonicalClock=false)=>clockFields.some(k=>(!hasCanonicalClock||k!=='availableAt')&&Object.hasOwn(row,k))?
    {evidenceClocks:Object.fromEntries(clockFields.filter(k=>Object.hasOwn(row,k)).map(k=>[k,researchInstant(row[k])]))}:{};
  const declarations={...clockProvenance(metadata),...(metadata.amountMethod!==undefined?{amountMethod:metadata.amountMethod}:{}),source:metadata.source,datasetVersion:metadata.datasetVersion,
    priceAdjustment:metadata.priceAdjustment,volumeAdjustment:metadata.volumeAdjustment,
    adjustmentAsOf:adjustmentAt,volumeUnit:metadata.volumeUnit,
    amountUnit:typeof metadata.amountUnit==='string'?metadata.amountUnit:null,
    amountBasis:typeof metadata.amountBasis==='string'?metadata.amountBasis:null,
    ...metadataTimes.clocks,...declaredIdentity(metadata)};
  const usedBars=window.map((b,i)=>({date:b.date,open:b.open,high:b.high,low:b.low,close:b.close,
    volume:b.volume,amount:finite(b.amount)?b.amount:null,availableAt:clocks[i],
    ...clockProvenance(b,true),...(b.amountMethod!==undefined?{amountMethod:b.amountMethod}:{}),
    amountUnit:typeof b.amountUnit==='string'?b.amountUnit:null,
    amountBasis:typeof b.amountBasis==='string'?b.amountBasis:null,...barTimes[i],...declaredIdentity(b)}));
  const context={...stockTimes.clocks,...(stock.amountMethod!==undefined?{amountMethod:stock.amountMethod}:{}),...declaredIdentity(stock)},parentContext={...parentTimes.clocks,...declaredIdentity(parent)};
  // The normal legacy symbol is already in the original fingerprint. Preserve
  // that identity when no extra evidence was declared, while binding every
  // newly consumed receipt and parent/metadata identity to the input hash.
  for(const k of amountConflicts)if(stock[k]!==undefined)context[k]=typeof stock[k]==='string'?stock[k]:null;
  for(const k of ['priceAdjustment','volumeAdjustment','volumeUnit','adjustmentAsOf','amountMethod','amountUnit','amountBasis'])
    if(parent?.[k]!==undefined)parentContext[k]=parent[k];
  delete context.symbol;
  result.provenance={...declarations,verification:'declared-unverified',firstSession:window[0].date,
    lastSession:asOf,sessions:21,calendarSha256:hash(requiredDates),
    inputSha256:hash({symbol:result.symbol,asOf,observedAt:cutoff,metadata:declarations,bars:usedBars,
      ...(fields.proof.length?{fieldEvidence:fields.proof}:{}),
      ...(Object.keys(context).length?{context}:{}),...(Object.keys(parentContext).length?{parentContext}:{})})};
  return result;
}
module.exports={catalog,names,featureObservation};
