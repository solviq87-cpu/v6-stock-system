'use strict';
// Non-authoritative research projection of the existing verified journal.
const {locateClaims,reviewPolicyDateClues}=require('./fayo-e3-text-evidence');
const rules=[
 ['earnings-forecast',/业绩预告|预计.{0,16}(?:净利润|营业收入)/],['earnings-flash',/业绩快报/],['financial-correction',/会计差错|财务更正|财务报表.{0,12}更正/],
 ['financial-statement',/营业收入|净利润|经营活动产生的现金流量净额|资产总计|负债合计/],['shareholder',/股东人数|股东变更|权益变动/],['dividend',/现金分红|利润分配|派发现金红利/],
 ['buyback',/回购股份|股份回购/],['share-change',/增持|减持/],['pledge',/质押|解质押/],['unlock',/限售股|解除限售|解禁/],['freeze',/股权冻结|股份冻结|司法冻结/],
 ['investor-relations',/投资者关系活动记录|机构调研/],['rumor-response',/传闻|澄清|媒体报道|回应/],['policy',/征求意见|政策|本办法|本条例|本规定/],
 ['macro',/国内生产总值|居民消费价格|社会融资规模|工业增加值/],['industry',/行业景气|产业链|产能利用率/],['operations',/订单|中标|重大合同|产能|库存|进出口|产品销量/],
 ['regulatory-inquiry',/监管问询|问询函|关注函/],['investigation',/立案调查|立案告知书/],['penalty',/行政处罚|处罚决定/],['litigation',/重大诉讼|重大仲裁|诉讼进展/],
 ['default',/债务违约|逾期债务|未能偿付/],['delisting',/退市|终止上市/],['audit',/无法表示意见|否定意见|保留意见|审计异常/],['operational-risk',/持续经营重大不确定性|停产|重大经营风险|破产重整/]
];
const flags=Object.freeze({researchOnly:true,canTrade:false,canNotify:false,canTrain:false,claimVerified:false,independentSources:null,absenceClaim:null});
const time=x=>Number.isSafeInteger(x)&&x>=946684800000&&x<4102444800000;
const code=x=>typeof x==='string'&&/^\d{6}$/.test(x);
const key=e=>JSON.stringify([e.source,e.eventId]);
const fake=e=>/(?:^|[-_:.\/])(?:test|demo|mock|fixture|synthetic|simulated)(?:$|[-_:.\/])/i.test(e.source||'');
const neg=/不存在|不涉及|未发生|尚未|暂未|否认|不实|并非|取消|撤回|终止实施/;
const proposed=/拟|计划|预计|可能|有望|申请|征求意见|草案|意向/;
const reported=/传闻|据称|据报道|媒体报道|市场消息|机构预测/;
const correction=/更正|修订|补充公告|澄清/;
function stage(s){return neg.test(s)?'denial-or-negation-clue':correction.test(s)?'correction-clue':reported.test(s)?'reported-clue':proposed.test(s)?'proposal-or-forecast-clue':'statement-clue';}
function extract(row,asOf){
 const ref=locateClaims(row,[],{asOf}).source,e=row.evidence,clues=[];
 // Sentences, not isolated keyword fragments. Preserve exact UTF-16 offsets.
 // Long unsegmented sentences are not silently truncated into positive facts.
 let omitted=0;
 for(const m of e.body.matchAll(/[^。！？；\n]+[。！？；]?/g)){
  const s=m[0].trim();if(!s)continue;
  const categories=rules.filter(([,re])=>re.test(s)).map(([id])=>id);
  if(!categories.length)continue;
  if(s.length>1000||clues.length>=100){omitted++;continue;}
  const start=m.index+m[0].indexOf(s);
  clues.push({categories,stage:stage(s),location:{scope:'body',offsetEncoding:'utf16-code-unit',start,end:start+s.length,excerpt:s},...flags});
 }
 return {source:{...ref,eventId:e.eventId},title:e.title,securities:e.securities,statementKind:'source-declared-text',clues,omittedClues:omitted,policy:reviewPolicyDateClues(row,{asOf}),...flags};
}
// The only public archive reader uses the original readJournal and its complete
// chain validation. The pure projection is exported solely for tests/consumers
// already holding a validated journal prefix. No new archive or receipt store.
function projectValidatedRows(rows,{asOf,symbol,query=null,limit=100}={}){
 if(!time(asOf)||!code(symbol)||!Array.isArray(rows)||rows.length>10000||!Number.isSafeInteger(limit)||limit<1||limit>200||query!==null&&(typeof query!=='string'||!query.trim()||query.length>100))throw Error('INVALID_E3_SCOPE');
 const chains=new Map(),blockedUrls=new Set(),blockedBodies=new Set(),groups=new Map(),gaps={withdrawn:0,securityRemoved:0,invalidBodyOrTime:0,conflictingDocument:0};
 for(const row of rows){
  if(row.recordedAt>asOf)continue;
  const e=row.evidence,k=key(e),c=chains.get(k)||{history:[],associated:false};
  c.history.push(row);c.associated||=e.securities.includes(symbol);chains.set(k,c);
 }
 for(const c of chains.values()){
  if(!c.associated)continue;
  const row=c.history.at(-1),e=row.evidence;
  if(e.kind==='retracted'||!e.securities.includes(symbol)){
   gaps[e.kind==='retracted'?'withdrawn':'securityRemoved']++;
   for(const old of c.history){if(old.evidence.url)blockedUrls.add(old.evidence.url);if(old.evidence.bodyScope==='declared-body'&&old.evidence.body)blockedBodies.add(old.evidence.bodyHash);}
   continue;
  }
  for(const old of c.history.slice(0,-1)){if(old.evidence.url&&old.evidence.url!==e.url)blockedUrls.add(old.evidence.url);if(old.evidence.bodyScope==='declared-body'&&old.evidence.body&&old.evidence.bodyHash!==e.bodyHash)blockedBodies.add(old.evidence.bodyHash);}
  let item;try{if(fake(e))throw Error('test source');item=extract(row,asOf);}catch{gaps.invalidBodyOrTime++;if(e.url)blockedUrls.add(e.url);if(e.bodyScope==='declared-body'&&e.body)blockedBodies.add(e.bodyHash);continue;}
  if(!groups.has(e.url))groups.set(e.url,[]);groups.get(e.url).push(item);
 }
 // Conflicting editions of the same URL are quarantined; their exact text
 // aliases cannot resurrect the blocked document through another route.
 for(const [url,list] of groups)if(new Set(list.map(x=>x.source.bodyHash)).size>1){gaps.conflictingDocument++;blockedUrls.add(url);for(const x of list)blockedBodies.add(x.source.bodyHash);}
 const byBody=new Map();
 for(const [url,list] of groups){if(blockedUrls.has(url))continue;for(const x of list){if(blockedBodies.has(x.source.bodyHash))continue;const items=byBody.get(x.source.bodyHash)||[];items.push(x);byBody.set(x.source.bodyHash,items);}}
 const documents=[];
 for(const list of byBody.values()){
  list.sort((a,b)=>a.source.knownAt-b.source.knownAt||a.source.eventHash.localeCompare(b.source.eventHash));
  const x=list[0],clues=query===null?x.clues:x.clues.filter(c=>c.location.excerpt.includes(query));
  if(query!==null&&!clues.length)continue;
  documents.push({...x,clues,sourceAliases:list.map(y=>y.source),duplicateDocuments:list.length-1});
 }
 documents.sort((a,b)=>b.source.knownAt-a.source.knownAt||a.source.eventHash.localeCompare(b.source.eventHash));
 return {schemaVersion:1,asOf,symbol,query,status:documents.length?'source-declared-clues':'unknown',documents:documents.slice(0,limit),coverage:{qualifiedDocuments:documents.length,truncated:documents.length>limit,complete:false},gaps,counterSearchStatus:'local-archive-only',...flags};
}
function readEventClues({root,now=Date.now(),...scope}={}){
 const {readJournal,ROOT}=require('./news-evidence-journal');
 if(!time(now)||!time(scope.asOf)||scope.asOf>now)throw Error('INVALID_E3_READ_CLOCK');
 return projectValidatedRows(readJournal(root??ROOT,{now}),scope);
}
// Compare two historical projections from one validated journal, rather than
// sending or mutating an earlier conclusion. Exact reprints do not count as
// new events. Disappearing support is a review gap, not proof of reversal.
function projectEventDelta(rows,{previousAsOf,asOf,symbol,query=null}={}){
 if(!time(previousAsOf)||!time(asOf)||previousAsOf>asOf)throw Error('INVALID_E3_TRANSITION');
 const before=projectValidatedRows(rows,{asOf:previousAsOf,symbol,query,limit:200}),after=projectValidatedRows(rows,{asOf,symbol,query,limit:200});
 const base={schemaVersion:1,symbol,previousAsOf,asOf,beforeCoverage:before.coverage,afterCoverage:after.coverage,notificationSent:false,originalConclusionPreserved:true,...flags};
 if(before.coverage.truncated||after.coverage.truncated||[before,after].some(p=>p.documents.some(d=>d.omittedClues>0)))return {...base,status:'projection-incomplete',reanalysisRequired:null,changes:[]};
 const byHash=x=>new Map(x.documents.map(d=>[d.source.bodyHash,d])),a=byHash(before),b=byHash(after),changes=[];
 const ref=d=>({bodyHash:d.source.bodyHash,eventHash:d.source.eventHash,source:d.source.source,eventId:d.source.eventId,knownAt:d.source.knownAt});
 const identity=d=>new Set(d.sourceAliases.map(s=>JSON.stringify([s.source,s.eventId])));
 const old=[...a].filter(([h])=>!b.has(h)).map(([,d])=>d),added=[...b].filter(([h])=>!a.has(h)).map(([,d])=>d);
 const matched=new Set();
 for(const d of old){const ids=identity(d),peers=added.filter(x=>[...identity(x)].some(k=>ids.has(k)));
  if(peers.length===1&&old.filter(x=>[...identity(x)].some(k=>identity(peers[0]).has(k))).length===1){matched.add(peers[0]);changes.push({kind:'edition-replaced-review',before:ref(d),after:ref(peers[0])});}
  else changes.push({kind:'previous-support-no-longer-qualified',before:ref(d),after:null});
 }
 for(const d of added)if(!matched.has(d))changes.push({kind:'new-qualified-document-clue',before:null,after:ref(d)});
 for(const [h,d] of a)if(b.has(h)){
  const n=b.get(h),beforeIds=[...identity(d)].sort(),afterIds=[...identity(n)].sort();
  // Exact reprints are not new evidence, but loss of an originally associated
  // identity (including removal of the target security) warrants review.
  const lostIdentity=beforeIds.some(id=>!afterIds.includes(id));
  if(d.title!==n.title||d.policy.stage!==n.policy.stage||d.policy.effectiveDateClue!==n.policy.effectiveDateClue||lostIdentity)changes.push({kind:'same-body-context-changed-review',before:ref(d),after:ref(n)});
 }
 return {...base,status:changes.length?'changed-review-required':'no-local-change',reanalysisRequired:changes.length>0,changes};
}
function readEventDelta({root,now=Date.now(),...scope}={}){
 const {readJournal,ROOT}=require('./news-evidence-journal');
 if(!time(now)||!time(scope.asOf)||scope.asOf>now)throw Error('INVALID_E3_READ_CLOCK');
 return projectEventDelta(readJournal(root??ROOT,{now}),scope);
}
module.exports={readEventClues,projectValidatedRows,projectEventDelta,readEventDelta};
