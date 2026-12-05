'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const M=require('../scripts/skills-manager');
const config=require('../config/intelligence-skills.json');
const {registeredSourceRows}=require('../src/core/data-source-lineage');
const reviewed=config.candidates.filter(c=>c.localReferenceReview);
const rows=registeredSourceRows();
const clones=()=>JSON.parse(JSON.stringify(config));
test('ten original reference items retain exact source and native receipt identities without execution authority',()=>{
 const report=M.run(['verify']);assert.equal(report.candidateCount,51);
 assert.equal(report.referenceReviewRecordedCount,reviewed.length);
 const hashes=new Map();
 for(const c of reviewed)for(const f of c.localReferenceReview.files)if(!hashes.has(f.path))hashes.set(f.path,M.readReferenceBlob(path.resolve(__dirname,'..'),f.path));
 for(const c of report.candidates.filter(c=>c.localReferenceReview)){
  const matches=c.localReferenceReview.files.filter(f=>hashes.get(f.path)===f.blobSha).length;
  assert.equal(c.localReferenceEvidence.matchingFiles,matches);
  assert.equal(c.localReferenceEvidence.status,matches===c.localReferenceReview.files.length?'reference-files-match':'reference-files-changed-or-unavailable');
  assert.equal(c.status,'REFERENCE_ONLY');assert.equal(c.localReferenceEvidence.externalApproved,false);assert.equal(c.localReferenceEvidence.currentTreeTested,false);
  for(const k of ['runtimeVerified','productionEnableAllowed','externalInstallAllowed','externalCallAllowed','dataEntitlementVerified','dependencyChainVerified'])assert.equal(c[k],false,k);
 }
 assert.deepEqual(report.plannedInstalls,[]);assert.deepEqual(report.plannedExternalCalls,[]);assert.deepEqual(report.plannedEnables,[]);
});
test('recorded reference receipts require a reader and changed shared files invalidate all dependent views',()=>{
 const hashes=new Map(reviewed.flatMap(c=>c.localReferenceReview.files).map(f=>[f.path,f.blobSha]));
 const before=M.inventoryReport(config,rows,{},()=>true);assert.equal(before.referenceReviewFileMatchCount,0);
 const good=M.inventoryReport(config,rows,{},()=>true,'verify',p=>hashes.get(p));assert.equal(good.referenceReviewFileMatchCount,reviewed.length);
 const shared='src/core/paper-replay.js',affected=reviewed.filter(c=>c.localReferenceReview.files.some(f=>f.path===shared)).length;
 const changed=M.inventoryReport(config,rows,{},()=>true,'verify',p=>p===shared?'0'.repeat(40):hashes.get(p));
 assert.equal(changed.referenceReviewFileMatchCount,reviewed.length-affected);
 assert.equal(M.inventoryReport(config,rows,{},()=>true,'verify',()=>{throw Error('unavailable')}).referenceReviewFileMatchCount,0);
});
test('reference evidence cannot admit private paths, fabricated approval, skipped tests, duplicate identity or malformed references',()=>{
 for(const mutate of [
  r=>r.files[0].path='src/core/../server/test.js',r=>r.files[0].path='config.json',r=>r.files.push({...r.files[0]}),
  r=>r.files[0].blobSha='x'.repeat(40),r=>r.checks[0].testPath='tests/unrelated.test.js',r=>r.checks.push({...r.checks[0]}),
  r=>r.checks[0].title+=' # SKIP',r=>r.externalApproved=true,r=>r.ciHead='dev',r=>r.workflowRunId=-1
 ]){const c=clones();mutate(c.candidates.find(x=>x.localReferenceReview).localReferenceReview);assert.throws(()=>M.validateInventory(c,rows),/Invalid local reference/);}
 const invalid=clones();invalid.candidates.find(x=>x.localReferenceReview).policy='source-pending';assert.throws(()=>M.validateInventory(invalid,rows),/Invalid local reference/);
});
test('reference blob reader uses real byte identity, bounds reads and refuses unsafe paths or symlinks',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-ref-evidence-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const folder=path.join(root,'src','core');fs.mkdirSync(folder,{recursive:true});const name='src/core/verified.js',file=path.join(root,name);
 const bytes=Buffer.from('original source bytes 中文\n');fs.writeFileSync(file,bytes);
 const expected=crypto.createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
 assert.equal(M.readReferenceBlob(root,name),expected);
 fs.appendFileSync(file,'changed');assert.notEqual(M.readReferenceBlob(root,name),expected);
 assert.equal(M.readReferenceBlob(root,'src/core/../../secret.js'),null);assert.equal(M.readReferenceBlob(root,'config.json'),null);
 assert.equal(M.readReferenceBlob(root,'src/core/missing.js'),null);
 fs.truncateSync(file,4*1024*1024+1);assert.equal(M.readReferenceBlob(root,name),null);
 fs.writeFileSync(file,bytes);
 try{fs.symlinkSync(file,path.join(folder,'linked.js'));assert.equal(M.readReferenceBlob(root,'src/core/linked.js'),null);}catch(e){if(!['EPERM','EACCES','ENOSYS'].includes(e.code))throw e;}
});
