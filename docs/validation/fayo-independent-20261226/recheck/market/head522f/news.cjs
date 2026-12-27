// EV15: retained timing and security links. Inputs are metadata only, not authenticated articles.
'use strict';
const fs=require('node:fs'),p=require('node:path'),os=require('node:os'),a=require('node:assert/strict'),crypto=require('node:crypto');
const root=p.resolve(process.argv[2]),core=root+'/V6_BO/src/core',digests={};
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
function bytes(file){
 const b=fs.readFileSync(p.join(root,file));digests[file]=hash(b);return b;
}
const dir='docs/validation/fayo-1151-browser/';
const j=JSON.parse(bytes(dir+'review-82203c67/ev15.json'));
const matches=Object.fromEntries(Object.entries(j.source).map(([f,h])=>[f,hash(bytes('V6_BO/'+f))===h]));
const J=require(core+'/news-evidence-journal.js'),N=require(core+'/news-signal-evidence.js');
const events=Object.entries(j.news).map(([n,q])=>({n:+n,...q}));
const byHash=new Map(events.map(r=>[r.eventHash,r]));
const missing=new Set();const chains=new Map();let changed=[];
for(const r of events){
 a(r.publishedAt<=r.receivedAt&&r.receivedAt===r.recordedAt);
 a.equal(r.revisedAt,null);a.equal(r.bodyScope,'provider-summary');a.equal(r.source,'eastmoney-fast-news');
 const key=r.source+':'+r.eventId,old=chains.get(key)||[];
 if(r.kind==='original')a(!old.length&&r.supersedes===null);
 else{
  const prior=byHash.get(r.supersedes);a.equal(prior,old.at(-1));a(prior.recordedAt<r.recordedAt);
  a.equal(prior.publishedAt,r.publishedAt);
  changed.push({from:prior.n,to:r.n,added:r.securities.filter(s=>!prior.securities.includes(s)),removed:prior.securities.filter(s=>!r.securities.includes(s)),observedAt:r.recordedAt,sourceRevisionTime:r.revisedAt,sameBodyHash:prior.bodyHash===r.bodyHash});
 }
 chains.set(key,[...old,r]);
}
function known(code,at){
 const refs=[];
 for(const chain of chains.values()){
  const visible=chain.filter(e=>e.recordedAt<=at);
  if(visible.some(r=>r.securities.includes(code)))for(const row of visible){
   refs.push([row.n,row!==visible.at(-1)?'superseded':!row.securities.includes(code)?'security-removed':'unknown']);
  }
 }
 return refs.sort(([a],[b])=>b-a);
}
const signalMap=new Map();let rows=0,total=0,excluded=0;
const byCode={};
for(const [code,orig] of Object.entries(j.signals)){
 total+=orig.total;excluded+=orig.excludedRadar;
 a.equal(orig.rows.length+orig.excludedRadar,orig.total);
 const stages={};
 for(const r of orig.rows){
  a(!signalMap.has(r.signalId));
  signalMap.set(r.signalId,r);rows++;
  const expected=known(code,r.triggerAt);
  a.deepEqual(expected.map(e=>e[0]).reverse(),r.refs);
  a(r.refs.every(n=>n<=r.sequence));a(r.suppressed.length>0);
  const k=expected[0]?.[1]||'not-known-at-trigger';
  stages[k]=(stages[k]||0)+1;
 }
 byCode[code]={all:orig.total,excludedRadar:orig.excludedRadar,compared:orig.rows.length,byLastState:stages};
}
a.equal(rows,j.counts.withNewsBinding);a.equal(total,j.counts.allSignalEndpointRows);a.equal(excluded,j.counts.excludedRadarStatus);
const checks=[...j.boundary.map(r=>({...r,part:'link-cutoff'})),...j.readouts.map(r=>({...r,at:r.asOf,part:'retained-browser'}))];
let exact=0,partial=0;
for(const test of checks){
 const kept=test.versions.filter(([n])=>j.news[n]);
 for(const [n] of test.versions)if(!j.news[n])missing.add(n);
 a.deepEqual(known(test.code,test.at),kept);
 if(kept.length===test.versions.length)exact++;else partial++;
}
a.deepEqual([...missing],[81]);
for(const [id,q] of Object.entries(j.funds)){
 const evidence=signalMap.get(q.signalId||q.id);
 a.equal(q.cutoff,evidence.triggerAt);
 a.equal(q.visible,evidence.knownBatches);
 a((q.recordedAt||q.at)<=q.cutoff);
 a(q.observation.estimateCNY==null);
}
const ex=j.funds['603906-at-first-trigger'],first=j.news[221];
a.equal(ex.observation.reason,'not-attempted');a.equal(ex.observation.batchReason,'NOT_STARTED_SOURCE_RESTRICTED');
a.equal(ex.observation.zero,false);a.equal(ex.excludedNext.recordedAt-ex.cutoff,4668);
a.equal(first.recordedAt-ex.cutoff,79029);a(first.publishedAt<ex.cutoff);
const boundaryCase={code:'603906',firstPublishedAt:first.publishedAt,firstTriggerAt:ex.cutoff,lateRecord:first.recordedAt,localDelayFromTriggerMs:first.recordedAt-ex.cutoff,
 visibleAttempts:ex.visible,lastAttemptTime:ex.at,reason:ex.observation.batchReason,excludedNextReceivedMs:ex.excludedNext.recordedAt-ex.cutoff,
 afterRevisionAt:j.news[264].recordedAt,removedCount:byCode['603906'].byLastState['security-removed']};
const future=Math.max(...events.map(r=>r.recordedAt),...checks.map(r=>r.at),...[...signalMap.values()].map(r=>r.triggerAt))+1;
// Explicitly controlled, compact journal. Only clock, identity, scope and relationship metadata are inputs.
// Placeholder bodies prevent any claim about the text, authenticity or original event hashes.
const tmp=fs.mkdtempSync(p.join(os.tmpdir(),'limited-news-')),journal=p.join(tmp,'study');
const local={};const native={journalRows:0,triggers:0,cutoffs:0,asOfQueries:0,originalAllowed:0,summariesOnly:true};
try{
 const sequence={},localHashes={};
 for(const e of events){
  const fake={schemaVersion:1,kind:e.kind,source:e.source,eventId:e.eventId,sourceRevisionId:'timing-check-'+e.n,supersedes:e.supersedes?localHashes[e.supersedes]:null,securities:e.securities,
   title:'时点核对占位字段',body:'仅核对版本与代码顺序，正文未导入。',bodyScope:e.bodyScope,publishedAt:e.publishedAt,receivedAt:e.receivedAt,revisedAt:null,url:null};
  const item=J.appendBatch(journal,[fake],{now:e.recordedAt}).results[0];
  a.notEqual(item.eventHash,e.eventHash);localHashes[e.eventHash]=item.eventHash;sequence[item.sequence]=e.n;native.journalRows++;
 }
 for(const [code,orig] of Object.entries(j.signals)){
  for(const r of orig.rows){
   const check=N.capture(journal,{code,triggerAt:r.triggerAt,now:future});
   a.deepEqual(check.binding.versions.map(v=>sequence[v.sequence]),r.refs);
   a.deepEqual(check.binding.reasons,r.suppressed);
   a.equal(check.binding.status,'partial');a.equal(check.originalEvidence,null);
   native.triggers++;
  }
 }
 for(const test of checks){
  const out=J.queryAt(journal,{symbol:test.code,asOf:test.at,now:future});
  a.deepEqual(out.rows.map(v=>[sequence[v.sequence],v.supportStatus]),known(test.code,test.at));
  a(!out.canNotify&&!out.canTrade);a.equal(out.contentCoverage.eligibleStatements,0);
  if(test.part==='link-cutoff')native.cutoffs++;else native.asOfQueries++;
 }
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
console.log(JSON.stringify({candidate:'522f98cebfd7adff52c422fb73255dfe01823e55',id:'EV15',digests,priorSourceIdentical:matches,original:{metadataVisible:events.length,eventChains:chains.size,revisions:changed,allSignalRows:total,excludedRadar:excluded,compared:rows,byCode,versionsExact:exact,versionsPartial:partial,excludedUnretainedSequences:[...missing],fundAttempts:j.counts.fundBatches,fundRows:j.counts.fundRows,policyStages:j.capitalPolicy.stages.length,example:boundaryCase},controlled:native,
 scope:'First the original recorded identities, revision references and event clocks were checked against retained endpoint evidence. Then a separate private journal reconstructed only that metadata, using explicit placeholders for missing text and new local sequence numbers and hashes. No original body is claimed. Sequence 81 on 000002 is visible in archived views but is absent from the retained metadata and is excluded only from that comparison. Revisions have no provider edit time. Summaries, original declarations, stock signals, news links and capital timing have separate scopes. No evidence of a qualifying fund row, actual payment, policy effect, notification or execution.'},null,2));
