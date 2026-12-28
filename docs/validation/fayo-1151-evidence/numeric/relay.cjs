// Run from repository root, with both git commits available, under Node 22.
// This historical study never writes learning labels or feeds a decision system.
'use strict';
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const vm = require('node:vm');
const current='7b30a02ad046ec3361b21680e548c22ad793abe3';
const independent='c1a8e6f30d5e2db1e97f2d66f22c84accaa29c52';
const base='docs/validation/fayo-independent-20261226/recheck/';
const study='strategy/r5404/';
const source='docs/validation/fayo-1149-';
const hashes={};
const hash=b=>createHash('sha256').update(b).digest('hex');
function git(ref,file){
 const b=execFileSync('git',['show',ref+':'+file],{maxBuffer:16*1024*1024,env:{...process.env,GIT_NO_LAZY_FETCH:'1'}});
 hashes[ref+':'+file]=hash(b);
 return b;
}
const ind=path=>git(independent,base+path);
const proof=name=>JSON.parse(ind(study+name+'.json'));
const inp=proof('inputs'), old=proof('lineage'), cohort=proof('cohort');
const pushes=JSON.parse(ind('root/aa52/push-time.json'));
assert.equal(inp.upstreamGitReceipts,hash(ind('root/aa52/push-time.json')));
assert.equal(cohort.inputs,hash(ind(study+'inputs.json')));
assert.equal(old.inputs,cohort.inputs);
assert.equal(inp.plan,hash(ind(study+'plan.json')));
const get=n=>{
 const f=source+n+'.json', b=git(current,f), p=pushes[f];
 assert.equal(hash(b),inp.sourceBytes['fayo-1149-'+n+'.json']);
 assert.equal(hash(b),p.sha256);
 assert.equal(inp.remoteUpper[n],Date.parse(p.knownNoLaterThanUTC));
 assert.equal(execFileSync('git',['rev-parse',current+':'+f]).toString().trim(),p.blob);
 return JSON.parse(b);
};
const q=get('relay-ranking').strategy;
const prior=get('pool-review'), day=q.day, t1='2026-12-21';
const reference=Date.parse(t1+'T09:15:00+08:00');
const gatesBefore=[inp.remoteUpper['relay-ranking'],inp.remoteUpper['pool-review']];
assert(q.historicalOnly&&!q.decisionUsable&&!q.canNotify&&!q.canTrade&&!q.learnedAdjustment);
assert.equal(day,'2026-12-18');
assert.equal(prior.snapshot,q.snapshotId);
assert.equal(prior.pair.day,day);
assert.equal(cohort.original,q.snapshotId);
assert.equal(cohort.declaredAt,q.knownAt);
assert.equal(cohort.firstOutcome,t1);
assert.equal(cohort.selectionDay,day);
assert(q.knownAt<=gatesBefore[0] && gatesBefore.every(t=>t<reference));
assert.equal(q.decisions.length,50);
assert.equal(prior.pair.sealed,50);
assert.equal(prior.pair.broken,17);
assert.equal(prior.pair.items.length,67);
const byCode=rows=>{
 const m=new Map(rows.map(r=>[r.code,r]));
 assert.equal(m.size,rows.length);
 assert([...m.keys()].every(x=>/^\d{6}$/.test(x)));
 return m;
};
const full=byCode(prior.pair.items), dec=byCode(q.decisions);
assert.deepEqual([...dec.keys()].sort(),proof('plan').selection);
assert.deepEqual([...full.values()].filter(t=>t.limitUp).map(t=>t.code).sort(),[...dec.keys()].sort());
assert([...full.values()].filter(t=>t.broken).every(x=>!dec.has(x.code)));
// Reexecute the exact pure selectors from this commit. No server startup.
// Historic model scores are inputs from the archived rank, never regenerated.
const server=git(current,'V6_BO/server.js').toString();
function definition(src,id,kind='function'){
 const prefix=kind==='function'?('function '+id+'('):('const '+id+' = ');
 const from=src.indexOf(prefix);assert(from>=0,id);
 const end=kind==='function'?src.indexOf('\n}',from):src.indexOf(';',from);
 assert(end>from);
 return src.slice(from,end+(kind==='function'?2:1));
}
const names=['boardHeight','computeMainlineFor','themeKeyOf','themeOfSec','themeStrengthOf','classifySectorRoles','isMainlineStock'];
const consts=['ZT_INFER_PUSH_PROB','GEO_PREFIX','GEO_SUFFIX','GEO_BOARD_RE','BOARD_BLACKLIST','THEME_RULES'];
const dayCode=definition(git(current,'V6_BO/src/core/limit-reason-evidence.js').toString(),'normalizeDay');
const available={require(id){
 if(id==='./src/core/limit-reason-evidence')return {normalizeDay:vm.runInNewContext('('+dayCode+')')};
 assert(['./src/core/quote-observation-view','./src/core/a-share-calendar'].includes(id));
 return {};
}};
const selectors=vm.runInNewContext([...consts.map(id=>definition(server,id,'const')),...names.map(id=>definition(server,id)),
 '({computeMainlineFor,themeStrengthOf,themeOfSec,isMainlineStock,ZT_INFER_PUSH_PROB})'].join('\n'),available,{timeout:2000});
assert.equal(q.floor,selectors.ZT_INFER_PUSH_PROB);
assert.equal(q.floor,cohort.originalFloor);
const state={ztDay:day,historicalOnly:true,stockIndex:new Map(),sectors:[],ztPool:q.decisions.map(x=>{
 const z=full.get(x.code);
 assert(z.kind==='sealed' && z.day===day && z.limitUpDays===x.level && z.breakCount===x.breakCount);
 assert(x.history.bars>=25 && x.history.receivedAt<=q.knownAt);
 assert(z.sealedFundsCny===x.sealAmount && z.firstSealTime.replaceAll(':','')===x.firstSeal);
 assert.equal(selectors.themeOfSec(z.industry),x.sector);
 return {code:x.code,sector:x.sector,limitUpCount:x.level,sealAmount:x.sealAmount,amount:x.amount};
})};
state.mainline=selectors.computeMainlineFor(state);
const prev=byCode(old.gate.rows);
const gates=state.ztPool.map(z=>{
 const strength=selectors.themeStrengthOf(z,{closedDay:q.day,state}),r=dec.get(z.code);
 assert.equal(strength.inflowSum,null);
 const gate=selectors.isMainlineStock(z,strength,state);
 const upper=selectors.isMainlineStock(z,{...strength,score:strength.score+10},state);
 assert.equal(gate.ok,upper.ok);
 const reason=!gate.ok?'sector':r.score<q.floor?'floor':'ranked';
 const h=prev.get(z.code);
 assert.equal(reason,h.basis);
 assert.equal(h.archivedScore,r.score??null);
 assert(h.match && h.fundBoundRobust);
 assert.equal(h.scoreWithoutFlow,strength.score);
 if(reason==='sector')assert.equal(r.reason,gate.reason);
 else{
  assert(Number.isFinite(r.score));
  if(reason==='floor')assert.equal(r.reason,'未达原排序门槛');
  else assert(r.reason.includes(gate.reason));
 }
 assert.equal(r.status,reason==='ranked'?'ranked':'excluded');
 return {code:z.code,lane:r.level===1?'first':'relay',reason,rank:r.rank??null,score:r.score??null,actualGate:gate.reason};
});
for(const lane of ['first','relay']){
 const ranked=gates.filter(x=>x.lane===lane&&x.reason==='ranked').sort((a,b)=>b.score-a.score||a.code.localeCompare(b.code));
 assert(ranked.length<(lane==='first'?8:6));
 ranked.forEach((r,i)=>assert.equal(r.rank,i+1));
}
const nxt=get('pool-recovered');
assert(nxt.historicalOnly&&nxt.day===t1&&nxt.poolReceivedAt>=Date.parse(t1+'T15:00:00+08:00'));
const seals=byCode(nxt.tiers.flatMap(t=>t.codes.map(code=>({code,level:t.boards}))));
assert.equal(seals.size,nxt.sealed);
const raw=ind(study+'cohort.csv');
assert.equal(hash(raw),cohort.details);
const [header,...records]=raw.toString().trimEnd().split(/\r?\n/).map(l=>l.split(','));
assert(!raw.toString().includes('"')&&records.every(r=>r.length===header.length));
const outcomes=byCode(records.map(r=>Object.fromEntries(r.map((v,i)=>[header[i],v]))));
assert.deepEqual([...outcomes.keys()].sort(),[...full.keys()].sort());
const results=gates.map(r=>{
 const x=outcomes.get(r.code),z=dec.get(r.code);
 assert.equal(x.status,z.status);
 assert.equal(x.rejectionBasis,{sector:'weak-mainline',floor:'score',ranked:'ranked'}[r.reason]);
 assert.equal(x.lane,r.lane);
 assert.equal(+x.level,z.level);
 assert.equal(x.nextPriceStatus==='sealed',seals.has(r.code));
 assert.equal(x.nextArchiveStatus==='sealed',seals.has(r.code));
 assert(x.t1Bp.trim()&&Number.isFinite(+x.t1Bp));
 if(seals.has(r.code)){
  assert.equal(seals.get(r.code).level,z.level+1);
  assert(+x.t1Bp>0);
 }
 return {...r,changeBp:+x.t1Bp,nextSealed:seals.has(r.code),direction:+x.t1Bp>0?'up':+x.t1Bp<0?'down':'flat'};
}).sort((a,b)=>a.code.localeCompare(b.code));
const summarize=g=>({n:g.length,up:g.filter(r=>r.direction==='up').length,down:g.filter(r=>r.direction==='down').length,flat:g.filter(r=>r.direction==='flat').length,sealed:g.filter(r=>r.nextSealed).length,meanBp:Number((g.reduce((s,r)=>s+r.changeBp,0)/g.length).toFixed(5))});
const excluded=results.filter(r=>r.reason!=='ranked');
const out={scope:'12/18 original post-close relay ranking only. Seal means next session closing seal in the independent cohort and archive, not an intraday touch. Down means a strictly negative unadjusted close-to-close change in the independent derived price table. No central picks, prediction, missed-reason fault, training, fill, live order, message or filter benefit inferred.',source:current,independent,archiveSnapshot:q.snapshotId,day,t1,
 archiveKnownAt:q.knownAt,remoteEvidenceUpper:gatesBefore,auctionStart:reference,originalFloor:q.floor,
 replayedGates:gates.length,prices:'Independent r5404/cohort.csv t1Bp is a derived historical measure, not a recovered vendor original. Source hashes and price derivation in r5404/inputs.json and r5404/cohort.py.',
 producer:'Historical ranking gates and archived scores, not central pick-producer rows. Main-flow absent. Original and current sector gates agree both without flow and with the maximum +10 sensitivity bound.',
 cited:hashes,notRanked:prior.pair.broken,ranked:summarize(results.filter(r=>r.reason==='ranked')),excluded:summarize(excluded),
 byGate:Object.fromEntries(['sector','floor'].map(g=>[g,summarize(excluded.filter(r=>r.reason===g))])),
 unselectedNextSealed:excluded.filter(r=>r.nextSealed).map(r=>r.code),
 excludedNextDown:excluded.filter(r=>r.direction==='down').map(r=>r.code),
 gateAudit:results};
assert.equal(out.ranked.n+out.excluded.n,prior.pair.sealed);
assert.equal(out.byGate.sector.n+out.byGate.floor.n,out.excluded.n);
console.log(JSON.stringify(out,null,2));
