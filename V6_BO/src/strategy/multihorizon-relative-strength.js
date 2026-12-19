'use strict';
const {validateHistoricalBars}=require('./feed-quality');
const {closedResearchBarClock}=require('./research-context-evidence');
const HORIZONS=[5,10,20,60,120,250];
const round=n=>Number(n.toFixed(5));
function rank(rows,key) {
 const sorted=[...rows].sort((a,b)=>a[key]-b[key]||a.code.localeCompare(b.code)),output=new Map();
 for(let i=0;i<sorted.length;){let end=i+1;while(end<sorted.length&&sorted[end][key]===sorted[i][key])end++;
  const percentile=sorted.length>1?round(100*((i+end-1)/2)/(sorted.length-1)):null;
  for(let j=i;j<end;j++)output.set(sorted[j].code,{rank:i+1,percentile});i=end;
 }
 return output;
}
function relativeStrengthResearch(stocks,items,now) {
 const results=new Map(),seen=new Set(),duplicates=new Set();
 for(const stock of stocks){const code=String(stock.symbol||stock.code||'');if(seen.has(code))duplicates.add(code);seen.add(code);}
 const qualified=new Set(items.filter(row=>row.quality?.usable&&row.quality?.fresh&&!row.quality?.simulated).map(row=>row.symbol));
 // Resolve visibility once per stock and cutoff. Never cache across calls.
 const cohorts=HORIZONS.map(()=>new Map());
 for(const stock of stocks){const code=String(stock.symbol||stock.code||'');
  if(!qualified.has(code)||duplicates.has(code)||!['raw','unadjusted','none','不复权'].includes(stock.priceBasis)||!Array.isArray(stock.bars))continue;
  const bars=stock.bars.filter(bar=>closedResearchBarClock(bar,now)!==null);
  for(const [index,horizon] of HORIZONS.entries()){
   const groups=cohorts[index];
   const tail=bars.slice(-horizon-2);
   if(tail.length!==horizon+2||!validateHistoricalBars(tail,{requireDates:true}).usable||tail.some(bar=>bar.volume<=0||bar.corporateAction||bar.exRights||bar.complete===false))continue;
   const dates=tail.map(b=>b.date).join(','),group=groups.get(dates)||[];
   group.push({code,change:tail.at(-1).close/tail[1].close-1,previous:tail.at(-2).close/tail[0].close-1});groups.set(dates,group);
  }
 }
 for(const [index,horizon] of HORIZONS.entries()){
  for(const rows of cohorts[index].values()){
   const current=rank(rows,'change'),previous=rank(rows,'previous');
   for(const row of rows){const currentRank=current.get(row.code),priorRank=previous.get(row.code);
    const data=results.get(row.code)||[];
    data.push({horizon,scope:'provided-cohort-identical-bar-dates',cohortCount:rows.length,returnPct:round(row.change*100),
     rank:currentRank.rank,percentile:currentRank.percentile,previousRank:priorRank.rank,rankImprovement:priorRank.rank-currentRank.rank,
     benchmarkExcessPct:null,sectorExcessPct:null,calendarContinuityCertified:false,probability:null,canTrade:false});results.set(row.code,data);
   }
  }
 }
 return results;
}
module.exports={relativeStrengthResearch,HORIZONS};
