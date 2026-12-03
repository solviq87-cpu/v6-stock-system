'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process'),Module=require('node:module');
const J=require('../src/core/news-evidence-journal'),C=require('../src/core/cninfo-document-components');
const {runDocumentCommand}=require('../src/core/cninfo-document-import');
const pdfFixture=require('./helpers/financial-pdf-fixture');
const at=Date.parse('2026-11-10T12:00:00+08:00');
const text='证券代码：600001\n示例公司2026年第三季度报告\n明确合成PDF，仅隔离研究测试，不是真实公司事实。\n本季度财务报告附件必须单独取得和核验，正文不能证明附件已经取得。\n营业收入  1200  1100\n';
function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-components-'));fs.chmodSync(dir,0o700);
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const files=['receipt.json','catalogue.json','source.pdf'].map(name=>path.join(dir,name)),root=path.join(dir,'store');
 const primary=pdfFixture(text),child=pdfFixture('明确合成补充表格，仅隔离测试，不是真实公司事实。\n表格数值  123  456\n');
 const row={announcementId:'1234',secCode:'600001',secName:'示例公司',announcementTime:at-3600000,
  announcementTitle:'示例公司2026年第三季度报告',adjunctUrl:'finalpage/2026-11-10/1234.PDF',adjunctType:'PDF'};
 const childRow={...row,announcementId:'1235',announcementTitle:'示例公司2026年第三季度报告补充表格',adjunctUrl:'finalpage/2026-11-10/1235.PDF'};
 const catalogue=JSON.stringify({announcements:[row,childRow]});
 const entry={componentId:'table-1',role:'table',announcementId:'1235',url:'https://static.cninfo.com.cn/'+childRow.adjunctUrl,
  file:'table.pdf',sha256:C.digest(child),permissionScope:'private-research-archive',permissionRef:'synthetic-private-permission'};
 const receipt={code:'600001',announcementId:'1234',url:'https://static.cninfo.com.cn/'+row.adjunctUrl,
  catalogueSha256:C.digest(catalogue),pdfSha256:C.digest(primary),permissionScope:'private-research-archive',permissionRef:'synthetic-private-permission',
  components:{schemaVersion:1,entries:[entry]}};
 const write=(file,data)=>{fs.writeFileSync(file,data,{mode:0o600});fs.chmodSync(file,0o600);};
 write(files[1],catalogue);write(files[2],primary);
 const save=()=>write(files[0],JSON.stringify(receipt));save();
 const acquire=()=>write(path.join(dir,entry.file),child);
 const run=(mode='import-cninfo-components',now=at,extra={})=>runDocumentCommand(mode,files,{root,clock:()=>now,...extra});
 return {dir,files,root,receipt,entry,primary,child,row,childRow,write,save,acquire,run};
}
test('actual original sandbox acquisition: missing stays partial; later obtained appends only companion; repeat reuses original hashes',t=>{
 const f=setup(t),first=f.run();
 assert.equal(first.documentComponents.status,'partial');assert.deepEqual(first.documentComponents.counts,{declared:1,obtained:0,missing:1});
 assert.equal(first.documentComponents.components[0].reason,'local-file-not-found');
 assert.equal(first.documentComponents.completeSetCertified,false);assert.equal(J.readJournal(f.root,{now:at}).length,2);
 f.acquire();const obtained=f.run('import-cninfo-components',at+1000);
 assert.equal(obtained.reused,true);assert.equal(obtained.componentsReused,false);assert.equal(obtained.eventHash,first.eventHash);
 assert.equal(obtained.documentComponents.status,'obtained-within-declared-scope');assert.equal(obtained.documentComponents.components[0].sha256,C.digest(f.child));
 assert.equal(obtained.documentComponents.components[0].contentType,'application/pdf');
 assert.equal(obtained.documentComponents.semanticContentsVerified,false);assert.equal(obtained.documentComponents.parentRelationIndependentlyVerified,false);
 const repeat=f.run('import-cninfo-components',at+2000);assert.equal(repeat.componentEventHash,obtained.componentEventHash);assert.equal(repeat.componentsReused,true);
 assert.equal(J.readJournal(f.root,{now:at+2000}).length,3);
 const query=J.queryAt(f.root,{symbol:'600001',asOf:at+2000,now:at+2000});
 assert.equal(query.total,1);assert.equal(query.summary.currentEvents,1);assert.equal(query.summary.eligibleForResearchSupport,0);
 assert.equal(query.contentCoverage.eligibleStatements,0);assert.equal(query.receiptTiming.originalEvents,1);
 assert.equal(query.attention.activeRecords,1);assert.equal(query.attention.sourceCount,1);
 assert.equal(query.rows[0].documentComponents.observedAt,at+1000);
 assert.equal(J.queryAt(f.root,{asOf:at,now:at+2000}).rows[0].documentComponents.status,'partial');
 const primary=J.readJournal(f.root,{now:at+2000})[0].evidence;
 assert.deepEqual(Object.keys(primary.attachment).sort(),['catalogueSha256','pages','permissionRef','publicationDate']);
 assert.equal(primary.sourceRevisionId,C.digest(f.primary));
});
test('unknown declaration and inspect-only never certify an exhaustive set or create a journal',t=>{
 const f=setup(t);f.receipt.components.entries=[];f.receipt.permissionScope='inspect-once';f.save();
 const result=f.run('inspect-cninfo-components');assert.equal(result.archived,false);assert.equal(result.documentComponents.status,'unknown');
 assert.equal(result.documentComponents.completeSetCertified,false);assert.equal(fs.existsSync(f.root),false);
 assert.throws(()=>f.run(),/PERMISSION/);assert.equal(fs.existsSync(f.root),false);
});
test('declarations cannot mint obtained evidence; malformed paths, permissions, catalogue, hash, MIME and budgets fail before primary append',t=>{
 const cases=[
  ['path',f=>{f.entry.file='../escape.pdf';}],['absolute',f=>{f.entry.file='/tmp/source.pdf';}],
  ['declaration',f=>{f.entry.obtained=true;}],['time',f=>{f.entry.downloadedAt=at-1000;}],
  ['permission',f=>{f.entry.permissionScope='inspect-once';}],['duplicate',f=>{f.receipt.components.entries.push({...f.entry});}],
  ['wrong-source',f=>{f.entry.url='https://example.test/1235.pdf';}],
  ['symlink',f=>{fs.symlinkSync(f.files[2],path.join(f.dir,f.entry.file));}],
  ['world-readable',f=>{f.acquire();fs.chmodSync(path.join(f.dir,f.entry.file),0o644);}],
  ['wrong-hash',f=>{f.acquire();f.entry.sha256='a'.repeat(64);}],
  ['wrong-MIME',f=>{const bytes=Buffer.from('not a PDF file');f.write(path.join(f.dir,f.entry.file),bytes);f.entry.sha256=C.digest(bytes);}],
  ['over-budget',f=>{f.write(path.join(f.dir,f.entry.file),Buffer.alloc(C.MAX_COMPONENT_BYTES+1));}],
  ['unsupported-container',f=>{const bytes=Buffer.from('%PDF-1.4\ninvalid pdf container');f.write(path.join(f.dir,f.entry.file),bytes);f.entry.sha256=C.digest(bytes);}]
 ];
 for(const [name,mutate] of cases){const f=setup(t);mutate(f);f.save();assert.throws(()=>f.run(),undefined,name);assert.equal(fs.existsSync(f.root),false,name);}
});
test('generic import cannot bypass actual acquisition; companion requires exact current main and withdrawal cannot revive it',t=>{
 const f=setup(t),first=f.run(),events=J.readJournal(f.root,{now:at});
 const {bodyHash,uncertainty,...auxiliary}=events[1].evidence;
 const generic=path.join(f.dir,'generic.json');f.write(generic,JSON.stringify(auxiliary));
 assert.throws(()=>require('../scripts/news-evidence').main(['import',generic]),/USE_CNINFO_DOCUMENT_IMPORT/);
 const unrelated=path.join(f.dir,'unrelated');assert.throws(()=>J.appendBatch(unrelated,[auxiliary],{now:at}),/PARENT_NOT_CURRENT/);
 assert.equal(fs.readdirSync(unrelated).filter(file=>file.endsWith('.json')).length,0);
 const {bodyHash:bh,uncertainty:u,attachment,...primary}=events[0].evidence;
 J.appendBatch(f.root,[{...primary,bodyScope:'declared-body',sourceRevisionId:'withdrawal',kind:'retracted',supersedes:first.eventHash,
  body:'撤回：仅隔离测试',receivedAt:at+1000,revisedAt:at+1000}],{now:at+1000});
 const current=J.queryAt(f.root,{asOf:at+1000,now:at+1000});assert.equal(current.rows[0].supportStatus,'retracted');
 assert.equal(current.rows.find(row=>row.eventHash===first.eventHash).documentComponents.status,'unknown');
 assert.throws(()=>f.run('import-cninfo-components',at+2000),/RETRACTED/);
 assert.equal(J.queryAt(f.root,{asOf:at,now:at+2000}).rows[0].documentComponents.status,'partial');
});
test('pinned pre-upgrade reader validates the entire new chain and cannot use component JSON as research support',t=>{
 const f=setup(t);f.run();
 const oldSource=execFileSync('git',['show','b78af47d432ee90b1b42f4a373d4ca5b86f737d2:V6_BO/src/core/news-evidence-journal.js'],{cwd:path.resolve(__dirname,'../..'),encoding:'utf8',maxBuffer:1024*1024});
 const filename=path.resolve(__dirname,'../src/core/news-evidence-journal.js'),old=new Module(filename,module);old.filename=filename;old.paths=Module._nodeModulePaths(path.dirname(filename));old._compile(oldSource,filename);
 const legacy=old.exports,events=legacy.readJournal(f.root,{now:at});assert.equal(events.length,2);
 const {bodyHash,uncertainty,...input}=events[0].evidence;
 assert.deepEqual(J.normalize(input,{now:at}),legacy.normalize(input,{now:at}));
 const oldView=legacy.queryAt(f.root,{asOf:at,now:at}),metadata=oldView.rows.find(row=>row.evidence.source===C.SOURCE);
 assert.equal(metadata.eligibleForResearchSupport,false);assert.equal(metadata.associated,true);
 assert.equal(legacy.queryAt(f.root,{symbol:'600001',asOf:at,now:at}).total,1);
});
test('new envelope rejects future clocks, invented status and source identity edits even after recomputing its own digest',t=>{
 const f=setup(t);f.run();const original=J.readJournal(f.root,{now:at})[1].evidence;
 for(const change of [body=>{body.observedAt=at+1;},body=>{body.components[0].status='obtained';},body=>{body.primary.symbol='600999';}]){
  const body=JSON.parse(original.body);change(body);body.manifestHash=C.fingerprint(C.stableObservation(body));
  const {bodyHash,uncertainty,...input}=original;
  input.sourceRevisionId=body.manifestHash;input.body=JSON.stringify(body);
  assert.throws(()=>J.appendBatch(f.root,[input],{now:at}),undefined);
 }
});
test('local component availability follows completed actual parsing; changed reads reject rather than becoming a missing receipt',t=>{
 const f=setup(t);f.acquire();
 const parser=require('../src/core/fayo-e3-pdf-pages'),original=parser.parsePdfDocument;
 let childParsed=false;
 parser.parsePdfDocument=function(bytes,receipt){const result=original(bytes,receipt);if(receipt.rawSha256===C.digest(f.child))childParsed=true;return result;};
 try{
  const result=runDocumentCommand('inspect-cninfo-components',f.files,{root:f.root,clock:()=>at+(childParsed?100:0)});
  assert.equal(result.documentComponents.components[0].observedAt,at+100);
  assert.equal(result.documentComponents.observedAt,at+100);
 }finally{parser.parsePdfDocument=original;}
 assert.equal(fs.existsSync(f.root),false);
 const reader=require('../src/core/bounded-evidence-json'),read=reader.readBoundedEvidenceBytes;
 reader.readBoundedEvidenceBytes=function(filename,options){if(filename===path.join(f.dir,f.entry.file)){const error=Error('changed after initial existence');error.code='ENOENT';throw error;}return read(filename,options);};
 try{assert.throws(()=>f.run(),/changed after initial existence/);assert.equal(fs.existsSync(f.root),false);}
 finally{reader.readBoundedEvidenceBytes=read;}
});
test('a same-URL primary replacement invalidates the previous component observation until a new bound acquisition is recorded',t=>{
 const f=setup(t);f.run();const events=J.readJournal(f.root,{now:at}),original=events[0];
 const {bodyHash,uncertainty,...raw}=original.evidence;
 const replacement={...raw,kind:'revised',supersedes:original.eventHash,sourceRevisionId:'a'.repeat(64),
  body:raw.body+'后续修订，明确隔离测试。',receivedAt:at+1000,revisedAt:null};
 const saved=J.appendBatch(f.root,[replacement],{now:at+1000}).results[0];
 const view=J.queryAt(f.root,{symbol:'600001',asOf:at+1000,now:at+1000});
 assert.equal(view.rows[0].eventHash,saved.eventHash);assert.equal(view.rows[0].documentComponents.status,'unknown');
 assert.equal(view.rows[0].documentComponents.reason,'component-observation-not-applicable');
 assert.equal(view.rows[1].documentComponents.status,'unknown');
 assert.equal(J.queryAt(f.root,{symbol:'600001',asOf:at,now:at+1000}).rows[0].documentComponents.status,'partial');
 assert.equal(C.projectDocumentComponents({...view.rows[0],associated:false},events,{asOf:at+1000}).status,'unknown');
});
test('acquisition metadata cannot occupy event candidate slots or anchor an explicit policy declaration',t=>{
 const f=setup(t);f.run();const events=J.readJournal(f.root,{now:at});
 const tracking=require('../src/core/event-candidate-tracking').trackEventCandidates({journalRows:events,workspaceEvents:[],asOf:at});
 assert.equal(tracking.totalEvents,1);assert.equal(tracking.rows.length,1);assert.equal(tracking.rows[0].source,'cninfo-operator-pdf');
 const declaration={id:'synthetic-policy-stage',revision:1,source:C.SOURCE,kind:'stage',newsRef:events[1].eventHash,
  policyId:'synthetic-policy',stage:'announced',effectiveDate:null,recordedAt:at+1,inputOrigin:'explicit-private-import',archiveHash:'b'.repeat(64)};
 const policy=require('../src/core/fayo-policy-macro-study').policyStudy([declaration],events,undefined,{asOf:at+1});
 assert.equal(policy.stages.length,1);assert.equal(policy.stages[0].status,'unbound');assert.equal(policy.stages[0].evidence,null);
});
test('original CLI to editor-only original HTTP exposes actual missing/obtained observations, never public metadata or a write endpoint',{timeout:45000},async t=>{
 const f=setup(t),{createFixture}=require('./helpers/v6-studio-fixture'),app=await createFixture({count:0});
 t.after(()=>app.close());
 const root=path.join(app.tmp,'data/news-evidence');
 const cli=()=>JSON.parse(execFileSync(process.execPath,['scripts/news-evidence.js','import-cninfo-components',...f.files],
  {cwd:app.tmp,env:{...process.env,V6_NEWS_EVIDENCE_DIR:root},encoding:'utf8',maxBuffer:1024*1024}));
 const missing=cli(),endpoint='/api/research/news-evidence?symbol=600001';
 const first=await app.request(endpoint);assert.equal(first.status,200);assert.equal(first.headers['cache-control'],'no-store');
 assert.equal(first.body.result.total,1);assert.equal(first.body.result.rows[0].eventHash,missing.eventHash);
 assert.equal(first.body.result.rows[0].documentComponents.status,'partial');
 f.acquire();const obtained=cli(),latest=await app.request(endpoint);assert.equal(latest.status,200);
 assert.equal(obtained.eventHash,missing.eventHash);assert.equal(latest.body.result.total,1);
 assert.equal(latest.body.result.rows[0].documentComponents.status,'obtained-within-declared-scope');
 assert.equal(latest.body.result.rows[0].documentComponents.evidenceEventHash,obtained.componentEventHash);
 assert.equal(latest.body.result.rows[0].documentComponents.completeSetCertified,false);
 assert.equal(latest.body.result.rows[0].eligibleForResearchSupport,false);
 const originalCutoff=first.body.result.rows[0].recordedAt;
 const historical=await app.request(endpoint+'&asOf='+originalCutoff);assert.equal(historical.status,200);
 assert.equal(historical.body.result.rows[0].documentComponents.status,'partial');
 for(const token of ['',app.viewerToken]){const denied=await app.request(endpoint,'GET',null,token);assert.notEqual(denied.body?.ok,true);assert.equal(denied.raw.includes('documentComponents'),false);}
 assert.equal((await app.request(endpoint,'POST',{})).status,405);
 const state=await app.request('/api/state');assert.equal(state.raw.includes('cninfo-document-components'),false);
 assert.equal(state.raw.includes(obtained.componentEventHash),false);
 const events=J.readJournal(root);assert.equal(events.length,3);assert.equal(events[0].evidence.sourceRevisionId,C.digest(f.primary));
 const auxiliary=path.join(root,'000003.json'),bytes=fs.readFileSync(auxiliary);fs.writeFileSync(auxiliary,'{}');
 const corrupt=await app.request(endpoint);assert.equal(corrupt.status,422);assert.equal(corrupt.body.status,'unknown');
 const corruptHistorical=await app.request(endpoint+'&asOf='+originalCutoff);assert.equal(corruptHistorical.status,422);
 fs.writeFileSync(auxiliary,bytes);assert.equal((await app.request(endpoint)).status,200);
 assert.equal(fs.existsSync(path.join(app.tmp,'paper.json')),false);
 const output=process.env.FAYO_COMPONENTS_QA_DIR;
 if(output){fs.mkdirSync(output,{recursive:true});fs.writeFileSync(path.join(output,'http-sample.json'),JSON.stringify({
  scope:'synthetic generated PDFs via actual CLI/sandbox/original journal/private HTTP; no public company evidence or real phone',
  endpoint,missing:{cli:missing,http:first.body.result},obtained:{cli:obtained,http:latest.body.result},
  privateNoStore:true,viewerAndUnauthenticatedDenied:true,genericHTTPWritesDenied:true,corruptArchiveUnknown:true,realNotificationsSent:0,productionDeployed:false},null,2)+'\n');}
});
