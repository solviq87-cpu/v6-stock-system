'use strict';
// Counts only original evaluator branches in one public queue subbatch.
const signalFamily=(type,fallback='intraday')=>/竞价/.test(type)?'auction':/连板|涨停|反包/.test(type)?'relay':/龙头/.test(type)?'leader':/资金|大单|流入/.test(type)?'funds':/回踩|修复|弱转强/.test(type)?'repair':/趋势|突破/.test(type)?'trend':/板块|轮动/.test(type)?'sector':/公告|事件|业绩/.test(type)?'event':fallback;
const families=Object.freeze({'radar/market-discovery':'intraday','radar/prior-high':'trend',
 'radar/small-up':'latent','radar/flow-trend':'funds','radar/limit-observation':'relay'});
const RULES=Object.freeze(Object.keys(families));
function originalRuleFamily(id){
 if(Object.hasOwn(families,id))return families[id];
 return typeof id==='string'&&id.startsWith('native/')?signalFamily(id.slice(7),null):null;
}
const STATES=Object.freeze(['matched','checked-no-hit','not-checked']);
const MODES=Object.freeze(['evaluated','reused','duplicate','quote-blocked','older-quote']);
const {createPatternBatch,projectPatternBatch}=require('./radar-pattern-execution');
const validCount=v=>Number.isSafeInteger(v)&&v>=0;
function createRuleChecks(){return Object.fromEntries(RULES.map(id=>[id,'not-checked']));}
function markRule(checks,id,matched){if(checks&&RULES.includes(id))checks[id]=matched?'matched':'checked-no-hit';return matched;}
function validChecks(checks){return checks&&RULES.every(id=>STATES.includes(checks[id]));}
function createRadarRuleBatch(received){
 if(!validCount(received))throw TypeError('invalid original row count');
 const codes=new Set(),modes=Object.fromEntries(MODES.map(k=>[k,0]));
 const patterns=createPatternBatch();
 const rules=RULES.map(id=>({id,matched:0,checkedNoHit:0,notChecked:0,reusedMatched:0,reusedCheckedNoHit:0,reusedNotChecked:0,reusedUnknown:0}));
 function record(code,mode,checks){
  // The original public queue retains at most two rows per security.
  const accounted=codes.size+modes.duplicate+(mode==='duplicate'?2:1);
  if(typeof code!=='string'||!/^\d{6}$/.test(code)||codes.has(code)||!MODES.includes(mode)||accounted>received)throw Error('invalid original batch observation');
  if(mode==='evaluated'&&!validChecks(checks))throw Error('missing original branch receipt');
  codes.add(code);modes[mode]++;
  patterns.record(mode,checks?.patternChecks);
  for(const r of rules){
   const state=checks?.[r.id];
   if(mode==='evaluated')r[state==='matched'?'matched':state==='checked-no-hit'?'checkedNoHit':'notChecked']++;
   if(mode==='reused')r[state==='matched'?'reusedMatched':state==='checked-no-hit'?'reusedCheckedNoHit':state==='not-checked'?'reusedNotChecked':'reusedUnknown']++;
  }
 }
 function finish(){return {scope:'original-public-sub-batch-rule-execution',receivedRows:received,distinctSecurities:codes.size,modes:{...modes},rules:rules.map(r=>({...r})),patternExecution:patterns.finish()};}
 return {record,finish};
}
function projectRuleBatch(value,receipt){
 if(!value||value.scope!=='original-public-sub-batch-rule-execution'||!validCount(value.receivedRows)||value.receivedRows!==receipt?.received||!validCount(value.distinctSecurities)||value.distinctSecurities>value.receivedRows||!value.modes||!MODES.every(k=>validCount(value.modes[k]))||MODES.reduce((n,k)=>n+value.modes[k],0)!==value.distinctSecurities||!Array.isArray(value.rules)||value.rules.length!==RULES.length)return null;
 const evaluated=value.modes.evaluated,reused=value.modes.reused;
 const baseOnly=Object.hasOwn(receipt,'baseOnly')?receipt.baseOnly:0;
 // Every original row must be represented. Duplicate securities consume two
 // rows and no qualified slot; older quotes passed the original quote gate.
 if(!validCount(receipt.qualified)||!validCount(baseOnly)||receipt.qualified+baseOnly>receipt.received||
    value.distinctSecurities+value.modes.duplicate!==value.receivedRows||
    evaluated+reused+value.modes['older-quote']!==receipt.qualified+baseOnly)return null;
 const keys=['matched','checkedNoHit','notChecked','reusedMatched','reusedCheckedNoHit','reusedNotChecked','reusedUnknown'];
 const rows=[];
 for(const id of RULES){const matches=value.rules.filter(r=>r?.id===id);const r=matches[0];if(matches.length!==1||!keys.every(k=>validCount(r[k]))||r.matched+r.checkedNoHit+r.notChecked!==evaluated||r.reusedMatched+r.reusedCheckedNoHit+r.reusedNotChecked+r.reusedUnknown!==reused)return null;rows.push({id,...Object.fromEntries(keys.map(k=>[k,r[k]]))});}
 return {scope:value.scope,...(baseOnly?{baseOnly}:{}),receivedRows:value.receivedRows,distinctSecurities:value.distinctSecurities,modes:Object.fromEntries(MODES.map(k=>[k,value.modes[k]])),rules:rows,
  patternExecution:projectPatternBatch(value.patternExecution,value.modes)};
}
module.exports={RULES,signalFamily,originalRuleFamily,createRuleChecks,markRule,createRadarRuleBatch,projectRuleBatch};
