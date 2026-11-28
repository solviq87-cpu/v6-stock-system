'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const installer=process.env.V6_TEST_NODE_INSTALLER||path.resolve(__dirname,'../deploy/windows-host/install-node.sh');
function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'v6-offline-node-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const home=path.join(root,'home'),bin=path.join(root,'bin'),marker=path.join(root,'network-attempt');fs.mkdirSync(home);fs.mkdirSync(bin);
 const write=(name,body)=>fs.writeFileSync(path.join(bin,name),body,{mode:0o755});
 write('node','#!/bin/sh\nexit 1\n');
 write('curl','#!/bin/sh\nprintf attempted > "$V6_TEST_NETWORK_MARKER"\nexit 19\n');
 function run(artifact){const r=spawnSync('bash',[installer],{encoding:'utf8',timeout:15000,env:{...process.env,HOME:home,PATH:bin+':'+process.env.PATH,V6_NODE_OFFLINE_ARCHIVE:artifact,V6_TEST_NETWORK_MARKER:marker}});assert.ifError(r.error);return r;}
 function verify(r,reason){assert.notEqual(r.status,0);assert.match(r.stderr,reason);assert.equal(fs.existsSync(marker),false);assert.equal(fs.existsSync(path.join(home,'.local/bin/node')),false);assert.equal(fs.existsSync(path.join(home,'.local/share/tian-shu-node')),false);}
 return {root,home,bin,marker,write,run,verify};
}
test('explicit offline prerequisite rejects a wrong digest before extraction or installation',t=>{
 const f=fixture(t),file=path.join(f.root,'invalid.tar.xz');fs.writeFileSync(file,'fixture is not the pinned Node distribution');
 f.verify(f.run(file),/node-download-checksum-mismatch/);
});
test('missing, empty, symlink and oversized offline artifacts fail closed without online fallback',t=>{
 const f=fixture(t),file=path.join(f.root,'empty'),link=path.join(f.root,'link'),large=path.join(f.root,'large');fs.writeFileSync(file,'');fs.symlinkSync(file,link);
 const fd=fs.openSync(large,'w');try{fs.ftruncateSync(fd,64*1024*1024+1);}finally{fs.closeSync(fd);}
 for(const artifact of ['',path.join(f.root,'missing'),file,link,large])f.verify(f.run(artifact),/node-offline-artifact-unavailable-or-unsafe/);
});
test('an already compatible Node runtime is preserved in explicit offline mode',t=>{
 const f=fixture(t);f.write('node','#!/bin/sh\nexit 0\n');const r=f.run(path.join(f.root,'missing'));
 assert.equal(r.status,0,r.stderr);assert.match(r.stdout,/node-already-available/);assert.equal(fs.existsSync(f.marker),false);
});
