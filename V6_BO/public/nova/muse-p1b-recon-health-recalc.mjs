// P1-B113 对账/策略健康后端语义可自主项：研究类 9 条逐行复算层。
// 对象：对账底座(reconcileLedgers)名下研究 7 条 11.a/11.b/13.a/30.d/30.f/
// 30.g/40.a（此前只有聚合自报 extra 字段值域校验，见 batch71-line03）+
// 策略健康底座(strategyHealth)名下 STR04/STR09（此前只有分层/名册聚合
// 自报，见 muse-semantics-mod0912）。研究21条已由 batch71-line04 逐样本
// 复算，本层补齐其余 9 条，口径与 line04 一致：
// 只证明"给定行算术自洽"，不证明样本完整/来源真实/长周期有效；
// acceptance 恒 not-formally-accepted，不升级层级、不计签收。
// 缺失不填零；无效行不静默缩小分母(incomplete-denominator)；未来函数/
// 重复冲突/串日串类/资格外行混入/价格与声称收益不符一律 rejected；
// 统计类样本不足判 insufficient-samples。阈值沿调用方 ctx 传入，
// 本层不擅定正式阈值（普跌/容量/分层样本门槛均如此）。
import {payloadRejection,simulatedMarker} from './muse-wiring-state.mjs';
import {strategyHealth} from './takeover-05.mjs';
import {limitFill} from './takeover-04.mjs';

const fin=v=>typeof v==='number'&&Number.isFinite(v);
const isObj=v=>v&&typeof v==='object'&&!Array.isArray(v);
const code6=v=>typeof v==='string'&&/^\d{6}$/.test(v);
const str=v=>typeof v==='string'&&v.trim()!=='';
const dayOk=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&
  !Number.isNaN(Date.parse(v+'T00:00:00Z'))&&
  new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const rate=(n,d)=>d?n/d*100:null;
const MAX_ROWS=50000,TOL=0.011;
const canon=v=>Array.isArray(v)?`[${v.map(canon).join(',')}]`:
  isObj(v)?`{${Object.keys(v).sort().map(k=>`${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`:
  JSON.stringify(v)??'undefined';

// 逐行收益：与 line04 同口径，价格复算优先，声称不符违规。
function rowReturn(r,violations){
  const hasBuy=r.buyPrice!==undefined,hasSell=r.sellPrice!==undefined;
  if(hasBuy!==hasSell){violations.push(`${r.sampleId}:buy/sell价格须成对`);return null;}
  if(hasBuy){
    const cost=r.costPct??0;
    if(!fin(r.buyPrice)||r.buyPrice<=0||!fin(r.sellPrice)||r.sellPrice<=0||
       !fin(cost)||cost<0||cost>10){violations.push(`${r.sampleId}:价格/成本域外`);return null;}
    const v=(r.sellPrice/r.buyPrice-1)*100-cost;
    if(r.returnPct!==undefined&&(!fin(r.returnPct)||Math.abs(r.returnPct-v)>TOL))
      violations.push(`${r.sampleId}:声称收益与价格复算不符`);
    return v;
  }
  if(r.returnPct===undefined)return null;
  if(!fin(r.returnPct)||r.returnPct<-100||r.returnPct>10000){
    violations.push(`${r.sampleId}:returnPct域外`);return null;}
  return r.returnPct;
}
function prepare(rows,ctx){
  const violations=[],invalid=[];
  if(!Array.isArray(rows)||!rows.length)
    return{rows:[],invalid:['rows-empty'],violations,duplicatesExcluded:0};
  if(rows.length>MAX_ROWS)
    return{rows:[],invalid:[],violations:[`rows超过${MAX_ROWS}须分片`],duplicatesExcluded:0};
  const seen=new Map();let duplicatesExcluded=0;const out=[];
  for(const r of rows){
    if(!isObj(r)||payloadRejection(r)||simulatedMarker(r)){
      invalid.push('row-not-object-or-rejected');continue;}
    const miss=['sampleId','source','firstKnownAt','decisionAt']
      .filter(k=>r[k]===undefined||r[k]===null||r[k]==='');
    if(miss.length){invalid.push(`${r.sampleId??'?'}:缺${miss.join('/')}`);continue;}
    if(typeof r.sampleId!=='string'||!str(r.source)){
      invalid.push(`${r.sampleId}:sampleId/source须非空字符串`);continue;}
    if(!fin(r.firstKnownAt)||!fin(r.decisionAt)){
      invalid.push(`${r.sampleId}:时点须epoch ms`);continue;}
    if(r.firstKnownAt>r.decisionAt)
      violations.push(`${r.sampleId}:首次可知晚于决策(未来函数)`);
    if(ctx.expectedSource!==undefined&&r.source!==ctx.expectedSource)
      violations.push(`${r.sampleId}:来源≠期望${ctx.expectedSource}`);
    const prev=seen.get(r.sampleId);
    if(prev!==undefined){
      if(prev===canon(r))duplicatesExcluded++;
      else violations.push(`${r.sampleId}:同sampleId内容冲突(重复计数/串样本)`);
      continue;
    }
    seen.set(r.sampleId,canon(r));out.push(r);
  }
  return{rows:out,invalid,violations,duplicatesExcluded};
}
const needRet=(rows,v)=>rows.map(r=>{
  const x=rowReturn(r,v);
  if(x===null)v.push(`${r.sampleId}:缺可复算收益(价格或returnPct)`);
  return x;});
const fieldCheck=(rows,fields,v)=>{
  for(const r of rows)for(const f of fields)
    if(r[f]===undefined||r[f]===null||r[f]==='')v.push(`${r.sampleId}:缺${f}`);};
const boolCheck=(rows,fields,v)=>{
  for(const r of rows)for(const f of fields)
    if(typeof r[f]!=='boolean')v.push(`${r.sampleId}:${f}须布尔`);};
// 同日研究(11.a/13.a)：ctx.tradeDate 必填且逐行一致，串日拒绝。
function sameDay(rows,ctx,v){
  if(!dayOk(ctx.tradeDate)){v.push('ctx.tradeDate须合法日期');return;}
  for(const r of rows)if(r.tradeDate!==ctx.tradeDate)
    v.push(`${r.sampleId}:tradeDate串日(本条${ctx.tradeDate})`);
}
function dupCode(rows,v){
  const seen=new Set();
  for(const r of rows){if(seen.has(r.code))v.push(`${r.sampleId}:code重复计数${r.code}`);
    seen.add(r.code);}
}

// 恢复顺序三条共用算术，身份字段区分串类：sector/code/strategy。
function recovery(rows,ctx,v,keyField){
  fieldCheck(rows,[keyField,'troughDate'],v);boolCheck(rows,['recovered'],v);
  const seen=new Set();
  for(const r of rows){
    if(seen.has(r[keyField]))v.push(`${r.sampleId}:${keyField}重复`);
    seen.add(r[keyField]);
    if(!dayOk(r.troughDate))v.push(`${r.sampleId}:troughDate不合法`);
    if(r.recovered===true){
      if(!dayOk(r.recoverDate))v.push(`${r.sampleId}:已恢复须recoverDate`);
      else if(dayOk(r.troughDate)&&r.recoverDate<r.troughDate)
        v.push(`${r.sampleId}:恢复日早于谷底日`);
    }else if(r.recoverDate!==undefined&&r.recoverDate!==null)
      v.push(`${r.sampleId}:未恢复却带recoverDate(口径矛盾)`);
    if(r.drawdownPct!==undefined&&(!fin(r.drawdownPct)||r.drawdownPct>0||r.drawdownPct<-100))
      v.push(`${r.sampleId}:drawdownPct须[-100,0]`);
  }
  const done=rows.filter(r=>r.recovered&&dayOk(r.recoverDate)&&dayOk(r.troughDate))
    .map(r=>({key:r[keyField],recoverDate:r.recoverDate,
      recoveryDays:(Date.parse(r.recoverDate+'T00:00:00Z')-
        Date.parse(r.troughDate+'T00:00:00Z'))/86400000}))
    .sort((a,b)=>a.recoverDate<b.recoverDate?-1:a.recoverDate>b.recoverDate?1:
      String(a.key)<String(b.key)?-1:1);
  const days=done.map(d=>d.recoveryDays).sort((a,b)=>a-b);
  const mid=Math.floor(days.length/2);
  return{numerator:rows.filter(r=>r.recovered).length,metrics:{
    recoveryOrder:done.map(d=>d.key),
    unrecovered:rows.filter(r=>!r.recovered).map(r=>r[keyField]),
    medianRecoveryDays:days.length?(days.length%2?days[mid]:(days[mid-1]+days[mid])/2):null,
    firstRecovered:done[0]?.key??null,lastRecovered:done.at(-1)?.key??null}};
}

// 成交量是市场合计。缺少价格、上限或成交量时不计入已知成交性分母。
// 13.a 保留原接口允许的单独布尔回执，部分行情不得再用自报值补齐。
export function observedBuyFill(r,v=[],allowDeclared=false){
  const hasQuote=['price','limitUp','limitDown','volume'].some(k=>Object.hasOwn(r,k));
  if(allowDeclared&&!hasQuote&&typeof r.fillable==='boolean')return r.fillable;
  if(r.price==null||r.limitUp==null||r.volume==null)return null;
  if(r.limitDown==null&&r.price<r.limitUp&&r.volume!==0)return null;
  if(!fin(r.volume)||r.volume<0){v.push(r.sampleId+':成交量无效');return null;}
  const f=limitFill('buy',r.price,r.limitUp,r.limitDown??0,r.volume);
  if(f.reason==='input-invalid'){v.push(r.sampleId+':价格或上下限无效');return null;}
  const ok=r.volume===0?false:f.fillable;
  if(r.fillable!==undefined&&r.fillable!==ok)v.push(r.sampleId+':自报fillable与复算不符');
  return ok;
}

const SPECS={
 '11.a':{kind:'crash-day-diffusion',title:'普跌日风险扩散与策略集体退化',statistical:true,
  compute(rows,ctx,v){
    fieldCheck(rows,['code','tradeDate','sector'],v);
    boolCheck(rows,['selected'],v);sameDay(rows,ctx,v);dupCode(rows,v);
    if(!fin(ctx.panicThresholdPct)||ctx.panicThresholdPct>=0)
      v.push('ctx.panicThresholdPct须负数(恐慌阈值由调用方定)');
    for(const r of rows)if(!code6(r.code))v.push(`${r.sampleId}:code须六位`);
    const rets=needRet(rows,v);
    const decliners=rets.filter(x=>fin(x)&&x<0).length;
    const panic=fin(ctx.panicThresholdPct)
      ?rets.filter(x=>fin(x)&&x<=ctx.panicThresholdPct).length:0;
    const sel=rets.filter((x,i)=>rows[i].selected&&fin(x));
    const unsel=rets.filter((x,i)=>!rows[i].selected&&fin(x));
    if(!sel.length||!unsel.length)v.push('selected/未选中任一组无样本,集体退化不可判');
    const bySector=new Map();
    rows.forEach((r,i)=>{if(!fin(rets[i]))return;
      const s=bySector.get(r.sector)??{n:0,down:0};
      s.n++;if(rets[i]<0)s.down++;bySector.set(r.sector,s);});
    const diffused=[...bySector.values()].filter(s=>s.down*2>s.n).length;
    return{numerator:decliners,metrics:{
      declinerRatePct:rate(decliners,rows.length),
      panicCount:panic,panicRatePct:rate(panic,rows.length),
      avgReturnPct:mean(rets.filter(fin)),
      selectedAvgReturnPct:mean(sel),unselectedAvgReturnPct:mean(unsel),
      selectedExcessPct:sel.length&&unsel.length?mean(sel)-mean(unsel):null,
      sectors:bySector.size,diffusedSectors:diffused,
      sectorDiffusionPct:rate(diffused,bySector.size)}};}},
 '11.b':{kind:'crash-strategy-exposure',title:'普跌策略风险暴露与过滤价值',statistical:true,
  compute(rows,ctx,v){
    fieldCheck(rows,['strategy','code'],v);
    boolCheck(rows,['passedFilter','wrongPick'],v);
    for(const r of rows){
      if(!code6(r.code))v.push(`${r.sampleId}:code须六位`);
      if(!fin(r.exposurePct)||r.exposurePct<0||r.exposurePct>100)
        v.push(`${r.sampleId}:exposurePct须[0,100]`);
      if(Object.is(r.passedFilter, false)&&fin(r.exposurePct)&&r.exposurePct>0)
        v.push(`${r.sampleId}:被过滤却占仓位暴露(口径矛盾)`);
    }
    const passed=rows.filter(r=>r.passedFilter);
    const filtered=rows.filter(r=>!r.passedFilter);
    if(!passed.length||!filtered.length)
      v.push('passedFilter/被过滤任一组无样本,过滤价值不可判');
    const byStrategy={};
    for(const r of rows){
      const s=byStrategy[r.strategy]??={candidates:0,passed:0,wrongPassed:0,exposurePct:0};
      s.candidates++;
      if(r.passedFilter){s.passed++;s.exposurePct+=fin(r.exposurePct)?r.exposurePct:0;
        if(r.wrongPick)s.wrongPassed++;}
      byStrategy[r.strategy]=s;
    }
    for(const[name,s]of Object.entries(byStrategy)){
      if(s.exposurePct>100+TOL)v.push(`策略${name}暴露合计${s.exposurePct.toFixed(2)}%>100%`);
      s.wrongPickRatePct=rate(s.wrongPassed,s.passed);
    }
    const wrongPassed=passed.filter(r=>r.wrongPick).length;
    const wrongFiltered=filtered.filter(r=>r.wrongPick).length;
    const wp=rate(wrongPassed,passed.length),wf=rate(wrongFiltered,filtered.length);
    return{denominator:passed.length,numerator:wrongPassed,sampleCount:rows.length,metrics:{
      candidates:rows.length,filteredOut:filtered.length,
      wrongPickRatePct:wp,filteredWrongRatePct:wf,
      filterValuePct:wp!==null&&wf!==null?wf-wp:null,
      totalExposurePct:passed.reduce((s,r)=>s+(fin(r.exposurePct)?r.exposurePct:0),0),
      byStrategy}};}},
 '13.a':{kind:'limit-up-crowding',title:'千股涨停普涨排队买不进',statistical:false,
  compute(rows,ctx,v){
    fieldCheck(rows,['code','tradeDate'],v);
    boolCheck(rows,['atLimitUp','hit'],v);sameDay(rows,ctx,v);dupCode(rows,v);
    let unfillableHits=0,fillableHits=0;
    for(const r of rows){
      if(!code6(r.code))v.push(`${r.sampleId}:code须六位`);
      const fillable=observedBuyFill(r,v,true);
      if(r.hit&&Object.is(fillable, false))unfillableHits++;
      if(r.hit&&fillable===true)fillableHits++;
    }
    const limitUps=rows.filter(r=>r.atLimitUp).length;
    const hits=rows.filter(r=>r.hit).length;
    const known=unfillableHits+fillableHits;
    return{numerator:unfillableHits,denominator:known,metrics:{
      rosterCount:rows.length,limitUpCount:limitUps,
      limitUpRatePct:rate(limitUps,rows.length),
      isThousandLimitUp:limitUps>=1000,hitCount:hits,
      hitLimitUpCount:rows.filter(r=>r.hit&&r.atLimitUp).length,
      unknownFillHitCount:hits-known,knownFillHitCount:known,
      unfillableHitRatePct:rate(unfillableHits,known),
      fillableHitCount:fillableHits}};}},
 '30.d':{kind:'sector-recovery-order',title:'板块恢复顺序',statistical:false,
  compute:(rows,ctx,v)=>recovery(rows,ctx,v,'sector')},
 '30.f':{kind:'core-stock-recovery-order',title:'核心股票恢复顺序',statistical:false,
  compute(rows,ctx,v){
    boolCheck(rows,['isCore'],v);
    for(const r of rows){
      if(!code6(r.code))v.push(`${r.sampleId}:code须六位`);
      if(r.isCore!==true)v.push(`${r.sampleId}:非核心股混入分母`);
    }
    return recovery(rows,ctx,v,'code');}},
 '30.g':{kind:'strategy-signal-recovery-order',title:'策略信号恢复顺序',statistical:false,
  compute:(rows,ctx,v)=>recovery(rows,ctx,v,'strategy')},
 '40.a':{kind:'capacity-tradability',title:'机会容量与可成交性',statistical:true,
  compute(rows,ctx,v){
    fieldCheck(rows,['code'],v);dupCode(rows,v);
    if(!fin(ctx.maxParticipationPct)||ctx.maxParticipationPct<=0||ctx.maxParticipationPct>100)
      v.push('ctx.maxParticipationPct须(0,100](容量门槛由调用方定)');
    const buckets={'<=1%':{n:0,exec:0},'1-5%':{n:0,exec:0},'>5%':{n:0,exec:0}};
    let executable=0,unknown=0,underCap=0;
    for(const r of rows){
      if(!code6(r.code))v.push(`${r.sampleId}:code须六位`);
      if(!fin(r.plannedAmount)||r.plannedAmount<=0)
        v.push(`${r.sampleId}:plannedAmount须正数`);
      if(!fin(r.avgDailyAmount)||r.avgDailyAmount<=0)
        v.push(`${r.sampleId}:avgDailyAmount须正数(流动性分母)`);
      if(r.floatMarketCap!==undefined&&(!fin(r.floatMarketCap)||r.floatMarketCap<=0))
        v.push(`${r.sampleId}:floatMarketCap须正数`);
      if(!fin(r.plannedAmount)||!fin(r.avgDailyAmount)||r.avgDailyAmount<=0)continue;
      const part=r.plannedAmount/r.avgDailyAmount*100;
      if(r.participationPct!==undefined&&
         (!fin(r.participationPct)||Math.abs(r.participationPct-part)>TOL))
        v.push(`${r.sampleId}:声称参与率与金额复算不符`);
      const fillable=observedBuyFill(r,v);
      const b=part<=1?buckets['<=1%']:part<=5?buckets['1-5%']:buckets['>5%'];
      b.n++;
      if(!fin(ctx.maxParticipationPct)||part>ctx.maxParticipationPct)continue;
      underCap++;
      if(fillable===null){b.unknown=(b.unknown??0)+1;unknown++;}
      else if(fillable){b.exec++;executable++;}
    }
    for(const bk of Object.values(buckets)){
      bk.unknown??=0;
      bk.known=bk.n-bk.unknown;
      bk.ineligible=bk.known-bk.exec;
      bk.executableRatePct=rate(bk.exec,bk.known);
    }
    const known=rows.length-unknown;
    return{numerator:executable,denominator:known,metrics:{
      totalCount:rows.length,participationEligibleCount:underCap,knownCount:known,
      ineligibleCount:known-executable,unknownCount:unknown,coveragePct:rate(known,rows.length),
      executableRatePct:rate(executable,known),
      maxParticipationPct:ctx.maxParticipationPct??null,buckets}};}},
 'STR04':{kind:'regime-strata-health',title:'市场分层样本收益风险',statistical:true,
  compute(rows,ctx,v){
    fieldCheck(rows,['regime'],v);
    const rets=needRet(rows,v);
    const groups=new Map();
    rows.forEach((r,i)=>{if(!fin(rets[i]))return;
      const g=groups.get(r.regime)??[];g.push({ret:rets[i],at:r.decisionAt});
      groups.set(r.regime,g);});
    if(groups.size<2)v.push('市场环境分层须>=2');
    const strata={};let totalN=0,weightedSum=0;
    for(const[regime,g]of groups){
      g.sort((a,b)=>a.at-b.at);
      const h=strategyHealth(g.map(x=>x.ret),ctx.minSamples??30);
      strata[regime]={n:g.length,expectancyPct:mean(g.map(x=>x.ret)),
        winRatePct:rate(g.filter(x=>x.ret>0).length,g.length),
        health:h.health,maxDrawdownPct:h.maxDrawdownPct??null,
        sufficient:g.length>=(Number.isSafeInteger(ctx.minSamples)?ctx.minSamples:30)};
      totalN+=g.length;weightedSum+=g.reduce((s,x)=>s+x.ret,0);
    }
    return{numerator:totalN,metrics:{regimes:groups.size,strata,
      weightedExpectancyPct:totalN?weightedSum/totalN:null,
      insufficientRegimes:Object.entries(strata)
        .filter(([,s])=>!s.sufficient).map(([k])=>k)}};}},
 'STR09':{kind:'survivorship-roster',title:'幸存者偏差当时名册',statistical:false,
  compute(rows,ctx,v){
    fieldCheck(rows,['code','rosterStatus'],v);boolCheck(rows,['includedInStudy'],v); // 字段名避开信封 status 碰撞(suspended 判 locked)
    if(!dayOk(ctx.asOfDay))v.push('ctx.asOfDay须合法日期(当时名册时点)');
    dupCode(rows,v);
    const statuses=['listed','delisted','trading-halt','ST']; // trading-halt=停牌(值 suspended 触发信封 locked 拒绝,改名)
    for(const r of rows){
      if(!code6(r.code))v.push(`${r.sampleId}:code须六位`);
      if(!statuses.includes(r.rosterStatus))v.push(`${r.sampleId}:rosterStatus域外`);
      if(dayOk(ctx.asOfDay)&&r.listedDate!==undefined&&
         (!dayOk(r.listedDate)||r.listedDate>ctx.asOfDay))
        v.push(`${r.sampleId}:上市日晚于名册时点(未来名册)`);
      if(dayOk(ctx.asOfDay)&&r.delistDate!==undefined&&
         (!dayOk(r.delistDate)||r.delistDate<=ctx.asOfDay))
        v.push(`${r.sampleId}:退市日不晚于名册时点(当时已不在册)`);
      if((r.rosterStatus==='delisted'||r.rosterStatus==='trading-halt')&&Object.is(r.includedInStudy, false))
        v.push(`${r.sampleId}:退市/停牌证券被排除出研究(幸存者偏差)`);
    }
    const delisted=rows.filter(r=>r.rosterStatus==='delisted').length;
    const suspended=rows.filter(r=>r.rosterStatus==='trading-halt').length;
    return{numerator:rows.filter(r=>r.includedInStudy).length,metrics:{
      asOfDay:ctx.asOfDay??null,delisted,suspended,
      stCount:rows.filter(r=>r.rosterStatus==='ST').length,
      excludedCount:rows.filter(r=>!r.includedInStudy).length,
      rosterHasDelistedOrSuspended:delisted+suspended>0}};}},
};
export const RECON_HEALTH9_IDS=Object.freeze(Object.keys(SPECS).sort());
export const RECON_HEALTH9_SPECS=Object.freeze(Object.fromEntries(
  RECON_HEALTH9_IDS.map(id=>[id,{id,kind:SPECS[id].kind,title:SPECS[id].title,
    statistical:SPECS[id].statistical}])));

function compareClaimed(claimed,computed){
  const mismatches=[],uncompared=[];
  if(claimed===undefined||claimed===null)
    return{mismatches,uncompared,claimedPresent:false};
  if(!isObj(claimed))
    return{mismatches:['claimed须对象'],uncompared,claimedPresent:true};
  for(const[k,val]of Object.entries(claimed)){
    const got=k in computed?computed[k]:computed.metrics?.[k];
    if(got===undefined){uncompared.push(k);continue;}
    const ok=(k==='denominator'||k==='numerator')?val===got:
      typeof got==='boolean'||typeof val==='boolean'?val===got:
      fin(val)&&fin(got)?Math.abs(val-got)<=TOL:
      canon(val)===canon(got);
    if(!ok)mismatches.push(`${k}:声称${JSON.stringify(val)}≠复算${JSON.stringify(got)}`);
  }
  return{mismatches,uncompared,claimedPresent:true};
}

export function recalcReconHealth9(id,input={}){
  const spec=SPECS[id];
  const base={id:id??null,kind:spec?.kind??null,level:'partial',
    acceptance:'not-formally-accepted',
    conclusionScope:'offline-sample-recalc-only',
    longCycleConclusion:'not-assessed-no-long-cycle-promise',
    externalRemainder:'真实全集样本导出/分母完整性指纹/正式入口集成/签收'};
  if(!spec)return{...base,status:'rejected',violations:[`未知编号${id}`]};
  if(!isObj(input)||payloadRejection(input)||simulatedMarker(input))
    return{...base,status:'rejected',violations:['input被拒/模拟标记']};
  const ctx=isObj(input.ctx)?input.ctx:{};
  if(input.kind!==undefined&&input.kind!==spec.kind)
    return{...base,status:'rejected',
      violations:[`类别串项:本条${spec.kind},入参${input.kind}`]};
  const prep=prepare(input.rows,ctx);
  const violations=[...prep.violations];
  let computed=null,c0=null;
  if(prep.rows.length){
    const c=spec.compute(prep.rows,ctx,violations);c0=c;
    const denominator=c.denominator??prep.rows.length;
    computed={denominator,numerator:c.numerator,
      ratePct:rate(c.numerator,denominator),metrics:c.metrics};
  }
  const cmp=computed?compareClaimed(input.claimed,computed)
    :{mismatches:[],uncompared:[],claimedPresent:input.claimed!=null};
  const minSamples=Number.isSafeInteger(ctx.minSamples)&&ctx.minSamples>0
    ?ctx.minSamples:30;
  const insufficient=spec.statistical&&computed!==null&&
    (c0?.sampleCount??computed.denominator)<minSamples;
  const status=violations.length?'rejected':
    prep.invalid.length||!computed?'incomplete-denominator':
    cmp.mismatches.length?'mismatch':
    insufficient?'insufficient-samples':
    cmp.claimedPresent?'ok-recalculated':'recalculated-unclaimed';
  return{...base,status,computed,violations,invalidRows:prep.invalid,
    duplicatesExcluded:prep.duplicatesExcluded,mismatches:cmp.mismatches,
    uncomparedClaimedKeys:cmp.uncompared,
    sources:[...new Set(prep.rows.map(r=>r.source))],
    minSamples:spec.statistical?minSamples:null,
    note:'仅证明给定行算术自洽;样本完整性/来源真实性/长周期有效性未验,不升级签收'};
}

// 后台只读接口适配：供 server handler readHandlers 注入（框架无关）。
// query: {id} 编号须在本层 9 条内；样本行由集成方从真实导出注入
// loadRows(id,query) -> {rows,claimed,ctx}，本层不造样本、不读生产库。
export function createReconHealthReadHandler(loadRows){
  if(typeof loadRows!=='function')
    throw new Error('recon-health: 必须注入 loadRows 真实样本导出函数');
  return async({query={}}={})=>{
    const id=query.id;
    if(!RECON_HEALTH9_IDS.includes(id))
      return{ok:false,state:'rejected',reason:'unknown-recon-health-id',
        acceptance:'not-formally-accepted'};
    const input=await loadRows(id,query);
    if(!isObj(input))
      return{ok:false,state:'unknown',id,reason:'sample-export-missing',
        acceptance:'not-formally-accepted'};
    const r=recalcReconHealth9(id,input);
    return{ok:r.status==='ok-recalculated'||r.status==='recalculated-unclaimed',
      state:r.status,...r};
  };
}
