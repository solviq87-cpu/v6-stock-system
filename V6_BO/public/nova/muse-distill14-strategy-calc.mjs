// 14号蒸馏(策略计算)独立实现,未复制外部代码。
// 借鉴公开原理:Qlib(MIT) Alpha158因子定义/标签时滞与fit窗隔离、
// vectorbt(Apache-2.0+Commons Clause,仅借鉴不引入)参数列向量化与
//   信号次根执行防同根成交、TA-Lib(BSD-3)lookback/unstable元数据。
// 服务:因子IC/相关去重、样本外验证、自动学习防未来、批量参数研究。
// 缺失一律null/undetermined,不填零;因子证据不升级正式信号裁决。
import {payloadRejection} from './muse-wiring-state.mjs';
// 判定真源:输入信封/行被拒(ok/success/error语义)时不计算,
// 不拿拒绝回包里的旧数据冒充因子证据/扫描结果。
const envelopeRejected=x=>{
  if(Array.isArray(x)){ // 数组只看命名属性信封层,不逐行误杀整批
    const named={};
    for(const k of Object.keys(x))
      if(!/^(0|[1-9]\d*)$/.test(k))named[k]=x[k];
    return Object.keys(named).length?!!payloadRejection(named):false;}
  if(!x||typeof x!=='object')return false;
  const env={};
  for(const k of ['ok','success','error'])if(k in x)env[k]=x[k];
  return !!payloadRejection(env);};
const fin=v=>typeof v==='number'&&Number.isFinite(v);
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const sd=a=>{if(a.length<2)return null;const m=mean(a);
  return Math.sqrt(a.reduce((s,v)=>s+(v-m)**2,0)/(a.length-1));};
export function pearson(xs,ys){
  if(!Array.isArray(xs)||!Array.isArray(ys)||xs.length!==ys.length||xs.length<3)
    return null;
  if(!xs.every(fin)||!ys.every(fin))return null;
  const mx=mean(xs),my=mean(ys);let n=0,dx=0,dy=0;
  for(let i=0;i<xs.length;i++){n+=(xs[i]-mx)*(ys[i]-my);
    dx+=(xs[i]-mx)**2;dy+=(ys[i]-my)**2;}
  return dx>0&&dy>0?n/Math.sqrt(dx*dy):null;
}
const ranks=a=>{const idx=a.map((v,i)=>[v,i]).sort((x,y)=>x[0]-y[0]);
  const r=new Array(a.length);let i=0;
  while(i<idx.length){let j=i;while(j+1<idx.length&&idx[j+1][0]===idx[i][0])j++;
    const avg=(i+j)/2+1;for(let k=i;k<=j;k++)r[idx[k][1]]=avg;i=j+1;}return r;};
export const spearman=(xs,ys)=>Array.isArray(xs)&&Array.isArray(ys)&&
  xs.length===ys.length&&xs.every(fin)&&ys.every(fin)
  ?pearson(ranks(xs),ranks(ys)):null;

// rows:[{date,code,factors:{id:value},label,labelStartDate}]
// 标签必须严格晚于因子日(Qlib Ref($close,-2)/Ref($close,-1)同理:
// 信号日不可成交于信号价);同日/过去标签整行拒绝计数,不静默使用。
export function evaluateFactors(rows,{minCrossSection=5}={}){
  if(!Array.isArray(rows)||!rows.length)
    return{status:'missing',factors:{},rejected:0,dates:0};
  if(envelopeRejected(rows))
    return{status:'missing',factors:{},rejected:rows.length,dates:0,
      reason:'envelope-rejected'};
  const byDate=new Map();let rejected=0;
  for(const r of rows){
    if(envelopeRejected(r)){rejected++;continue;}
    if(!r||typeof r.date!=='string'||typeof r.code!=='string'||
       !r.factors||typeof r.factors!=='object'||!fin(r.label)||
       typeof r.labelStartDate!=='string'||r.labelStartDate<=r.date){
      rejected++;continue;}
    if(!byDate.has(r.date))byDate.set(r.date,[]);
    byDate.get(r.date).push(r);
  }
  const ids=[...new Set([...byDate.values()].flat()
    .flatMap(r=>Object.keys(r.factors)))];
  const factors={};
  for(const id of ids){
    const ics=[],rics=[];
    for(const day of byDate.values()){
      const pairs=day.filter(r=>fin(r.factors[id]));
      if(pairs.length<minCrossSection)continue;
      const xs=pairs.map(r=>r.factors[id]),ys=pairs.map(r=>r.label);
      const ic=pearson(xs,ys),ric=spearman(xs,ys);
      if(ic!==null)ics.push(ic);if(ric!==null)rics.push(ric);
    }
    const m=ics.length?mean(ics):null,s=sd(ics);
    factors[id]={dates:ics.length,icMean:m,icSd:s,
      icir:m!==null&&s>0?m/s:null,
      rankIcMean:rics.length?mean(rics):null,
      positiveRate:ics.length?ics.filter(v=>v>0).length/ics.length:null};
  }
  return{status:Object.keys(factors).length?'ok':'undetermined',
    factors,rejected,dates:byDate.size,kind:'calculated',
    mayUpgradeVerdict:false};
}
// 相关去重:同族因子只留|ICIR|最高者,防同类指标重复计票。
export function dedupeFactors(rows,evaluation,{threshold=0.8}={}){
  if(!Array.isArray(rows)||!evaluation?.factors||
     envelopeRejected(rows)||envelopeRejected(evaluation))
    return{status:'undetermined',kept:[],dropped:[]};
  rows=rows.filter(r=>!envelopeRejected(r));
  const ids=Object.keys(evaluation.factors)
    .filter(id=>evaluation.factors[id].icir!==null)
    .sort((a,b)=>Math.abs(evaluation.factors[b].icir)-
      Math.abs(evaluation.factors[a].icir));
  const kept=[],dropped=[];
  for(const id of ids){
    let dup=null;
    for(const k of kept){
      const pairs=rows.filter(r=>fin(r?.factors?.[id])&&fin(r?.factors?.[k]));
      const c=pairs.length>=5?pearson(pairs.map(r=>r.factors[id]),
        pairs.map(r=>r.factors[k])):null;
      if(c!==null&&Math.abs(c)>=threshold){dup={id,keptInstead:k,corr:c};break;}
    }
    if(dup)dropped.push(dup);else kept.push(id);
  }
  return{status:'ok',kept,dropped,threshold};
}
// Walk-forward切分(重叠裁决2,2026-12-19):研究/因子样本外唯一
// 口径,core.rollingOosSplits已标legacy禁新调用。段间purge标签窗
// +embargo双侧隔离,防标签重叠泄漏。可选validSize(默认0=无valid
// 段,valid恒回[]保形状统一):train->gap->valid->gap->test,两段
// gap同为purge+embargo(不弱于core版双侧purge),purgeDates为两段
// gap日期并集(顺序)。回完整日期数组非端点;重复/非字符串日期、
// 非法尺寸、拒绝信封一律invalid不产切分,样本不足undetermined。
export const WALK_FORWARD_SCHEME=Object.freeze({
  scheme:'walk-forward',canonical:true,countsAsReal:false,
  replacementFor:'muse-distill-core.rollingOosSplits',
  reason:'重叠裁决2:14号版为样本外唯一口径,valid段可选并入'});
export function walkForwardSplits(dates,opts={}){
  const invalid={status:'invalid',splits:[],...WALK_FORWARD_SCHEME};
  if(!opts||typeof opts!=='object'||Array.isArray(opts))return invalid;
  const{trainSize,testSize,validSize=0,purge=0,embargo=0,step}=opts;
  if(!Array.isArray(dates)||envelopeRejected(dates)||
     !dates.every(d=>typeof d==='string'&&d.length>0)||
     ![trainSize,testSize].every(v=>Number.isInteger(v)&&v>0)||
     ![validSize,purge,embargo].every(v=>Number.isInteger(v)&&v>=0))
    return invalid;
  const uniq=[...new Set(dates)].sort();
  if(uniq.length!==dates.length)return invalid;
  const splits=[],stride=step??testSize,gap=purge+embargo;
  if(!Number.isInteger(stride)||stride<=0)return invalid;
  const span=trainSize+gap+(validSize?validSize+gap:0)+testSize;
  for(let s=0;s+span<=uniq.length;s+=stride){
    const trEnd=s+trainSize,vaStart=trEnd+gap;
    const vaEnd=vaStart+validSize,teStart=validSize?vaEnd+gap:vaStart;
    splits.push({train:uniq.slice(s,trEnd),
      valid:uniq.slice(vaStart,vaEnd),
      test:uniq.slice(teStart,teStart+testSize),
      purgeDates:[...uniq.slice(trEnd,vaStart),
        ...(validSize?uniq.slice(vaEnd,teStart):[])]});
  }
  return{status:splits.length?'ok':'undetermined',splits,
    ...WALK_FORWARD_SCHEME};
}
// 向量化参数扫描:每列一组参数信号;强制信号t在t+1执行价成交,
// 杜绝vectorbt默认同根close成交的未来偏差。long-only,费用按换手计。
export function vectorSweep(input={}){
  const {execPrices,signalColumns,feeRate=0,slippageRate=0}=input??{};
  if(envelopeRejected(input)||
     !Array.isArray(execPrices)||execPrices.length<2||!execPrices.every(v=>fin(v)&&v>0)||
     !Array.isArray(signalColumns)||!signalColumns.length||
     ![feeRate,slippageRate].every(v=>fin(v)&&v>=0&&v<0.1))
    return{status:'invalid',results:[]};
  const results=[];
  for(const col of signalColumns){
    if(!col||envelopeRejected(col)||typeof col.id!=='string'||
       !Array.isArray(col.signals)||
       col.signals.length!==execPrices.length||
       !col.signals.every(v=>v===0||v===1)){
      results.push({id:col?.id??null,status:'invalid',totalReturn:null});continue;}
    let equity=1,prevPos=0,trades=0,peak=1,maxDd=0;
    // execPrices[i]=第i根执行价(开盘)。信号t在t收盘后产生,
    // t+1执行价成交,收益段(t+1)->(t+2);段(i-1)->i仓位=signal[i-2]。
    for(let i=1;i<execPrices.length;i++){
      const pos=i>=2?col.signals[i-2]:0;
      if(pos!==prevPos){trades++;
        equity*=1-(feeRate+slippageRate);prevPos=pos;}
      if(pos===1)equity*=execPrices[i]/execPrices[i-1];
      peak=Math.max(peak,equity);maxDd=Math.min(maxDd,equity/peak-1);
    }
    results.push({id:col.id,status:'ok',totalReturn:equity-1,
      maxDrawdown:maxDd,trades,execution:'next-bar'});
  }
  return{status:'ok',results};
}
// TA-Lib式lookback/unstable元数据:样本不足返回null不填零,
// 递归指标(EMA/RSI/ADX)另加unstable期,未稳定不冒充精确值。
export const INDICATOR_LOOKBACK=Object.freeze({
  SMA:{lookback:p=>p-1,unstable:0},EMA:{lookback:p=>p-1,unstable:p=>p},
  RSI:{lookback:p=>p,unstable:p=>p},MACD:{lookback:(f=12,s=26,g=9)=>s+g-2,unstable:()=>26},
  ATR:{lookback:p=>p,unstable:p=>p},ADX:{lookback:p=>2*p-1,unstable:p=>2*p}});
export function indicatorReadiness(name,barCount,params=[]){
  const spec=INDICATOR_LOOKBACK[name];
  if(!spec||!Number.isInteger(barCount)||barCount<0)
    return{status:'undetermined',ready:false,required:null};
  const lb=spec.lookback(...params);
  const un=typeof spec.unstable==='function'?spec.unstable(...params):spec.unstable;
  const required=lb+un+1;
  return{status:barCount>=required?'ok':'undetermined',
    ready:barCount>=required,lookback:lb,unstable:un,required,barCount};
}
