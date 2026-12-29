'use strict';
// The two versions are disjoint. Current bytes must satisfy the new contract.
// Only the historical assertions consume materialized, verified Git blobs.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {FROZEN,CANDIDATE} = require('../src/core/wb129-architecture-audit.cjs');
const {diagnosticImplementationManifest,SEEDS} = require('../src/core/evolution-diagnostic-version');
const {buildSignalRuleSourceManifest} = require('../src/core/signal-rule-manifest');
const current = path.resolve(__dirname,'..');
const original = '181e14e3e1db80d2a77c1abe603303ed328f5272';
const previousServer = 'f578fef289f06e00642ceab9d01ce0556dc0084a6e1ee158af43c9a5350accd3';
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const git = (args,input) => execFileSync('git',['--no-replace-objects',...args],{
  cwd:path.dirname(current),input,maxBuffer:128*1024*1024,env:{...process.env,GIT_NO_LAZY_FETCH:'1'}
});
let originalRoot;
function materialize(revision){
  const files=[];
  // Materialize all permissible *source* inputs, not a subset obtained from
  // the expected closure. No account data or files from other Git revisions.
  for(const record of git(['ls-tree','-rz',revision,'--','V6_BO']).toString().split('\0')){
    if(!record)continue;
    const m=/^100(?:644|755) blob ([a-f0-9]{40})\tV6_BO\/(.+)$/.exec(record);
    if(!m)continue;
    const [,id,name]=m;
    if(name.split('/').some(s=>['','..','.','data','node_modules','tests','.git','secrets'].includes(s))||name.includes('\\'))continue;
    if(!(/\.(?:js|cjs|mjs)$/.test(name)&&(!name.includes('/')||/^(?:src|scripts|public\/nova)\//.test(name))||
         /^(?:strategies|config|public\/nova)\/.+\.json$/.test(name)&&!/(?:\.local\.|secret|credential|access-token)/i.test(name)||
         ['package.json','package-lock.json','src/core/shortline-factor-catalog.json'].includes(name)))continue;
    files.push({id,name});
  }
  assert.ok(files.length>FROZEN.diagnosticFiles);
  const blobs=git(['cat-file','--batch'],files.map(({id})=>id+'\n').join(''));
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-wb129-source-'));
  process.once('exit',()=>fs.rmSync(temp,{recursive:true,force:true}));
  const root=path.join(temp,'V6_BO');
  let offset=0;
  for(const {id,name} of files){
    const nl=blobs.indexOf(10,offset);
    const [object,kind,size]=blobs.toString('ascii',offset,nl).split(' ');
    assert.equal(object,id);assert.equal(kind,'blob');assert.match(size,/^\d+$/);
    const bytes=blobs.subarray(nl+1,nl+1+Number(size));
    assert.equal(bytes.length,Number(size));
    assert.equal(crypto.createHash('sha1').update('blob '+size+'\0').update(bytes).digest('hex'),id,name);
    offset=nl+bytes.length+2;
    assert.equal(blobs[offset-1],10);
    const target=path.join(root,name);
    fs.mkdirSync(path.dirname(target),{recursive:true,mode:0o700});
    fs.writeFileSync(target,bytes,{flag:'wx',mode:0o400});
  }
  assert.equal(offset,blobs.length);
  return root;
}
function beforePickDayBinding(){
  const root=materialize('72539400fd016c3fbb8112fe151789719ee5a2a9');
  const raw=fs.readFileSync(path.join(root,'src/core/daily-pick-review.js'));
  assert.equal(sha(raw),'8e3376dcba8fdc3be95c408fe4ec5c9efe3767618e0cfa34cc463779e1fdadce');
  const archive=path.join(current,'docs/validation/digital-twin-20261211/source-continuity-1151-pick-day',sha(raw)+'.js.gz');
  assert.deepEqual(require('node:zlib').gunzipSync(fs.readFileSync(archive)),raw);
  return root;
}
function previousPublication(){
  const root=materialize('a628854fbd9c4b06a0e1733a47354db061d516ec');
  const bytes=fs.readFileSync(path.join(root,'src/core/daily-pick-review.js'));
  assert.equal(sha(bytes),'449f81b26ebe7be349f08b7bc0320eef2d49153208310689b81c3df68403922b');
  const saved=path.join(current,'docs/validation/digital-twin-20261211/source-continuity-1151-observation',sha(bytes)+'.js.gz');
  assert.deepEqual(require('node:zlib').gunzipSync(fs.readFileSync(saved)),bytes);
  return root;
}
function historicalRoot(){
  if(originalRoot)return originalRoot;
  const root=materialize(original);
  for(const file of ['factor-candidate-prereg.js','evolution-diagnostic-version.js','research-workspace.js','signal-rule-manifest.js']){
    const live=fs.readFileSync(path.join(current,'src/core',file));
    const previous=fs.readFileSync(path.join(root,'src/core',file));
    if(file==='research-workspace.js'){
      // archiveReceipt changed. Pin both entire files AND the unchanged list.
      assert.equal(sha(previous),'b1d1ee4f2adf73acd1fd84dbee71316fda13e8acdbe774669ac98999439036f8');
      assert.equal(sha(live),'ea985f85607fe5a108816202f95dfcdbcf02a11568244aedbe47be94efc8e6e5');
      const list=bytes=>bytes.toString().match(/const files=\[([\s\S]*?)\];/)[1];
      assert.equal(list(live),list(previous));
      assert.equal(list(live).split(',').filter(Boolean).length,24);
    }else assert.deepEqual(live,previous,file);
  }
  originalRoot=root;
  return root;
}
function verify(diagnostic,signal,pin,server){
  assert.equal(diagnostic.files.length,pin.diagnosticFiles);
  assert.equal(diagnostic.fingerprint,pin.diagnosticFingerprint);
  assert.equal(signal.files.length,pin.signalFiles);
  assert.equal(signal.status,'complete');
  assert.ok(signal.files.every(f=>f.status==='known'));
  assert.equal(signal.fingerprint,pin.signalFingerprint);
  assert.equal(signal.files.find(f=>f.path==='server.js').sha256,server);
  assert.equal(SEEDS.length,pin.seeds);
}
function verifyCurrent(diagnostic=diagnosticImplementationManifest({root:current}),signal=buildSignalRuleSourceManifest(current)){
  verify(diagnostic,signal,CANDIDATE,CANDIDATE.serverSha256);
  return {diagnostic,signal,root:current};
}
function historical(){
  const root=historicalRoot();
  const diagnostic=diagnosticImplementationManifest({root});
  const signal=buildSignalRuleSourceManifest(root);
  verify(diagnostic,signal,FROZEN,previousServer);
  return {root,diagnostic,signal};
}
module.exports={original,previousServer,sha,git,verifyCurrent,historical,current,CANDIDATE,previousPublication,beforePickDayBinding};
