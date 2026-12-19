// batch71 line04: 策略健康研究21逐样本复算层(离线框架,独立新文件,未接共享语义层)。
// 背景:batch68登记"研究类21条仍验聚合自报,逐样本复算层未建"。本层把21条的
// denominator/numerator/率与各条指标从逐行样本重算,再与声称聚合比对。
// 红线:只证明"给定样本行算术自洽",不证明样本完整/来源真实/长周期有效;
// longCycleConclusion恒为not-assessed,acceptance恒not-formally-accepted。
// 缺失不填零;无效行不静默缩小分母(判incomplete);未来函数/重复冲突/价格与
// 声称收益不符/资格外行混入分母一律rejected;样本不足判insufficient不判健康。
import {payloadRejection,simulatedMarker} from './muse-wiring-state.mjs';
import {strategyHealth,hitRate,payoff} from './takeover-05.mjs';

const fin=v=>typeof v==='number'&&Number.isFinite(v);
const isObj=v=>v&&typeof v==='object'&&!Array.isArray(v);
const code6=v=>typeof v==='string'&&/^\d{6}$/.test(v);
const dayOk=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&
  !Number.isNaN(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const rate=(n,d)=>d?n/d*100:null;
const MAX_ROWS=50000, TOL=0.011;
const canon=v=>Array.isArray(v)?`[${v.map(canon).join(',')}]`:
  isObj(v)?`{${Object.keys(v).sort().map(k=>`${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`:
  JSON.stringify(v)??'undefined';

// 逐行收益:有buy/sell价则价格复算(扣costPct),与声称returnPct不符即违规;
// 无价格只能用声称returnPct,证据层级降为claimed-returns,不冒充复算。
function rowReturn(r,violations){
  const hasBuy=r.buyPrice!==undefined,hasSell=r.sellPrice!==undefined;
  if(hasBuy!==hasSell){violations.push(`${r.sampleId}:buy/sell价格须成对`);return null;}
  if(hasBuy){
    const cost=r.costPct??0;
    if(!fin(r.buyPrice)||r.buyPrice<=0||!fin(r.sellPrice)||r.sellPrice<=0||
       !fin(cost)||cost<0||cost>10){violations.push(`${r.sampleId}:价格/成本域外`);return null;}
    const v=(r.sellPrice/r.buyPrice-1)*100-cost;
    if(r.returnPct!==undefined&&(!fin(r.returnPct)||Math.abs(r.returnPct-v)>TOL))
      violations.push(`${r.sampleId}:声称收益${r.returnPct}与价格复算${v.toFixed(4)}不符`);
    return v;
  }
  if(r.returnPct===undefined)return null;
  if(!fin(r.returnPct)||r.returnPct<-100||r.returnPct>10000){
    violations.push(`${r.sampleId}:returnPct域外`);return null;}
  return r.returnPct;
}

// 通用逐行预检:身份/来源/时点/去重/防未来。返回{rows,invalid,violations,duplicatesExcluded}
function prepare(rows,ctx){
  const violations=[],invalid=[];
  if(!Array.isArray(rows)||!rows.length)return{rows:[],invalid:['rows-empty'],violations,duplicatesExcluded:0};
  if(rows.length>MAX_ROWS)return{rows:[],invalid:[],violations:[`rows超过${MAX_ROWS}须分片`],duplicatesExcluded:0};
  const seen=new Map();let duplicatesExcluded=0;const out=[];
  for(const r of rows){
    if(!isObj(r)||payloadRejection(r)||simulatedMarker(r)){invalid.push('row-not-object-or-rejected');continue;}
    const miss=['sampleId','source','firstKnownAt','decisionAt']
      .filter(k=>r[k]===undefined||r[k]===null||r[k]==='');
    if(miss.length){invalid.push(`${r.sampleId??'?'}:缺${miss.join('/')}`);continue;}
    if(typeof r.sampleId!=='string'||typeof r.source!=='string'||!r.source.trim()){
      invalid.push(`${r.sampleId}:sampleId/source须非空字符串`);continue;}
    if(!fin(r.firstKnownAt)||!fin(r.decisionAt)){invalid.push(`${r.sampleId}:时点须epoch ms`);continue;}
    if(r.firstKnownAt>r.decisionAt)violations.push(`${r.sampleId}:首次可知晚于决策(未来函数)`);
    if(ctx.expectedSource!==undefined&&r.source!==ctx.expectedSource)
      violations.push(`${r.sampleId}:来源${r.source}≠期望${ctx.expectedSource}`);
    const key=r.sampleId,prev=seen.get(key);
    if(prev!==undefined){
      if(prev===canon(r))duplicatesExcluded++;
      else violations.push(`${key}:同sampleId内容冲突(重复计数/串样本)`);
      continue;
    }
    seen.set(key,canon(r));out.push(r);
  }
  return{rows:out,invalid,violations,duplicatesExcluded};
}

const needRet=(rows,violations)=>rows.map(r=>{
  const v=rowReturn(r,violations);
  if(v===null)violations.push(`${r.sampleId}:缺可复算收益(价格或returnPct)`);
  return v;});
const fieldCheck=(rows,fields,violations)=>{
  for(const r of rows)for(const f of fields)
    if(r[f]===undefined||r[f]===null||r[f]==='')violations.push(`${r.sampleId}:缺${f}`);};
const boolCheck=(rows,fields,violations)=>{
  for(const r of rows)for(const f of fields)
    if(typeof r[f]!=='boolean')violations.push(`${r.sampleId}:${f}须布尔`);};
const paired=(rows,a,b)=>{ // 配对命中率:消融/数据增量共用算术,语义由各条字段区分
  const ra=rate(rows.filter(r=>r[a]).length,rows.length);
  const rb=rate(rows.filter(r=>r[b]).length,rows.length);
  return{ra,rb,delta:ra!==null&&rb!==null?ra-rb:null};};

// 每条:eligible资格(资格外行混入=违规,不静默剔除)+compute逐行重算。
// denominator默认=合格行数;45.b等分组条可覆写。statistical=须样本门槛才许推断。
const SPECS={
 '09.a':{kind:'recent-stage-coverage',title:'近期阶段覆盖',statistical:false,
  compute(rows,ctx,v){fieldCheck(rows,['code','tradeDate'],v);boolCheck(rows,['dataComplete'],v);
    for(const r of rows){if(!code6(r.code))v.push(`${r.sampleId}:code须六位`);
      if(!dayOk(r.tradeDate)||r.tradeDate<'2026-12-01')v.push(`${r.sampleId}:tradeDate不在2026-12以来阶段`);
      if(ctx.stageStart&&r.tradeDate<ctx.stageStart)v.push(`${r.sampleId}:早于stageStart`);
      if(ctx.stageEnd&&r.tradeDate>ctx.stageEnd)v.push(`${r.sampleId}:晚于stageEnd`);}
    return{numerator:rows.filter(r=>r.dataComplete).length,metrics:{
      rosterCount:new Set(rows.map(r=>r.code)).size,
      tradeDays:new Set(rows.map(r=>r.tradeDate)).size}};}},
 '09.o':{kind:'recent-correct-rejection',title:'正确拒绝后效',statistical:true,
  compute(rows,ctx,v){fieldCheck(rows,['code','benchmarkReturnPct'],v);fieldCheck(rows,['gateDecision'],v);
    for(const r of rows){if(r.gateDecision!=='reject')v.push(`${r.sampleId}:非拒绝样本混入分母(gateDecision须reject)`);
      if(!fin(r.benchmarkReturnPct))v.push(`${r.sampleId}:benchmarkReturnPct须有限数`);}
    const rets=needRet(rows,v);
    return{numerator:rows.filter((r,i)=>rets[i]!==null&&rets[i]<r.benchmarkReturnPct).length,metrics:{
      rejectedReturnPct:mean(rets.filter(fin)),
      benchmarkReturnPct:mean(rows.map(r=>r.benchmarkReturnPct).filter(fin)),
      excessPct:mean(rows.map((r,i)=>rets[i]-r.benchmarkReturnPct).filter(fin))}};}},
 '09.p':{kind:'recent-degraded-strategy',title:'明显退化策略',statistical:true,
  compute(rows,ctx,v){fieldCheck(rows,['strategy','period'],v);
    for(const r of rows)if(!['baseline','recent'].includes(r.period))v.push(`${r.sampleId}:period须baseline/recent`);
    const rets=needRet(rows,v);
    const base=rets.filter((_,i)=>rows[i].period==='baseline'&&fin(rets[i]));
    const recent=rets.filter((_,i)=>rows[i].period==='recent'&&fin(rets[i]));
    if(!base.length||!recent.length)v.push('baseline/recent任一期无样本,退化不可判');
    const be=mean(base),re=mean(recent);
    return{numerator:be===null?0:recent.filter(x=>x<be).length,metrics:{
      baselineExpectancyPct:be,recentExpectancyPct:re,
      degraded:be!==null&&re!==null?re<be:null,
      baselineSamples:base.length,recentSamples:recent.length}};}},
 '09.r':{kind:'recent-anomaly-missed',title:'行情异常漏选',statistical:false,
  compute(rows,ctx,v){boolCheck(rows,['missed'],v);
    const kinds=['stale','missing','conflict','outage','limit-locked'];
    for(const r of rows){if(r.missed!==true)v.push(`${r.sampleId}:非漏选样本混入分母`);
      if(r.anomalyKind!==null&&r.anomalyKind!==undefined&&!kinds.includes(r.anomalyKind))
        v.push(`${r.sampleId}:anomalyKind域外`);}
    const n=rows.filter(r=>kinds.includes(r.anomalyKind)).length;
    return{numerator:n,metrics:{missedCount:rows.length,
      anomalyShareOfMissedPct:rate(n,rows.length)}};}},
 '41.c':{kind:'unselected-outperformer',title:'未选中突出股',statistical:true,
  compute(rows,ctx,v){boolCheck(rows,['selected'],v);
    if(!fin(ctx.riseThresholdPct)||ctx.riseThresholdPct<=0)v.push('ctx.riseThresholdPct须正数');
    for(const r of rows)if(!Object.is(r.selected, false))v.push(`${r.sampleId}:已选中样本混入未选中分母`);
    const rets=needRet(rows,v);
    const hit=rets.filter(x=>fin(x)&&fin(ctx.riseThresholdPct)&&x>ctx.riseThresholdPct);
    return{numerator:hit.length,metrics:{riseThresholdPct:ctx.riseThresholdPct??null,
      avgLaterReturnPct:mean(hit)}};}},
 '41.d':{kind:'excluded-underperformer',title:'被排除表现不佳',statistical:true,
  compute(rows,ctx,v){boolCheck(rows,['excluded'],v);fieldCheck(rows,['excludeReason','benchmarkReturnPct'],v);
    for(const r of rows){if(r.excluded!==true)v.push(`${r.sampleId}:非排除样本混入分母`);
      if(!fin(r.benchmarkReturnPct))v.push(`${r.sampleId}:benchmarkReturnPct须有限数`);}
    const rets=needRet(rows,v);
    return{numerator:rows.filter((r,i)=>rets[i]!==null&&rets[i]<r.benchmarkReturnPct).length,metrics:{
      avgLaterReturnPct:mean(rets.filter(fin)),
      benchmarkReturnPct:mean(rows.map(r=>r.benchmarkReturnPct).filter(fin))}};}},
 '42.b':{kind:'edge-vs-market-luck',title:'统计优势vs偶然上涨',statistical:true,
  compute(rows,ctx,v){fieldCheck(rows,['marketReturnPct'],v);
    for(const r of rows)if(!fin(r.marketReturnPct))v.push(`${r.sampleId}:marketReturnPct须有限数`);
    const rets=needRet(rows,v);
    const sr=mean(rets.filter(fin)),mr=mean(rows.map(r=>r.marketReturnPct).filter(fin));
    return{numerator:rows.filter((r,i)=>rets[i]!==null&&rets[i]>r.marketReturnPct).length,metrics:{
      strategyReturnPct:sr,marketReturnPct:mr,
      excessPct:sr!==null&&mr!==null?sr-mr:null,
      edgeClaimAllowed:rows.length>=30}};}},
 '44.a':{kind:'missed-riser-reasons',title:'漏选上涨原因',statistical:false,
  compute(rows,ctx,v){boolCheck(rows,['missedRiser'],v);
    if(!fin(ctx.riseThresholdPct)||ctx.riseThresholdPct<=0)v.push('ctx.riseThresholdPct须正数');
    const rets=needRet(rows,v);const tally={};
    rows.forEach((r,i)=>{if(r.missedRiser){
      if(!r.reason||typeof r.reason!=='string')v.push(`${r.sampleId}:漏选须归因reason`);
      else tally[r.reason]=(tally[r.reason]??0)+1;
      if(fin(rets[i])&&fin(ctx.riseThresholdPct)&&rets[i]<=ctx.riseThresholdPct)
        v.push(`${r.sampleId}:声称明显上涨漏选但收益未过阈值`);}});
    const n=rows.filter(r=>r.missedRiser).length;
    return{numerator:n,metrics:{riseThresholdPct:ctx.riseThresholdPct??null,
      reasons:Object.entries(tally).map(([reason,count])=>({reason,count,
        sharePct:rate(count,n)}))}};}},
 '45.a':{kind:'gate-rejection-aftermath',title:'门禁排除后效',statistical:true,
  compute(rows,ctx,v){fieldCheck(rows,['gateKind'],v);
    for(const r of rows)if(!['risk','strategy-gate'].includes(r.gateKind))
      v.push(`${r.sampleId}:gateKind须risk/strategy-gate`);
    const rets=needRet(rows,v);
    const avoided=rets.filter(x=>fin(x)&&x<0).map(x=>-x);
    return{numerator:avoided.length,metrics:{avgAvoidedLossPct:mean(avoided)}};}},
 '45.b':{kind:'filter-value-control',title:'过滤条件对照价值',statistical:true,
  compute(rows,ctx,v){fieldCheck(rows,['group','filterName'],v);boolCheck(rows,['hit'],v);
    for(const r of rows)if(!['filter','control'].includes(r.group))v.push(`${r.sampleId}:group须filter/control`);
    const f=rows.filter(r=>r.group==='filter'),c=rows.filter(r=>r.group==='control');
    if(!f.length||!c.length)v.push('filter/control任一组无样本,对照不可判');
    const fr=rate(f.filter(r=>r.hit).length,f.length),cr=rate(c.filter(r=>r.hit).length,c.length);
    return{denominator:f.length,numerator:f.filter(r=>r.hit).length,metrics:{
      filterName:ctx.filterName??f[0]?.filterName??null,controlSamples:c.length,
      filterRatePct:fr,controlRatePct:cr,
      filterDeltaPct:fr!==null&&cr!==null?fr-cr:null}};}},
 '48.c':{kind:'ablation-effective-factor',title:'消融有效因子',statistical:true,
  compute(rows,ctx,v){fieldCheck(rows,['factor'],v);boolCheck(rows,['fullHit','ablatedHit'],v);
    if(!fin(ctx.minEffectPct)||ctx.minEffectPct<=0)v.push('ctx.minEffectPct须正数');
    const{ra,rb,delta}=paired(rows,'fullHit','ablatedHit');
    if(fin(delta)&&fin(ctx.minEffectPct)&&delta<ctx.minEffectPct)
      v.push(`消融下降${delta.toFixed(4)}未达门槛,不得判有效因子`);
    return{numerator:rows.filter(r=>r.fullHit).length,metrics:{
      factor:ctx.factor??rows[0]?.factor??null,fullRatePct:ra,ablatedRatePct:rb,
      ablationDropPct:delta}};}},
 '48.e':{kind:'ablation-ineffective-factor',title:'消融无效因子',statistical:true,
  compute(rows,ctx,v){fieldCheck(rows,['factor'],v);boolCheck(rows,['fullHit','ablatedHit'],v);
    if(!fin(ctx.minEffectPct)||ctx.minEffectPct<=0)v.push('ctx.minEffectPct须正数');
    const{ra,rb,delta}=paired(rows,'fullHit','ablatedHit');
    if(fin(delta)&&fin(ctx.minEffectPct)&&Math.abs(delta)>=ctx.minEffectPct)
      v.push(`消融影响${delta.toFixed(4)}已达门槛,不得判无效因子`);
    return{numerator:rows.filter(r=>r.fullHit).length,metrics:{
      factor:ctx.factor??rows[0]?.factor??null,fullRatePct:ra,ablatedRatePct:rb,
      ablationDropPct:delta}};}},
 '53.e':{kind:'decay-vs-regime',title:'真实退化vs环境',statistical:true,
  compute(rows,ctx,v){fieldCheck(rows,['strategy','period'],v);
    const rets=needRet(rows,v);
    const base=rets.filter((_,i)=>rows[i].period==='baseline'&&fin(rets[i]));
    const recentIdx=rows.map((r,i)=>i).filter(i=>rows[i].period==='recent');
    for(const i of recentIdx)if(!fin(rows[i].regimeAdjustedReturnPct))
      v.push(`${rows[i].sampleId}:recent须regimeAdjustedReturnPct`);
    if(!base.length||!recentIdx.length)v.push('baseline/recent任一期无样本,衰减不可判');
    const be=mean(base),re=mean(recentIdx.map(i=>rets[i]).filter(fin));
    const adj=mean(recentIdx.map(i=>rows[i].regimeAdjustedReturnPct).filter(fin));
    return{numerator:be===null?0:recentIdx.filter(i=>
      fin(rows[i].regimeAdjustedReturnPct)&&rows[i].regimeAdjustedReturnPct<be).length,metrics:{
      baselineExpectancyPct:be,recentExpectancyPct:re,
      regimeAdjustedExpectancyPct:adj,
      trueDecay:be!==null&&adj!==null?adj<be:null}};}},
};
// 数据增量四条:同配对算术,各自额外防泄漏字段,串类拒绝
for(const[id,dataKind,extra]of[['49.b','capital',()=>{}],
  ['49.d','news',(rows,ctx,v)=>{if(ctx.newsFirstKnownChecked!==true)v.push('新闻须核首次可知(ctx.newsFirstKnownChecked)');
    for(const r of rows){if(!fin(r.newsFirstKnownAt))v.push(`${r.sampleId}:缺newsFirstKnownAt`);
      else if(r.newsFirstKnownAt>r.decisionAt)v.push(`${r.sampleId}:新闻首次可知晚于决策`);}}],
  ['49.e','fundamental',(rows,ctx,v)=>{if(!/^\d{4}Q[1-4]$/.test(ctx.reportPeriod??''))
      v.push('ctx.reportPeriod须YYYYQn');
    for(const r of rows)if(r.reportPeriod!==ctx.reportPeriod)v.push(`${r.sampleId}:财报期串期`);}],
  ['49.g','history',(rows,ctx,v)=>{if(!dayOk(ctx.experienceCutoffDay))v.push('ctx.experienceCutoffDay须合法日期');
    for(const r of rows){if(!dayOk(r.experienceDate))v.push(`${r.sampleId}:缺experienceDate`);
      else if(dayOk(ctx.experienceCutoffDay)&&r.experienceDate>ctx.experienceCutoffDay)
        v.push(`${r.sampleId}:经验样本晚于截止日`);}}]]){
  SPECS[id]={kind:`data-value-${dataKind}`,title:`数据增量-${dataKind}`,statistical:true,
    compute(rows,ctx,v){fieldCheck(rows,['dataKind'],v);boolCheck(rows,['baseHit','withHit'],v);
      for(const r of rows)if(r.dataKind!==dataKind)v.push(`${r.sampleId}:数据类别串项,本条${dataKind}`);
      extra(rows,ctx,v);
      const{ra,rb,delta}=paired(rows,'withHit','baseHit');
      return{numerator:rows.filter(r=>r.withHit).length,metrics:{dataKind,
        baseRatePct:rb,withDataRatePct:ra,independentDeltaPct:delta,
        ...(dataKind==='fundamental'?{reportPeriod:ctx.reportPeriod??null}:{}),
        ...(dataKind==='history'?{experienceCutoffDay:ctx.experienceCutoffDay??null}:{})}};}};
}
// 公平排名四条:行=参评策略,分子=与共同口径一致数,不全同即不公平违规
for(const[id,kind,title,fields,keyOf,metricsOf]of[
  ['51.a','fair-rank-same-data','同数据口径',['dataHash'],r=>r.dataHash,
    r=>({sharedDataHash:String(r.dataHash).slice(0,12)})],
  ['51.b','fair-rank-same-window','同时间范围',['from','to'],r=>`${r.from}|${r.to}`,
    r=>({window:[r.from,r.to]})],
  ['51.c','fair-rank-same-benchmark','同基准',['benchmark'],r=>r.benchmark,
    r=>({benchmark:r.benchmark})],
  ['51.d','fair-rank-same-tradability','同可成交条件',['fillRule','costPct'],
    r=>`${r.fillRule}|${r.costPct}`,r=>({fillRule:r.fillRule,costPct:r.costPct})]]){
  SPECS[id]={kind,title:`公平排名-${title}`,statistical:false,
    compute(rows,ctx,v){fieldCheck(rows,fields,v);
      if(rows.length<2)v.push('参评策略须>=2');
      if(id==='51.a')for(const r of rows)
        if(!/^[a-f0-9]{64}$/i.test(r.dataHash??''))v.push(`${r.sampleId}:dataHash须sha256`);
      if(id==='51.b')for(const r of rows)
        if(!dayOk(r.from)||!dayOk(r.to)||r.from>r.to)v.push(`${r.sampleId}:from/to不合法`);
      if(id==='51.d')for(const r of rows)
        if(!fin(r.costPct)||r.costPct<0)v.push(`${r.sampleId}:costPct须非负数`);
      const keys=rows.map(keyOf),common=keys[0];
      const n=keys.filter(k=>k===common).length;
      if(new Set(keys).size!==1)v.push(`${title}不一致,排名不公平`);
      return{numerator:n,metrics:{strategies:rows.length,...(rows[0]?metricsOf(rows[0]):{})}};}};
}
export const STUDY21_IDS=Object.keys(SPECS).sort();
export const STUDY21_SPECS=Object.fromEntries(STUDY21_IDS.map(id=>
  [id,{id,kind:SPECS[id].kind,title:SPECS[id].title,statistical:SPECS[id].statistical}]));

function evidenceTier(rows){
  const withRet=rows.filter(r=>r.returnPct!==undefined||r.buyPrice!==undefined);
  if(!withRet.length)return'no-return-rows';
  return withRet.every(r=>r.buyPrice!==undefined&&r.sellPrice!==undefined)
    ?'price-recomputed':'claimed-returns';
}
function spanOf(rows){
  if(!rows.length)return{from:null,to:null,spanDays:null};
  const ts=rows.map(r=>r.decisionAt),lo=Math.min(...ts),hi=Math.max(...ts);
  return{from:new Date(lo).toISOString().slice(0,10),
    to:new Date(hi).toISOString().slice(0,10),spanDays:(hi-lo)/86400000};
}
// 声称聚合比对:计数精确,率/指标容差TOL,布尔精确;未知声称键列uncompared不静默通过
function compareClaimed(claimed,computed){
  const mismatches=[],uncompared=[];
  if(claimed===undefined||claimed===null)return{mismatches,uncompared,claimedPresent:false};
  if(!isObj(claimed))return{mismatches:['claimed须对象'],uncompared,claimedPresent:true};
  for(const[k,val]of Object.entries(claimed)){
    const got=k in computed?computed[k]:computed.metrics?.[k];
    if(got===undefined){uncompared.push(k);continue;}
    const ok=(k==='denominator'||k==='numerator')?val===got:
      typeof got==='boolean'||typeof val==='boolean'?val===got:
      fin(val)&&fin(got)?Math.abs(val-got)<=TOL:val===got;
    if(!ok)mismatches.push(`${k}:声称${JSON.stringify(val)}≠复算${JSON.stringify(got)}`);
  }
  return{mismatches,uncompared,claimedPresent:true};
}

export function recalcStudy21(id,input={}){
  const spec=SPECS[id];
  const base={id:id??null,kind:spec?.kind??null,acceptance:'not-formally-accepted',
    conclusionScope:'offline-sample-recalc-only',
    longCycleConclusion:'not-assessed-no-long-cycle-promise'};
  if(!spec)return{...base,status:'rejected',violations:[`未知研究编号${id}`]};
  if(!isObj(input)||payloadRejection(input)||simulatedMarker(input))
    return{...base,status:'rejected',violations:['input被拒/模拟标记']};
  const ctx=isObj(input.ctx)?input.ctx:{};
  if(input.kind!==undefined&&input.kind!==spec.kind)
    return{...base,status:'rejected',violations:[`研究类别串项:本条${spec.kind},入参${input.kind}`]};
  const prep=prepare(input.rows,ctx);
  const violations=[...prep.violations];
  let computed=null;
  if(prep.rows.length){
    const c=spec.compute(prep.rows,ctx,violations);
    const denominator=c.denominator??prep.rows.length;
    computed={denominator,numerator:c.numerator,ratePct:rate(c.numerator,denominator),
      metrics:c.metrics};
  }
  const cmp=computed?compareClaimed(input.claimed,computed)
    :{mismatches:[],uncompared:[],claimedPresent:input.claimed!=null};
  const minSamples=Number.isSafeInteger(ctx.minSamples)&&ctx.minSamples>0?ctx.minSamples:30;
  const insufficient=spec.statistical&&computed!==null&&computed.denominator<minSamples;
  const status=violations.length?'rejected':
    prep.invalid.length||!computed?'incomplete-denominator':
    cmp.mismatches.length?'mismatch':
    insufficient?'insufficient-samples':
    cmp.claimedPresent?'ok-recalculated':'recalculated-unclaimed';
  return{...base,status,computed,violations,invalidRows:prep.invalid,
    duplicatesExcluded:prep.duplicatesExcluded,mismatches:cmp.mismatches,
    uncomparedClaimedKeys:cmp.uncompared,
    sources:[...new Set(prep.rows.map(r=>r.source))],
    evidenceTier:evidenceTier(prep.rows),sampleSpan:spanOf(prep.rows),
    minSamples:spec.statistical?minSamples:null,
    note:'仅证明给定行算术自洽;样本完整性/来源真实性/长周期有效性未验,不升级签收'};
}

// 策略健康逐样本复算:行收益(价格优先)按decisionAt排序后喂既有strategyHealth/
// hitRate/payoff,与声称health/expectancy/winRate/total比对。样本<30恒unknown。
export function strategyHealthRecalc(input={}){
  const base={acceptance:'not-formally-accepted',
    conclusionScope:'offline-sample-recalc-only',
    longCycleConclusion:'not-assessed-no-long-cycle-promise'};
  if(!isObj(input)||payloadRejection(input)||simulatedMarker(input))
    return{...base,status:'rejected',violations:['input被拒/模拟标记']};
  const ctx=isObj(input.ctx)?input.ctx:{};
  const prep=prepare(input.rows,ctx);
  const violations=[...prep.violations];
  const sorted=[...prep.rows].sort((a,b)=>a.decisionAt-b.decisionAt);
  const rets=needRet(sorted,violations).filter(fin);
  const health=strategyHealth(rets,ctx.minSamples??30);
  const computed={total:rets.length,health:health.health,
    expectancy:health.expectancy??null,winRate:health.winRate??null,
    median:health.median??null,recentExpectancy:health.recentExpectancy??null,
    maxDrawdownPct:health.maxDrawdownPct??null,
    hitRatePct:hitRate(rets,ctx.thresholdPct??0).value??null,
    payoff:payoff(rets).value??null,healthReason:health.reason??null};
  const cmp=compareClaimed(input.claimed,{...computed,metrics:{}});
  const status=violations.length?'rejected':
    prep.invalid.length||!sorted.length?'incomplete-denominator':
    cmp.mismatches.length?'mismatch':
    health.health==='unknown'?'insufficient-or-unknown':
    cmp.claimedPresent?'ok-recalculated':'recalculated-unclaimed';
  return{...base,status,computed,violations,invalidRows:prep.invalid,
    duplicatesExcluded:prep.duplicatesExcluded,mismatches:cmp.mismatches,
    uncomparedClaimedKeys:cmp.uncompared,
    sources:[...new Set(sorted.map(r=>r.source))],
    evidenceTier:evidenceTier(sorted),sampleSpan:spanOf(sorted),
    note:'health沿既有口径(期望>0且胜率>=40%,未改阈值);离线样本不承诺长周期健康'};
}
