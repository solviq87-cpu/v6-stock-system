'use strict';
// A07 信息连续性与跳跃型上涨（FIP / Frog-in-the-Pan 类，离线研究）。
// FIP = sign(窗口总收益) × (下跌交易日占比 − 上涨交易日占比)，
// 把多日渐进式上涨（FIP 更负）与少数集中大涨（FIP 趋零）分开。
// 另输出集中度 topDecileShare：|总收益| 中由绝对收益最大约 5% 交易日
// 贡献的份额，作为跳跃性的直接度量。零收益交易日单独计数并显式上报，
// 防止停牌/零成交被默默当作上涨或下跌日；涨跌停截断由调用方以
// limitTruncatedDays 显式传入（本模块不从价格猜测交易所限幅口径）。
// 与既有路径连续性因子的增量对照须经原冻结折验证，重叠时仅保留独立部分。
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x);
function fip(bars,{window=126,limitTruncatedDays=0}={}){
 const base={status:'unknown',reason:null,fip:null,sign:0,totalReturnPct:null,topDecileShare:null};
 if(!Array.isArray(bars)||bars.length>100000)return {...base,reason:'invalid-bars'};
 let prev='';
 for(const b of bars){if(!b||!day(b.day)||b.day<=prev||!finite(b.close)||b.close<=0)return {...base,reason:'invalid-bars'};prev=b.day;}
 if(!Number.isSafeInteger(window)||window<20||window>756)return {...base,reason:'invalid-window'};
 if(!Number.isSafeInteger(limitTruncatedDays)||limitTruncatedDays<0||limitTruncatedDays>window)return {...base,reason:'invalid-limit-days'};
 const n=bars.length,coverage={available:n,required:window+1};
 if(n<window+1)return {...base,reason:'insufficient-history',coverage};
 const slice=bars.slice(n-1-window),rets=[];
 for(let i=1;i<slice.length;i++)rets.push(slice[i].close/slice[i-1].close-1);
 const up=rets.filter(r=>r>1e-12).length,down=rets.filter(r=>r<-1e-12).length,flat=rets.length-up-down;
 const total=slice[slice.length-1].close/slice[0].close-1,sign=Math.sign(total);
 const fipValue=rets.length?sign*(down/rets.length-up/rets.length):null;
 const absSum=rets.reduce((s,r)=>s+Math.abs(r),0);
 let topDecileShare=null;
 if(absSum>0){
  const k=Math.max(1,Math.round(rets.length*0.05)),top=[...rets].map(Math.abs).sort((a,b)=>b-a).slice(0,k);
  topDecileShare=top.reduce((s,v)=>s+v,0)/absSum;
 }
 return {status:'ok',window,coverage,fip:fipValue,sign,totalReturnPct:total*100,topDecileShare,
  counts:{days:rets.length,up,down,flat,limitTruncatedDays},asOf:bars[n-1].day};
}
module.exports={fip};
