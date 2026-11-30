'use strict';
const {matchesDeclaredSecurity}=require('./repair-evidence-identity');
const {latestEvidenceTime}=require('./repair-evidence-time');
// A is historical traded-volume allocation. B is a separate, explicit random
// turnover model. Neither observes shareholder accounts, intentions or true cost.
const crypto=require('node:crypto');
const VERSION='fayo-volume-profile-20261130-v1';
const METHODS=Object.freeze(['close-allocation','daily-uniform-range','price-level']);
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const stamp=v=>Number.isSafeInteger(v)&&v>0&&v<8e15;
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const text=v=>typeof v==='string'&&v.trim().length>0&&v.length<=200;
const knownAt=b=>latestEvidenceTime(b,v=>stamp(v)?v:null);
const closeAt=d=>Date.parse(d+'T15:00:00+08:00');
const openAt=d=>Date.parse(d+'T09:30:00+08:00');
const digest=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
const clone=v=>JSON.parse(JSON.stringify(v));
const round=v=>finite(v)?+v.toFixed(8):null;
const sum=a=>a.reduce((s,v)=>s+v,0);
function sealed(body){return {...body,fingerprint:digest(body)};}
function isSealed(value){if(!value)return false;const{fingerprint,...body}=value;return fingerprint===digest(body);}
function usableEdges(edges){return Array.isArray(edges)&&edges.length>=3&&edges.length<=129&&edges.every((v,i)=>finite(v)&&v>0&&(!i||v>edges[i-1]));}
function indexFor(price,edges){
  if(price<edges[0]||price>edges.at(-1))return -1;
  if(price===edges.at(-1))return edges.length-2;
  let lo=0,hi=edges.length-2;
  while(lo<hi){const mid=Math.floor((lo+hi+1)/2);if(edges[mid]<=price)lo=mid;else hi=mid-1;}
  return lo;
}
function allocation(row,edges,method){
  const values=edges.slice(1).map(()=>0);let outside=0,weightedPrice=0,reason=null;
  const point=(price,volume)=>{const i=indexFor(price,edges);if(i<0)outside+=volume;else values[i]+=volume;weightedPrice+=price*volume;};
  if(method==='close-allocation')point(row.close,row.volume);
  else if(method==='daily-uniform-range'){
    if(row.high===row.low)point(row.close,row.volume);
    else{
      let allocated=0;
      for(let i=0;i<values.length;i++){
        const width=Math.max(0,Math.min(row.high,edges[i+1])-Math.max(row.low,edges[i]));
        values[i]=row.volume*width/(row.high-row.low);allocated+=values[i];
      }
      outside=Math.max(0,row.volume-allocated);weightedPrice=row.volume*(row.high+row.low)/2;
    }
  }else{
    const levels=row.priceLevels;
    if(!Array.isArray(levels)||!levels.length||levels.length>10000||!stamp(row.priceLevelsKnownAt)||
      row.priceLevelsKnownAt<closeAt(row.date)||row.priceLevelsKnownAt>knownAt(row)||!text(row.priceLevelsSource)||
      row.priceLevelsKind!=='observed-trades'||!/^[a-f0-9]{64}$/.test(row.priceLevelsReceiptHash||'')||
      levels.some(x=>!x||!finite(x.price)||x.price<=0||!finite(x.volume)||x.volume<0||x.price<row.low||x.price>row.high))reason='price-level-data-not-verified';
    else if(Math.abs(sum(levels.map(x=>x.volume))-row.volume)>Math.max(1e-6,row.volume*1e-8))reason='price-level-volume-total-mismatch';
    else for(const level of levels)point(level.price,level.volume);
  }
  return {values,outside,weightedPrice,reason};
}
function describe(values,edges,referencePrice,total=sum(values)){
  const bins=values.map((volume,i)=>({index:i,lower:edges[i],upper:edges[i+1],volume:round(volume),
    share:total>0?round(volume/total):null,density:round(volume/(edges[i+1]-edges[i])),
    relativeToPrice:referencePrice===null?'unknown':edges[i+1]<=referencePrice?'below':edges[i]>referencePrice?'above':'straddles'}));
  const peaks=[];
  for(let i=0;i<bins.length;){
    let j=i;while(j+1<bins.length&&Math.abs(bins[j+1].density-bins[i].density)<1e-9)j++;
    if(bins[i].density>0 && (i===0||bins[i].density>bins[i-1].density) && (j===bins.length-1||bins[j].density>bins[j+1].density)){
      peaks.push({firstBin:i,lastBin:j,lower:edges[i],upper:edges[j+1],share:round(sum(bins.slice(i,j+1).map(b=>b.share||0))),
        relativeToPrice:referencePrice===null?'unknown':edges[j+1]<=referencePrice?'below':edges[i]>referencePrice?'above':'straddles'});
    }i=j+1;
  }
  const averageDensity=total/(edges.at(-1)-edges[0]);
  const regions={dense:bins.filter(b=>b.density>=averageDensity*1.5&&b.volume>0).map(b=>b.index),
    sparse:bins.filter(b=>b.density<=averageDensity*.5).map(b=>b.index)};
  return {bins,peaks,regions,concentrationHhi:total>0?round(sum(bins.map(b=>(b.share||0)**2))):null,
    abovePriceShare:referencePrice===null?null:round(sum(bins.filter(b=>b.relativeToPrice==='above').map(b=>b.share||0))),
    belowPriceShare:referencePrice===null?null:round(sum(bins.filter(b=>b.relativeToPrice==='below').map(b=>b.share||0))),
    straddlingPriceShare:referencePrice===null?null:round(sum(bins.filter(b=>b.relativeToPrice==='straddles').map(b=>b.share||0))),
    concentrationBasis:'allocated-volume shares on the frozen bins; HHI depends on these bins'};
}
function holdingModel(rows,allocations,input,edges,referencePrice){
  const unavailable=reason=>({kind:'hypothetical-holding-cost',status:'unavailable',reason,actualHoldings:false,
    actualCost:false,bins:null,observedModelCoverage:null,unobservedInitialMass:null});
  if(input.estimateHoldings!==true)return unavailable('holding-model-not-requested');
  if(input.priceBasis!=='unadjusted')return unavailable('adjusted-prices-not-account-cost');
  if(!Array.isArray(input.freeFloatHistory)||input.freeFloatHistory.length<1||input.freeFloatHistory.length>1000)
    return unavailable('missing-historical-free-float');
  const history=input.freeFloatHistory.filter(r=>r && matchesDeclaredSecurity(r,input.code??input.symbol) && (!date(r.date??r.effectiveDate) ||
    (r.date??r.effectiveDate)<=rows.at(-1).date && (knownAt(r)===null||knownAt(r)<=input.asOf)))
    .map(r=>({...r,date:r.date??r.effectiveDate,knownAt:knownAt(r)}));
  if(!history.length)return unavailable('missing-historical-free-float');
  if(history.some((r,i)=>!r||!date(r.date)||i&&r.date<=history[i-1].date||!Number.isSafeInteger(r.floatShares)||r.floatShares<=0||
      r.floatSharesUnit!=null&&r.floatSharesUnit!=='shares'||
      r.effectiveDate!=null&&r.effectiveDate!==r.date||!stamp(r.knownAt)||!text(r.source)||r.verified!==true))return unavailable('unverified-historical-free-float');
  const weights=edges.slice(1).map(()=>0);let unknown=1,initialFloat=null;
  for(let i=0;i<rows.length;i++){
    const row=rows[i],share=history.filter(h=>h.date<=row.date&&h.knownAt<=openAt(row.date)).at(-1);
    if(!share)return unavailable('historical-free-float-not-yet-known');
    if(initialFloat===null)initialFloat=share.floatShares;
    if(share.floatShares!==initialFloat)return unavailable('free-float-change-needs-reconciliation');
    if(row.corporateAction!==false||!stamp(row.corporateActionKnownAt)||row.corporateActionKnownAt>openAt(row.date))
      return unavailable('corporate-action-state-unknown-or-changed');
    if(!finite(row.turnoverPct)||row.turnoverPct<0||row.turnoverPct>1000||!stamp(row.turnoverKnownAt)||
      row.turnoverKnownAt<closeAt(row.date)||row.turnoverKnownAt>input.asOf||!text(row.turnoverSource))
      return unavailable('missing-historical-turnover-evidence');
    const expected=100*row.volume/share.floatShares;
    if(Math.abs(row.turnoverPct-expected)>Math.max(.05,expected*.02))return unavailable('turnover-free-float-denominator-conflict');
    const survival=Math.exp(-row.turnoverPct/100),replacement=1-survival;
    for(let j=0;j<weights.length;j++)weights[j]=weights[j]*survival+replacement*allocations[i].values[j]/row.volume;
    unknown*=survival;
  }
  const covered=sum(weights),distribution=describe(weights,edges,referencePrice,covered);
  return {kind:'hypothetical-holding-cost',status:'assumption-only',method:'random-independent-turnover-exponential-decay-v1',
    assumptions:['每天每一份流通份额等概率被替换，保留率为exp(-当日换手率)','新替换份额按A所选成交分布近似分配',
      '初始持有人成本未知；未知初始份额单独保留，不能被归一化掩盖','流通股本必须历史可知且窗口内不变；不推断主力账户或持有人意图'],
    floatShares:initialFloat,observedModelCoverage:round(covered),unobservedInitialMass:round(unknown),
    estimatedMeanAllocatedCost:covered>0?round(sum(weights.map((w,i)=>w*(edges[i]+edges[i+1])/2))/covered):null,
    meanCostBasis:'midpoint of frozen bins, conditional on modeled replacement mass; not true cost',
    distribution,rawFractionByBin:weights.map(round),actualHoldings:false,actualCost:false,canTrade:false};
}
function buildVolumeProfile(input={}){
  const{rows=[],asOf,source,priceBasis,binEdges,window,tradeDates,allocation:method='close-allocation'}=input;
  const gaps=[];
  if(!stamp(asOf))throw Error('成交分布观察时点无效');
  if(!usableEdges(binEdges))throw Error('成交分布必须使用预先固定的正值递增分箱边界');
  if(!METHODS.includes(method))throw Error('成交分布分配方法无效');
  if(!window||!date(window.startDate)||!date(window.endDate)||window.startDate>window.endDate)throw Error('成交分布固定窗口无效');
  const identity=input.code??input.symbol;
  const code=typeof identity==='string'&&/^\d{6}$/.test(identity)?identity:null;
  if(identity!=null&&!code||!matchesDeclaredSecurity(input,code))gaps.push('invalid-security-identity');
  const edges=binEdges.slice(),base={schemaVersion:1,version:VERSION,evidenceFamily:'price-volume',code,asOf,source:text(source)?source:null,priceBasis:priceBasis??null,
    method,binEdges:edges,window:{...window},volumeUnit:input.volumeUnit??null,
    adjustmentRef:input.adjustmentRef??null,adjustmentKnownAt:input.adjustmentKnownAt??null,
    actualHoldings:false,actualCost:false,calibratedProbability:false,canTrade:false};
  if(!text(source))gaps.push('missing-original-source');
  if(input.volumeUnit!=='shares')gaps.push('unknown-volume-unit-no-auto-conversion');
  if(!['unadjusted','qfq','hfq','split-adjusted-point-in-time'].includes(priceBasis))gaps.push('unknown-price-basis');
  if(priceBasis!=='unadjusted'&&(!text(input.adjustmentRef)||!stamp(input.adjustmentKnownAt)||input.adjustmentKnownAt>asOf))gaps.push('unfrozen-adjustment-version');
  if(!Array.isArray(rows)||rows.length>20000)throw Error('成交分布输入超过离线窗口预算');
  const calendarValid=Array.isArray(tradeDates)&&tradeDates.length>=1&&tradeDates.length<=10000&&tradeDates.every((d,i)=>date(d)&&(!i||d>tradeDates[i-1]));
  if(!calendarValid)gaps.push('missing-explicit-trading-calendar');
  const expected=calendarValid?tradeDates.filter(d=>d>=window.startDate&&d<=window.endDate):[];
  if(!expected.length||expected[0]!==window.startDate||expected.at(-1)!==window.endDate)gaps.push('window-not-bound-to-calendar');
  base.window={startDate:window.startDate,endDate:window.endDate,sessions:expected.length};
  const relevant=rows.filter(r=>r&&date(r.date)&&r.date>=window.startDate&&r.date<=window.endDate),byDate=new Map();
  for(const row of relevant){
    if(byDate.has(row.date)){gaps.push('duplicate-volume-date');continue;}
    byDate.set(row.date,row);
  }
  const selected=expected.map(d=>byDate.get(d));
  if(selected.some(r=>!r))gaps.push('missing-window-session');
  if(relevant.some(r=>!expected.includes(r.date)))gaps.push('unexpected-calendar-session');
  const valid=selected.filter(Boolean);
  if(valid.some(r=>!stamp(knownAt(r))||knownAt(r)<closeAt(r.date)||knownAt(r)>asOf||r.complete===false||
      closeAt(r.date)>asOf))gaps.push('unavailable-or-unclosed-volume-bar');
  if(valid.some(r=>!['open','high','low','close'].every(k=>finite(r[k])&&r[k]>0)||r.high<Math.max(r.open,r.close,r.low)||
      r.low>Math.min(r.open,r.close,r.high)||!Number.isSafeInteger(r.volume)||r.volume<=0))gaps.push('invalid-or-zero-volume-bar');
  if(valid.some(r=>!matchesDeclaredSecurity(r,code)))gaps.push('security-identity-conflict');
  if(valid.some(r=>r.source!=null&&r.source!==source||r.priceBasis!=null&&r.priceBasis!==priceBasis||
      r.volumeUnit!=null&&r.volumeUnit!=='shares'||r.adjustmentRef!=null&&r.adjustmentRef!==input.adjustmentRef))gaps.push('mixed-source-price-basis-or-volume-unit');
  if(method==='price-level'&&valid.some(r=>r.priceLevelsSource!==source))gaps.push('price-level-source-conflict');
  // Raw profiles preserve the legacy implicit raw-price contract. Adjusted
  // profiles need the same explicit adjustment identity for a reference quote.
  const priceBasisMatched=priceBasis==='unadjusted'
    ? input.currentPriceBasis==null||input.currentPriceBasis===priceBasis
    : input.currentPriceBasis===priceBasis&&text(input.adjustmentRef)&&input.currentPriceAdjustmentRef===input.adjustmentRef;
  const priceValid=priceBasisMatched&&finite(input.currentPrice)&&input.currentPrice>0&&stamp(input.currentPriceAt)&&input.currentPriceAt<=asOf,
    fresh=priceValid&&asOf-input.currentPriceAt<=15000,referencePrice=fresh?input.currentPrice:null;
  base.referencePrice={value:priceValid?input.currentPrice:null,at:stamp(input.currentPriceAt)?input.currentPriceAt:null,
    status:fresh?'fresh-original-price':priceValid?'stale':'unknown',maxAgeMs:15000};
  const allocations=gaps.length?[]:valid.map(r=>allocation(r,edges,method));
  for(const item of allocations)if(item.reason)gaps.push(item.reason);
  const outside=sum(allocations.map(a=>a.outside));
  if(outside>Math.max(1e-6,sum(valid.map(r=>finite(r.volume)?r.volume:0))*1e-8))gaps.push('fixed-bins-do-not-cover-window');
  if(gaps.length)return sealed({...base,status:'insufficient-evidence',independentEvidenceCount:0,gaps:[...new Set(gaps)],
    A:{kind:'historical-traded-volume',status:'unavailable',distribution:null,actualHoldings:false},
    B:{kind:'hypothetical-holding-cost',status:'unavailable',reason:'historical-volume-profile-unavailable',actualCost:false,actualHoldings:false},
    coverage:{expectedSessions:expected.length,providedSessions:relevant.length,usedSessions:0,outsideVolume:round(outside)}});
  const values=edges.slice(1).map((_,j)=>sum(allocations.map(a=>a.values[j]))),total=sum(valid.map(r=>r.volume)),
    weightedPrice=sum(allocations.map(a=>a.weightedPrice)),distribution=describe(values,edges,referencePrice,total);
  const approximation=method==='close-allocation'?'整日成交量归到收盘价所在箱，未观察真实逐价成交':
    method==='daily-uniform-range'?'假设整日成交量均匀分布于当日最低至最高价，未观察真实逐价成交':
    '使用明确来源的逐价成交量，仍不能识别成交账户、持有份额或真实成本';
  return sealed({...base,status:method==='price-level'?'observed-volume-only':'approximation-only',independentEvidenceCount:1,gaps:[],
    A:{kind:'historical-traded-volume',status:method==='price-level'?'observed-volume-only':'approximation-only',
      method,approximation,totalVolume:round(total),allocatedWeightedMeanPrice:round(weightedPrice/total),
      distribution,actualHoldings:false,actualCost:false},
    B:holdingModel(valid,allocations,input,edges,referencePrice),
    coverage:{expectedSessions:expected.length,providedSessions:relevant.length,usedSessions:valid.length,
      outsideVolume:round(outside),firstAvailableAt:Math.min(...valid.map(knownAt)),latestAvailableAt:Math.max(...valid.map(knownAt))},
    limitations:['成交分布不等于持仓分布；高位成交增加不证明主力吸筹或派发',
      '密集/稀疏和集中度依赖预先冻结的窗口、价格口径、分箱和分配假设',
      '上方/下方分布只在原始参考价格15秒内可用时给出；跨越参考价的箱单独列出',
      'B是显式随机换手模型；未知初始成本、股本变化和数据不足不生成精确成本结论']});
}
function compareVolumeProfiles(previous,current){
  if(!isSealed(previous)||!isSealed(current))throw Error('成交分布快照缺失或指纹不一致');
  const reasons=[];
  if(!/^\d{6}$/.test(previous.code||'')||previous.code!==current.code)reasons.push('security-identity-missing-or-changed');
  if(previous.version!==current.version||previous.source!==current.source||previous.priceBasis!==current.priceBasis||
      previous.adjustmentRef!==current.adjustmentRef||previous.method!==current.method||previous.volumeUnit!==current.volumeUnit)reasons.push('method-source-or-price-basis-changed');
  if(JSON.stringify(previous.binEdges)!==JSON.stringify(current.binEdges))reasons.push('bin-edges-changed');
  if(previous.window.sessions!==current.window.sessions)reasons.push('window-length-changed');
  if(previous.window.endDate>=current.window.endDate||previous.asOf>current.asOf)reasons.push('window-or-observation-not-advancing');
  if(!previous.A?.distribution||!current.A?.distribution)reasons.push('incomplete-profile');
  if(reasons.length)return {version:VERSION,status:'not-comparable',reasons,actualHoldings:false,actualCost:false,migration:null};
  const deltas=current.A.distribution.bins.map((b,i)=>({index:i,lower:b.lower,upper:b.upper,
    allocatedVolumeShareChange:round(b.share-previous.A.distribution.bins[i].share)}));
  const oldMean=previous.A.allocatedWeightedMeanPrice,newMean=current.A.allocatedWeightedMeanPrice;
  return {version:VERSION,status:'descriptive-comparison',previousFingerprint:previous.fingerprint,currentFingerprint:current.fingerprint,
    windowSessions:current.window.sessions,previousWindow:clone(previous.window),currentWindow:clone(current.window),
    migration:{kind:'historical-allocated-volume-center-change',priceChange:round(newMean-oldMean),
      priceChangePct:round(100*(newMean/oldMean-1)),concentrationChange:round(current.A.distribution.concentrationHhi-previous.A.distribution.concentrationHhi),bins:deltas},
    changedReferencePrice:previous.referencePrice.value!==current.referencePrice.value,
    note:'相同冻结分箱和等长窗口的成交分布变化；滚动窗口样本与近似方法会改变中心，不证明真实持仓成本上移',
    actualHoldings:false,actualCost:false,canTrade:false};
}
function summarizeVolumeProfile(profile){
  if(!isSealed(profile))throw Error('成交分布快照缺失或指纹不一致');
  const d=profile.A?.distribution;
  return {version:VERSION,profileFingerprint:profile.fingerprint,evidenceFamily:'price-volume',independentEvidenceCount:d?1:0,
    status:profile.status,source:profile.source,priceBasis:profile.priceBasis,window:clone(profile.window),method:profile.method,
    binFingerprint:digest(profile.binEdges),referencePrice:clone(profile.referencePrice),gaps:profile.gaps.slice(),
    tradedVolume:{kind:'historical-traded-volume',approximation:profile.A.approximation??null,
      allocatedWeightedMeanPrice:profile.A.allocatedWeightedMeanPrice??null,concentrationHhi:d?.concentrationHhi??null,
      peaks:d?d.peaks.slice().sort((a,b)=>b.share-a.share).slice(0,3):[],
      abovePriceShare:d?.abovePriceShare??null,belowPriceShare:d?.belowPriceShare??null,straddlingPriceShare:d?.straddlingPriceShare??null},
    hypotheticalCost:{status:profile.B.status,reason:profile.B.reason??null,method:profile.B.method??null,
      observedModelCoverage:profile.B.observedModelCoverage??null,unobservedInitialMass:profile.B.unobservedInitialMass??null,
      estimatedMeanAllocatedCost:profile.B.estimatedMeanAllocatedCost??null,actualCost:false},
    actualHoldings:false,actualCost:false,calibratedProbability:false,canTrade:false};
}
module.exports={VERSION,METHODS,buildVolumeProfile,compareVolumeProfiles,summarizeVolumeProfile};
