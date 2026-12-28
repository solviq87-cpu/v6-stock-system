'use strict';
// Six original Radar targets, kept separate from the five live-observation
// branches. A historical shape never grants notification or trading authority.
const {validCalendarDate}=require('./kline-source-continuity');
const {evaluateOne,DEFAULTS}=require('../../myrules');
const {projectNativeTechnicalPatterns,createTechnicalPatternWindow}=require('./native-technical-pattern-evidence');
const PATTERNS=Object.freeze([
 ['research/n-reversal','research-bar-patterns-v1','research',7],
 ['fourteen/volume-left-peak','v6-fourteen-native-2','native',61],
 ['fourteen/ma-glue-break','v6-fourteen-native-2','native',60],
 ['research/web-box-break-close','research-bar-patterns-v1','research',16],
 ['research/old-duck-head','research-bar-patterns-v1','research',80],
 ['analysis/strong-trend-shape','native-analysis-shapes-v1','native',60]
].map(([id,version,kind,windowBars])=>Object.freeze({id,version,kind,windowBars})));
const REASONS=Object.freeze(['evaluator-not-eligible','history-missing','history-incompatible',
 'history-window-insufficient','history-input-invalid','security-identity-unavailable',
 'pattern-calculation-unavailable','pattern-receipt-unavailable']);
const COUNTS=Object.freeze(['matched','checkedNoHit','notChecked','reusedMatched','reusedCheckedNoHit','reusedNotChecked','reusedUnknown']);
const scope='original-public-sub-batch-pattern-execution';
const count=v=>Number.isSafeInteger(v)&&v>=0;
const identity=p=>({id:p.id,version:p.version,kind:p.kind});
const restrictions=()=>({verifiedLive:false,canTrade:false,canNotify:false,sourceAndFinalityCertified:false});

function patternConfig(){return {glueSpread:DEFAULTS.glueSpread,volRatio:DEFAULTS.volRatio};}

function capturePatternChecks(checks,{stock,rows=[],config=patternConfig(),reason=null}={}){
 if(!checks||typeof checks!=='object')return;
 let technical=null,native=null;
 if(!reason){
  try{technical=projectNativeTechnicalPatterns({stock,rows});}catch{}
  // This invokes the existing predicates with the original default thresholds;
  // only the exact group-3 subbranch and group-13 receipt are consumed.
  try{
   const {window}=createTechnicalPatternWindow({stock,rows}),input=window(61)||window(60)||[];
   native=evaluateOne({stock:{...stock,price:input.at(-1)?.close},rows:input},config,{includePatternEvidence:true}).patternEvidence;
  }catch{}
 }
 // Same-fact identity: a candidate only counts under the exact declared
 // version and only for this stock/window end. A stale receipt, another
 // security's projection or a future evaluator version stays unknown
 // instead of being relabelled with this batch's pattern identity.
 const lastDate=rows.at(-1)?.date??null;
 const technicalOk=technical&&technical.code===(stock?.code??null)&&technical.inputEndDate===lastDate;
 const tagged=[
  ...(technicalOk?technical.patterns.map(r=>({r,version:technical.scope==='original-analysis-bar-input'?'native-analysis-shapes-v1':null})):[]),
  ...(technicalOk?(technical.researchPatterns?.candidates||[]).map(r=>({r,version:r?.version??null})):[]),
  ...((native?.patterns||[]).map(r=>({r,version:native.evaluatorVersion??null})))];
 const candidates=tagged.filter(({r,version})=>version!=null&&
  (r.windowEndDate==null||r.windowEndDate===lastDate)&&(native?.inputEndDate==null||version!==native?.evaluatorVersion||native.inputEndDate===lastDate)).map(({r})=>r);
 const versionOf=new Map(tagged.map(({r,version})=>[r,version]));
 const patterns=PATTERNS.map(p=>{
  const found=candidates.filter(r=>r?.id===p.id&&versionOf.get(r)===p.version),r=found.length===1?found[0]:null;
  const state=!reason&&['pass','fail'].includes(r?.status)?r.status:'unknown';
  let missingReason=reason;
  if(state==='unknown'&&!missingReason){
   missingReason=rows.length<p.windowBars?'history-window-insufficient':
    p.id==='analysis/strong-trend-shape'&&technical?.patterns?.find(r=>r.id===p.id)?.missingReason==='原证券名称或限幅身份不足'?
     'security-identity-unavailable':r?'history-input-invalid':'pattern-calculation-unavailable';
  }
  return {...identity(p),status:state,reason:state==='unknown'?missingReason:null};
 });
 // The original object remains an enumerable map of five branch statuses.
 // Its new, explicit metadata survives the existing in-memory cache by identity.
 Object.defineProperty(checks,'patternChecks',{value:patterns,enumerable:false,writable:true,configurable:true});
}

function validChecks(checks){
 if(!Array.isArray(checks)||checks.length!==PATTERNS.length)return false;
 return PATTERNS.every(p=>{
  const found=checks.filter(r=>r?.id===p.id),r=found[0];
  return found.length===1&&r.version===p.version&&r.kind===p.kind&&
   ['pass','fail','unknown'].includes(r.status)&&
   (r.status==='unknown'?REASONS.includes(r.reason):r.reason===null);
 });
}
const publicationScope='original-listed-publication-pattern-execution';
function createPatternBatch({publication=false}={}){
 let evaluated=0,reused=0;
 const adjusted={priceBasis:'qfq',evaluated:0,reused:0,earliestEnd:null,latestEnd:null};
 const patterns=PATTERNS.map(p=>({...identity(p),...Object.fromEntries(COUNTS.map(k=>[k,0])),reasons:new Map()}));
 function record(mode,checks){
  if(mode!=='evaluated'&&mode!=='reused')return;
  if(mode==='evaluated')evaluated++;else reused++;
  const valid=validChecks(checks);
  if(valid&&checks[0].historyBasis==='qfq'){
   const day=checks[0].historyThrough;
   if(!validCalendarDate(day)||!checks.every(r=>r.historyBasis==='qfq'&&r.historyThrough===day))
    throw Error('inconsistent adjusted pattern window');
   adjusted[mode]++;
   if(!adjusted.earliestEnd||day<adjusted.earliestEnd)adjusted.earliestEnd=day;
   if(!adjusted.latestEnd||day>adjusted.latestEnd)adjusted.latestEnd=day;
  }
  for(const p of patterns){
   const r=valid?checks.find(r=>r.id===p.id):null;
   if(!r&&mode==='reused'){p.reusedUnknown++;continue;}
   const state=r?.status||'unknown';
   const key=mode==='evaluated'?(state==='pass'?'matched':state==='fail'?'checkedNoHit':'notChecked'):
    state==='pass'?'reusedMatched':state==='fail'?'reusedCheckedNoHit':'reusedNotChecked';
   p[key]++;
   if(state==='unknown'){
    const reason=r?.reason||'pattern-receipt-unavailable',value=p.reasons.get(reason)||{reason,evaluated:0,reused:0};
    value[mode==='evaluated'?'evaluated':'reused']++;p.reasons.set(reason,value);
   }
  }
 }
 function finish(){return {schemaVersion:1,scope:publication?publicationScope:scope,evaluated,reused,...restrictions(),
  ...(adjusted.earliestEnd?{adjustedHistory:{...adjusted}}:{}),patterns:patterns.map(p=>({
  ...identity(p),...Object.fromEntries(COUNTS.map(k=>[k,p[k]])),
  missingReasons:REASONS.filter(r=>p.reasons.has(r)).map(r=>({...p.reasons.get(r)}))
 }))};}
 return {record,finish};
}
function projectPatternBatch(value,modes,{publication=false}={}){
 const expectedScope=publication?publicationScope:scope;
 if(!value||value.schemaVersion!==1||value.scope!==expectedScope||value.evaluated!==modes?.evaluated||value.reused!==modes?.reused||
  !count(value.evaluated)||!count(value.reused)||Object.keys(restrictions()).some(k=>value[k]!==false)||
  !Array.isArray(value.patterns)||value.patterns.length!==PATTERNS.length)return null;
 const a=value.adjustedHistory;
 if(a!==undefined&&(!a||a.priceBasis!=='qfq'||!count(a.evaluated)||a.evaluated>value.evaluated||
  !count(a.reused)||a.reused>value.reused||a.evaluated+a.reused===0||
  !validCalendarDate(a.earliestEnd)||!validCalendarDate(a.latestEnd)||a.earliestEnd>a.latestEnd))return null;
 const patterns=[];
 for(const p of PATTERNS){
  const found=value.patterns.filter(r=>r?.id===p.id),r=found[0];
  if(found.length!==1||r.version!==p.version||r.kind!==p.kind||!COUNTS.every(k=>count(r[k]))||
   r.matched+r.checkedNoHit+r.notChecked!==value.evaluated||
   r.reusedMatched+r.reusedCheckedNoHit+r.reusedNotChecked+r.reusedUnknown!==value.reused||
   !Array.isArray(r.missingReasons)||r.missingReasons.length>REASONS.length)return null;
  const seen=new Set();let actual=0,cached=0;
  for(const x of r.missingReasons){
   if(!x||!REASONS.includes(x.reason)||seen.has(x.reason)||!count(x.evaluated)||!count(x.reused)||x.evaluated+x.reused===0)return null;
   seen.add(x.reason);actual+=x.evaluated;cached+=x.reused;
  }
  if(actual!==r.notChecked||cached!==r.reusedNotChecked)return null;
  patterns.push({...identity(p),...Object.fromEntries(COUNTS.map(k=>[k,r[k]])),
   missingReasons:r.missingReasons.map(x=>({reason:x.reason,evaluated:x.evaluated,reused:x.reused}))});
 }
 return {schemaVersion:1,scope:expectedScope,evaluated:value.evaluated,reused:value.reused,...restrictions(),patterns,
  ...(a?{adjustedHistory:{priceBasis:'qfq',evaluated:a.evaluated,reused:a.reused,earliestEnd:a.earliestEnd,latestEnd:a.latestEnd}}:{})};
}
module.exports={PATTERNS,REASONS,patternConfig,capturePatternChecks,createPatternBatch,projectPatternBatch};
