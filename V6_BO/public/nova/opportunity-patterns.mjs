// Bounded JS ports from ruptures Pelt._seg/CostL2 and tslearn's accumulated
// squared-distance matrix. Copyright and BSD terms in vendor/{ruptures,tslearn}.
export function changePoints(values,penalty,minSize=5){
 if(values.length>240||values.length<2*minSize||!Number.isInteger(minSize)||minSize<2||!values.every(Number.isFinite)||!(penalty>0))return [];
 const sum=[0],squares=[0],best=[0],parent=[],result=[];
 for(const v of values){sum.push(sum.at(-1)+v);squares.push(squares.at(-1)+v*v);}
 let candidates=[];
 for(let end=minSize;end<=values.length;end++){
  const start=end-minSize;if(Number.isFinite(best[start]))candidates.push(start);
  const costs=candidates.map(i=>best[i]+Math.max(0,squares[end]-squares[i]-(sum[end]-sum[i])**2/(end-i))+penalty);
  best[end]=Math.min(...costs);parent[end]=candidates[costs.indexOf(best[end])];
  candidates=candidates.filter((_,i)=>costs[i]<=best[end]+penalty);
 }
 for(let end=values.length;parent[end]>0;end=parent[end])result.unshift(parent[end]);
 return result;
}
export function shapeDistance(a,b,radius=2){
 if(a.length!==b.length||!a.length||a.length>60||!Number.isInteger(radius)||radius<0||!a.every(Number.isFinite)||!b.every(Number.isFinite))return null;
 let prev=Array(b.length+1).fill(Infinity);prev[0]=0;
 for(let i=1;i<=a.length;i++){
  const row=Array(b.length+1).fill(Infinity);
  for(let j=Math.max(1,i-radius);j<=Math.min(b.length,i+radius);j++)row[j]=(a[i-1]-b[j-1])**2+Math.min(prev[j],row[j-1],prev[j-1]);
  prev=row;
 }
 return Math.sqrt(prev[b.length]);
}
export function archivedPatterns(source,{width=12,horizon=5}={}){
 const bars=source.slice(-240);
 if(!Number.isInteger(width)||width<3||width>60||!Number.isInteger(horizon)||horizon<1||horizon>60||
 bars.length<width*2+horizon||bars.some((r,i)=>!(r.close>0)||!Number.isFinite(r.close)||i&&r.date<=bars[i-1].date))return {breaks:[],samples:[]};
 const returns=bars.slice(1).map((r,i)=>100*Math.log(r.close/bars[i].close));
 const mean=returns.reduce((a,b)=>a+b,0)/returns.length;
 const variance=returns.reduce((a,b)=>a+(b-mean)**2,0)/returns.length;
 const breaks=changePoints(returns,variance*2*Math.log(returns.length)).map(i=>bars[i+1].date);
 const normalized=window=>window.map(r=>100*Math.log(r.close/window[0].close));
 const query=normalized(bars.slice(-width)),samples=[];
 // Use chronological non-overlapping feature and outcome windows. Outcomes
 // never choose the window or enter the distance.
 for(let i=0;i+width+horizon<=bars.length-width;i+=width+horizon){
  const end=i+width-1,pct=(bars[end+horizon].close/bars[end].close-1)*100;
  samples.push({from:bars[i].date,to:bars[end].date,outcomeDay:bars[end+horizon].date,pct,
   label:pct>1?'上涨':pct< -1?'下跌':'横盘',distance:shapeDistance(normalized(bars.slice(i,end+1)),query)});
 }
 return {breaks,samples:samples.sort((a,b)=>a.distance-b.distance),last:bars.at(-1).date};
}

// Trailing, closed-bar comparison. Mutually exclusive windows (5 versus the
// preceding 20 sessions) keep the reference population out of the recent mean.
export function trailingRegime(source){
 const bars=source.slice(-26);
 if(bars.length!==26||bars.some((b,i)=>!b.learningEligible||!Number.isFinite(b.at)||!Number.isFinite(b.close)||b.close<=0||
    b.suspended||b.exRights||b.corporateAction||b.priceBasis!=='unadjusted'||b.source!==bars[0].source||i&&b.date<=bars[i-1].date))return null;
 const mean=v=>v.reduce((s,n)=>s+n,0)/v.length,returns=bars.slice(1).map((b,i)=>100*Math.log(b.close/bars[i].close));
 const stats=v=>{const slope=mean(v);return {slope,volatility:Math.sqrt(mean(v.map(n=>(n-slope)**2)))};};
 const prior=stats(returns.slice(0,20)),recent=stats(returns.slice(20));
 const quantities=bars.slice(1).map(b=>b.volumeUnit==='shares'&&Number.isFinite(b.volume)&&b.volume>=0?b.volume:null);
 const ratio=quantities.every(Number.isFinite)&&mean(quantities.slice(0,20))>0?mean(quantities.slice(20))/mean(quantities.slice(0,20)):null;
 return {previous:prior,current:recent,volumeRatio:ratio,from:bars[0].date,to:bars.at(-1).date,knownAt:Math.max(...bars.map(b=>b.at))};
}
