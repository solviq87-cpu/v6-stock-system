'use strict';

// The live scan and retrospective view share the same four single-security
// rules. Neither a source-wide turnover rank nor a sector list can be derived
// from a security's own daily bars (conditions 1 and 5).
const moderatePrice=pct=>pct>3.1&&pct<7;
const expansionPrice=pct=>pct>3&&pct<=5;
function quantHistoryConditions(rows, pct, turnover) {
  const last=rows.at(-1), prev=rows.at(-2);
  const average=n=>rows.length>=n?rows.slice(-n).reduce((a,r)=>a+r.close,0)/n:null;
  const ma5=Number.isFinite(last.ma5)&&last.ma5>0?last.ma5:average(5);
  const ma10=average(10),ma20=average(20);
  const recent=rows.slice(-6,-1);
  // Rules 3 and 4 use all five preceding sessions. Never silently
  // shorten the denominator or coerce a missing field into a real zero.
  const complete=recent.length===5&&recent.every(r=>Number.isFinite(r.turnover)&&r.turnover>0);
  const mean=complete?recent.reduce((sum,r)=>sum+r.turnover,0)/5:null;
  const ratio=Number.isFinite(mean)&&mean>0&&Number.isFinite(turnover)&&turnover>=0?turnover/mean:null;
  const turnoverRatio=Number.isFinite(ratio)?+ratio.toFixed(2):null;
  const high20=rows.length>=21?Math.max(...rows.slice(-21,-1).map(r=>r.high)):null;
  const volumes=recent.filter(r=>r.volume>0);
  const volume5=volumes.length?volumes.reduce((a,r)=>a+r.volume,0)/volumes.length:null;
  const bull=ma5!=null&&ma10!=null&&ma20!=null&&ma5>ma10&&ma10>ma20;
  return {ma5,ma10,ma20,high20,volume5,turnoverRatio,
    shrink:pct>0&&!!prev&&last.volume<prev.volume&&ma5!=null&&last.close>=ma5*0.995,
    moderate:turnoverRatio==null||!Number.isFinite(pct)?null:moderatePrice(pct)&&turnoverRatio>=0.7&&turnoverRatio<=1.92&&turnover>4.5&&turnover<10,
    expansion:turnoverRatio==null||!Number.isFinite(pct)?null:turnoverRatio>1.4&&turnover>5&&turnover<=10&&expansionPrice(pct),
    breakout:bull&&high20>0&&last.close>=high20&&volume5>0&&last.volume>volume5*1.3};
}
// Identical adjustment for the scheduled scan and the read-only reconstruction.
// Historical observations must not feed the live smoothing window.
function quantAdjustment(analysis,rows,price,historicalPriceBasis){
  let adjustment=0,description='';
  try{
    const chip=analysis.chipPeakOf?.(rows,{price,priceBasis:'unadjusted',historicalPriceBasis});
    const vol=analysis.volTenOf?.(rows);
    if(chip?.usable){
      if(chip.aboveGapPct!=null&&chip.aboveGapPct<=5)adjustment-=2;
      else if(chip.dense&&price>=chip.mainPeak*1.02)adjustment+=2;
    }
    if(vol?.usable)adjustment-=vol.verdict==='bad'?4:vol.verdict==='warn'?2:0;
    description=[chip?.chipText,vol?.text].filter(Boolean).join('；');
    return {adjustment,description,chipUsable:chip?.usable===true,volumeUsable:vol?.usable===true};
  }catch{return {adjustment,description,chipUsable:false,volumeUsable:false};}
}
const quantRawScore=(hits,pct,adjustment)=>hits*20+(pct??0)+adjustment;
module.exports={moderatePrice,expansionPrice,quantHistoryConditions,quantAdjustment,quantRawScore};
