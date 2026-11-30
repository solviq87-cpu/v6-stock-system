'use strict';

// All approvals here are isolated fixtures. No committed config or production
// review is created. Exercise the original private config store and real
// server callback using a temporary directory.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {createRequire}=require('node:module');
const {readApprovedAssistantTimingPolicies:read}=require('../src/server/assistant-approved-timing');
const {preparePrincipalIdentity}=require('../src/server/assistant-principal-identity');
const {openUserConfigStore}=require('../src/server/user-config-store');
const AT=Date.parse('2026-11-30T08:50:00+08:00');
const digest=value=>'sha256:'+crypto.createHash('sha256').update(value).digest('hex');
const context={now:AT,ruleVersion:digest('isolated-rule'),ruleSetVersion:'isolated-v1'};
const FIELD='investmentAssistantTimingApprovals';
function fixture(){
  const ids=['11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222'];
  const identity=preparePrincipalIdentity(null,{verifiedAction:'initial-setup',verifiedAt:AT-1000,
    verify:()=>true,randomUUID:()=>ids.shift()}).identity;
  const access={identity};
  const policy={status:'approved',approvalRef:digest('isolated-approval'),approvedAt:AT-100,
    validUntil:AT+100,maxAgeMs:12000};
  const raw={schemaVersion:1,ruleVersion:context.ruleVersion,ruleSetVersion:context.ruleSetVersion,
    principalId:identity.principalId,systemId:identity.systemId,identityRevision:identity.revision,
    policies:{report:policy}};
  return {access,raw,opts:{...context,access}};
}
test('only explicit current approved purposes are projected, without inventing another TTL',()=>{
  const f=fixture();
  assert.deepEqual(read(undefined,f.opts),{});
  assert.equal(read(null,f.opts),null);
  assert.equal(read(f.raw,{...f.opts,access:{}}),null);
  const result=read(f.raw,f.opts);
  assert.deepEqual(result,{report:{maxAgeMs:12000}});
  assert.ok(Object.isFrozen(result)&&Object.isFrozen(result.report));
  assert.equal(JSON.stringify(result).includes('approvalRef'),false);
  assert.deepEqual(read({...f.raw,policies:{...f.raw.policies,news_digest:{...f.raw.policies.report,
    status:'revoked'},risk_alert:{...f.raw.policies.report,validUntil:AT}}},f.opts),result);
  assert.deepEqual(read(f.raw,{...f.opts,now:AT+100}),{});
});
test('fixture, identity, rule version, time and approval corruption are rejected',()=>{
  for(const change of [
    raw=>{raw.fixtureOnly=true;},raw=>{raw.policies.report.fixtureOnly=true;},
    raw=>{raw.principalId='another-user';},raw=>{raw.systemId='another-system';},
    raw=>{raw.identityRevision++;},raw=>{raw.ruleVersion=digest('other');},
    raw=>{raw.ruleSetVersion='other';},raw=>{raw.policies.execution_hint={...raw.policies.report};},
    raw=>{raw.policies.report.approvalRef='not-an-approval-digest';},
    raw=>{raw.policies.report.approvedAt=AT+1;},raw=>{raw.policies.report.approvedAt=AT-1001;},
    raw=>{raw.policies.report.validUntil=raw.policies.report.approvedAt;},
    raw=>{raw.policies.report.maxAgeMs=0;},raw=>{raw.policies.report.maxAgeMs=1.5;},
    raw=>{raw.policies.report.status='unknown';}
  ]){
    const f=fixture();change(f.raw);assert.equal(read(f.raw,f.opts),null);
  }
  const f=fixture();Object.defineProperty(f.raw.policies.report,'approvalRef',{enumerable:true,get(){
    assert.fail('approval readers must not execute getters');
  }});
  assert.equal(read(f.raw,f.opts),null);
});
test('the original verified store exposes only a detached copy of the selected private field',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-approved-timing-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'config.json'),f=fixture();
  const initial={[FIELD]:f.raw,userSettingsRevision:2,other:'private-unrelated-value'};
  fs.writeFileSync(file,JSON.stringify(initial),{mode:0o600});
  const store=openUserConfigStore(file,file);
  const selected=store.readVerifiedField(FIELD);
  assert.equal(selected.revision,2);assert.equal(Object.hasOwn(selected,'other'),false);
  selected.value.policies.report.maxAgeMs=1;
  assert.deepEqual(read(store.readVerifiedField(FIELD).value,f.opts),{report:{maxAgeMs:12000}});
  const next={...initial,[FIELD]:{...f.raw,policies:{report:{...f.raw.policies.report,status:'revoked'}}}};
  assert.equal(store.persist(next,2),3);
  assert.deepEqual(read(store.readVerifiedField(FIELD).value,f.opts),{});
  const restarted=openUserConfigStore(file,file);
  assert.deepEqual(read(restarted.readVerifiedField(FIELD).value,f.opts),{});
  fs.writeFileSync(file,JSON.stringify(initial));
  assert.throws(()=>store.readVerifiedField(FIELD),{code:'CONFIG_UNAVAILABLE'});
});
test('the production server callback reads the original store and refuses authority changes',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-approved-timing-server-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const f=fixture(),file=path.join(dir,'config.json');
  fs.writeFileSync(file,JSON.stringify({[FIELD]:f.raw,userSettingsRevision:1}),{mode:0o600});
  const store=openUserConfigStore(file,file);
  const serverFile=path.resolve(__dirname,'../server.js'),source=fs.readFileSync(serverFile,'utf8');
  const start=source.indexOf('function readInvestmentAssistantTimingPolicies(');
  const end=source.indexOf('\n}',start);
  assert.ok(start>=0&&end>start);
  assert.match(source,/timingPolicies:readInvestmentAssistantTimingPolicies/);
  const create=new Function('require','userConfigStore','accessSecret',source.slice(start,end+2)+'\nreturn readInvestmentAssistantTimingPolicies;');
  const serverRequire=createRequire(serverFile);
  assert.deepEqual(create(serverRequire,store,f.access)(context),{report:{maxAgeMs:12000}});
  assert.equal(create(serverRequire,store,{})(context),null);
  assert.equal(create(serverRequire,{...store,verify:()=>2},f.access)(context),null);
  fs.writeFileSync(file,'{}');
  assert.equal(create(serverRequire,store,f.access)(context),null);
});
