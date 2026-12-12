'use strict';
// DTL39.a only. This file has no execution at import; the private child entry
// is deliberately gated by a separate static-review receipt in the launcher.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const assert=require('node:assert/strict'),Module=require('node:module');
const ROOT=path.resolve(__dirname,'../../../../..');
const REL='V6_BO/src/core/participation-plan-replay.js';
const VERSION='dtl39-explicit-invalidation-counterfactual/non-adopted-v1';
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const ANCHOR='    if(entry&&pendingExit){';
// BEGIN_STATIC_INSERTION -- Python preparation derives these exact bytes too.
const INSERTION=String.raw`    // DTL39 NON-ADOPTED in-memory research extension; original sell gates follow.
    {
      const research=assumptions.__dtl39InvalidationResearch;
      if(research!==undefined){
        if(research.schema!=='dtl39-explicit-invalidations/v1'||research.synthetic!==true||
          research.canTrade!==false||research.canNotify!==false||research.production!==false||
          !instant(research.frozenAt)||research.frozenAt>plan.createdAt||
          !Array.isArray(research.observations)||research.observations.length>16)
          throw Error('DTL39 invalid isolated research envelope');
        const eligible=[];
        for(const o of research.observations){
          let reason=null;
          if(!o||typeof o.id!=='string'||!o.id)reason='missing-observation-identity';
          else if(o.code!==plan.code||o.planId!==plan.planId||o.termsHash!==plan.termsHash||
            o.signalId!==plan.signalId||o.signalVersion!==plan.signalVersion||
            o.strategyId!==plan.strategyId||o.strategyVersion!==plan.strategyVersion)reason='identity-mismatch';
          else if(o.source?.identity!=='dtl39-explicit-artificial-source/v1'||o.source.synthetic!==true||
            o.source.providerCertified!==false||o.source.production!==false)reason='source-not-declared-artificial';
          else if(!instant(o.invalidAt)||!instant(o.knownAt)||o.invalidAt<plan.createdAt||
            o.invalidAt>o.knownAt)reason='invalid-clock-order';
          else if(o.knownAt>asOf)reason='not-known-by-asof';
          else if(o.status!=='invalidated')reason='not-explicit-invalidated';
          if(reason){
            if(!events.some(e=>e.kind==='dtl39-observation-rejected'&&e.observationId===o?.id&&e.reason===reason))
              events.push({kind:'dtl39-observation-rejected',offlineInputAudit:true,auditAsOf:asOf,observationId:o?.id??null,reason,
                strategyFailureClaim:false,actualSale:false});
            continue;
          }
          // Equality is deliberately excluded: no same-open instant reaction.
          if(o.knownAt<b.openAt)eligible.push(o);
        }
        eligible.sort((a,c)=>a.knownAt-c.knownAt||a.invalidAt-c.invalidAt||a.id.localeCompare(c.id));
        const observed=eligible[0];
        // Never create an entry or erase/replace an existing risk/target exit.
        if(entry&&!pendingExit&&observed){
          pendingExit={at:b.openAt,reason:'dtl39-explicit-invalidation',observationId:observed.id,
            invalidAt:observed.invalidAt,knownAt:observed.knownAt,triggerDecisionAt:b.openAt,
            nonAdoptedResearch:true};
          events.push({kind:'dtl39-invalidation-observed',at:b.openAt,observationId:observed.id,
            invalidAt:observed.invalidAt,knownAt:observed.knownAt,triggerDecisionAt:b.openAt,
            actualSale:false,nonAdoptedResearch:true});
        }
      }
    }
    if(entry&&pendingExit){`;
// END_STATIC_INSERTION
function derivedSource(raw){
  assert.equal(raw.split(ANCHOR).length,2,'the original anchor must occur exactly once');
  return raw.replace(ANCHOR,INSERTION);
}
function loadOriginalOrDerived(raw,derived){
  const filename=path.join(ROOT,REL),loaded=derived?derivedSource(raw):raw;
  const m=new Module(filename,module);m.filename=filename;m.paths=Module._nodeModulePaths(path.dirname(filename));
  m._compile(loaded,filename);
  return {api:m.exports,identity:{path:REL,baseModuleVersion:'fayo-participation-replay/v1',
    derivedResearchVersion:derived?VERSION:null,originalSha256:sha(raw),loadedSha256:sha(loaded),
    originalDiskEdited:false,nonAdoptedCounterfactual:derived}};
}
function deepFreeze(x){if(x&&typeof x==='object'&&!Object.isFrozen(x)){Object.freeze(x);for(const v of Object.values(x))deepFreeze(v);}return x;}
function comparable(r){return {entry:r.entry,exit:r.exit,pendingExit:r.pendingExit,status:r.status,netPnl:r.netPnl,grossPnl:r.grossPnl,totalCosts:r.totalCosts};}
function run(privateDir){
  assert.equal(process.env.DTL39_CHILD_AUTHORIZED,'review-receipt-verified');
  assert.ok(path.isAbsolute(privateDir));assert.equal(fs.statSync(privateDir).mode&0o777,0o700);
  const raw=fs.readFileSync(path.join(ROOT,REL),'utf8');
  const original=loadOriginalOrDerived(raw,false),candidate=loadOriginalOrDerived(raw,true);
  const {fixture}=require(path.join(ROOT,'V6_BO/tests/helpers/participation-plan-fixture.js'));
  const {createParticipationPlan}=require(path.join(ROOT,'V6_BO/src/core/participation-plan.js'));
  const {aShareCalendarDate}=require(path.join(ROOT,'V6_BO/src/core/a-share-calendar.js'));
  const x=fixture(),plan=createParticipationPlan(x),now=x.now,D=86400000;
  assert.equal(plan.canTrade,false);assert.equal(plan.canNotify,false);
  // Keep the existing source's counterEvidence/risks, costs, params and fixture
  // provider labels unchanged. Outer provenance declares every input artificial.
  const bar=(offset,patch={})=>({code:plan.code,priceBasis:'raw',openAt:now+offset,
    closeAt:now+offset+60000,availableAt:now+offset+60000,open:10.22,close:10.22,
    low:10.21,high:10.24,volume:2e6,volumeUnit:'shares',complete:true,...patch});
  const observation={id:'artificial-invalidation-1',code:plan.code,planId:plan.planId,termsHash:plan.termsHash,
    signalId:plan.signalId,signalVersion:plan.signalVersion,strategyId:plan.strategyId,strategyVersion:plan.strategyVersion,
    invalidAt:now+90000,knownAt:now+90001,status:'invalidated',
    source:{identity:'dtl39-explicit-artificial-source/v1',synthetic:true,providerCertified:false,production:false}};
  const basic=[bar(60000),bar(120000),bar(D)],asOf=now+6*D;
  function input(bars=basic,observations=[],patch={}){
    const days=[...new Set(bars.map(b=>aShareCalendarDate(b.openAt)))];
    const assumptions={executionModel:'next-open-after-confirmation',sameBarPolicy:'stop-first',settlementDays:1,
      quantity:1000,maxParticipationRate:.01,calendar:{isOpen:day=>days.includes(day)},
      __dtl39InvalidationResearch:{schema:'dtl39-explicit-invalidations/v1',synthetic:true,canTrade:false,
        canNotify:false,production:false,frozenAt:now,observations}};
    return {plan,bars,confirmations:[{observedAt:now,quote:x.quote,confirmation:x.confirmations}],
      assumptions,asOf,...patch};
  }
  const invalid=p=>[{...observation,...p}];
  const specs=[
    ['empty-observations',input(),(o,c)=>assert.deepEqual(c,o)],
    ['same-day-T1-then-next-open',input(basic,invalid({})),(o,c)=>{
      assert.equal(o.exit,null);assert.equal(c.exit.at,now+D);assert.equal(c.exit.reason,'dtl39-explicit-invalidation');
      assert.ok(c.events.some(e=>e.kind==='exit-not-executable'&&e.reason==='T+1'));assert.ok(c.totalCosts>0);
      assert.equal(c.pendingExit.triggerDecisionAt,now+120000);assert.equal(c.pendingExit.invalidAt,now+90000);
      assert.equal(c.pendingExit.knownAt,now+90001);
    }],
    ['limit-down-suspension-and-liquidity-delay',input([bar(60000),bar(120000),bar(D,{limitDown:true}),
      bar(2*D,{suspended:true}),bar(3*D,{volume:1}),bar(4*D)],invalid({})),(o,c)=>{
      assert.equal(c.exit.at,now+4*D);assert.equal(c.exit.reason,'dtl39-explicit-invalidation');
      assert.ok(c.events.some(e=>e.reason==='limit-down'));assert.equal(c.events.filter(e=>e.reason==='liquidity-or-suspension').length,2);
    }],
    ['known-exactly-at-open-waits',input([bar(60000),bar(D),bar(2*D)],invalid({knownAt:now+D})),(o,c)=>{
      assert.equal(c.exit.at,now+2*D);assert.equal(c.pendingExit.triggerDecisionAt,now+2*D);
    }],
    ['late-known-no-backfill',input([bar(60000),bar(D),bar(2*D)],invalid({knownAt:now+D+60000})),(o,c)=>{
      assert.equal(c.exit.at,now+2*D);assert.equal(c.pendingExit.triggerDecisionAt,now+2*D);
      assert.equal(c.pendingExit.invalidAt,now+90000);assert.equal(c.pendingExit.knownAt,now+D+60000);
    }],
    ...[['unknown',{status:'unknown'}],['generic-fail',{status:'fail'}],['other-stock',{code:'000001'}],
      ['other-plan',{planId:'another-plan'}],['other-signal',{signalId:'another-signal'}],
      ['other-version',{strategyVersion:'not-the-frozen-version'}],['future-known',{knownAt:asOf+1}],
      ['future-invalid-clock',{invalidAt:now+100000,knownAt:now+90001}]].map(([id,p])=>
      [id,input(basic,invalid(p)),(o,c)=>{assert.deepEqual(comparable(c),comparable(o));
        assert.ok(c.events.some(e=>e.kind==='dtl39-observation-rejected'));assert.ok(!c.events.some(e=>e.kind==='dtl39-invalidation-observed'));}]),
    ['existing-risk-not-downgraded',input([bar(60000,{low:plan.risk.initialStop-.1}),bar(120000),bar(D)],invalid({})),(o,c)=>{
      assert.deepEqual(c,o);assert.equal(c.exit.reason,'risk-triggered');
    }],
    ['original-negative-bar-retained',input([bar(60000,{simulated:true})],invalid({})),null],
    ['entry-limit-up-not-bypassed',input([bar(60000,{limitUp:true}),bar(120000),bar(D)],invalid({})),(o,c)=>{
      assert.deepEqual(c,o);assert.equal(c.entry,null);assert.equal(c.exit,null);
    }]
  ];
  const loadedFiles=Object.keys(require.cache).filter(f=>f.startsWith(ROOT+path.sep)&&fs.statSync(f).isFile()).sort();
  const loadedBefore=loadedFiles.map(f=>({path:path.relative(ROOT,f),sha256:sha(fs.readFileSync(f))}));
  const reports=[];let failed=false;
  for(const [id,args,check] of specs){
    const serial={...args,assumptions:{...args.assumptions,calendar:{syntheticOpenDays:[...new Set(args.bars.map(b=>aShareCalendarDate(b.openAt)))]}}};
    const inputBytes=Buffer.from(JSON.stringify({classification:'explicit-artificial-fixture-not-market-or-production',
      unchangedOriginalFixture:x,input:serial})+'\n');
    fs.writeFileSync(path.join(privateDir,id+'.input.json'),inputBytes,{flag:'wx',mode:0o600});
    deepFreeze(args);let o,c,error=null,originalError=null,candidateError=null;
    try{o=original.api.replayParticipationPlan(args);}catch(e){originalError={name:e.name,message:e.message,stack:e.stack};}
    try{c=candidate.api.replayParticipationPlan(args);}catch(e){candidateError={name:e.name,message:e.message,stack:e.stack};}
    try{
      if(check){assert.equal(originalError,null);assert.equal(candidateError,null);check(o,c);}
      else{assert.match(originalError?.message??'',/回放K线/);assert.equal(candidateError?.message,originalError.message);}
      assert.equal(sha(fs.readFileSync(path.join(ROOT,REL))),sha(raw),'original disk bytes changed');
    }catch(e){failed=true;error={name:e.name,message:e.message,stack:e.stack};}
    const record={id,inputSha256:sha(inputBytes),original:o??null,candidate:c??null,originalError,candidateError,
      checkPassed:!error,error};
    fs.writeFileSync(path.join(privateDir,id+'.result.json'),JSON.stringify(record,null,2)+'\n',{flag:'wx',mode:0o600});
    reports.push(record);
    // A business exception (beyond the predeclared bad-bar control) stops all
    // dependent cases; assertion differences are saved and stop too. No retries.
    if(error)break;
  }
  const output={schemaVersion:1,classification:'synthetic-counterfactual-non-adopted-not-formal-strategy',
    derivedResearchVersion:VERSION,original:original.identity,candidate:candidate.identity,
    runtimeLoadedSourceBefore:loadedBefore,runtimeLoadedSourceAfter:loadedFiles.map(f=>({path:path.relative(ROOT,f),sha256:sha(fs.readFileSync(f))})),
    runtimeLoadedSourceScope:'loaded public files after fixture preparation; hashes before and after cases, not whole-lifetime immutability certification',
    plannedControls:specs.length,completedControls:reports.length,failed,reports,
    canTrade:false,canNotify:false,production:false,formalStrategyChanged:false,trainingCalls:0,
    originalDiskSha256After:sha(fs.readFileSync(path.join(ROOT,REL)))};
  fs.writeFileSync(path.join(privateDir,'result.json'),JSON.stringify(output,null,2)+'\n',{flag:'wx',mode:0o600});
  console.log(JSON.stringify(output));process.exitCode=failed?1:0;
}
if(require.main===module){
  assert.equal(process.argv[2],'--child-only');assert.equal(process.argv.length,4);run(process.argv[3]);
}
module.exports={derivedSource,VERSION};
