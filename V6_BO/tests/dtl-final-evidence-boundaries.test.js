'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {loadDataFactorIncrement80j:load,FINAL_EVALUATION_ARTIFACT_ALLOWLIST:allow}=require('../src/core/final-evaluation-artifacts');
const {projectRunEvidenceTraceability:trace}=require('../src/core/acceptance-ledger-validator');
test('80.j rechecks actual bytes after same-size replacement with restored timestamp',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dtl-80j-bytes-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const entry of allow){const dst=path.join(dir,entry.path);fs.mkdirSync(path.dirname(dst),{recursive:true});fs.copyFileSync(path.resolve(__dirname,'../..',entry.path),dst);}
 const target=path.join(dir,allow[0].path);fs.utimesSync(target,1700000000,1700000000);
 assert.equal(load(undefined,{rootDir:dir}).status,'formed-with-gaps');
 const file=path.join(dir,allow[0].path),st=fs.statSync(file),bytes=fs.readFileSync(file);bytes[0]=bytes[0]===123?91:123;fs.writeFileSync(file,bytes);fs.utimesSync(file,st.atime,st.mtime);
 assert.equal(load(undefined,{rootDir:dir}).status,'unknown');
});
test('80.p a self-reported hash with no original artifact is not traceable',()=>{
 const r=trace({declaredConditionIds:['80.a'],evidence:[{conditionId:'80.a',runId:'r',entryPoint:'original/cli',scope:'limited',evidenceHash:'a'.repeat(64),reportOnly:false}]});
 assert.equal(r.traceable,0);assert.equal(r.completeness,'incomplete');
});
test('80.p actual bounded artifact bytes bind run, condition, entry point and scope',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dtl-80p-bytes-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const evidencePath='V6_BO/docs/validation/digital-twin-20261211/isolated-trace.json',file=path.join(dir,evidencePath);
 fs.mkdirSync(path.dirname(file),{recursive:true});
 const artifact={conditionId:'80.a',runId:'r',entryPoint:'original/cli',scope:'limited',reportOnly:false,execution:{exitCode:0}};
 const bytes=Buffer.from(JSON.stringify(artifact));fs.writeFileSync(file,bytes);
 const evidence={...artifact,evidencePath,evidenceHash:crypto.createHash('sha256').update(bytes).digest('hex')};
 assert.equal(trace({declaredConditionIds:['80.a'],evidence:[evidence],artifactRoot:dir}).traceable,1);
 artifact.runId='other';fs.writeFileSync(file,JSON.stringify(artifact));
 assert.equal(trace({declaredConditionIds:['80.a'],evidence:[evidence],artifactRoot:dir}).traceable,0);
});
