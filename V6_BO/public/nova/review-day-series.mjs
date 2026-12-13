import {h,format} from './ui.js';

const date=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&
 Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const count=n=>Number.isSafeInteger(n)&&n>=0;
const close=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-8;

// An incomplete day is still visible, but is never plotted as zero. Do not
// infer a distribution from the bounded per-stock reference preview.
export function readDaySeries(group,evaluation){
 const rows=group?.daySeries,period=evaluation?.period;
 // 40 = 20 cohort sessions + 20-session max horizon (pick-review-horizons).
 if(!Array.isArray(rows)||!rows.length||rows.length>40||rows.length!==group.selectedDays||
    group.versionVerified!==true||group.priceBasis!=='unadjusted'||!['eastmoney','tencent'].includes(group.source)||
    !/^[a-f0-9]{64}$/.test(group.ruleFingerprint||'')||![1,3,5,10,20].includes(group.horizon)||
    evaluation?.sourceStatus!=='available'||evaluation.researchOnly!==true||evaluation.canTrade!==false||
    !date(period?.from)||!date(period?.through)||!Number.isSafeInteger(evaluation.asOf)||evaluation.asOf<=0||
    evaluation.asOf>8e15||period.through>new Date(evaluation.asOf+28800000).toISOString().slice(0,10))return null;
 let previous='',observed=0,pending=0,unknown=0;
 const means=[];
 for(const row of rows){
  if(!date(row?.day)||row.day<=previous||row.day<period.from||row.day>period.through||
     ![row.expected,row.observed,row.pending,row.unknown].every(count)||!row.expected||
     row.observed+row.pending+row.unknown!==row.expected)return null;
  if(row.observed===row.expected){
   if(!Number.isFinite(row.meanGrossPct)||row.meanGrossPct< -100)return null;
   means.push(row.meanGrossPct);
  }else if(row.meanGrossPct!==null)return null;
  observed+=row.observed;unknown+=row.unknown;pending+=row.pending;previous=row.day;
 }
 if(group.observed!==observed||group.unknown!==unknown||group.pending!==pending||
    group.expectedSamples!==observed+unknown+pending||group.completeDays!==means.length||
    group.incompleteDays!==rows.length-means.length)return null;
 const dist=group.completeDayDistribution;
 if(means.length){
  if(!close(group.meanCompleteDayGrossPct,means.reduce((total,x)=>total+x/means.length,0))||
     dist?.method!=='gross-change-type7-v1'||dist.n!==means.length||
     !close(dist.minPct,Math.min(...means))||!close(dist.maxPct,Math.max(...means)))return null;
 }else if(group.meanCompleteDayGrossPct!==null||dist!==null)return null;
 return {rows,scale:Math.max(0,...means.map(Math.abs))};
}

export function daySeriesChart(ctx,group,evaluation){
 const series=readDaySeries(group,evaluation);
 if(!series||ctx.role!=='edit'||ctx.signal?.aborted)return null;
 const {rows,scale}=series;
 const node=h('details',{class:'fy-details fy-day-series','data-day-series':group.horizon},
  h('summary',{},'按入选日查看 · '+rows.length+' 天'));
 let built=false;
 node.addEventListener('toggle',()=>{
  if(!node.open||built||ctx.role!=='edit'||ctx.signal?.aborted)return;
  built=true;
  const note=h('p',{role:'status',class:'fy-muted'});
  const buttons=[];
  const select=index=>{
   if(ctx.role!=='edit'||ctx.signal?.aborted||!node.isConnected)return;
   const r=rows[index];
   buttons.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index)));
   note.textContent=r.day+' 入选 · T+'+group.horizon+' · 已回验 '+r.observed+'/'+r.expected+
    ' · 待收盘 '+r.pending+' · 待核 '+r.unknown+' · '+
    (r.meanGrossPct===null?'当日未计入均值':'当日平均原价变动 '+format(r.meanGrossPct,2)+'%（未扣费用）');
  };
  const chart=h('div',{class:'fy-day-bars',role:'group','aria-label':'按原入选日查看回验分母'});
  for(const [i,row] of rows.entries()){
   const v=row.meanGrossPct;
   const state=v===null?'missing':v>0?'up':v<0?'down':'flat';
   const label=v===null?(row.unknown?'待核':'待收盘'):(v>0?'+':'')+format(v,2)+'%';
   const width=scale&&v!==null?50*Math.abs(v)/scale:0;
   const bar=h('span',{class:'fy-day-axis','aria-hidden':true},
    v===null?null:h('span',{style:'width:'+width+'%'}));
   const button=h('button',{type:'button','data-day-state':state,'aria-label':row.day+' '+label,
    onClick:()=>select(i)},h('span',{},row.day.slice(5)),bar,h('strong',{},label));
   buttons.push(button);chart.append(button);
  }
  node.append(h('p',{class:'fy-muted'},scale?'中线为零，左跌右涨。本组单侧最大幅度 '+format(scale,2)+'%。':
   group.completeDays?'已完整回验的日期均持平。':'尚无完整日，缺项保留在下方。'),chart,note);
  select(rows.length-1);
 });
 return node;
}
