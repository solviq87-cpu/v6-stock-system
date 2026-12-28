// Run from a repository containing both fixed commits, under Node 22.
// No external data, backfilled clocks, workspace events, training or policy changes.
'use strict';
const assert = require('node:assert/strict');
const {execFileSync:exec} = require('node:child_process');
const {createHash} = require('node:crypto');
const fs = require('node:fs'), path=require('node:path'), os=require('node:os');
const sha=b=>createHash('sha256').update(b).digest('hex');
const run=(cmd,args,extra={})=>exec(cmd,args,{maxBuffer:128*1024*1024,env:{...process.env,GIT_NO_LAZY_FETCH:'1'},...extra});
const relay=run(process.execPath,[path.join(__dirname,'relay.cjs')]);
const q=JSON.parse(relay);
const current=q.source, independent=q.independent;
const raw=(ref,f)=>run('git',['show',ref+':'+f]);
const rankFile='docs/validation/fayo-1149-relay-ranking.json';
const auditFile='V6_BO/docs/validation/digital-twin-20261211/capability-acceptance-numbered-batch36-20261214/audit.json';
const triageFile='V6_BO/docs/validation/digital-twin-20261211/condition-review-20261215/triage-83.json';
const oldAudit=raw(current,auditFile), triage=raw(current,triageFile);
const release=JSON.parse(triage).groups.flatMap(x=>x.rows).find(x=>x.id==='80.i');
const held=JSON.parse(oldAudit).retainedIncomplete.find(x=>x.id==='80.i');
assert(release && held);
const rankBytes=raw(current,rankFile), freezeHash=sha(rankBytes), rank=JSON.parse(rankBytes).strategy;
assert.equal(freezeHash,q.cited[current+':'+rankFile]);
assert.equal(rank.snapshotId,q.archiveSnapshot);
const reference=JSON.parse(oldAudit).newConditions.find(r=>r.id==='54.a').proofLimit;
const [,s,m]=reference.match(/successPct=(\d+)\/missedPct=(\d+)/);
const thresholds={successPct:Number(s),missedPct:Number(m),horizonDays:1};
const cutoff=Number(run('git',['show','-s','--format=%ct',current]))*1000;
const indCutoff=Number(run('git',['show','-s','--format=%ct',independent]))*1000;
assert(cutoff>indCutoff&&indCutoff>Date.parse(q.t1+'T15:00:00+08:00'));
const gates=new Map(rank.decisions.map(x=>[x.code,x]));
const groups={selectedUp:[],selectedDown:[],unselectedNextSeal:[],excludedDown:[],selectedFlat:[],excludedUpNoSeal:[]};
assert.equal(gates.size,50);
const rows=q.gateAudit.map(r=>{
 const k=gates.get(r.code);
 const selected=k.status==='ranked';
 assert.equal(selected,r.reason==='ranked');
 assert(['excluded','ranked'].includes(k.status));
 assert.equal(r.changeBp>0?'up':r.changeBp<0?'down':'flat',r.direction);
 if(!selected)assert(typeof k.reason==='string'&&k.reason.length>0);
 const bucket=selected?(r.changeBp>0?'selectedUp':r.changeBp<0?'selectedDown':'selectedFlat'):
   r.nextSealed?'unselectedNextSeal':r.changeBp<0?'excludedDown':'excludedUpNoSeal';
 if(bucket==='excludedUpNoSeal')assert(r.changeBp>0);
 if(bucket==='unselectedNextSeal')assert(r.changeBp>0);
 groups[bucket].push(r.code);
 return {code:r.code,freezeHash,role:selected?'selected':'blocked',
   excludedBy:selected?null:k.reason,score:k.score??null,sector:k.sector??null,
   windows:[{status:'observed',target:q.t1,days:1,changePct:r.changeBp/100}]};
});
const all=Object.values(groups).flat();
assert.equal(all.length,50);
assert.deepEqual([...new Set(all)].sort(),[...gates.keys()].sort());
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-four-study-'));
try{
 const archive=run('git',['archive',current,'V6_BO/src','V6_BO/config','V6_BO/strategies',':(glob)V6_BO/*.js','V6_BO/package.json']);
 run('tar',['-xf','-','-C',tmp],{input:archive});
 const getModule=n=>require(path.join(tmp,'V6_BO/src/core',n));
 const {classifyReviewCases}=getModule('review-case-contract.js');
 const {projectFourTypeSampleStudy}=getModule('evolution-research-statistics.js');
 function evaluate(batch) {
  const classification=classifyReviewCases(batch,{...thresholds,asOf:cutoff});
  const output=projectFourTypeSampleStudy({classification,thresholds,asOf:cutoff});
  return {classification,output};
 }
 const {classification,output}=evaluate(rows);
 assert.equal(output.denominator,50);assert.equal(output.verifiedCases,50);
 assert.equal(output.duplicateExcluded,0);assert.equal(output.unverifiedExcluded,0);
 assert.equal(output.reconciled,true);assert.deepEqual(output.missingTypes,[]);
 assert(!output.canTrade&&!output.canNotify&&!output.productionWeightsChanged&&!output.autoPromotion);
 assert(!output.acceptanceRegistered&&!output.statisticalAdvantageVerified&&!output.realSamplesEstablished);
 const crossTab={},members=classification.cases.map(c=>{
  const strict=Object.keys(groups).find(k=>groups[k].includes(c.code));
  (crossTab[strict]??={})[c.type]=(crossTab[strict][c.type]??0)+1;
  assert.equal(c.freezeHash,freezeHash);assert.equal(c.target,q.t1);assert.equal(c.horizonDays,1);
  assert.equal(c.grossOnly,true);assert.equal(c.excessPct,null);
  if(c.role==='blocked')assert.equal(c.exclusionKindStatus,'legacy-field');
  if(c.type==='missed')assert.equal(c.missedReason,'normal-exclusion');
  return {code:c.code,originalStatus:gates.get(c.code).status,gate:gates.get(c.code).reason,
   grossChangeBp:q.gateAudit.find(r=>r.code===c.code).changeBp,strict,referenceType:c.type};
 });
 const duplicated=evaluate([...rows,rows[0]]).output;
 const missingWindow=evaluate([{...rows[0],windows:[]},...rows.slice(1)]).output;
 assert.equal(duplicated.duplicateExcluded,2);assert.equal(duplicated.verifiedCases,49);
 assert.equal(missingWindow.unverifiedExcluded,1);assert.equal(missingWindow.verifiedCases,49);
 console.log(JSON.stringify({
  condition:'80.i',source:current,independent,
  boundary:{release:release.releaseCondition,gap:held.remainingCondition,scope:'Single archived relay ranking as declared, not a production pick journal. Same pre-outcome roster, close-to-close T+1 horizon and price basis for all. One session is one cluster. No new statistical, causal, executable, learning, eligibility or policy claim.',
   priceLimit:q.prices,clock:'The roster existed before the following auction. Outcome research uses late evidence only at retrospective cutoff. No source receipt or strategy identity was invented.',cutoff,indCutoff},
  artifacts:{ranking:rankFile,freezeHash,relayDigest:sha(relay),relayArchiveId:q.archiveSnapshot,rankedAt:q.archiveKnownAt,remoteNoLaterThan:q.remoteEvidenceUpper,followingAuction:q.auctionStart,denominator:rows.length,notInRanking:q.notRanked,day:q.day,t1:q.t1,triageFile,triageHash:sha(triage),auditFile,auditHash:sha(oldAudit),contract:sha(raw(current,'V6_BO/src/core/review-case-contract.js')),projection:sha(raw(current,'V6_BO/src/core/evolution-research-statistics.js'))},
  strict:{definitions:'41.a/b ranked positive/negative close change. 41.c excluded then closed sealed on next board. 41.d excluded then strictly negative close. The flat and other gainers are separately accounted, never called failures or correct rejections.',groups,counts:Object.fromEntries(Object.entries(groups).map(([k,v])=>[k,v.length]))},
  reference:{thresholds,disclosure:'The unmodified 54.a caller example is a secondary research comparison, not an authorized strategy threshold. The original projection counts zero as success and any excluded below 5% as a correct rejection. This differs from the strict original 41.a-d outcomes shown separately. No projection flag is changed. Evidence of actual outcomes is the independent archival cross-check.',output,crossTab},
  negativeControlsOnly:{duplicate:{denominator:duplicated.denominator,removed:duplicated.duplicateExcluded,verified:duplicated.verifiedCases},missingWindow:{denominator:missingWindow.denominator,removed:missingWindow.unverifiedExcluded,verified:missingWindow.verifiedCases}},
  members
 },null,2));
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
