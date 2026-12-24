'use strict';
const L=require('../../learnall');

// An event is two consecutive recorded bars, not necessarily two consecutive
// exchange sessions. No last-row labels, no synthetic returns across gaps.
function closeLabels(){
 const buckets=new Map(),dates=new Set();
 let n=0,hits=0,codes=0,skipped=0,firstDay=null,lastDay=null;
 function add(q,bars){
  const start=n;
  for(let i=1;i+1<bars.length;i++){
   const a=bars[i],b=bars[i+1];
   if(![a,b].every(x=>Number.isFinite(x.pct)&&x.volume>0&&x.suspended!==true&&x.tradable!==false)){
    skipped++;continue;
   }
   const key=L.bucketOf({pct:a.pct},q),hit=L.labelNext(bars,i,L.LABEL_THR);
   if(hit!==0&&hit!==1){skipped++;continue;}
   const row=buckets.get(key)||{bucket:key,n:0,hits:0};
   row.n++;row.hits+=hit;buckets.set(key,row);
   n++;hits+=hit;dates.add(b.date);
   if(!firstDay||a.date<firstDay)firstDay=a.date;
   if(!lastDay||b.date>lastDay)lastDay=b.date;
  }
  if(n>start)codes++;
 }
 function report(){
  return {ver:L.VER,n,hits,codes,days:dates.size,firstDay,lastDay,labelThr:L.LABEL_THR,skipped,
   priceBasis:'qfq',unit:'next-recorded-bar',buckets:[...buckets.values()],canTrain:false,
   productionWeightsChanged:false,independentHoldout:false,selection:'closing-universe-with-verified-bars'};
 }
 return {add,report};
}
module.exports={closeLabels};
