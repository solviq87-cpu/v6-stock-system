'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {createRadarPublicationCoverage,projectPublicationCoverage}=require('../src/core/radar-publication-coverage');
const day='2026-12-04',at=Date.parse(day+'T10:00:00+08:00'),h=c=>c.repeat(64);
const codes=['600001','600002','600003','600004','600005','600006','600007','600008'];
const roster=()=>({day,receivedAt:at-5000,sha256:h('a'),codes:new Set(codes)});
const groups=()=>new Map([...codes.slice(0,7),'600099'].map(code=>[code,[{code,quoteAt:at-1000}]]));
function setup(patch={}){const g=groups(),o=createRadarPublicationCoverage({receivedAt:at,snapshotVersion:h('b'),roster:roster(),groups:g,...patch});return {g,o};}
const view=(o,now=at+1000,d=day)=>projectPublicationCoverage(o?.receipt(),{day:d,now});
test('exact dated roster is the denominator, absent and outside members stay separate',()=>{const {o}=setup(),r=view(o);a.equal(r.listed,8);a.equal(r.receivedListed,7);a.equal(r.outsideRoster,1);a.equal(r.missingListed,1);a.equal(r.counts.pending,7);a.equal(r.evaluatedPct,0);a.equal(r.tradablePopulation,null);a.equal(r.fullMarketCertified,false);});
test('all original processing modes conserve the listing population without equating handled to evaluated',()=>{const g=groups();g.get(codes[2]).push({...g.get(codes[2])[0]});const {o}=setup({groups:g});['evaluated','reused','duplicate','quote-blocked','older-quote','superseded'].forEach((m,i)=>a.equal(o.record(codes[i],g.get(codes[i]),m,at+1),true));let r=view(o);a.equal(r.processedListed,5);a.equal(r.evaluatedListed,1);a.equal(r.evaluationAccountedListed,2);a.equal(r.evaluatedPct,12.5);a.equal(r.evaluationAccountedPct,25);a.equal(r.counts.pending,1);a.equal(o.abandon(at+2),true);r=view(o);a.equal(r.status,'settled-with-gaps');a.equal(r.counts.abandoned,1);a.equal(r.counts.pending,0);a.equal(r.processedPct,62.5);});
test('monitor replacement cannot inherit original group identity or count as evaluated',()=>{const {g,o}=setup(),c=codes[0],original=g.get(c),replacement=[{...original[0]}];a.equal(o.record(c,replacement,'evaluated',at+1),false);a.equal(o.record(c,original,'superseded',at+2),true);a.equal(o.record(c,replacement,'evaluated',at+3),false);a.equal(o.record(c,original,'evaluated',at+3),false);a.equal(view(o).counts.superseded,1);a.equal(view(o).evaluatedListed,0);});
test('a later committed publication resets population identity even for identical quotes',()=>{const {g,o}=setup(),next=groups(),n=createRadarPublicationCoverage({receivedAt:at+1,snapshotVersion:h('c'),roster:roster(),groups:next});a.equal(n.record(codes[0],g.get(codes[0]),'evaluated',at+2),false);a.equal(n.record(codes[0],next.get(codes[0]),'evaluated',at+2),true);a.equal(view(n).snapshotVersion,h('c'));a.equal(view(n).evaluatedListed,1);a.equal(view(o).evaluatedListed,0);});
test('a duplicate security consumes one listing member, never two evaluations',()=>{const g=groups(),c=codes[0];g.get(c).push({code:c,quoteAt:at-1000});const {o}=setup({groups:g});a.equal(o.record(c,g.get(c),'duplicate',at+1),true);a.equal(o.record(c,g.get(c),'duplicate',at+2),false);const r=view(o);a.equal(r.counts.duplicate,1);a.equal(r.processedListed,1);a.equal(r.evaluatedListed,0);});
test('missing, future, previous-day or unresolved official roster never creates a percentage',()=>{for(const r of [null,{...roster(),receivedAt:at+1},{...roster(),day:'2026-12-03'},{...roster(),sha256:null},{...roster(),changes:{status:'differences-pending'}},{...roster(),codes:new Set()}])a.equal(setup({roster:r}).o,null);});
test('bad snapshot identity, malformed groups and oversized inputs fail closed',()=>{for(const patch of [{snapshotVersion:'old'},{groups:new Map([['600001',[{code:'600002'}]]])},{groups:new Map([['600001',[]]])},{groups:new Map(Array.from({length:6501},(_,i)=>[String(600000+i),[{code:String(600000+i)}]]))}])a.equal(setup(patch).o,null);});
test('cross-day and future projection, backwards or cross-day mutation cannot produce a current receipt',()=>{const {g,o}=setup();a.equal(view(o,at-1),null);a.equal(view(o,at+86400000,'2026-12-05'),null);a.equal(view(o,at+86400000,day),null);a.equal(o.record(codes[0],g.get(codes[0]),'evaluated',at+2),true);a.equal(o.record(codes[1],g.get(codes[1]),'evaluated',at+1),false);a.equal(view(o),null);const other=setup();a.equal(other.o.abandon(at+86400000),false);a.equal(other.o.receipt(),null);});
test('legitimate 100 percent accounted receipt is not all-rule, market or trade certification',()=>{const g=groups();g.delete('600099');g.set(codes[7],[{code:codes[7]}]);const {o}=setup({groups:g});for(const [c,group] of g)o.record(c,group,c===codes[0]?'reused':'evaluated',at+2);const r=view(o);a.equal(r.evaluationAccountedPct,100);a.equal(r.evaluatedPct,87.5);a.equal(r.status,'settled-received-scope');a.equal(r.allRulesCertified,false);a.equal(r.fullMarketCertified,false);a.equal(r.canTrade,false);});
test('empty original receipt is a known zero received, not complete listing coverage',()=>{const {o}=setup({groups:new Map()});const r=view(o);a.equal(r.receivedListed,0);a.equal(r.missingListed,8);a.equal(r.evaluatedPct,0);a.equal(r.status,'settled-with-gaps');});
test('projection rejects forged count conservation, identity and permission changes',()=>{const {o}=setup();for(const patch of [{listed:6},{counts:{...o.receipt().counts,evaluated:1}},{fullMarketCertified:true},{allRulesCertified:true},{canTrade:true},{tradablePopulation:8},{snapshotVersion:'bad'},{checkedAt:at+2000}])a.equal(projectPublicationCoverage({...o.receipt(),...patch},{day,now:at+1000}),null);});
test('mutating input roster or returned counts does not rewrite a frozen receipt',()=>{const r=roster(),{o}=setup({roster:r});r.codes.clear();const raw=o.receipt();raw.counts.pending=0;const v=view(o);a.equal(v.listed,8);a.equal(v.counts.pending,7);a.equal(Object.hasOwn(v,'codes'),false);});

test('original duplicate mode must match the exact grouped row cardinality',()=>{const g=groups();g.get(codes[0]).push({...g.get(codes[0])[0]});const {o}=setup({groups:g});a.equal(o.record(codes[0],g.get(codes[0]),'evaluated',at+1),false);a.equal(o.record(codes[1],g.get(codes[1]),'duplicate',at+1),false);a.equal(view(o).counts.pending,7);});
test('publication coverage separates producer work, branch evidence and unique matched symbols',()=>{
 const {o,g}=setup();
 const {createRuleChecks,markRule}=require('../src/core/radar-rule-execution');
 const hit=createRuleChecks(),miss=createRuleChecks();
 markRule(hit,'radar/prior-high',true);markRule(hit,'radar/small-up',true);
 markRule(miss,'radar/limit-observation',false);
 for(const [i,checks] of [hit,miss,createRuleChecks(),undefined].entries()){
  a.ok(o.record(codes[i],g.get(codes[i]),i===1?'reused':'evaluated',at,checks));
 }
 const {branches}=view(o);
 a.deepEqual(branches,{checked:2,notChecked:1,missing:1,withMatch:1});
 for(const patch of [{checked:1},{notChecked:0},{withMatch:3},{missing:null}]){
  a.equal(projectPublicationCoverage({...o.receipt(),branches:{...branches,...patch}},{day,now:at}),null);
 }
});
test('settled listing patterns include only admitted verdicts and cannot substitute for sub-batch evidence',()=>{
 const {o,g}=setup(),{createRuleChecks}=require('../src/core/radar-rule-execution');
 const {capturePatternChecks,projectPatternBatch}=require('../src/core/radar-pattern-execution');
 const checks=createRuleChecks();
 capturePatternChecks(checks,{stock:{code:codes[0]},reason:'history-missing'});
 for(const [i,mode] of ['evaluated','reused'].entries()){
  a.ok(o.record(codes[i],g.get(codes[i]),mode,at,checks));
  a.equal(o.record(codes[i],g.get(codes[i]),mode,at,checks),false);
 }
 a.equal(view(o).patternExecution,undefined);
 o.abandon(at+1);
 const v=view(o),p=v.patternExecution;
 a.equal(p.patterns.length,6);
 a.equal(projectPatternBatch(p,v.counts),null);
 for(const row of p.patterns){
  a.equal(row.notChecked,1);a.equal(row.reusedNotChecked,1);
  a.equal(row.missingReasons[0].reason,'history-missing');
 }
 const bad=o.receipt();
 bad.patternExecution.patterns[0].matched++;
 a.equal(projectPublicationCoverage(bad,{day,now:at+2}).patternExecution,undefined);
 a.deepEqual(view(o).patternExecution,p);
});
