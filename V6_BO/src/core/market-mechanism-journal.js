'use strict';
// Read-only feedback observations and explicit archival through the existing
// private diagnostic journal. Never writes an account or authorizes a message.
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const stamp=x=>Number.isSafeInteger(x)&&x>0&&x<8e15;
const text=x=>typeof x==='string'&&x.length>0&&x.length<=180&&!/[\x00-\x1f\x7f]/.test(x);
const code=x=>typeof x==='string'&&/^\d{6}$/.test(x);
const day=x=>new Date(x+28800000).toISOString().slice(0,10);
const flags={researchOnly:true,canTrade:false,canNotify:false,canApprove:false,productionWeightsChanged:false,autoPromotion:false,causalInferenceVerified:false};
const SUBTYPE='market-mechanism-observation-v1';
function slot(t){const d=new Date(t+28800000),m=d.getUTCHours()*60+d.getUTCMinutes();return m>=570&&m<690?'am':m>=780&&m<897?'pm':null;}
function validTheme(r,asOf){
 const t=r?.snapshotAt,e=r?.evidence,m=r?.metrics;
 if(!stamp(t)||t>asOf||!slot(t)||!stamp(e?.recordedAt)||e.recordedAt<t||e.recordedAt>asOf||!stamp(e.firstKnownAt)||e.firstKnownAt<t||e.firstKnownAt>e.recordedAt||
    !text(e.source)||!text(e.id)||!Number.isSafeInteger(e.revision)||e.revision<1||!text(r.name)||!['observed-research','crowding-observation'].includes(r.status)||
    !Array.isArray(r.members)||r.members.length<5||r.members.length>10000||!r.members.every(code)||new Set(r.members).size!==r.members.length||r.observedMembers!==r.members.length||r.coveragePct!==100||
    !Array.isArray(r.memberEvidence)||r.memberEvidence.length!==r.members.length||!m||!finite(m.meanChangePct)||Math.abs(m.meanChangePct)>100||!finite(m.advanceFractionPct)||m.advanceFractionPct<0||m.advanceFractionPct>100||!finite(m.turnoverConcentrationTop3Pct)||m.turnoverConcentrationTop3Pct<0||m.turnoverConcentrationTop3Pct>100)return null;
 const seen=new Map(),members=new Set(r.members);
 for(const p of r.memberEvidence){if(!members.has(p?.symbol)||seen.has(p.symbol)||!text(p.source)||!stamp(p.quoteAt)||p.quoteAt>t||t-p.quoteAt>15000||day(p.quoteAt)!==day(t)||slot(p.quoteAt)!==slot(t))return null;seen.set(p.symbol,p);}
 const roster=[...seen].sort(([a],[b])=>a.localeCompare(b));
 return {key:JSON.stringify([e.source,r.name,day(t),slot(t),roster.map(([id,p])=>[id,p.source])]),t,recordedAt:e.recordedAt,source:e.source,id:e.id,revision:e.revision,roster:roster.map(([id,p])=>p.quoteAt),mean:m.meanChangePct,breadth:m.advanceFractionPct,concentration:m.turnoverConcentrationTop3Pct,crowded:r.status==='crowding-observation',name:r.name};
}
function reviewThemeFeedback(rows,asOf){
 const base={mode:'same-members-three-capture-feedback-v1',status:'unknown',attempted:0,qualified:0,omitted:0,rejected:0,ambiguous:0,gaps:0,observations:[],probability:null,...flags};
 if(!stamp(asOf)||!Array.isArray(rows)||rows.length>100)return base;
 const groups=new Map();let rejected=0,qualified=0,ambiguous=0,gaps=0,attempted=0;
 for(const raw of rows){const r=validTheme(raw,asOf);if(!r){rejected++;continue;}qualified++;const a=groups.get(r.key)||[];a.push(r);groups.set(r.key,a);}
 const observations=[];
 const adjacent=(a,b)=>b.t-a.t>=30000&&b.t-a.t<=300000&&a.recordedAt<=b.t&&a.roster.every((t,i)=>t<b.roster[i]);
 for(const list of groups.values()){
  list.sort((a,b)=>a.t-b.t);if(new Set(list.map(r=>r.t)).size!==list.length){ambiguous+=list.length;continue;}
  for(let i=0;i+2<list.length;i+=3){attempted++;const [a,b,c]=list.slice(i,i+3);if(!adjacent(a,b)||!adjacent(b,c)){gaps++;continue;}
   const first=b.mean-a.mean,next=c.mean-b.mean,broaden=b.breadth>a.breadth,fade=c.breadth<b.breadth;
   const pattern=first>0&&broaden&&b.crowded&&next<0&&fade?'crowded-rise-followed-by-broad-fade':first>0&&next>first&&broaden&&c.breadth>b.breadth?'strengthening-price-and-breadth':first<0&&next<first&&b.breadth<a.breadth&&fade?'weakening-price-and-breadth':'no-fixed-feedback-pattern';
   observations.push({name:a.name,source:a.source,pattern,captures:[a,b,c].map(r=>({id:r.id,revision:r.revision,snapshotAt:r.t,recordedAt:r.recordedAt,meanChangePct:r.mean,advanceFractionPct:r.breadth,concentrationPct:r.concentration,crowdingObservation:r.crowded})),alternatives:pattern==='no-fixed-feedback-pattern'?[]:['price-driven participation or withdrawal','common market or issuer events','provider-sampling or unobserved liquidity effects'],invalidation:'same frozen membership and timely independent observations no longer support the pattern',counterexample:pattern==='no-fixed-feedback-pattern',causalInferenceVerified:false,marketConsensusKnown:false,canTrade:false,canNotify:false});
  }
 }
 return {...base,status:observations.length?'descriptive-unverified':'unknown',attempted,qualified,rejected,ambiguous,gaps,omitted:0,observations,limitations:['三点同成分观测不证明反身性因果','成交集中不等同一致市场预期','固定不重叠三点路径保留普通样本和缺口，非统计认证']};
}
function projectReport(report){
 if(report?.mode!=='fayo-deep-research'||report.researchOnly!==true||report.canTrade!==false||report.canNotify!==false||report.writesAccount!==false||!stamp(report.generatedAt)||report.research?.asOf!==report.generatedAt)throw Error('需要原研究中心服务端报告');
 const m=report.research.modules||{},theme=m[72]?.themeFeedback;
 const themeRows=Array.isArray(theme?.observations)?theme.observations.slice(0,40):[];
 const events=[];let eventRows=0,omitted=0;
 for(const row of Array.isArray(m[68]?.rows)?m[68].rows:[]){
  for(const e of Array.isArray(row.firstDisclosureMechanisms)?row.firstDisclosureMechanisms:[]){eventRows++;if(events.length>=40){omitted++;continue;}
   if(!text(row.id)||!code(row.symbol)||!text(e.outcomeId)||!text(e.priceSource)||!['unknown','descriptive-unverified'].includes(e.status))continue;
   events.push({id:row.id,symbol:row.symbol,outcomeId:e.outcomeId,priceSource:e.priceSource,status:e.status,observation:e.observation??null,surpriseDirection:e.surpriseDirection??null,responseDirection:e.responseDirection??null,alternatives:Array.isArray(e.alternatives)?e.alternatives.slice(0,5):[],counterevidence:Array.isArray(e.counterevidence)?e.counterevidence.slice(0,5):[],pricedInConfirmed:false});
  }
 }
 const missing=(Array.isArray(report.research.missing)?report.research.missing:[]).filter(x=>Number.isSafeInteger(x?.task)&&typeof x.reason==='string').slice(0,100).map(x=>({task:x.task,reason:x.reason.slice(0,180)}));
 return {subtype:SUBTYPE,asOf:report.generatedAt,theme:{status:theme?.status??'unknown',qualified:theme?.qualified??null,attempted:theme?.attempted??null,rejected:theme?.rejected??null,gaps:theme?.gaps??null,ambiguous:theme?.ambiguous??null,omitted:Math.max(0,(theme?.observations?.length||0)-themeRows.length),observations:themeRows},events,eventRows,omittedEvents:omitted,missing,independentValueVerified:false,...flags};
}
function history(events,asOf,store){
 const base={mode:SUBTYPE,status:'unknown',count:0,rows:[],...flags};
 if(!Array.isArray(events)||!stamp(asOf)||!store||typeof store.digest!=='function')return base;
 const rows=events.filter(e=>e.kind==='diagnostic'&&e.data?.subtype===SUBTYPE&&stamp(e.recordedAt)&&e.recordedAt<=asOf);
 for(const e of rows){const {snapshotFingerprint,...d}=e.data;if(!stamp(d.asOf)||d.asOf>e.recordedAt||typeof snapshotFingerprint!=='string'||snapshotFingerprint!==store.digest(d)||Object.entries(flags).some(([k,v])=>d[k]!==v))throw Error('市场现象档案完整性校验失败');}
 return {...base,status:rows.length?'archived-unverified':'unknown',count:rows.length,omitted:Math.max(0,rows.length-20),rows:rows.slice(-20).map(e=>({hash:e.hash,recordedAt:e.recordedAt,revision:e.revision,data:e.data}))};
}
async function archive(root,input,{store,authorize,runReport}={}){
 const allow=()=>{if(typeof authorize!=='function'||authorize()!==true)throw Object.assign(Error('研究写入授权已失效'),{httpStatus:403});return true;};
 if(!input||Object.keys(input).some(k=>!['type','requestId','revision'].includes(k))||input.type!=='archive-market-mechanisms'||!/^[A-Za-z0-9_-]{8,100}$/.test(input.requestId||'')||!Number.isSafeInteger(input.revision)||input.revision<0)throw Error('只接受服务端研究归档请求及版本');
 allow();const old=store.readEvents(root).find(e=>e.requestId===input.requestId);
 if(old){if(old.kind!=='diagnostic'||old.data?.subtype!==SUBTYPE)throw Error('同请求ID内容冲突');history([old],Date.now(),store);return store.appendEvent(root,'diagnostic',old.data,{requestId:input.requestId,expectedRevision:input.revision,now:old.recordedAt,beforeCommit:allow});}
 const projection=projectReport(await runReport());allow();
 const data={...projection,snapshotFingerprint:store.digest(projection)};
 return store.appendEvent(root,'diagnostic',data,{requestId:input.requestId,expectedRevision:input.revision,now:Date.now(),beforeCommit:allow});
}
function evaluationCoverage(report,elapsedMs){
 const p=projectReport(report),unknown=reason=>({status:'unknown',value:null,reason});
 const metrics=Array.from({length:14},(_,i)=>({id:i+1,...unknown('缺少独立成熟样本、固定公平对照和实际结果；不以研究观察数冒充效果')}));
 metrics[0]={id:1,status:'observed-count-only',value:p.theme.observations.length+p.events.filter(e=>e.status==='descriptive-unverified').length,reason:'本次有证据的观察数量，非异常发现准确率'};
 metrics[13]={id:14,status:finite(elapsedMs)&&elapsedMs>=0?'local-report-measurement':'unknown',value:finite(elapsedMs)&&elapsedMs>=0?elapsedMs:null,unit:'ms',reason:'本次原研究报告计算墙钟耗时；非生产资源或长期运行影响'};
 return {mode:'market-mechanism-effect-coverage-v1',metrics,independentValueVerified:false,comparisonCertified:false,...flags};
}
module.exports={reviewThemeFeedback,projectReport,history,archive,evaluationCoverage,SUBTYPE};
