'use strict';
// Read-only projection of the verified local journal. Exact text is not
// proof of independent reporting, a causal event or net capital flow.
const {assessNews,hasContent,newsIsCurrent,VERSION}=require('./news-sentiment');
const chain=e=>JSON.stringify([e.evidence.source,e.evidence.eventId]);
const group=e=>{
 const x=e.evidence;
 return x.url&&hasContent(x.body)&&/^[a-f0-9]{64}$/.test(x.bodyHash)&&['declared-body','provider-summary'].includes(x.bodyScope)
  ?JSON.stringify([x.bodyScope,x.bodyHash]):null;
};
function assessArchived(e,asOf){
 const x=e.evidence,unknown=reason=>({type:null,status:'unknown',reason,version:VERSION});
 if(!hasContent(x.title)||!hasContent(x.body))return unknown('MISSING_NEWS_TEXT');
 if(!newsIsCurrent(x.publishedAt,asOf))return unknown('UNKNOWN_OR_EXPIRED_SOURCE_TIME');
 if(!Number.isSafeInteger(x.receivedAt)||x.receivedAt<x.publishedAt||x.receivedAt>e.recordedAt||
  x.kind==='revised'&&(!Number.isSafeInteger(x.revisedAt)||x.revisedAt<x.publishedAt||x.revisedAt>x.receivedAt)||
  x.firstObservedEditionRevisedAt!=null&&(!Number.isSafeInteger(x.firstObservedEditionRevisedAt)||x.firstObservedEditionRevisedAt<x.publishedAt||x.firstObservedEditionRevisedAt>x.receivedAt))
  return unknown('UNKNOWN_OR_CONFLICTING_EDITION_TIME');
 const result=assessNews(x.title,x.body);
 return result.status==='heuristic'?{...result,knownAt:e.recordedAt,publishedAt:x.publishedAt,
  editionAt:x.firstObservedEditionRevisedAt??x.revisedAt??x.publishedAt}:unknown('UNKNOWN_RULE_ASSESSMENT');
}
function projectNewsAttention(events,{asOf,symbol=null}={}){
 if(!Number.isSafeInteger(asOf)||asOf<=0||symbol!==null&&!/^\d{6}$/.test(symbol)||!Array.isArray(events)||events.length>10000)throw Error('INVALID_ATTENTION_SCOPE');
 const visible=events.filter(e=>Number.isSafeInteger(e?.recordedAt)&&e.recordedAt>0&&e.recordedAt<=asOf).slice()
  .sort((a,b)=>a.recordedAt-b.recordedAt||(a.sequence??0)-(b.sequence??0));
 const latest=new Map(),first=new Map(),withdrawn=new Set(),revised=new Set(),ambiguous=new Set();
 const associated=e=>symbol===null||e.evidence.securities.includes(symbol);
 for(const e of visible){
  const key=chain(e),prior=latest.get(key);
  if(prior&&prior.recordedAt===e.recordedAt&&(prior.sequence??0)===(e.sequence??0)&&prior.eventHash!==e.eventHash)ambiguous.add(key);
  if(prior?.evidence.kind==='retracted'&&e.evidence.kind!=='retracted')ambiguous.add(key);
  latest.set(key,e);
  const k=group(e);
  if(k&&associated(e)&&e.evidence.kind!=='retracted'){
   const p=first.get(k);
   first.set(k,p===undefined?e.recordedAt:Math.min(p,e.recordedAt));
  }
 }
 // A withdrawn copy must not establish independence of any surviving copy.
 for(const e of visible){
  const k=group(e);
  if(!k||!associated(e))continue;
  const current=latest.get(chain(e));
  if(current.evidence.kind==='retracted'||ambiguous.has(chain(e)))withdrawn.add(k);
  else if(group(current)!==k||!associated(current))revised.add(k);
 }
 const active=[...latest.values()].filter(e=>associated(e)&&e.evidence.kind!=='retracted'&&!ambiguous.has(chain(e))),groups=new Map();
 let ungrouped=0;
 for(const e of active){
  const k=group(e);if(!k){ungrouped++;continue;}
  const x=e.evidence,g=groups.get(k)||{bodyHash:x.bodyHash,bodyScope:x.bodyScope,firstArchivedAt:first.get(k),activeRecords:0,sources:new Set(),urls:new Set(),refs:[],assessments:[],withdrawalConflict:withdrawn.has(k),revisionConflict:revised.has(k)};
  g.assessments.push(assessArchived(e,asOf));
  g.activeRecords++;g.sources.add(x.source);g.urls.add(x.url);if(g.refs.length<10)g.refs.push(e.eventHash);groups.set(k,g);
 }
 const all=[...groups.values()].sort((a,b)=>b.activeRecords-a.activeRecords||a.firstArchivedAt-b.firstArchivedAt||a.bodyHash.localeCompare(b.bodyHash)||a.bodyScope.localeCompare(b.bodyScope));
 // Classification counts describe exact-text groups only. Records without a
 // usable body cannot establish another group or an independent source.
 const counts={good:0,bad:0,neutral:0,unknown:0};
 for(const g of all){
  const kinds=new Set(g.assessments.map(a=>a.type));
  const reason=g.withdrawalConflict?'WITHDRAWAL_CONFLICT':g.revisionConflict?'REVISION_CONFLICT':
   g.assessments.find(a=>a.status==='unknown')?.reason??(kinds.size!==1?'CONFLICTING_TEXT_CLASSIFICATIONS':null);
  g.ruleSentiment=reason?{type:null,status:'unknown',version:VERSION,reason}:{...g.assessments[0],
   knownAt:Math.max(...g.assessments.map(a=>a.knownAt)),note:'本地文本规则判断，未认证新闻事实或市场情绪'};
  counts[g.ruleSentiment.type??'unknown']++;
 }
 const retractedEvents=[...latest.values()].filter(e=>associated(e)&&e.evidence.kind==='retracted').length;
 const ruleSentiment={status:ambiguous.size?'archive-conflict':active.length?'local-rule-observations':'no-active-archive-records',
  version:VERSION,scope:'unique-local-exact-body-groups',sourceWindow:'three-china-calendar-days',counts,
  totalClassifications:all.length+ungrouped,activeEvents:active.length,retractedEvents,ambiguousChains:ambiguous.size,
  marketSentiment:null,predictiveValueCertified:false,sourceAuthenticityCertified:false};
 return {schemaVersion:1,mode:'news-attention-local-journal',asOf,symbol,status:ambiguous.size?'archive-conflict':active.length?'observed-local-archive':'no-active-archive-records',ambiguousChains:ambiguous.size,
  activeRecords:active.length,exactTextGroups:all.length,exactTextDuplicateRecords:all.reduce((n,g)=>n+g.activeRecords-1,0),ungroupedRecords:ungrouped,
  sourceCount:new Set(active.map(e=>e.evidence.source)).size,independentlyConfirmedFacts:null,confirmedReposts:null,attentionCrowding:null,capitalFlow:null,
  ruleSentiment,rows:all.slice(0,20).map(({sources,urls,assessments,...g})=>({...g,sourceCount:sources.size,urlCount:urls.size,independentConfirmationAt:null})),
  rowLimit:20,omittedGroups:Math.max(0,all.length-20),privateSocialCollection:false,socialPrivacyStatus:'deferred-no-authorized-aggregate',aggregateLicenseVerified:false,samplingBiasAudited:false,botTreatmentVerified:false,researchOnly:true,canTrade:false,canTrain:false,canNotify:false,
  limitations:['仅统计本地可见新闻档案，不代表全市场关注度','同文重复不证明转载关系、独立确认或新事实；摘要与正文分组','首次入档时间不是原始发布时间','缺少授权舆情、独立确认及同期成交集中度，保持未知']};
}
module.exports={projectNewsAttention};
