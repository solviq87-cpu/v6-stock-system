'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {createPrivateMailboxFixture}=require('./helpers/v6-private-mailbox-fixture');

test('FN065 FN066 command reader checks the entire pending batch on each read',async t=>{
 const token=crypto.randomBytes(32).toString('hex');
 const id=crypto.createHash('sha256').update(token).digest('hex');
 const f=await createPrivateMailboxFixture({seedDevices:{[id]:{role:'edit',fp:'FPUB_SYNC02'}}});
 t.after(()=>f.close());
 const queue=path.join(f.tmp,'release_command.d');
 fs.mkdirSync(queue,{recursive:true});
 const read=async()=> (await f.request('/api/release/command','GET',null,token)).body;
 const command=(id,at,files)=>fs.writeFileSync(path.join(queue,id+'.json'),JSON.stringify({id,at,files,status:'pending'}));
 const inbox=rows=>fs.writeFileSync(path.join(f.tmp,'release_box_sync.json'),JSON.stringify({at:Date.now(),requests:rows}));
 const first={file:'qa-first.md',status:'pending'},second={file:'qa-second.md',status:'pending'},third={file:'qa-third.md',status:'pending'};
 command('CMD-first',1,[first.file,second.file]);
 command('CMD-third',2,[third.file]);
 const snapshot=()=>fs.readdirSync(queue).sort().map(name=>fs.readFileSync(path.join(queue,name),'utf8'));
 const before=snapshot();
 inbox([first,second,third]);
 const ok=await read();
 assert.equal(ok.id,'CMD-first');assert.equal(ok.queue,2);
 for(const row of [{...second,status:'confirmed'},{...second,statusConflict:true},null]){
  inbox([first,row,third].filter(Boolean));
  const remaining=await read();
  assert.equal(remaining.id,'CMD-third');
  assert.equal(remaining.queue,1);
  inbox([first,row].filter(Boolean));
  const held=await read();
  assert.equal(held.pending,false);assert.equal(held.status,'needs-review');
  assert.equal(held.files,undefined);
 }
 inbox([first,second,third,first]);
 assert.equal((await read()).ok,false);
 assert.deepEqual(snapshot(),before);
});
