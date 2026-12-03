'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),crypto=require('node:crypto');
const {execFileSync}=require('node:child_process'),{setTimeout:delay}=require('node:timers/promises');
const root=path.resolve(process.argv[2]),out=path.resolve(process.argv[3]),hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const injection=`
const originalShortlineJobs=require('./src/server/research-workspace-job'),unmodifiedShortlineJob=originalShortlineJobs.runWorkspaceJob;
originalShortlineJobs.runWorkspaceJob=async function(payload,...options){
 if(payload.action==='shortline'&&payload.input?.action==='learn:decision'){
  fs.writeFileSync(path.join(__dirname,'shortline-approval-pending.json'),JSON.stringify({action:payload.input.action,revision:payload.input.revision}));
  await new Promise(resolve=>{const timer=setInterval(()=>{if(fs.existsSync(path.join(__dirname,'shortline-approval-release'))){clearInterval(timer);resolve();}},5);});
 }
 return unmodifiedShortlineJob.call(this,payload,...options);
};
`;
(async()=>{
 const {createFixture}=require(path.join(root,'V6_BO/tests/helpers/v6-studio-fixture'));let f;
 fs.mkdirSync(out,{recursive:true});
 try{
  const source=fs.readFileSync(path.join(root,'V6_BO/server.js'),'utf8'),anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';assert.equal(source.split(anchor).length,2);
  f=await createFixture({count:1,serverSource:source.replace(anchor,anchor+injection)});
  const originalTest=fs.readFileSync(path.join(root,'V6_BO/tests/shortline-preflight-integration.test.js'),'utf8');
  const take=name=>{const i=originalTest.indexOf('function '+name+'('),j=originalTest.indexOf('\n}\n',i)+2;assert.ok(i>=0&&j>i);return originalTest.slice(i,j);};
  const arrays=/^const defaultArrays=([^;]+);/m.exec(originalTest)[1],context=vm.createContext({fs,path,Date,createHash:crypto.createHash});
  vm.runInContext('const defaultArrays='+arrays+';\n'+take('migratedTrades')+'\n'+take('writeLegacyTrades')+'\nglobalThis.seed=writeLegacyTrades;globalThis.rows=migratedTrades;',context);
  const archive=path.join(f.tmp,'data','shortline-research');fs.mkdirSync(archive,{recursive:true,mode:0o700});context.seed(archive,context.rows());
  const created=await f.request('/api/research/shortline','POST',{revision:1,action:'learn:candidate',payload:{}});assert.equal(created.body.ok,true,JSON.stringify(created.body));
  const candidate=created.body.result;assert.equal(candidate.status,'待人工审批');assert.ok(candidate.steps.every(s=>s.status==='通过'));assert.equal(created.body.state.versions.length,0);
  const owner=await f.request('/api/lock/unlock','POST',{role:'edit',password:f.password,fp:'isolated-revocation-owner',name:'isolated owner'},'');assert.ok(owner.body.token,'independent synthetic editor owner');
  const file=path.join(archive,'research.json'),before=fs.readFileSync(file),approval=f.request('/api/research/shortline','POST',{revision:created.body.state.revision,action:'learn:decision',payload:{id:candidate.id,decision:'approve',reviewer:'隔离验收',reason:'核验撤权后原审批提交'}},f.token);
  const marker=path.join(f.tmp,'shortline-approval-pending.json');for(let i=0;i<100&&!fs.existsSync(marker);i++)await delay(10);assert.ok(fs.existsSync(marker),'actual HTTP request paused before original worker');
  const revoked=await f.request('/api/lock/revoke','POST',{id:hash(f.deviceToken)},owner.body.token);assert.equal(revoked.body.ok,true);assert.equal(revoked.body.revoked,1);
  const denial=await f.request('/api/research/shortline','GET',null,f.token);assert.notEqual(denial.body.ok,true,'a new request from revoked old device is denied');
  fs.writeFileSync(path.join(f.tmp,'shortline-approval-release'),'release');
  const completed=await approval,after=fs.readFileSync(file),current=await f.request('/api/research/shortline','GET',null,owner.body.token);
  const result={sourceSha:execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),sourceStatus:execFileSync('git',['-C',root,'status','--porcelain'],{encoding:'utf8'}).trim(),node:process.version,synthetic:true,actualOriginalHTTP:true,originalCandidateGates:candidate.steps.map(s=>({name:s.name,status:s.status})),versionsBefore:0,revokedDeviceCount:revoked.body.revoked,newRevokedRequest:{http:denial.status,ok:denial.body.ok??null,locked:denial.body.locked??null},inflightApproval:{http:completed.status,ok:completed.body.ok??null,version:completed.body.result?.number??null,authorizedRole:completed.body.state?.candidates?.find(c=>c.id===candidate.id)?.decision?.authorizedRole??null},versionsAfter:current.body.state?.versions.length,oldArchiveHash:hash(before),newArchiveHash:hash(after),archiveChanged:!before.equals(after),externalMessages:0,realTransactions:0,scope:'disposable original full server HTTP, original real worker and original persisted learning candidate/approval; delay only before worker to expose revocation race; real credentials/accounts untouched'};
  fs.writeFileSync(path.join(out,'shortline-revocation-oracle.json'),JSON.stringify(result,null,2)+'\n');
  assert.equal(completed.status,403);assert.equal(completed.body.ok,false);assert.equal(before.equals(after),true);assert.equal(current.body.state.versions.length,0);
  const validApproval=await f.request('/api/research/shortline','POST',{revision:current.body.state.revision,action:'learn:decision',payload:{id:candidate.id,decision:'approve',reviewer:'隔离合法对照',reason:'原五关通过后的合法编辑审批'}},owner.body.token);
  assert.equal(validApproval.status,200,JSON.stringify(validApproval.body));assert.equal(validApproval.body.ok,true);assert.equal(validApproval.body.state.versions.length,1);
  result.authorizedPositiveControl={http:validApproval.status,ok:validApproval.body.ok,versions:validApproval.body.state.versions.length};
  fs.writeFileSync(path.join(out,'shortline-revocation-oracle.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2));
 }finally{if(f){fs.writeFileSync(path.join(f.tmp,'shortline-approval-release'),'release');await f.close();}}
})().catch(e=>{console.error(e);process.exitCode=1;});
