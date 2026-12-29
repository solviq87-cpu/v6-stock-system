import {poolArchiveDate} from './pool-receipt.mjs';

function nextPlanWindow(plan) {
 const sourceDay=poolArchiveDate(plan?.date);
 if(!sourceDay)return {issue:'未取得可核验的计划生成日，不能判定为零命中。需补同日扫描及计划记录后核对。'};
 // Missing calendar coverage is represented by the server's 下一交易日 marker.
 // Never reinterpret a corrupt date as that marker or guess the next open day.
 const apply=poolArchiveDate(plan.applyDate),nested=plan.plan?.applyDate;
 const malformed=value=>value!=null&&value!==''&&value!=='下一交易日'&&!poolArchiveDate(value);
 if(sourceDay>new Date(Date.now()+28800000).toISOString().slice(0,10)||
    [plan,plan.plan].some(r=>r?.sourceDay!=null&&poolArchiveDate(r.sourceDay)!==sourceDay)||
    plan.plan?.date!=null&&poolArchiveDate(plan.plan.date)!==sourceDay||
    malformed(plan.applyDate)||malformed(nested)||
    nested!=null&&poolArchiveDate(nested)!==apply||
    apply&&(apply<=sourceDay||[0,6].includes(new Date(apply).getUTCDay())))
  return {issue:'计划日期冲突，暂停展示，待核对原计划。'};
 return {sourceDay,apply};
}
// Both the full state and the compact digest are display inputs. Never
// combine rows from different lists or recover an explicitly missing list.
function planIdentityMatches(row,window){
 const p=row?.participationPlan;
 const agrees=v=>v==null||v===row.code;
 const datesMatch=r=>(r?.applyDate==null||!!window.apply&&poolArchiveDate(r.applyDate)===window.apply)&&
  (r?.sourceDay==null||poolArchiveDate(r.sourceDay)===window.sourceDay);
 return typeof row?.code==='string'&&/^\d{6}$/.test(row.code)&&agrees(row.symbol)&&datesMatch(row)&&
  (p==null||typeof p==='object'&&!Array.isArray(p)&&p.code===row.code&&agrees(p.symbol)&&datesMatch(p)&&
    (p.signal==null||typeof p.signal==='object'&&!Array.isArray(p.signal)&&
     agrees(p.signal.code)&&agrees(p.signal.symbol)&&datesMatch(p.signal)));
}
function unavailablePlan(r){
 return r&&(r.invalid===true||r.withdrawn||r.revoked||r.conflict||
   ['unavailable','withdrawn','retracted','expired','invalid','conflict','stale'].includes(r.status));
}
export function checkPlanSummary(plan){
 const stamp=nextPlanWindow(plan);
 if(stamp.issue)return stamp;
 const full=Object.hasOwn(plan,'plan'),picked=full?plan.plan?.picked:plan.picked;
 if(!Array.isArray(picked)||full&&Object.hasOwn(plan,'picked')||
    plan.relay!=null&&!Array.isArray(plan.relay)||unavailablePlan(plan)||unavailablePlan(plan.plan))
  return {issue:'计划名单未核实，不能判定为零命中。'};
 const rows=[...picked,...(plan.relay||[])];
 if(!rows.every(row=>planIdentityMatches(row,stamp))||
    new Set(rows.map(r=>r.code)).size!==rows.length)
  return {issue:'证券编号缺失或冲突，请核对原计划。'};
 const count=full?plan.plan.count:plan.count;
 if(plan.cand!=null&&(!Number.isSafeInteger(plan.cand)||plan.cand<rows.length)||
    count!=null&&(!Number.isSafeInteger(count)||count<picked.length||count>0&&!picked.length||
      plan.cand!=null&&plan.cand<count))
  return {issue:'计划名单与候选数不符，暂不展示。'};
 if(!rows.length)return {issue:'本次记录未列入选股票，需核实扫描范围。'};
 return {...stamp,picked,rows};
}
// A historical name remains useful for investigation. Missing date, price
// terms, risk stop or a revoked participation assessment cannot imply entry.
export function planReference(row,apply){
 const p=row.participationPlan,range=row.entry;
 const expired=t=>!Number.isSafeInteger(t)||t<=Date.now();
 if(!apply||typeof row.name!=='string'||!row.name.trim()||[row,p,p?.signal].some(unavailablePlan)||
    row.referenceUnavailable||row.referenceExpiresAt!=null&&expired(row.referenceExpiresAt)||
    row.canParticipate===false||!p&&row.canParticipate!=null||
    !Array.isArray(range)||range.length!==2||!range.every(n=>Number.isFinite(n)&&n>0)||
    range[0]>range[1]||!Number.isFinite(row.stop)||row.stop<=0||row.stop>=range[0]||
    p!=null&&(p.schema!=='fayo-participation-plan/v1'||p.state!=='ready'||p.canParticipate!==true||
      p.monitoringDegraded||expired(p.expiresAt)||!Array.isArray(p.missing)||p.missing.length||
      p.entry?.low!==range[0]||p.entry?.high!==range[1]||p.risk?.initialStop!==row.stop))return null;
 return {entry:range,stop:row.stop,target:Number.isFinite(row.target)&&row.target>0&&
  (!p||p.targets?.[0]?.high===row.target)?row.target:null};
}

import {h,format,percent} from './ui.js';
import {historicalCandleChart} from './historical-candle-chart.mjs';
import {historicalStockPeriod,validDailyChartPage} from './stock-chart-periods.mjs';

const validDay=d=>typeof d==='string'&&poolArchiveDate(d)===d&&Date.parse(d+'T15:00:00+08:00')<=Date.now();
const validCode=s=>typeof s==='string'&&/^\d{6}$/.test(s);
const goodPrice=p=>Number.isFinite(p)&&p>0;
const present=(x,valid=Number.isFinite)=>x===null||valid(x);
const dated=(d,s)=>d?.ok===true&&d.kind===s.kind&&d.day===s.day&&d.version===s.version&&d.source===s.source;
export function checkedDay(data,wanted={}){
 const reject=()=>{throw Error('日线范围、日期或证券对应关系无法核实');};
 if(!data||data.ok!==true||!['archive','local'].includes(data.kind)||!validDay(data.day)||
   wanted.kind&&wanted.kind!==data.kind||wanted.day&&wanted.day!==data.day||
   !/^[a-f0-9]{64}$/.test(data.version)||data.fullMarket!==false||data.canTrade!==false||
   data.canNotify!==false||data.learningEligible!==false||data.priceBasis!=='unadjusted'||
   !Array.isArray(data.market)||!Array.isArray(data.days)||!Array.isArray(data.signalCodes)||
   !Array.isArray(data.missing)||data.days.some((d,i)=>!validDay(d)||i&&data.days[i-1]>=d)||
   !Number.isSafeInteger(data.scope)||data.scope!==data.market.length+data.missing.length||
   !['complete','partial','insufficient','unavailable'].includes(data.status))reject();
 const rows=new Map();
 let assessed=0,hits=0;
 for(const r of data.market){
  if(!validCode(r?.code)||r.symbol!=null&&r.symbol!==r.code||rows.has(r.code)||r.day!==data.day||
    typeof r.name!=='string'||!r.name||![r.price,r.low,r.open,r.high].every(goodPrice)||
    r.low>Math.min(r.price,r.open)||r.high<Math.max(r.price,r.open)||!Number.isSafeInteger(r.volume)||r.volume<=0||
    !present(r.changePct)||!present(r.volumeRatio)||!present(r.amount,goodPrice)||!present(r.previousClose,goodPrice)||
    (r.previousClose==null?r.changePct!==null:!Number.isFinite(r.changePct)||
     Math.abs((r.price/r.previousClose-1)*100-r.changePct)>0.000051))reject();
  if(r.signal){
   if(!['none','observe','pattern','risk'].includes(r.signal.stage)||
      !['reasons','risks','invalidation'].every(k=>Array.isArray(r.signal[k])))reject();
   assessed++;
   if(positive(r))hits++;
  }
  rows.set(r.code,r);
 }
 const complete=data.status==='complete',ids=new Set(data.signalCodes);
 if(assessed!==data.assessed||complete&&(!assessed||assessed!==data.scope||data.count!==hits)||
    !complete&&data.count!==null||data.market.length&&!data.days.includes(data.day)||
    new Set(data.missing).size!==data.missing.length||data.missing.some(c=>!validCode(c)||rows.has(c))||
    ids.size!==data.signalCodes.length||data.signalCodes.some(c=>!rows.has(c))||
    data.market.some(r=>ids.has(r.code)!==!!(r.signal&&r.signal.stage!=='none')))reject();
 return {...data,rows,signals:data.signalCodes.map(c=>rows.get(c))};
}
export const positive=r=>['observe','pattern'].includes(r?.signal?.stage);
export const sign=x=>!Number.isFinite(x)?'muted':x>0?'up':x<0?'down':'';
export const fmt=(n,digits=2)=>Number.isFinite(n)?format(n,digits):'—';
export const pct=n=>Number.isFinite(n)?percent(n):'—';
export const stage=r=>({observe:'早期观察',pattern:'形态命中',risk:'风险复核',none:'未命中'})[r?.signal?.stage]||'未判定';
export function identity(s){return new URLSearchParams({kind:s.kind,day:s.day,version:s.version});}
export function checkedReview(d,s){
 const bad=()=>{throw Error('复盘日期、历史价格或股票无法对应');};
 if(!dated(d,s)||d.selected?.day!==s.day||d.previous&&(d.previous.next!==s.day||d.previous.day>=s.day))bad();
 for(const group of [d.previous,d.selected].filter(Boolean)){
  const seen=new Set();
  if(!validDay(group.day)||group.next!=null&&(!poolArchiveDate(group.next)||group.next<=group.day)||
     !Array.isArray(group.comparisons))bad();
  for(const r of group.comparisons){
   if(!validCode(r?.code)||seen.has(r.code)||r.day!==group.day||r.next!==group.next||
      !goodPrice(r.price)||!present(r.close,goodPrice)||!present(r.open,goodPrice)||
      group===d.selected&&s.rows.get(r.code)?.price!==r.price||
      group===d.previous&&r.close!=null&&s.rows.get(r.code)?.price!==r.close)bad();
   for(const [price,value] of [[r.close,r.changePct],[r.open,r.openGapPct]])
    if(price==null?value!==null:!validDay(group.next)||!Number.isFinite(value)||
       Math.abs((price/r.price-1)*100-value)>0.000051)bad();
   seen.add(r.code);
  }
 }
 return d;
}
export function checkedChart(data,s,r){
 const last=data?.rows?.at?.(-1);
 if(!dated(data,s)||data.code!==r.code||data.name!==r.name||r.day!==s.day||data.period!=='day'||
   data.dataQuality?.learningEligible!==false||data.dataQuality?.priceBasis!=='unadjusted'||
   data.dataQuality?.securityIdentity!=='matched'||!validDailyChartPage(data.rows,data.dataQuality,r.code)||
   last.date!==s.day||last.close!==r.price||last.volume!==r.volume||last.open!==r.open||
   last.high!==r.high||last.low!==r.low||(last.amount??null)!==r.amount||
   data.rows.some(row=>row.code!==r.code||row.volumeUnit!=='shares'||row.volumeShares!==row.volume||
     !Number.isSafeInteger(row.volume)||row.volume<=0||row.priceBasis!=='unadjusted'))
  throw Error('图表与当前股票或收盘记录不一致，已停止显示');
 return data;
}
export function drawKline(data,period,host,readout,active){
 const rows=historicalStockPeriod(data.rows,period);
 if(!active()||!rows.length)return;
 const original=new Map(data.rows.map(b=>[b.date,b]));
 const update=date=>{
  if(!active())return;
  const bar=original.get(date),extra=data.indicators;
  const lines=[];
  if(period==='day'&&bar)lines.push('成交额 '+(Number.isFinite(bar.amount)?fmt(bar.amount)+' 元':'未提供'));
  if(period!=='day')lines.push('按已收盘交易日汇总，首尾区间可能不完整');
  if(data.gapBefore)lines.push('更早记录有缺口，仅显示连续区间');
  readout.replaceChildren(h('p',{},lines.join(' · ')));
  if(period==='day'&&extra?.ready&&date===data.day){
   readout.append(h('p',{},'MA5 / 10 / 20  '+[extra.ma5,extra.ma10,extra.ma20].map(x=>fmt(x)).join(' / ')),
    h('p',{},'MACD  '+fmt(extra.macd?.hist,3)+'  ·  RSI14  '+fmt(extra.rsi14)+'  ·  K / D / J  '+
     [extra.kdj?.k,extra.kdj?.d,extra.kdj?.j].map(x=>fmt(x,1)).join(' / ')));
  }
 };
 const chart=historicalCandleChart(rows,[],null,{active,volumeUnit:'shares',onSelect:update,containerWidth:host.clientWidth});
 if(!active())return;
 chart.dataset.code=data.code;
 chart.dataset.day=data.day;
 chart.dataset.period=period;
 host.replaceChildren(chart);
 update(rows.at(-1).date);
}
