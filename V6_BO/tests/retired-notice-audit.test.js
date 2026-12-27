'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), os=require('node:os');
test('owner history records denied subscription attempts without accepting or storing device secrets',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'private-denials-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const {shortlineJob}=await import('../src/research/shortline/store.mjs');
 const request=(action,guard=()=>true)=>shortlineJob({root,beforeCommit:guard,
    input:{revision:0,action,payload:{endpoint:'private-client-value'}}});
 for(const action of ['notice:key','notice:private-client-value'])
  await assert.rejects(request(action),e=>e.httpStatus===403&&e.message.endsWith('本人私密飞书'));
 const files=fs.readdirSync(root).filter(n=>n.endsWith('.json'));
 assert.ok(files.length>0&&files.every(n=>/^denied-notices-\d{4}-\d\d-\d\d\.json$/.test(n)));
 const rows=files.sort().flatMap(n=>{
  const name=path.join(root,n),raw=fs.readFileSync(name,'utf8');
  assert.equal(fs.statSync(name).mode&0o777,0o600);
  assert.doesNotMatch(raw,/private-client-value/);
  return JSON.parse(raw);
 });
 assert.deepEqual(rows.map(r=>[r.operation,r.status]),[['key',403],['other',403]]);
 const file=path.join(root,files.at(-1)),before=fs.readFileSync(file);
 await assert.rejects(request('notice:subscribe',()=>false),e=>e.httpStatus===403);
 assert.deepEqual(fs.readFileSync(file),before);
 fs.writeFileSync(file,'{"corrupt":true}');
 await assert.rejects(request('notice:key'),e=>e.httpStatus===403&&e.message.includes('未写入'));
 assert.equal(fs.readFileSync(file,'utf8'),'{"corrupt":true}');
});
