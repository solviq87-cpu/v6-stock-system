import {test} from 'node:test';
import a from 'node:assert/strict';
import {projectSixPatternReadout} from '../public/nova/native-pattern-readout.mjs';
import receipt from '../src/core/native-pattern-receipt.js';
import patterns from '../src/core/native-technical-pattern-evidence.js';
import {automaticSummary} from '../public/nova/automatic-research.js';
const day='2026-11-20',symbol='600001',asOf=Date.parse(day+'T16:00:00+08:00');
function sample({empty=false,price=11}={}){
 const dates=Array.from({length:90},(_,i)=>new Date(Date.parse(day+'T00:00:00Z')-(89-i)*86400000).toISOString().slice(0,10));
 const bars=empty?[]:dates.map(d=>({date:d,open:10,close:10,high:10.2,low:9.9,volume:100,pct:0,amount:1000}));
 if(bars.length)Object.assign(bars.at(-1),{close:price,high:Math.max(10.2,price),volume:180});
 const p=receipt.createNativePatternReceipt(bars,{glueSpread:2,channelR2:.6,volRatio:1.8});
 if(bars.length){p.group3({m5:10,m10:10,m20:10,m60:10,close:price,spread:0,bull:false,glueBreak:price>10,slope:0,r2:0,channel:false});p.volume13({vr:1.8,hi60:10.2,close:price,matched:price>10.2});}else{p.group3();p.volume13();}
 const t=patterns.projectNativeTechnicalPatterns({stock:{code:symbol,name:'样本',price:999,floatCap:100e8},rows:bars});
 return {patternEvidence:p.finish(),technicalPatternEvidence:t};
}
const manual=options=>({mode:'independent-research',rankingModified:false,systems:{fourteen:{available:true,...sample(options)}}});
const automatic=options=>({symbol,provider:'tencent',tradeDate:day,patternReadout:{schemaVersion:1,scope:'original-workspace-native-pattern-readout',symbol,provider:'tencent',tradeDate:day,asOf,priceBasis:'unadjusted',verifiedLive:false,canTrade:false,rankingModified:false,...sample(options)}});
test('six pattern rows keep original native branches, experimental definitions and real numeric thresholds separate',()=>{
 const p=projectSixPatternReadout(manual());a.equal(p.status,'available');a.equal(p.rows.length,6);a.equal(p.rows[1].status,'pass');a.match(p.rows[1].observed,/量比（倍） 1\.8/);a.match(p.rows[1].threshold,/量比至少（倍） 1\.8/);a.equal(p.rows[2].status,'pass');a.match(p.rows[0].origin,/独立实验/);a.match(p.rows[3].rule,/未执行原WEB/);a.equal(p.verifiedLive,false);a.equal(p.canTrade,false);a.equal(p.rankingModified,false);
});
test('empty original input produces six unknown rows, never fake negative or numeric score',()=>{
 const p=projectSixPatternReadout(manual({empty:true}));a.equal(p.status,'available');a.ok(p.rows.every(r=>r.status==='unknown'));a.equal(p.inputEndDate,null);
});
test('strict original left-peak boundary and contradictory native branch receipt remain distinct',()=>{
 const r=manual({price:10.2}),p=projectSixPatternReadout(r);a.equal(p.rows[1].status,'fail');r.systems.fourteen.patternEvidence.patterns.find(x=>x.ruleId===13).status='pass';a.equal(projectSixPatternReadout(r).rows[1].status,'unknown');
});
test('automatic summary preserves the exact existing same-symbol provider and close-date receipt',()=>{
 const r=automatic(),summary=automaticSummary({...r,name:'样本',source:'原档案',stock:{bars:[{}]},observations:[]});a.equal(summary.patternReadout,r.patternReadout);const p=projectSixPatternReadout(summary);a.equal(p.provider,'tencent');a.equal(p.inputEndDate,day);a.equal(p.asOf,asOf);a.equal(p.rows.length,6);
});
test('cross-security provider date and asserted live permission are rejected rather than displayed',()=>{
 for(const mutate of [r=>r.symbol='600002',r=>r.provider='eastmoney',r=>r.tradeDate='2026-11-19',r=>r.patternReadout.canTrade=true,r=>r.patternReadout.technicalPatternEvidence.verifiedLive=true,r=>r.patternReadout.patternEvidence.inputEndDate='2026-11-19']){const r=automatic();mutate(r);a.equal(projectSixPatternReadout(r).status,'unavailable');}
});
test('missing or duplicated native and experimental records cannot reuse a different condition',()=>{
 const r=manual(),f=r.systems.fourteen;f.patternEvidence.patterns[0]=f.patternEvidence.patterns[1];a.equal(projectSixPatternReadout(r).rows[2].status,'unknown');f.technicalPatternEvidence.researchPatterns.candidates[0].canTrade=true;a.equal(projectSixPatternReadout(r).rows[0].status,'unknown');
});
test('historical or old archived report without original pattern evidence has no fabricated result',()=>{
 a.equal(projectSixPatternReadout({systems:[{id:'fourteen',verdict:'pass'}]}),null);a.equal(projectSixPatternReadout({systems:{fourteen:{available:true,pass:true}}}),null);
});

const researchId=['research/n-reversal','research/web-box-break-close','research/old-duck-head'];
function withResearch(closes,volumes=[]){
 const r=manual(),bars=closes.map((close,i)=>({date:new Date(Date.parse(day+'T00:00:00Z')-(closes.length-1-i)*86400000).toISOString().slice(0,10),open:close-.02,close,high:close+.05,low:close-.05,volume:volumes[i]??100,pct:0,amount:1000}));
 r.systems.fourteen.technicalPatternEvidence=patterns.projectNativeTechnicalPatterns({stock:{code:symbol,name:'样本'},rows:bars});return r;
}
function nReport(){return withResearch([10,10.5,11,10.8,10.6,10.7,11.2],[100,100,100,100,100,100,120]);}
function boxReport(){return withResearch([...Array(15).fill(10),11]);}
function duckReport(){return withResearch(Array.from({length:80},(_,i)=>i<60?10+i*.04:i<69?12.4+(i-60)*.16:i<75?13.68-(i-68)*.22:12.36+(i-74)*.22),Array.from({length:80},(_,i)=>i===79?120:i>=73?60:100));}
function researchRow(r,id){return r.systems.fourteen.technicalPatternEvidence.researchPatterns.candidates.find(x=>x.id===id);}
function projected(r,id){return projectSixPatternReadout(r).rows.find(x=>x.id===id);}
test('three original research definitions preserve a valid match and expose missing predicate facts as unknown',()=>{for(const [make,id,key] of [[nReport,researchId[0],'triggerBullish'],[boxReport,researchId[1],'rangeRatio'],[duckReport,researchId[2],'sustained']]){const r=make();a.equal(projected(r,id).status,'pass');delete researchRow(r,id).observed[key];a.equal(projected(r,id).status,'unknown');}});
test('N research status cannot contradict actual order, range, bullish trigger or threshold',()=>{for(const change of [x=>x.observed.impulseOrdered=false,x=>x.observed.pullbackWithinRange=false,x=>x.observed.triggerBullish=false,x=>x.observed.volumeRatio=1,x=>x.thresholds.advancePctAtLeast=1]){const r=nReport();change(researchRow(r,researchId[0]));a.equal(projected(r,researchId[0]).status,'unknown');}});
test('box receipt recomputes the original range and strict breakout without accepting changed thresholds',()=>{for(const change of [x=>x.observed.rangeRatio=.05,x=>x.observed.triggerClose=x.observed.top,x=>x.thresholds.rangeRatioBelow=.2,x=>{x.status='fail';x.eventDate=null;}]){const r=boxReport();change(researchRow(r,researchId[1]));a.equal(projected(r,researchId[1]).status,'unknown');}});
test('duck status cannot contradict sustained support, original date age, recovery volume or current close',()=>{for(const change of [x=>x.observed.sustained=false,x=>x.observed.downCrossAgeBars=2,x=>x.observed.aboveLongMean=false,x=>x.observed.triggerClose=x.observed.ma5,x=>x.observed.triggerVolumeRatio=1,x=>x.thresholds.ma=[5,10,30]]){const r=duckReport();change(researchRow(r,researchId[2]));a.equal(projected(r,researchId[2]).status,'unknown');}});
test('genuine original nonmatches remain failed instead of being upgraded or fabricated',()=>{const r=withResearch(Array(80).fill(10));for(const id of researchId)a.equal(projected(r,id).status,'fail');const d=researchRow(r,researchId[2]);d.status='pass';d.eventDate=day;a.equal(projected(r,researchId[2]).status,'unknown');});

const strongId='analysis/strong-trend-shape';
const strongRow=r=>r.systems.fourteen.technicalPatternEvidence.patterns.find(x=>x.id===strongId);
function strongReport(drawdownRatio=null){
 const r=withResearch(Array.from({length:90},(_,i)=>10+i*.1));
 const bars=Array.from({length:90},(_,i)=>{const close=10+i*.1;return {date:new Date(Date.parse(day+'T00:00:00Z')-(89-i)*86400000).toISOString().slice(0,10),open:close,close,high:close+.1,low:close-.1,volume:100,pct:i===65?10:1,amount:1000};});
 if(drawdownRatio!==null)bars[30].high=bars.at(-1).close/(1-drawdownRatio);
 r.systems.fourteen.technicalPatternEvidence=patterns.projectNativeTechnicalPatterns({stock:{code:symbol,name:'样本'},rows:bars});
 return r;
}
test('strong trend rejects a claimed hit that contradicts its actual original factors',()=>{
 const r=withResearch(Array(90).fill(10)),x=strongRow(r);a.equal(x.status,'fail');a.equal(x.details.partBull,false);a.equal(x.details.limitGeneCount,0);
 x.status='pass';a.equal(projected(r,strongId).status,'unknown');
});
test('strong trend preserves valid native pass and fail independently of the selected channel',()=>{
 const hit=strongReport();a.equal(strongRow(hit).status,'pass');a.equal(projected(hit,strongId).status,'pass');
 const miss=withResearch(Array(90).fill(10));a.equal(projected(miss,strongId).status,'fail');
 strongRow(hit).status='fail';a.equal(projected(hit,strongId).status,'unknown');
});
test('strong trend uses the original unrounded drawdown at the twenty percent boundary',()=>{
 const r=strongReport(.2004),x=strongRow(r);a.equal(x.details.drawdownPctRounded,20);a.equal(x.status,'fail');
 const view=projected(r,strongId);a.equal(view.status,'fail');a.ok(view.observed.includes('原回撤比例 '+x.details.drawdownRatio));
 x.status='pass';a.equal(projected(r,strongId).status,'unknown');
});
test('legacy missing or malformed strong predicate facts cannot become a verified row',()=>{
 for(const change of [x=>delete x.details.drawdownRatio,x=>x.details.ma20up='true',x=>x.details.limitGeneCount=-1,x=>x.details.limitStreak=1.5,x=>x.details.drawdownPctRounded=99,x=>x.details.selectedStrongChannel=!x.details.selectedStrongChannel]){
  const r=strongReport();change(strongRow(r));a.equal(projected(r,strongId).status,'unknown');
 }
});
