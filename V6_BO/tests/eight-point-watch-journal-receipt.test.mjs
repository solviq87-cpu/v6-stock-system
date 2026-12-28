import versions from './versioned-source.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const path=require('node:path'),crypto=require('node:crypto');
// Explicit V6_BO root: no cwd lookup, no relative manifest root.
const ROOT=path.resolve(import.meta.dirname,'..');
const read=relative=>fs.readFileSync(path.join(ROOT,relative),'utf8');
const {buildEightPointEvidence,keys}=require('../src/core/eight-point-research-pipeline');
const {runCompleteWorkbench}=require('../src/core/complete-workbench');
const {run}=require('../scripts/eight-point-closure');
const {commitWatchJournal,readWatchJournal}=require('../src/core/research-watch-journal');
const {diagnosticImplementationManifest}=require('../src/core/evolution-diagnostic-version');
const {buildSignalRuleSourceManifest}=require('../src/core/signal-rule-manifest');
const FINGERPRINT='76a314100881122a910b5ebcb36934b4e593bdc7340b5bb0b68292c8a0eaa525';
const HEX64=/^[a-f0-9]{64}$/;
const GAP='连续跨交易日观察池状态尚未由本次一键研究持久化；未验证券商行情和企业行为';
const LOCAL='连续跨交易日观察池状态仅由本机私有文件保存，来源未经外部验证；未验证券商行情和企业行为';
const JOURNAL_KEYS=['status','revision','date','digest','sourceVerifiedExternally','canNotify'];
const STOCK_BASE=['status','candidates','watch','watchPools','watchStates','previousStateCount',
 'retainedUnavailableCount','notPersistedAcrossDates','missing'];
// Same in-memory fixture contract as tests/eight-point-flow.test.js:5-60.
function history(source='imported',count=76){
 const dates=[];
 for(let i=0;dates.length<count;i++){
  const d=new Date(Date.UTC(2026,0,5+i));
  if(d.getUTCDay()===0||d.getUTCDay()===6)continue;
  dates.push(d.toISOString().slice(0,10));
 }
 const bars=dates.map((date,i)=>{
  const close=10+i*.065;
  return {date,open:close-.02,high:close+.16,low:close-.2,close,
   volume:1000000,amount:10000000};
 });
 return {source,provider:'declared-historical-source',datasetId:'declared-2026-001',
  asOf:dates.at(-1),priceAdjustment:{mode:'unadjusted',provider:'declared-historical-source'},
  stocks:[{symbol:'600001',name:'银行观察样本',market:'main',corporateActionsVerified:true,
   bars}]};
}
function fakeProjection(date,source='imported'){
 const price={status:source==='imported'?'imported-unverified':'simulation',date,
  changePct:1.2};
 const rules=[{id:'quality:trend',name:'研究趋势',family:'trend-quality',type:'research-candidate',
   status:'matched',evidence:['趋势线连续上升']}];
 return {status:'evaluated',asOf:date,openSourceCatalog:[{},{}],
  linkedResearchCatalog:[{},{},{}],qualityResearchCatalog:[{},{},{}],
  candidates:[{symbol:'600001',name:'银行观察样本',score:88,
   quality:{usable:true},
   rationale:{price,selection:{rules,ruleCount:1,watchEligible:source==='imported',
    explanation:'研究趋势满足'},
    market:{status:'imported-unverified',source:'declared-index',breadthScore:15},
    sector:{status:'imported-unverified',name:'银行',source:'declared-sector'},
    marketSectorResilience:{status:'market-sector-observed-unverified',tradeDate:date,
     marketRegime:'systemic-selloff-observed',marketSource:'declared-index',
     marketIndexChanges:{shanghai:-3.5,shenzhen:-4,chinext:-4.2,a50:-1.6},
     sectorName:'银行',sectorSource:'declared-sector',
     sectorChangePct:1.1,relativeToCorePct:5},
    weakMarketPreference:{researchDeprioritized:true},
    sectorCohortRps:{status:'unknown'},
    whyUp:{observedRise:true,possibleContributors:['同期板块逆势上涨'],confirmedCauses:[],
     conclusion:'上涨原因未独立证实'},
    risks:[]}}],researchWatchlist:source==='imported'?[{symbol:'600001'}]:[]};
}
function fakeOutputs(h,projection){
 return {history:h,selectionEvidence:projection,publicRuleForwardAudit:undefined,
  reconciliation:{paper:{balanced:true},backtest:{balanced:true}},
  strategies:{coverage:{fourteen:{},bazi:{},gpt:{},python:{}}},
  calendar:{valid:null}};
}
const BASE=history(),DATE=BASE.asOf;
const params=()=>fakeOutputs(history(),fakeProjection(DATE));
const BASELINE=buildEightPointEvidence(params());
const STATES=BASELINE.dimensions.stock.watchStates;
const legal=()=>({journal:{status:'local-private-saved',revision:1,date:DATE,
 digest:'a'.repeat(64),sourceVerifiedExternally:false,canNotify:false},
 states:structuredClone(STATES)});
const expectGap=(out,base=BASELINE.dimensions.stock)=>{
 const stock=out.dimensions.stock;
 assert.equal(stock.notPersistedAcrossDates,true);
 assert.deepEqual(stock.missing,[GAP]);
 assert.equal(Object.hasOwn(stock,'journal'),false);
 assert.deepEqual(stock.watchStates,base.watchStates);
 assert.equal(stock.previousStateCount,base.previousStateCount);
};
const privateDir=()=>fs.mkdtempSync(path.join(os.tmpdir(),'v6-watch-receipt-'));
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');

test('真实消费链：/api/research/complete-run → research-worker → runCompleteWorkbench → buildEightPointEvidence',()=>{
 assert.match(read('server.js'),/if \(p === '\/api\/research\/complete-run'\)/);
 assert.match(read('src/server/research-job.js'),/require\.resolve\('\.\/research-worker'\)/);
 // WB-116 裁决 4=A：worker 复用同一 runCompleteWorkbench 生产链，options 首跑 + 回执二次跑。
 assert.match(read('src/server/research-worker.js'),
  /const \{runCompleteWorkbench\}=require\('\.\.\/core\/complete-workbench'\)/);
 assert.match(read('src/server/research-worker.js'),/let result=runCompleteWorkbench\(workerData,options\)/);
 assert.match(read('src/server/research-worker.js'),/if\(journal\)result=runCompleteWorkbench\(workerData,\{\.\.\.options,watchJournal:journal\}\)/);
 const workbench=read('src/core/complete-workbench.js');
 assert.match(workbench,/function runCompleteWorkbench\(payload,\{previousWatchStates=\[\],watchJournal=null\}=\{\}\)/);
 assert.match(workbench,/buildEightPointEvidence\(\{history,selectionEvidence,/);
 assert.match(workbench,/marketShockContext:payload\.marketShockContext,watchJournal\}\)/);
 assert.match(workbench,/return \{schemaVersion:1,mode:'integrated-research'/);
 const pipeline=read('src/core/eight-point-research-pipeline.js');
 assert.match(pipeline,/marketShockContext,watchJournal=null\}=\{\}\)/);
 assert.match(pipeline,/const receipt=readWatchJournalReceipt\(watchJournal,previousWatchStates,date\)/);
 assert.match(pipeline,/notPersistedAcrossDates:receipt===null/);
 assert.match(pipeline,/watchStates:receipt\?receipt\.states:watch\.states/);
 assert.equal(pipeline.includes('notPersistedAcrossDates:true'),false);
 assert.equal(pipeline.includes(GAP),true);
 const cli=read('scripts/eight-point-closure.js');
 assert.match(cli,/let flow=runCompleteWorkbench\(payload,runOptions\)\.eightPointFlow/);
 assert.match(cli,/runCompleteWorkbench\(payload,\{\.\.\.runOptions,watchJournal:\{/);
 assert.match(cli,/commitWatchJournal\(statePath,\{date:flow\.asOf,inputFingerprint:fingerprint/);
 // No post-hoc report-field overwrite anywhere in the CLI.
 for(const forbidden of ['flow.dimensions.stock.journal=','flow.dimensions.stock.notPersistedAcrossDates=',
  'flow.dimensions.stock.previousStateCount=','flow.dimensions.stock.watchStates='])
  assert.equal(cli.includes(forbidden),false,'禁止事后覆写 '+forbidden);
 // WB-116 裁决 4=A：仅 research-worker 允许经 http-watch-journal 提交只读回执；
 // 客户端路径与私有设置权威不得进入 worker/job/server，job 与 server 仍无持久化旋钮。
 for(const file of ['src/server/research-worker.js','src/server/research-job.js','server.js']){
  const source=read(file);
  assert.equal(source.includes('watchStatePath'),false,file+' 不得出现 watchStatePath');
  assert.equal(source.includes('V6_USER_SETTINGS_DIR'),false,file+' 不得暴露私有设置权威');
  if(file!=='src/server/research-worker.js')assert.equal(source.includes('watchJournal'),false,file+' 不得出现 watchJournal');
 }
 const worker=read('src/server/research-worker.js');
 assert.match(worker,/const \{watchJournalOptions,commitHttpWatchJournal\}=require\('\.\/http-watch-journal'\)/);
 assert.match(worker,/const journal=commitHttpWatchJournal\(workerData,result\.eightPointFlow\)/);
 assert.equal(worker.includes('flow.dimensions.stock.journal='),false,'不得事后覆写报告字段');
 for(const file of ['src/core/complete-workbench.js','src/core/eight-point-research-pipeline.js']){
  const source=read(file);
  for(const forbidden of ['setTimeout','setInterval','fetch(','fs.write','http.request','axios',
   'watchStatePath'])
   assert.equal(source.includes(forbidden),false,file+' 不得新增 '+forbidden);
 }
});

test('合法 watchJournal 经 runCompleteWorkbench 同源链产出 false 且 journal 与 CLI 一致',()=>{
 const dir=privateDir();
 try{
  const h=history('imported',65),input=path.join(dir,'input.json'),watch=path.join(dir,'watch.json');
  fs.writeFileSync(input,JSON.stringify({history:h}));
  const first=runCompleteWorkbench({history:history('imported',65)});
  const date=first.eightPointFlow.asOf,states=first.eightPointFlow.dimensions.stock.watchStates;
  // The CLI injects the frozen public-rule audit options before hashing its
  // input; mirror that exact payload so the producer digest is identical.
  const cliPayload={history:h,validatePublicRules:true,
   publicRuleAuditOptions:{windows:3,testDays:15,gapDays:2,
    includeLinkedRules:true,includeQualityRules:true}};
  const saved=commitWatchJournal(watch,{date,inputFingerprint:sha(JSON.stringify(cliPayload)),
   states,expectedDigest:null});
  const journal={status:saved.reused?'same-day-reused':'local-private-saved',
   revision:saved.revision,date:saved.date,digest:saved.digest,
   sourceVerifiedExternally:false,canNotify:false};
  const got=runCompleteWorkbench({history:history('imported',65)},
   {watchJournal:{journal,states:saved.states}});
  const stock=got.eightPointFlow.dimensions.stock;
  assert.equal(got.eightPointFlow.mode,'v6-eight-point-integrated-historical-research');
  assert.equal(stock.notPersistedAcrossDates,false);
  assert.deepEqual(stock.journal,journal);
  assert.deepEqual(Object.keys(stock.journal).sort(),[...JOURNAL_KEYS].sort());
  assert.equal(stock.journal.sourceVerifiedExternally,false);
  assert.equal(stock.journal.canNotify,false);
  assert.match(stock.journal.digest,HEX64);
  assert.equal(stock.journal.revision,1);
  assert.equal(stock.journal.date,date);
  assert.deepEqual(stock.watchStates,saved.states);
  assert.deepEqual(stock.missing,[LOCAL]);
  assert.equal(got.eightPointFlow.workstreams.length,8);
  assert.equal(got.eightPointFlow.workstreams[2].unresolved[0],LOCAL);
  assert.ok(got.eightPointFlow.workstreams.every(x=>x.unresolved.length>0&&!x.externallyAccepted));
  assert.equal(got.eightPointFlow.canTrade,false);
  assert.equal(got.eightPointFlow.canNotify,false);
  assert.equal(got.eightPointFlow.weightsChanged,false);
  assert.equal(got.eightPointFlow.verifiedLive,false);
  assert.equal(got.canTrade,false);
  // Same-origin CLI run uses the same producer chain with the same receipt.
  const cli=run([input,'--watch-state',path.join(dir,'cli-watch.json')]);
  assert.equal(cli.dimensions.stock.notPersistedAcrossDates,false);
  assert.deepEqual(cli.dimensions.stock.journal,journal);
  assert.deepEqual(cli.dimensions.stock,stock);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('合法 watchJournal 经 buildEightPointEvidence 只读回执推导且不改既有结果',()=>{
 const out=buildEightPointEvidence({...params(),watchJournal:legal()});
 const stock=out.dimensions.stock;
 assert.equal(stock.notPersistedAcrossDates,false);
 assert.deepEqual(stock.journal,legal().journal);
 assert.deepEqual(stock.missing,[LOCAL]);
 assert.deepEqual(stock.watchStates,BASELINE.dimensions.stock.watchStates);
 assert.deepEqual(Object.keys(stock),[...STOCK_BASE,'journal']);
 assert.deepEqual(out.workstreams.map(x=>x.id),keys.map(x=>x[0]));
 assert.equal(out.workstreams[2].unresolved.length,1);
 assert.equal(out.workstreams[2].unresolved[0],LOCAL);
 assert.equal(out.workstreams[2].externallyAccepted,false);
 // Everything else stays byte-identical to the no-receipt baseline.
 const rest=x=>({...x,journal:undefined,notPersistedAcrossDates:undefined,
  missing:undefined,watchStates:undefined});
 assert.equal(JSON.stringify(rest(stock)),JSON.stringify(rest(BASELINE.dimensions.stock)));
 const whole=x=>{const copy=structuredClone(x);delete copy.dimensions.stock;
  copy.workstreams[2].unresolved=[GAP];return copy;};
 assert.equal(JSON.stringify(whole(out)),JSON.stringify(whole(BASELINE)));
 assert.equal(out.canTrade,false);assert.equal(out.weightsChanged,false);
 assert.equal(out.productionReleaseReady,false);assert.equal(out.coverage.externalAccepted,0);
 assert.equal(out.dimensions.learning.weightsChanged,false);
});

test('未传 watchJournal 的默认行为与既有回执逐字一致',()=>{
 const plain=buildEightPointEvidence(params());
 const undefinedCase=buildEightPointEvidence({...params(),watchJournal:undefined});
 const nullCase=buildEightPointEvidence({...params(),watchJournal:null});
 assert.equal(JSON.stringify(plain),JSON.stringify(BASELINE));
 assert.equal(JSON.stringify(undefinedCase),JSON.stringify(BASELINE));
 assert.equal(JSON.stringify(nullCase),JSON.stringify(BASELINE));
 expectGap(plain);expectGap(undefinedCase);expectGap(nullCase);
 assert.deepEqual(Object.keys(plain.dimensions.stock),STOCK_BASE);
 assert.deepEqual(plain.workstreams[2].unresolved,[GAP]);
 // runCompleteWorkbench default (the HTTP/worker call shape) is unchanged.
 const base=runCompleteWorkbench({history:history('imported',65)});
 const withNull=runCompleteWorkbench({history:history('imported',65)},{watchJournal:null});
 assert.equal(JSON.stringify(withNull.eightPointFlow),JSON.stringify(base.eightPointFlow));
 expectGap(base.eightPointFlow,base.eightPointFlow.dimensions.stock);
});

// Strict read-only contract gate: an absent or malformed receipt always falls
// back to the original honest gap; no zero filling and no "已验收" claim.
const negatives=[
 ['zero',0],['one',1],['string','x'],['boolean',true],['array',[]],['empty-object',{}],
 ['function',()=>{}],['nan',NaN],['no-journal',{states:structuredClone(STATES)}],
 ['no-states',{journal:legal().journal}],['extra-top-key',{...legal(),extra:1}],
 ['journal-null',{journal:null,states:structuredClone(STATES)}],
 ['journal-array',{journal:[],states:structuredClone(STATES)}],
 ['journal-string',{journal:'local-private-saved',states:structuredClone(STATES)}],
 ['journal-extra-key',{journal:{...legal().journal,extra:1},states:structuredClone(STATES)}],
 ['journal-missing-key',{journal:{status:'local-private-saved',revision:1,date:DATE,
   digest:'a'.repeat(64),sourceVerifiedExternally:false},states:structuredClone(STATES)}],
 ['status-unknown',{journal:{...legal().journal,status:'unknown'},states:structuredClone(STATES)}],
 ['status-empty',{journal:{...legal().journal,status:''},states:structuredClone(STATES)}],
 ['status-number',{journal:{...legal().journal,status:1},states:structuredClone(STATES)}],
 ['revision-zero',{journal:{...legal().journal,revision:0},states:structuredClone(STATES)}],
 ['revision-negative',{journal:{...legal().journal,revision:-1},states:structuredClone(STATES)}],
 ['revision-fraction',{journal:{...legal().journal,revision:1.5},states:structuredClone(STATES)}],
 ['revision-string',{journal:{...legal().journal,revision:'1'},states:structuredClone(STATES)}],
 ['revision-nan',{journal:{...legal().journal,revision:NaN},states:structuredClone(STATES)}],
 ['date-malformed',{journal:{...legal().journal,date:'2026-4-3'},states:structuredClone(STATES)}],
 ['date-null',{journal:{...legal().journal,date:null},states:structuredClone(STATES)}],
 ['date-mismatch',{journal:{...legal().journal,date:'2026-01-05'},states:structuredClone(STATES)}],
 ['date-number',{journal:{...legal().journal,date:20260403},states:structuredClone(STATES)}],
 ['digest-short',{journal:{...legal().journal,digest:'abc'},states:structuredClone(STATES)}],
 ['digest-nonhex',{journal:{...legal().journal,digest:'z'.repeat(64)},states:structuredClone(STATES)}],
 ['digest-uppercase',{journal:{...legal().journal,digest:'A'.repeat(64)},states:structuredClone(STATES)}],
 ['digest-null',{journal:{...legal().journal,digest:null},states:structuredClone(STATES)}],
 ['source-verified-true',{journal:{...legal().journal,sourceVerifiedExternally:true},states:structuredClone(STATES)}],
 ['source-verified-string',{journal:{...legal().journal,sourceVerifiedExternally:'false'},states:structuredClone(STATES)}],
 ['can-notify-true',{journal:{...legal().journal,canNotify:true},states:structuredClone(STATES)}],
 ['states-null',{journal:legal().journal,states:null}],
 ['states-object',{journal:legal().journal,states:{}}],
 ['states-bad-symbol',{journal:legal().journal,states:[{...STATES[0],symbol:'6000'}]}],
 ['states-bad-stage',{journal:legal().journal,states:[{...STATES[0],stage:'accepted'}]}],
 ['states-bad-streak',{journal:legal().journal,states:[{...STATES[0],streak:-1}]}],
 ['states-bad-misses',{journal:legal().journal,states:[{...STATES[0],misses:1.5}]}],
 ['states-bad-lastSeen',{journal:legal().journal,states:[{...STATES[0],lastSeen:'2026-13-40'}]}],
 ['states-bad-dataStatus',{journal:legal().journal,states:[{...STATES[0],dataStatus:'verified'}]}],
 ['states-bad-matched',{journal:legal().journal,states:[{...STATES[0],matched:'quality:trend'}]}],
 ['states-bad-riskIds',{journal:legal().journal,states:[{...STATES[0],riskIds:[3]}]}],
 ['states-bad-reason',{journal:legal().journal,states:[{...STATES[0],reason:7}]}],
 ['states-duplicate',{journal:legal().journal,states:[STATES[0],STATES[0]]}],
 ['states-too-many',{journal:legal().journal,states:Array.from({length:10001},()=>STATES[0])}]
];
test('严格门：'+negatives.length+' 条未传/非法 watchJournal 负例一律回退到既有缺口文本',()=>{
 let bad=0;
 for(const [name,value] of negatives){
  const out=buildEightPointEvidence({...params(),watchJournal:value});
  expectGap(out);
  assert.equal(out.workstreams[2].unresolved[0],GAP,name);
  assert.equal(out.workstreams[2].externallyAccepted,false,name);
  assert.equal(JSON.stringify(out).includes('已验收'),false,name);
  bad++;
 }
 assert.equal(negatives.length,48);
 assert.equal(bad,48);
});

test('严格门负例经 runCompleteWorkbench 原研究入口同样 fail-closed',()=>{
 const subset=[
  ['plain-object',{}],['no-states',{journal:legal().journal}],
  ['journal-status',{journal:{...legal().journal,status:'unknown'},states:structuredClone(STATES)}],
  ['journal-revision',{journal:{...legal().journal,revision:0},states:structuredClone(STATES)}],
  ['journal-date-mismatch',{journal:{...legal().journal,date:'2026-01-05'},states:structuredClone(STATES)}],
  ['journal-digest',{journal:{...legal().journal,digest:'zzz'},states:structuredClone(STATES)}],
  ['source-verified',{journal:{...legal().journal,sourceVerifiedExternally:true},states:structuredClone(STATES)}],
  ['can-notify',{journal:{...legal().journal,canNotify:true},states:structuredClone(STATES)}],
  ['states-null',{journal:legal().journal,states:null}],
  ['extra-key',{...legal(),extra:true}]
 ];
 const baseline=runCompleteWorkbench({history:history('imported',65)});
 for(const [name,value] of subset){
  const got=runCompleteWorkbench({history:history('imported',65)},{watchJournal:value});
  expectGap(got.eightPointFlow,baseline.eightPointFlow.dimensions.stock);
  assert.equal(got.eightPointFlow.workstreams[2].unresolved[0],GAP,name);
  assert.equal(got.eightPointFlow.canTrade,false,name);
  assert.equal(got.eightPointFlow.weightsChanged,false,name);
 }
 assert.equal(subset.length,10);
});

test('CLI 六项对账门、CAS 与只读标注保持不变',()=>{
 const cli=read('scripts/eight-point-closure.js');
 for(const literal of ["payload.history?.source!=='imported'","!payload.history.provider",
  '!payload.history.datasetId','flow.asOf!==payload.history.asOf',
  'flow.dimensions.testing.marketDataReviewReady!==true',
  'flow.dimensions.testing.accountReconciled!==true',
  "flow.dimensions.stock.status!=='historical-research-only'",
  'expectedDigest:previous.digest','inputFingerprint:fingerprint',
  "crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex')",
  "status:saved.reused?'same-day-reused':'local-private-saved'",
  'sourceVerifiedExternally:false','canNotify:false',
  'JSON.stringify(run(process.argv.slice(2)),null,2)'])
  assert.ok(cli.includes(literal),'门或标注缺失：'+literal);
 assert.equal(cli.includes('watchStatePath'),false);
 const dir=privateDir();
 try{
  const input=path.join(dir,'input.json'),watch=path.join(dir,'watch.json');
  const h=history('imported',65);
  fs.writeFileSync(input,JSON.stringify({history:h}));
  const first=run([input,'--watch-state',watch]);
  assert.equal(first.dimensions.stock.journal.status,'local-private-saved');
  assert.equal(first.dimensions.stock.journal.revision,1);
  assert.equal(first.dimensions.stock.journal.sourceVerifiedExternally,false);
  assert.equal(first.dimensions.stock.journal.canNotify,false);
  assert.equal(first.dimensions.stock.notPersistedAcrossDates,false);
  assert.equal(first.dimensions.stock.previousStateCount,0);
  assert.deepEqual(first.dimensions.stock.missing,[LOCAL]);
  assert.equal(JSON.parse(fs.readFileSync(watch,'utf8')).canTrade,false);
  const again=run([input,'--watch-state',watch]);
  assert.equal(again.dimensions.stock.journal.status,'same-day-reused');
  assert.equal(again.dimensions.stock.journal.digest,first.dimensions.stock.journal.digest);
  assert.equal(again.dimensions.stock.notPersistedAcrossDates,false);
  // Real CAS producer gate: a changed digest must be refused.
  assert.throws(()=>commitWatchJournal(watch,{date:again.dimensions.stock.journal.date,
   inputFingerprint:sha('changed'),states:again.dimensions.stock.watchStates,
   expectedDigest:'b'.repeat(64)}),/观察状态已变更，需重新读取/);
  // Six real gates: source, provider, datasetId and same-date identity.
  const refuse=(mutate,label)=>{
   const bad=structuredClone(h);mutate(bad);
   fs.writeFileSync(input,JSON.stringify({history:bad}));
   assert.throws(()=>run([input,'--watch-state',path.join(dir,'gate-'+label+'.json')]),
    /本地跨日观察池需要来源明确|未来/,label);
  };
  refuse(x=>{x.source='simulated';},'source');
  refuse(x=>{delete x.provider;},'provider');
  refuse(x=>{delete x.datasetId;},'datasetId');
  refuse(x=>{x.asOf='2026-04-02';},'asOf');
  assert.equal(readWatchJournal(watch).present,true);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('源码门：无新增 HTTP 持久化、写盘、请求、定时器、私有路径或第二套引擎',()=>{
 const closure=read('scripts/eight-point-closure.js');
 assert.match(closure,/const \{readWatchJournal,commitWatchJournal\}=require\('\.\.\/src\/core\/research-watch-journal'\)/);
 assert.match(closure,/const \{runCompleteWorkbench\}=require\('\.\.\/src\/core\/complete-workbench'\)/);
 assert.equal(closure.includes('buildEightPointEvidence'),false);
 assert.equal(closure.includes('watchStatePath'),false);
 assert.equal(closure.includes('setTimeout'),false);
 assert.equal(closure.includes('setInterval'),false);
 assert.equal(closure.includes('fetch('),false);
 assert.equal(closure.includes('http.request'),false);
 assert.equal(closure.includes('fs.write'),false);
 assert.equal(closure.includes('fs.rename'),false);
 for(const file of ['src/core/eight-point-research-pipeline.js','src/core/complete-workbench.js'])
  assert.equal(read(file).includes('research-watch-journal'),false,file+' 不得直连持久化模块');
 // The CLI still owes its only private path to an explicitly supplied argv file.
 assert.match(closure,/const statePath=options\['--watch-state'\]\|\|null/);
 assert.match(closure,/\['--watch-state','--holding-watch'\]\.includes\(key\)/);
});

test('456 文件诊断闭包、冻结指纹与四份名单实测不变（显式 ROOT）',()=>{
 const manifest=diagnosticImplementationManifest({root:ROOT});
 versions.verifyCurrent(manifest);
 {
   const manifest = versions.historical().diagnostic;
   assert.equal(manifest.files.length,456);
   assert.equal(manifest.fingerprint,FINGERPRINT);
 }
 assert.match(manifest.fingerprint,HEX64);
 for(const p of ['src/core/eight-point-research-pipeline.js','src/core/complete-workbench.js',
  'scripts/eight-point-closure.js'])
  assert.equal(manifest.files.some(f=>f.path===p),false,'落点必须在闭包外：'+p);
 const signal=buildSignalRuleSourceManifest(ROOT);
 assert.equal(signal.status,'complete');
 assert.equal(signal.files.length,25);
 const count=(file,pattern)=>{
  const source=read(file),match=source.match(pattern);
  assert.ok(match,file);
  return match[1].split(',').filter(x=>x.trim()).length;
 };
 assert.equal(count('src/core/factor-candidate-prereg.js',/const policyFiles=\[([\s\S]*?)\];/),16);
 assert.equal(count('src/core/evolution-diagnostic-version.js',/const SEEDS=Object\.freeze\(\[([\s\S]*?)\]\.sort\(\)\)/),26);
 assert.equal(count('src/core/research-workspace.js',/const files=\[([\s\S]*?)\];/),24);
 assert.equal(count('src/core/signal-rule-manifest.js',/const FILES=Object\.freeze\(\[([\s\S]*?)\]\.sort\(\)\)/),25);
});
