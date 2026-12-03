'use strict';
// E01 趋势扫描成熟标签（离线研究，参考 R04 Trend Scanning 公开方法）。
// 对每个时点 t 与每个未来观察窗 h，用 t+1..t+h 的收益对时间做 OLS，
// 取 |t统计量| 最大的窗口给出方向与显著性标签。
// 铁律：输出只能作为未来成熟标签（训练/验证的目标变量），绝不能当作
// 时点 t 的实时输入。每个标签携带 labelKnownIndex（最远观察终点），
// 供训练/验证窗口隔离；labelKnownIndex>=验证起点 的标签必须被排除。
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
// t 统计量：slope/SE(slope)，n<5 返回 null
function trendTStat(ys){
 if(!Array.isArray(ys)||ys.some(y=>!finite(y)))return null;
 const n=ys.length;if(n<5)return null;
 const mx=(n-1)/2,my=ys.reduce((s,v)=>s+v,0)/n;
 let sxy=0,sxx=0;for(let i=0;i<n;i++){sxy+=(i-mx)*(ys[i]-my);sxx+=(i-mx)*(i-mx);}
 if(sxx<=0||![mx,my,sxy,sxx].every(finite))return null;
 const slope=sxy/sxx,resid=ys.map((y,i)=>y-(my+slope*(i-mx)));
 const s2=resid.reduce((s,v)=>s+v*v,0)/(n-2),se=Math.sqrt(s2/sxx);
 if(!finite(s2)||!finite(se))return null;
 const value=se>0?slope/se:null;
 return finite(value)?value:null;
}
function trendScanLabels(bars,{horizons=[5,10,20],minTStat=2,field='close'}={}){
 const base={status:'unknown',reason:null,labels:[]};
 if(!Array.isArray(bars)||bars.length>100000)return {...base,reason:'invalid-bars'};
 let prev='';
 for(const b of bars){if(!b||!day(b.day)||b.day<=prev||!finite(b[field])||b[field]<=0)return {...base,reason:'invalid-bars'};prev=b.day;}
 if(!Array.isArray(horizons)||!horizons.length||horizons.length>10||!horizons.every(h=>Number.isSafeInteger(h)&&h>=5&&h<=250))return {...base,reason:'invalid-horizons'};
 if(!finite(minTStat)||minTStat<0.5||minTStat>10)return {...base,reason:'invalid-tstat'};
 const n=bars.length,maxH=Math.max(...horizons),labels=[];
 for(let t=0;t<n;t++){
  if(t+maxH>=n){labels.push({day:bars[t].day,index:t,status:'immature',reason:'future-window-incomplete',labelKnownIndex:null,direction:0,tStat:null,horizon:null});continue;}
  let best=null;
  for(const h of horizons){
   const ys=[];for(let k=1;k<=h;k++)ys.push(Math.log(bars[t+k][field])-Math.log(bars[t][field]));
   const ts=trendTStat(ys);
   if(ts!==null&&(best===null||Math.abs(ts)>Math.abs(best.tStat)))best={tStat:ts,horizon:h};
  }
  if(!best){labels.push({day:bars[t].day,index:t,status:'unknown',reason:'no-valid-window',labelKnownIndex:null,direction:0,tStat:null,horizon:null});continue;}
  labels.push({day:bars[t].day,index:t,status:'ok',
   direction:Math.abs(best.tStat)>=minTStat?Math.sign(best.tStat):0,
   tStat:best.tStat,horizon:best.horizon,
   // Choosing the winner has inspected EVERY candidate window. Even when a
   // short window wins, that choice is unknown until the longest one ends.
   labelKnownIndex:t+maxH,labelKnownDay:bars[t+maxH].day,
   selectedWindowEndIndex:t+best.horizon,selectedWindowEndDay:bars[t+best.horizon].day,
   maturityNote:'label not knowable before labelKnownDay; exclude from any earlier decision'});
 }
 return {status:'ok',horizons:[...horizons].sort((a,b)=>a-b),minTStat,labels,
  matureCount:labels.filter(l=>l.status==='ok').length,immatureCount:labels.filter(l=>l.status==='immature').length};
}
module.exports={trendScanLabels,trendTStat};
