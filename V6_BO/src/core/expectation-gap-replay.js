'use strict';
const {declaredObservationProblem}=require('./research-workspace-decision');
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const time=(day,clock)=>Date.parse(day+'T'+clock+':00+08:00');
function expectationGapReplay(pick,day,sessions,history,now){
 const [monday,tuesday]=sessions;
 if(new Date(day).getUTCDay()!==5||!monday||new Date(monday).getUTCDay()!==1||!tuesday||new Date(tuesday).getUTCDay()!==2)return null;
 const stages=[[day,'15:10','周五收盘'],[monday,'15:10','周一收盘'],[tuesday,'09:30','周二开盘'],[tuesday,'15:10','周二收盘']].map(([date,clock,label])=>{
  const cutoff=time(date,clock),out={date,label,cutoff,status:'unavailable-at-cutoff',facts:[]};
  if(cutoff>now)return {...out,status:'pending'};
  if(clock==='09:30')return {...out,missing:'缺少当时已收到的原始开盘撮合回执'};
  const candidates=history.filter(e=>e.kind==='analysis'&&e.recordedAt<=cutoff&&e.data.asOf<=e.recordedAt&&
   e.data.symbol===pick.code&&e.data.provider===pick.source&&e.data.priceBasis==='unadjusted');
  const observations=[];
  for(const e of candidates){
   const i=e.data.bars.findIndex(bar=>bar.date===date),current=e.data.bars[i],previous=e.data.bars[i-1];
   if(!current||!previous)continue;
   const identity={symbol:pick.code,source:pick.source,provider:pick.source,priceBasis:'unadjusted',currency:'CNY'};
   if([previous,current].some(b=>declaredObservationProblem(b,identity,e.data.asOf)||!finite(b.knownAt)||b.knownAt>cutoff||
    !finite(b.close)||b.close<=0||!finite(b.volume)||b.volume<=0||b.suspended===true))continue;
   observations.push({archive:e.hash,receivedAt:e.recordedAt,close:current.close,volume:current.volume,
    priorDate:previous.date,priorClose:previous.close,priorVolume:previous.volume});
  }
  const first=observations[0];
  if(!first)return out;
  if(observations.some(x=>x.close!==first.close||x.volume!==first.volume||x.priorDate!==first.priorDate||
    x.priorClose!==first.priorClose||x.priorVolume!==first.priorVolume))return {...out,status:'conflict'};
  return {...out,status:'observed',facts:[first],priceUp:first.close>first.priorClose,volumeUp:first.volume>first.priorVolume};
 });
 const trend=stages.slice(0,2).map(s=>s.status==='observed'?(s.priceUp&&s.volumeUp?'支持':'反证'):'证据未知');
 return {stages,hypotheses:[
  {name:'放量趋势延续',friday:trend[0],monday:trend[1],confirm:'同口径价格和成交量连续上升',invalidate:'成交量或价格未延续'},
  {name:'放量但广度未跟随',confirm:'当时同范围上涨家数与成交量分化',invalidate:'同范围成分普涨',evidence:'缺同一时点市场分母'},
  {name:'板块内部分歧',confirm:'当时板块成分参与率下降，领涨集中',invalidate:'同成分上涨比例同步扩大',evidence:'缺同一时点成分及权重'},
  {name:'隔夜变化',confirm:'周一盘后至开盘前已接收的原始事件及首笔报价',invalidate:'首次披露或接收晚于开盘',evidence:'缺隔夜事件与撮合对应证据'}
 ],cause:'unknown'};
}
module.exports={expectationGapReplay};
