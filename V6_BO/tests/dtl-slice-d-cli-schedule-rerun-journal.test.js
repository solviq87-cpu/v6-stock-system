'use strict';
// Slice D: read-only factor status CLI heartbeat, scheduling templates
// (explicitly not deployed), and rerun plan/result journal persistence with
// consumer registration mapping, failure evidence and restart idempotency.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const {assessDtlDataReceiptReadiness,planDtlIncrementalRerun,
 executeDtlIncrementalRerun,dtlRerunConsumerMap,DTL_READINESS_CATALOG}
 =require('../src/core/dtl-data-receipt-readiness');
const {parse,main}=require('../scripts/factor-research-agent');
const asOf=Date.parse('2026-12-13T12:00:00+08:00');
const admission={authorized:true,researchOnly:true,canTrade:false};
const env=(extra={})=>({source:'dat-owner',datasetId:'ds-1',
 receiptHash:'a'.repeat(64),knownAt:asOf-2000,recordedAt:asOf-1000,
 coverageStart:'2026-12-01',coverageEnd:'2026-12-11',denominator:100,
 observedCount:95,unit:'cny',scope:'all-a',...extra});
const ready=()=>assessDtlDataReceiptReadiness({asOf,evidence:{
 'fund-flow-receipt':env(),
 'liquidity-original-receipt':env({datasetId:'ds-2',
  receiptHash:'b'.repeat(64)})}});
const waiting=()=>assessDtlDataReceiptReadiness({asOf,evidence:{}});
function tmp(t,prefix){const dir=fs.mkdtempSync(path.join(os.tmpdir(),prefix));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;}
function agentConfigFile(t){
 const dir=tmp(t,'dtl-slice-d-agent-');
 const cycle={schemaVersion:1,mode:'v6-factor-daily-research-cycle',
  researchOnly:true,canTrade:false};
 for(const key of ['historyFile','picksFile','factorsFile','marketFile',
  'captureDir','trackingDir','manifestFile','neutralDir','modelDir'])
  cycle[key]=path.join(dir,key+(key.endsWith('File')?'.json':''));
 const config={schemaVersion:1,mode:'v6-factor-research-agent',
  researchOnly:true,canTrade:false,cycle,outputDir:path.join(dir,'agent')};
 const file=path.join(dir,'agent-settings.json');
 fs.writeFileSync(file,JSON.stringify(config),{mode:0o600});
 return{dir,config,file};
}

test('status CLI is read-only heartbeat over readAgentStatus, rejects apply',t=>{
 const{dir,config,file}=agentConfigFile(t);
 assert.deepEqual(parse(['status',file]),
  {mode:'status',configFile:file,apply:false,interval:30000});
 assert.throws(()=>parse(['status',file,'--apply']),
  /agent-cli-usage-rejected/);
 assert.throws(()=>parse(['status',file,'--interval','30000']),
  /agent-cli-usage-rejected/);
 const before=fs.readdirSync(dir,{recursive:true}).sort();
 const status=main(['status',file]);
 assert.equal(status.status,'unconfigured');
 assert.equal(status.canTrade,false);
 // Zero-write: no outputDir, lock or journal created by the probe.
 assert.deepEqual(fs.readdirSync(dir,{recursive:true}).sort(),before);
 assert.equal(fs.existsSync(config.outputDir),false);
 // Spawned CLI: exit 0 for unconfigured, JSON on stdout, still zero-write.
 const cli=path.join(__dirname,'..','scripts','factor-research-agent.js');
 const ok=spawnSync(process.execPath,[cli,'status',file],{encoding:'utf8'});
 assert.equal(ok.status,0,ok.stderr);
 assert.equal(JSON.parse(ok.stdout).status,'unconfigured');
 assert.deepEqual(fs.readdirSync(dir,{recursive:true}).sort(),before);
 // Corrupt journal surfaces as blocked with heartbeat exit code 2.
 fs.mkdirSync(config.outputDir,{mode:0o700});
 fs.writeFileSync(path.join(config.outputDir,
  'event-00000001-aaaaaaaaaaaa.json'),'{}',{mode:0o600});
 const blocked=spawnSync(process.execPath,[cli,'status',file],
  {encoding:'utf8'});
 assert.equal(blocked.status,2,blocked.stderr);
 assert.equal(JSON.parse(blocked.stdout).status,
  'blocked-invalid-agent-journal');
});

test('consumer map covers every catalog key with registration gaps visible',()=>{
 const map=dtlRerunConsumerMap({
  'fund-flow-receipt':()=>({status:'consumed'}),
  'liquidity-original-receipt':{consume:()=>{},withdraw:()=>{}}});
 assert.equal(map.totalKeys,DTL_READINESS_CATALOG.length);
 assert.equal(map.registeredConsume,2);
 assert.equal(map.registeredWithdraw,1);
 const fund=map.rows.find(r=>r.key==='fund-flow-receipt');
 assert.deepEqual(fund.conditionIds,['09.h','30.c']);
 assert.deepEqual(fund.missingActions,['withdraw']);
 const unregistered=map.rows.filter(r=>!r.registered.consume);
 assert.ok(unregistered.length>0);
 assert.ok(unregistered.every(r=>r.owner&&r.conditionIds.length));
 assert.equal(dtlRerunConsumerMap(null).registryValid,false);
 assert.equal(map.acceptanceClaimed,false);assert.equal(map.canTrade,false);
});

test('journal persists plan+sealed result; failed keys retry, sealed success replays',async t=>{
 const journalDir=path.join(tmp(t,'dtl-slice-d-journal-'),'journal');
 let calls=[];
 const consumers={'fund-flow-receipt':({key})=>{calls.push(key);
   return{status:'consumed'};},
  'liquidity-original-receipt':()=>{calls.push('liq');
   throw Error('consumer boom');}};
 const out=await executeDtlIncrementalRerun({previous:waiting(),
  current:ready(),admission,consumers,journalDir,now:asOf});
 assert.equal(out.status,'completed-with-failures');
 assert.equal(out.actualDispatch,true);
 assert.equal(out.journal.planPersisted,true);
 assert.equal(out.journal.resultPersisted,true);
 assert.deepEqual(out.consumerMapping.map(r=>r.key).sort(),
  ['fund-flow-receipt','liquidity-original-receipt']);
 const files=fs.readdirSync(journalDir).sort();
 assert.deepEqual(files,[
  'dtl-rerun-plan-'+out.planFingerprint+'.json',
  'dtl-rerun-result-'+out.planFingerprint+'.json']);
 const planRec=JSON.parse(fs.readFileSync(path.join(journalDir,files[0])));
 assert.equal(planRec.mode,'v6-dtl-rerun-plan');
 assert.deepEqual(planRec.plan.rerunOriginalConsumers.sort(),
  ['fund-flow-receipt','liquidity-original-receipt']);
 const resultRec=JSON.parse(fs.readFileSync(path.join(journalDir,files[1])));
 assert.equal(resultRec.status,'completed-with-failures');
 assert.equal(resultRec.results.find(r=>r.key==='fund-flow-receipt').status,
  'completed');
 assert.equal(resultRec.results.find(
  r=>r.key==='liquidity-original-receipt').error,'consumer boom');
 // Restart retry (2026-12-14 schedule wiring): a sealed
 // completed-with-failures result retries only the failed key on the next
 // scheduled run; the completed consumer is never dispatched twice.
 calls=[];
 const again=await executeDtlIncrementalRerun({previous:waiting(),
  current:ready(),admission,consumers,journalDir,now:asOf+1000});
 assert.equal(again.status,'completed-with-failures');
 assert.equal(again.attempt,2);
 assert.deepEqual(again.retriedKeys,['liquidity-original-receipt']);
 assert.deepEqual(calls,['liq']);
 // Once a retry completes, the sealed success replays with zero dispatch.
 const fixed={'fund-flow-receipt':consumers['fund-flow-receipt'],
  'liquidity-original-receipt':()=>{calls.push('liq-fixed');
   return{status:'consumed'};}};
 const healed=await executeDtlIncrementalRerun({previous:waiting(),
  current:ready(),admission,consumers:fixed,journalDir,now:asOf+2000});
 assert.equal(healed.status,'completed');
 assert.equal(healed.attempt,3);
 calls=[];
 const replay=await executeDtlIncrementalRerun({previous:waiting(),
  current:ready(),admission,consumers:fixed,journalDir,now:asOf+3000});
 assert.equal(replay.status,'already-executed');
 assert.equal(replay.actualDispatch,false);
 assert.equal(replay.priorStatus,'completed');
 assert.deepEqual(calls,[]);
});

test('journal fail-closed: interrupted plan, corrupt result, no admission',async t=>{
 const dir=tmp(t,'dtl-slice-d-journal2-');
 const journalDir=path.join(dir,'journal');
 let calls=0;const consumers={'fund-flow-receipt':()=>{calls++;}};
 // No admission: nothing dispatched and no journal trace faked.
 const denied=await executeDtlIncrementalRerun({previous:waiting(),
  current:ready(),consumers,journalDir,now:asOf});
 assert.equal(denied.status,'admission-rejected');
 assert.equal(fs.existsSync(journalDir),false);assert.equal(calls,0);
 // Plan without sealed result (crash mid-dispatch) blocks re-dispatch.
 const plan=planDtlIncrementalRerun(waiting(),ready());
 fs.mkdirSync(journalDir,{recursive:true,mode:0o700});
 const crypto=require('node:crypto');
 const body={schemaVersion:1,mode:'v6-dtl-rerun-plan',
  planFingerprint:plan.planFingerprint,plannedAt:asOf,plan,
  consumerMapping:[],previousFingerprint:null,
  currentFingerprint:ready().fingerprint,
  acceptanceClaimed:false,canTrade:false,researchOnly:true};
 const sealed={...body,fingerprint:crypto.createHash('sha256')
  .update(JSON.stringify(body)).digest('hex')};
 fs.writeFileSync(path.join(journalDir,
  'dtl-rerun-plan-'+plan.planFingerprint+'.json'),
  JSON.stringify(sealed),{mode:0o600});
 const interrupted=await executeDtlIncrementalRerun({previous:waiting(),
  current:ready(),admission,consumers,journalDir,now:asOf});
 assert.equal(interrupted.status,'interrupted-plan-requires-audit');
 assert.equal(interrupted.actualDispatch,false);assert.equal(calls,0);
 // Tampered result seal blocks dispatch instead of trusting stored evidence.
 fs.writeFileSync(path.join(journalDir,
  'dtl-rerun-result-'+plan.planFingerprint+'.json'),
  JSON.stringify({mode:'v6-dtl-rerun-result',
   planFingerprint:plan.planFingerprint,status:'completed',results:[],
   fingerprint:'f'.repeat(64)}),{mode:0o600});
 const corrupt=await executeDtlIncrementalRerun({previous:waiting(),
  current:ready(),admission,consumers,journalDir,now:asOf});
 assert.equal(corrupt.status,'journal-blocked');
 assert.equal(corrupt.actualDispatch,false);assert.equal(calls,0);
 // Relative journalDir is rejected, never silently resolved.
 const relative=await executeDtlIncrementalRerun({previous:waiting(),
  current:ready(),admission,consumers,journalDir:'relative/journal',
  now:asOf});
 assert.equal(relative.status,'journal-blocked');assert.equal(calls,0);
});

test('nothing-to-dispatch still leaves plan+result evidence',async t=>{
 const journalDir=path.join(tmp(t,'dtl-slice-d-journal3-'),'journal');
 const out=await executeDtlIncrementalRerun({previous:waiting(),
  current:waiting(),admission,consumers:{},journalDir,now:asOf});
 assert.equal(out.status,'nothing-to-dispatch');
 assert.equal(out.actualDispatch,false);
 assert.equal(fs.readdirSync(journalDir).length,2);
});

test('scheduling templates exist, reference real CLI, claim not deployed',()=>{
 const root=path.join(__dirname,'..','deploy','dtl-research');
 const names=fs.readdirSync(root).sort();
 assert.deepEqual(names,['README.md','crontab.example',
  'fayo-dtl-heartbeat.service.example','fayo-dtl-heartbeat.timer.example',
  'fayo-dtl-research.service.example','fayo-dtl-research.timer.example']);
 const read=n=>fs.readFileSync(path.join(root,n),'utf8');
 for(const n of names.filter(n=>n.endsWith('.example')))
  assert.match(read(n),/NOT DEPLOYED/,n);
 assert.match(read('fayo-dtl-research.service.example'),
  /factor-research-agent\.js once <PRIVATE_AGENT_CONFIG_JSON> --apply/);
 assert.match(read('fayo-dtl-heartbeat.service.example'),
  /factor-research-agent\.js status <PRIVATE_AGENT_CONFIG_JSON>/);
 assert.doesNotMatch(read('fayo-dtl-heartbeat.service.example')
  .split('\n').find(l=>l.startsWith('ExecStart=')),/--apply/);
 assert.match(read('crontab.example'),/factor-research-agent\.js status/);
 const readme=read('README.md');
 const preflight=readme.split(/^## /m).find(section=>section.startsWith('启用预检清单'));
 assert.ok(preflight,'README must include the startup preflight checklist');
 assert.match(preflight,/NOT DEPLOYED/);
 assert.match(preflight,/不带 `--apply`/);
 assert.match(preflight,/node scripts\/dtl-timer-preflight\.js/);
 assert.match(readme,/未部署/);
 assert.match(readme,/部署、启用、回滚归主 Codex/);
 assert.match(readme,/不得宣称\s*\n?自动补跑已在生产运行/);
 // Referenced CLI really supports the templated modes.
 assert.equal(parse(['once','/tmp/x.json','--apply']).apply,true);
 assert.equal(parse(['status','/tmp/x.json']).mode,'status');
});
