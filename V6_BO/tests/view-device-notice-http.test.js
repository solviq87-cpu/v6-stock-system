'use strict';

const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createFixture}=require('./helpers/v6-studio-fixture');

test('actual isolated device HTTP rejects processed/expired approvals and retains original one-time pickup',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'view-device-clock-')),clockFile=path.join(dir,'clock');
  let now=Date.now();fs.writeFileSync(clockFile,String(now));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const app=await createFixture({count:0,clockFile});t.after(()=>app.close());const editor=app.deviceToken;
  const request=async fp=>{
    const result=await app.request('/api/lock/unlock','POST',{role:'view',password:app.password+'-viewer',fp,name:'isolated device'},'');
    assert.equal(result.body.ok,true);assert.equal(result.body.pending,true);return result.body.req;
  };
  const decide=async(req,allow)=>(await app.request('/api/lock/pending-approve','POST',{req,allow},editor)).body;
  const pick=async req=>(await app.request('/api/lock/pending-status?req='+req,'GET',null,'')).body;
  const deviceCount=async()=>(await app.request('/api/lock/devices','GET',null,editor)).body.items.filter(row=>row.role==='view').length;
  const denied=await request('denied-case'),before=await deviceCount();
  assert.equal((await decide(denied,false)).state,'denied');assert.equal((await decide(denied,true)).ok,false);
  assert.equal(await deviceCount(),before);assert.equal((await pick(denied)).state,'denied');
  // The original rejection cooldown remains. Advance beyond it without touching
  // private production state or relying on the maintenance timer.
  now+=1800001;fs.writeFileSync(clockFile,String(now));
  const repeated=await request('repeat-case');assert.equal((await decide(repeated,true)).ok,true);
  const once=await deviceCount();assert.equal((await decide(repeated,true)).ok,false);assert.equal(await deviceCount(),once);
  const accepted=await pick(repeated);assert.equal(accepted.ok,true);assert.equal(accepted.role,'view');
  assert.equal((await pick(repeated)).state,'gone');
  const expired=await request('expiry-case'),count=await deviceCount();now+=86400000;fs.writeFileSync(clockFile,String(now));
  assert.equal((await decide(expired,true)).ok,false);assert.equal(await deviceCount(),count);assert.equal((await pick(expired)).state,'gone');
  t.diagnostic('real isolated HTTP; no external gateway; rejected and repeated approval stay closed; exact 24h expiry enforced');
});
