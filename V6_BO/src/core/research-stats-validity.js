'use strict';
// F模块 研究反证与统计可信度（离线研究工具集，独立实现，不新增依赖）。
// F01 placeboShift：把事件在约束内移至伪事件日期，保留样本构成与交易日结构。
// F02 conditionalPermutation：按层（日期/行业/市场环境）内排列的零假设分布。
// F04 neweyWest：Bartlett 核 HAC 均值标准误，与独立样本口径并列输出（R07口径）。
// F05 pairedClusterInterval：同日聚类的配对差异区间（按日聚类，不假设股间独立）。
// F08 leaveOneOutInfluence：逐期/逐样本剔除的影响敏感性，防止结论依赖极端样本。
// 全部确定性（显式种子 PRNG），输入校验失败返回 unknown，不伪造显著性。
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
function mulberry32(seed){
 let a=seed>>>0;
 return ()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};
}
const mean=xs=>xs.length?xs.reduce((s,v)=>s+v,0)/xs.length:null;
// ---- F04 HAC / Newey–West ----
function neweyWest(xs,{lags=null}={}){
 if(!Array.isArray(xs)||xs.length<8||xs.length>500000||!xs.every(finite))return {status:'unknown',reason:'invalid-series'};
 const n=xs.length,L=lags===null?Math.min(Math.floor(4*Math.pow(n/100,2/9)),n-2):lags;
 if(!Number.isSafeInteger(L)||L<0||L>=n-1)return {status:'unknown',reason:'invalid-lags'};
 if(n*(L+1)>20000000)return {status:'unknown',reason:'operation-budget-exceeded',n,lags:L,maxProducts:20000000};
 const m=xs.every(x=>x===xs[0])?xs[0]:mean(xs),e=xs.map(x=>x-m);
 if(!finite(m)||e.some(x=>!finite(x)))return {status:'unknown',reason:'numerical-overflow'};
 let gamma0=0;for(const v of e)gamma0+=v*v/n;
 if(!finite(gamma0))return {status:'unknown',reason:'numerical-overflow'};
 let s=gamma0;const autocovs=[gamma0];
 for(let l=1;l<=L;l++){
  let g=0;for(let t=l;t<n;t++)g+=e[t]*e[t-l]/n;
  autocovs.push(g);s+=2*(1-l/(L+1))*g;
  if(!finite(g)||!finite(s))return {status:'unknown',reason:'numerical-overflow'};
 }
 // Uncorrected Newey-West convention (autocovariances divisor n), pinned
 // by the independent dense-kernel sandwich fixture; iidSE shares the
 // same divisor so inflation is a pure autocorrelation ratio. Note the
 // Welch-labelled stratified module applies an n/(n-1) correction instead.
 const hacSE=Math.sqrt(Math.max(s,0)/n),iidSE=Math.sqrt(gamma0/n);
 if(!finite(hacSE)||!finite(iidSE)||iidSE>0&&!finite(hacSE/iidSE))return {status:'unknown',reason:'numerical-overflow'};
 return {status:'ok',n,lags:L,mean:m,hacSE,iidSE,inflation:iidSE>0?hacSE/iidSE:null,autocovs};
}
// ---- F05 同日聚类配对区间 ----
// rows: [{day, delta}]（同日多股的配对差异）；按日聚合后对日均值做 t 区间，
// 聚类数（交易日数）为有效样本量，不假设同日内个股独立。
function pairedClusterInterval(rows,{confidence=0.95}={}){
 if(confidence!==0.95)return {status:'unknown',reason:'unsupported-confidence'};
 if(!Array.isArray(rows)||!rows.length||rows.length>1000000)return {status:'unknown',reason:'invalid-rows'};
 for(const r of rows)if(!r||!day(r.day)||!finite(r.delta))return {status:'unknown',reason:'invalid-rows'};
 const byDay=new Map();
 for(const r of rows){if(!byDay.has(r.day))byDay.set(r.day,[]);byDay.get(r.day).push(r.delta);}
 const dayMeans=[...byDay.entries()].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([,v])=>mean(v));
 const g=dayMeans.length;
 if(g<5)return {status:'unknown',reason:'insufficient-clusters',clusters:g};
 const m=mean(dayMeans),sd=Math.sqrt(dayMeans.reduce((s,v)=>s+(v-m)**2,0)/(g-1)),se=sd/Math.sqrt(g);
 // Exact tabulated two-sided .95 quantiles at the stated degrees of freedom.
 // Choosing the next lower tabulated df is conservative between knots; it
 // does not establish independence across trading days.
 const t975={4:2.7764451051977987,5:2.570581835636314,6:2.4469118511449692,7:2.3646242515927844,8:2.306004135204166,9:2.2621571628540993,10:2.2281388519649385,15:2.131449545559323,20:2.0859634472658364,30:2.0422724563012373,60:2.00029782201426,120:1.9799304050527766};
 const tCrit=t975[Object.keys(t975).map(Number).filter(k=>k<=g-1).pop()];
 const rawMean=mean(rows.map(x=>x.delta));
 const naiveSe=Math.sqrt(rows.reduce((s,r)=>s+(r.delta-rawMean)**2,0)/(rows.length-1))/Math.sqrt(rows.length);
 if(![m,sd,se,tCrit,rawMean,naiveSe,m-tCrit*se,m+tCrit*se].every(finite))return {status:'unknown',reason:'numerical-overflow'};
 return {status:'ok',clusters:g,rows:rows.length,meanDelta:m,se,ci:[m-tCrit*se,m+tCrit*se],confidence,
  degreesOfFreedom:g-1,criticalValue:tCrit,criticalMethod:'conservative-tabulated-student-t-95',crossDayIndependenceVerified:false,naiveSe};
}
// ---- F01 安慰剂时间位移 ----
// events: [{day}...]；calendar: 可用交易日升序数组。伪事件 = 原日期 ±shift
// 个交易日，仍落在合法交易日且不与其他真实事件重合；同日事件共用一次位移，
// 不同原日期不共用伪日期。按输入中首次出现顺序选择；整簇无法安置则记入 skipped。
function placeboShift(events,calendar,{shiftDays=5,seed=1}={}){
 if(!Array.isArray(events)||!events.length||events.length>100000||!Array.isArray(calendar)||calendar.length<10||calendar.length>500000)return {status:'unknown',reason:'invalid-input'};
 // Every shift is a count of declared sessions. Array.every skips holes;
 // a trailing hole could reach Map construction, and inherited dates could
 // silently supply sessions absent from the original calendar evidence.
 for(let i=0;i<calendar.length;i++)if(!Object.hasOwn(calendar,i)||!day(calendar[i])||i>0&&calendar[i]<=calendar[i-1])return {status:'unknown',reason:'invalid-input'};
 if(!Number.isSafeInteger(shiftDays)||shiftDays<1||shiftDays>=calendar.length||!Number.isSafeInteger(seed))return {status:'unknown',reason:'invalid-params'};
 const idx=new Map(calendar.map((d,i)=>[d,i])),realDays=new Set(events.map(e=>e?.day));
 const rand=mulberry32(seed),pseudo=[],skipped=[],byDay=new Map(),usedPseudoDays=new Set();
 for(const e of events){
  if(!e||!idx.has(e.day)){skipped.push({event:e??null,reason:'event-day-not-in-calendar'});continue;}
  if(!byDay.has(e.day)){
   const i=idx.get(e.day),dir=rand()<0.5?-1:1;
   const candidates=[i+dir*shiftDays,i-dir*shiftDays].filter(j=>j>=0&&j<calendar.length&&!realDays.has(calendar[j])&&!usedPseudoDays.has(calendar[j]));
   const chosen=candidates.length?calendar[candidates[0]]:null;
   byDay.set(e.day,chosen);if(chosen!==null)usedPseudoDays.add(chosen);
  }
  const chosen=byDay.get(e.day);
  if(chosen===null){skipped.push({event:e,reason:'no-valid-pseudo-date'});continue;}
  pseudo.push({originalDay:e.day,pseudoDay:chosen,shiftDays,causalityNote:'伪事件仅用于零假设分布，不得混入真实事件结果'});
 }
 return {status:'ok',pseudo,skipped,coverage:{events:events.length,placed:pseudo.length,skipped:skipped.length}};
}
// ---- F02 条件内排列检验 ----
// rows: [{stratum, value, group:'treat'|'control'}]；在同一层内打乱组别标签，
// 统计量 = 处理组均值 − 对照组均值（层内计算后按层样本量加权合并）。
function conditionalPermutation(rows,{perms=1000,seed=42,unit='row'}={}){
 if(!Array.isArray(rows)||rows.length<10||rows.length>200000)return {status:'unknown',reason:'invalid-rows'};
 for(const r of rows)if(!r||typeof r.stratum!=='string'||!r.stratum||!finite(r.value)||!['treat','control'].includes(r.group))return {status:'unknown',reason:'invalid-rows'};
 if(!['row','cluster'].includes(unit))return {status:'unknown',reason:'invalid-permutation-unit'};
 if(!Number.isSafeInteger(perms)||perms<100||perms>100000)return {status:'unknown',reason:'invalid-perms'};
 if(!Number.isSafeInteger(seed))return {status:'unknown',reason:'invalid-seed'};
 if(rows.length*(perms+1)>5000000)return {status:'unknown',reason:'operation-budget-exceeded',rows:rows.length,perms,maxAssignments:5000000};
 // Positional assignments preserve multiplicity even when two records alias one object.
 const strata=new Map();
 rows.forEach((r,i)=>{if(!strata.has(r.stratum))strata.set(r.stratum,[]);strata.get(r.stratum).push(i);});
 for(const [k,v] of strata)if(!v.some(i=>rows[i].group==='treat')||!v.some(i=>rows[i].group==='control'))return {status:'unknown',reason:'stratum-missing-group',stratum:k};
 // Preserve the original row-level mathematical API. For clustered observations,
 // exchange only intact, homogeneous assignment clusters inside the same
 // stratum AND size block; equal sizes preserve row-level treatment counts.
 // The caller must establish the exchangeability assumption independently.
 let blocks=[...strata.values()].map(indices=>indices.map(i=>[i])),clusterCount=null;
 if(unit==='cluster'){
  const clusters=new Map();
  for(const [i,r] of rows.entries()){
   if(typeof r.cluster!=='string'||!r.cluster.trim())return {status:'unknown',reason:'missing-cluster-identity'};
   let c=clusters.get(r.cluster);
   if(!c){c={stratum:r.stratum,group:r.group,indices:[]};clusters.set(r.cluster,c);}
   if(c.stratum!==r.stratum||c.group!==r.group)return {status:'unknown',reason:'cluster-crosses-stratum-or-assignment',cluster:r.cluster};
   c.indices.push(i);
  }
  const byStratum=new Map();
  for(const c of clusters.values()){
   if(!byStratum.has(c.stratum))byStratum.set(c.stratum,new Map());
   const sizes=byStratum.get(c.stratum),size=c.indices.length;
   if(!sizes.has(size))sizes.set(size,[]);
   sizes.get(size).push(c);
  }
  blocks=[];
  for(const [stratum,sizes] of byStratum)for(const [size,cs] of sizes){
   if(!cs.some(c=>c.group==='treat')||!cs.some(c=>c.group==='control'))return {status:'unknown',reason:'cluster-block-missing-group',stratum,clusterSize:size};
   blocks.push(cs.map(c=>c.indices));
  }
  clusterCount=clusters.size;
 }
 const stat=rs=>{
  let sw=0,sd=0;
  for(const [,v] of strata){
   const t=v.filter(i=>rs[i]==='treat'),c=v.filter(i=>rs[i]==='control');
   if(!t.length||!c.length)continue;
   const w=t.length+c.length;sw+=w;sd+=w*(mean(t.map(i=>rows[i].value))-mean(c.map(i=>rows[i].value)));
  }
  return sd/sw;
 };
 const identity=rows.map(r=>r.group),observed=stat(identity),rand=mulberry32(seed);
 if(!finite(observed))return {status:'unknown',reason:'numerical-overflow'};
 let exceed=0;
 for(let p=0;p<perms;p++){
  const assignment=new Array(rows.length);
  for(const block of blocks){
   const labels=block.map(indices=>rows[indices[0]].group);
   for(let i=labels.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));[labels[i],labels[j]]=[labels[j],labels[i]];}
   block.forEach((indices,i)=>{for(const rowIndex of indices)assignment[rowIndex]=labels[i];});
  }
  const sampled=stat(assignment);
  if(!finite(sampled))return {status:'unknown',reason:'numerical-overflow'};
  if(Math.abs(sampled)>=Math.abs(observed))exceed++;
 }
 return {status:'ok',observed,perms,pValue:(exceed+1)/(perms+1),strata:strata.size,rows:rows.length,seed,
  ...(unit==='cluster'?{assignmentUnit:'cluster',clusters:clusterCount,exchangeabilityBlocks:blocks.length,preservesStratumRowCounts:true,exchangeabilityVerified:false}: {})};
}
// ---- F08 极端样本影响诊断 ----
// values: [{id, value}]；报告全量统计与逐样本剔除后的最大偏移。
function leaveOneOutInfluence(values,{field='value'}={}){
 if(!Array.isArray(values)||values.length<5||values.length>500000)return {status:'unknown',reason:'invalid-values'};
 for(const v of values)if(!v||typeof v.id!=='string'||!finite(v[field]))return {status:'unknown',reason:'invalid-values'};
 if(new Set(values.map(v=>v.id)).size!==values.length)return {status:'unknown',reason:'duplicate-identity'};
 const xs=values.map(v=>v[field]),full=mean(xs);
 let top=null;
 for(const v of values){
  const withoutMean=full+(full-v[field])/(values.length-1),shift=full-withoutMean;
  if(!finite(withoutMean)||!finite(shift))return {status:'unknown',reason:'numerical-overflow'};
  if(!top||Math.abs(shift)>Math.abs(top.shift))top={id:v.id,withoutMean,shift};
 }
 // 筛查式判据（非正式检验）：剔除单样本使均值移动超过 0.1 倍样本标准差
 // 且超过 0.5 倍均值标准误时标记集中。与"相对均值占比"不同，该判据在
 // 均值近零的真实分布上不会虚报。
 const sd=Math.sqrt(xs.reduce((s,v)=>s+(v-full)**2,0)/(xs.length-1)),se=sd/Math.sqrt(xs.length);
 if(![full,sd,se].every(finite))return {status:'unknown',reason:'numerical-overflow'};
 const concentrated=sd>0&&Math.abs(top.shift)>0.1*sd&&Math.abs(top.shift)>0.5*se;
 return {status:'ok',n:xs.length,fullMean:full,sd,topInfluence:top,concentrated,
  note:concentrated?'整体表现依赖单个样本，须并列报告剔除后结果':'单样本影响有限'};
}

// DTL 48.c/e,49.b-h ablation / data-source contribution gate. A delta is
// descriptive unless both sides share cohort/window/benchmark/execution/cost
// basis, the caller-supplied QS minimum sample and independence floors are
// met, and a named significance result passes the caller-supplied alpha.
// Missing source data is unknown, never a proxy; no factor is deleted here.
const ABLATION_KINDS=['factor','market','funds','sector','news','fundamental','pattern','knowledge'];
function assessAblationEvidence({kind,subjectId,baseline,ablated,minSample,alpha,significance,independentPeriods,independentSecurities}={}){
 const base={status:'unknown',verdict:'unknown',method:'ablation-evidence-gate-v1',kind:ABLATION_KINDS.includes(kind)?kind:null,
  subjectId:typeof subjectId==='string'&&subjectId.trim()?subjectId.trim():null,delta:null,canTrade:false,autoPromotion:false};
 const reasons=[];
 if(!base.kind)reasons.push('kind-not-declared');
 if(!base.subjectId)reasons.push('subjectId-required');
 const side=(x,name)=>{
  if(!x||typeof x!=='object'||Array.isArray(x)){reasons.push(name+'-missing');return null;}
  for(const f of ['cohortHash','windowStart','windowEnd','benchmarkId','executionBasis','costBasis'])
   if(typeof x[f]!=='string'||!x[f].trim())reasons.push(name+'-requires-'+f);
  if(typeof x.cohortHash==='string'&&!/^[a-f0-9]{64}$/.test(x.cohortHash))reasons.push(name+'-cohortHash-invalid');
  if(typeof x.windowStart==='string'&&typeof x.windowEnd==='string'&&x.windowStart>x.windowEnd)reasons.push(name+'-window-inverted');
  if(!Number.isSafeInteger(x.sampleCount)||x.sampleCount<=0)reasons.push(name+'-sample-invalid');
  if(!finite(x.metric))reasons.push(name+'-metric-nonfinite');
  return x;
 };
 const b=side(baseline,'baseline'),a=side(ablated,'ablated');
 if(b&&a)for(const f of ['cohortHash','windowStart','windowEnd','benchmarkId','executionBasis','costBasis','sampleCount'])
  if(b[f]!==a[f])reasons.push('side-mismatch:'+f);
 if(!Number.isSafeInteger(minSample)||minSample<=0)reasons.push('qs-minSample-not-supplied');
 else if(b&&Number.isSafeInteger(b.sampleCount)&&b.sampleCount<minSample)reasons.push('sample-below-qs-minimum');
 if(!Number.isSafeInteger(independentPeriods)||independentPeriods<2)reasons.push('independent-periods-below-2-or-undeclared');
 if(!Number.isSafeInteger(independentSecurities)||independentSecurities<2)reasons.push('independent-securities-below-2-or-undeclared');
 if(reasons.length)return {...base,reasons:[...new Set(reasons)]};
 const delta=b.metric-a.metric;
 if(!finite(delta))return {...base,reasons:['delta-nonfinite']};
 const sigOk=significance&&typeof significance.method==='string'&&significance.method.trim()&&
  finite(significance.pValue)&&significance.pValue>=0&&significance.pValue<=1&&
  finite(alpha)&&alpha>0&&alpha<1;
 if(!sigOk)return {...base,status:'descriptive-only',verdict:'unknown',delta,
  reasons:['significance-or-alpha-not-supplied'],sampleCount:b.sampleCount,independentPeriods,independentSecurities};
 const significant=significance.pValue<alpha;
 return {...base,status:'assessed',delta,sampleCount:b.sampleCount,independentPeriods,independentSecurities,
  significance:{method:significance.method.trim(),pValue:significance.pValue,alpha,significant},
  verdict:!significant?'no-significant-contribution':delta>0?'contribution-supported':'contribution-negative',
  reasons:[]};
}
module.exports={neweyWest,pairedClusterInterval,placeboShift,conditionalPermutation,leaveOneOutInfluence,assessAblationEvidence,ABLATION_KINDS};
