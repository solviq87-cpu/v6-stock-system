'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const S=require('../src/core/research-workspace-store');
function setup(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'e1-workspace-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return path.join(dir,'private');}
const append=(root,id,data={value:0},now=Date.now()-1000)=>S.appendEvent(root,'diagnostic',data,{requestId:'e1_record_'+id,now});
function rewrite(file,patch){const {hash,...body}=JSON.parse(fs.readFileSync(file,'utf8'));Object.assign(body,patch);fs.writeFileSync(file,JSON.stringify({...body,hash:S.digest(body)}));}
function afterRead(action){const originalRead=fs.readSync,originalFile=fs.readFileSync;let done=false;
 const call=()=>{if(!done){done=true;action();}};
 fs.readSync=function(...args){const n=originalRead.apply(this,args);if(n>0)call();return n;};
 fs.readFileSync=function(...args){const x=originalFile.apply(this,args);call();return x;};
 return ()=>{fs.readSync=originalRead;fs.readFileSync=originalFile;};
}
test('invalid UTF-8 is not equivalent to a stored replacement character',t=>{
 const root=setup(t);append(root,'utf8',{value:'\ufffd'});const file=path.join(root,'000001.json');
 const raw=fs.readFileSync(file),offset=raw.indexOf(Buffer.from('\ufffd'));assert.ok(offset>=0);
 fs.writeFileSync(file,Buffer.concat([raw.subarray(0,offset),Buffer.from([0xff]),raw.subarray(offset+3)]));
 assert.throws(()=>S.readEvents(root));
});
test('semantic receipt fields remain bound even if a local file is rehashed',t=>{
 for(const [id,patch] of [['revision',{revision:9}],['inputhash',{inputHash:'f'.repeat(64)}],['requestid',{requestId:'x'}]]){
  const root=setup(t);append(root,id);rewrite(path.join(root,'000001.json'),patch);assert.throws(()=>S.readEvents(root),/完整性/);
 }
});
test('a future data cutoff cannot disappear from the append-only chain',t=>{
 const root=setup(t),now=Date.now()-1000;append(root,'future',{},now);const data={asOf:now+1};
 rewrite(path.join(root,'000001.json'),{data,inputHash:S.digest({kind:'diagnostic',data})});
 assert.throws(()=>S.readEvents(root,{asOf:now}),/完整性/);
 assert.throws(()=>append(root,'next',{},now+2),/完整性/);
 assert.equal(fs.existsSync(path.join(root,'000002.json')),false);
});
test('an append during a read cannot certify an incomplete committed prefix',t=>{
 const root=setup(t);append(root,'race');const restore=afterRead(()=>fs.writeFileSync(path.join(root,'000002.json'),'{}',{mode:0o600}));
 try{assert.throws(()=>S.readEvents(root));}finally{restore();}
 assert.equal(fs.existsSync(path.join(root,'000002.json')),true);
});
test('same-size changed evidence is rejected during read, without automatic repair',t=>{
 const root=setup(t);append(root,'mutation',{value:'A'});const file=path.join(root,'000001.json');const raw=fs.readFileSync(file);const altered=Buffer.from(raw.toString().replace('"value":"A"','"value":"B"'));assert.equal(raw.length,altered.length);
 const restore=afterRead(()=>fs.writeFileSync(file,altered));
 try{assert.throws(()=>S.readEvents(root));}finally{restore();}
 assert.deepEqual(fs.readFileSync(file),altered);
});
test('normal append, exact replay, historical cutoff and distinct preset revisions are preserved',t=>{
 const root=setup(t),now=Date.now()-1000,a=append(root,'valid',{value:0,missing:null},now);
 assert.equal(append(root,'valid',{missing:null,value:0},now).reused,true);
 S.appendEvent(root,'preset',{name:'a'},{requestId:'e1_preset_01',now,expectedRevision:0});
 S.appendEvent(root,'preset',{name:'b'},{requestId:'e1_preset_02',now,expectedRevision:0});
 S.appendEvent(root,'preset',{name:'a',value:1},{requestId:'e1_preset_03',now:now+1,expectedRevision:1});
 const rows=S.readEvents(root);assert.equal(rows.length,4);assert.equal(rows[0].hash,a.hash);assert.equal(rows[0].data.value,0);assert.equal(rows[0].data.missing,null);
 assert.deepEqual(rows.map(e=>e.revision),[1,1,1,2]);assert.equal(S.readEvents(root,{asOf:now}).length,3);
});
