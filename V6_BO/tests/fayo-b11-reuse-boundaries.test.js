'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process'),path=require('node:path');
const {validateInventory,inventoryReport}=require('../scripts/skills-manager');
const inventory=()=>({schemaVersion:1,profile:'zero-cost',maxNewExternalFeeCny:0,autoEnable:false,
 groups:{shared:{scripts:['research:once'],files:['src/core/shared.js']}},
 candidates:Array.from({length:51},(_,i)=>({number:i+1,id:'candidate-'+(i+1),name:'Candidate '+(i+1),aliases:[],
  group:'shared',policy:'reference',routeIds:[]}))});

test('B11 alternate root repository URL forms cannot add a second project identity',()=>{
 for(const url of ['https://github.com/Example/Research/','https://github.com/example/research.git/',
  'https://github.com/example/research?tab=readme-ov-file','https://github.com/example/research#usage',
  'git@github.com:Example/Research.git','ssh://git@github.com/Example/Research.git']){
  const config=inventory();config.candidates[0].upstreamHint='https://github.com/example/research';
  config.candidates[1].upstreamHint=url;
  assert.throws(()=>validateInventory(config,[]),/Duplicate candidate repository/,url);
 }
 const config=inventory();config.candidates[0].upstreamHint='https://github.com/example/research';
 config.candidates[1].upstreamHint='https://github.com/example/research-other/';
 assert.doesNotThrow(()=>validateInventory(config,[]),'distinct project roots remain distinct');
});

test('B11 one original inventory observation is shared across candidate and group consumers without rereading paths',()=>{
 const config=inventory();config.groups.other={scripts:['research:once'],files:['src/core/shared.js']};
 config.candidates[1].group='other';
 const source='src/core/shared.js',testPath='tests/shared.test.js',blob='b'.repeat(40);
 for(const [i,candidate] of config.candidates.slice(0,2).entries())Object.assign(candidate,{
  upstreamHint:'https://github.com/example/research-'+i,
  publicUpstreamObservation:{date:'2026-12-05',observedCommit:'a'.repeat(40),readmeEvidence:{path:'README.md',blobSha:blob},
   license:'MIT',licenseEvidence:{path:'LICENSE',blobSha:blob},scope:'Fixed reference only'},
  localReferenceReview:{schemaVersion:1,sourceCommit:'a'.repeat(40),ciHead:'a'.repeat(40),workflowRunId:1,jobId:2,
   scope:'Original shared local reference',files:[{path:source,blobSha:blob},{path:testPath,blobSha:blob}],
   checks:[{testPath,number:1,title:'original shared reference receipt'}]}
 });
 const presences=new Map(),blobs=new Map();
 const exists=name=>{const n=(presences.get(name)||0)+1;presences.set(name,n);return n===1;};
 const read=name=>{const n=(blobs.get(name)||0)+1;blobs.set(name,n);return n===1?blob:'0'.repeat(40);};
 const before=JSON.stringify(config),report=inventoryReport(config,[],{'research:once':'node scripts/continuous-research.js'},exists,'all',read);
 assert.equal(report.groups.shared.sourceFiles[0].present,true);assert.equal(report.groups.other.sourceFiles[0].present,true);
 assert.deepEqual([...presences],[[source,1]]);assert.deepEqual([...blobs],[[source,1],[testPath,1]]);
 assert.equal(report.candidates[0].localReferenceEvidence.status,'reference-files-match');
 assert.equal(report.candidates[1].localReferenceEvidence.status,'reference-files-match');
 assert.ok(report.candidates.every(candidate=>candidate.runtimeVerified===false&&candidate.productionEnableAllowed===false));
 assert.equal(JSON.stringify(config),before);assert.deepEqual(report.plannedInstalls,[]);assert.deepEqual(report.plannedExternalCalls,[]);
});

test('B11 the original four CLI modes remain one read only inventory path for all 51 candidates',()=>{
 const root=path.resolve(__dirname,'..'),modulePath=require.resolve('../scripts/skills-manager');
 const script=`
const attempts=[];const reject=name=>{attempts.push(name);throw Error('unexpected effect '+name);};
for(const name of ['node:http','node:https'])for(const key of ['request','get'])require(name)[key]=()=>reject(name+'.'+key);
for(const key of ['connect','createConnection'])require('node:net')[key]=()=>reject('net.'+key);
require('node:net').Socket.prototype.connect=()=>reject('socket');require('node:tls').connect=()=>reject('tls');
global.fetch=()=>reject('fetch');for(const key of ['exec','execSync','execFile','execFileSync','spawn','spawnSync','fork'])require('node:child_process')[key]=()=>reject('child_process.'+key);
require('node:worker_threads').Worker=class {constructor(){reject('Worker');}};
const fs=require('node:fs');for(const key of ['writeFileSync','appendFileSync','renameSync','unlinkSync','mkdirSync','rmSync','truncateSync','chmodSync'])fs[key]=()=>reject('fs.'+key);
const open=fs.openSync;fs.openSync=(name,flags,...args)=>{if(typeof flags==='number'?(flags&(fs.constants.O_WRONLY|fs.constants.O_RDWR|fs.constants.O_CREAT|fs.constants.O_TRUNC|fs.constants.O_APPEND)):!/^rs?$/.test(flags))reject('open-write');return open(name,flags,...args);};
const manager=require(${JSON.stringify(modulePath)}),reports=[];
for(const mode of ['status','plan','verify','all']){const r=manager.run([mode]);reports.push({mode:r.mode,count:r.candidateCount,ids:r.candidates.map(c=>c.id),routes:r.sourceRouteReview.routes.map(r=>r.id),
 installs:r.plannedInstalls,calls:r.plannedExternalCalls,enables:r.plannedEnables,
 externalAllowed:r.candidates.some(c=>c.externalCallAllowed||c.externalInstallAllowed||c.productionEnableAllowed),runtimeVerified:r.candidates.some(c=>c.runtimeVerified)});}
process.stdout.write(JSON.stringify({attempts,reports}));`;
 const child=spawnSync(process.execPath,['-e',script],{cwd:root,encoding:'utf8',timeout:15000,maxBuffer:1024*1024});
 assert.equal(child.status,0,child.stderr);const result=JSON.parse(child.stdout);assert.deepEqual(result.attempts,[]);
 assert.deepEqual(result.reports.map(row=>row.mode),['status','plan','verify','all']);
 const repeated=['trading-agents','openbb','daily-stock-analysis','qlib','vnpy','vibe-trading','fincept-terminal'];
 for(const report of result.reports){assert.equal(report.count,51);assert.equal(new Set(report.ids).size,51);
  for(const id of repeated)assert.equal(report.ids.filter(value=>value===id).length,1);
  assert.equal(new Set(report.routes).size,report.routes.length);assert.deepEqual(report.installs,[]);assert.deepEqual(report.calls,[]);assert.deepEqual(report.enables,[]);
  assert.equal(report.externalAllowed,false);assert.equal(report.runtimeVerified,false);
 }
});
