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
