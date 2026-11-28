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
 write('uname','#!/bin/sh\nprintf x86_64\n');
 write('curl','#!/bin/sh\nprintf attempted > "$V6_TEST_NETWORK_MARKER"\nexit 19\n');
 const archive='node-v22.23.5-linux-x64.tar.xz';
 function run(directory){const r=spawnSync('bash',[installer,'--offline-dir',directory],{encoding:'utf8',timeout:15000,env:{...process.env,HOME:home,PATH:bin+':'+process.env.PATH,V6_TEST_NETWORK_MARKER:marker}});assert.ifError(r.error);return r;}
 function verify(r){assert.notEqual(r.status,0);assert.equal(fs.existsSync(marker),false);assert.equal(fs.existsSync(path.join(home,'.local/bin/node')),false);assert.equal(fs.existsSync(path.join(home,'.local/share/tian-shu-node')),false);}
 return {root,home,bin,marker,write,run,verify,archive};
}
test('explicit offline prerequisite rejects a wrong digest even with the pinned manifest declaration',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.root,f.archive),'fixture is not the pinned Node distribution');
 fs.writeFileSync(path.join(f.root,'SHASUMS256.txt'),'cdeb8670a0c81f51b4dc4ac61919f9b1ad917b304bf8221eb939570663d240f8  '+f.archive+'\n');
 const r=f.run(f.root);f.verify(r);assert.match(r.stderr,/node-download-checksum-mismatch/);
});
test('missing, empty, symlink and oversized offline artifacts fail closed without online fallback',t=>{
 const f=fixture(t),file=path.join(f.root,f.archive);f.verify(f.run(path.join(f.root,'missing')));
 fs.writeFileSync(file,'');f.verify(f.run(f.root));fs.unlinkSync(file);
 const empty=path.join(f.root,'empty');fs.writeFileSync(empty,'');fs.symlinkSync(empty,file);f.verify(f.run(f.root));fs.unlinkSync(file);
 const fd=fs.openSync(file,'w');try{fs.ftruncateSync(fd,64*1024*1024+1);}finally{fs.closeSync(fd);}f.verify(f.run(f.root));
});
test('an already compatible Node runtime is preserved in explicit offline mode',t=>{
 const f=fixture(t);f.write('node','#!/bin/sh\nexit 0\n');const r=f.run(path.join(f.root,'missing'));
 assert.equal(r.status,0,r.stderr);assert.match(r.stdout,/node-already-available/);assert.equal(fs.existsSync(f.marker),false);
});
