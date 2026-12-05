'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {packArchiveBytes,restoreArchiveBytes,MIN_PART_BYTES,MAX_SOURCE_BYTES}=require('../src/research/shortline-archive-byte-pack');
const {splitArchive,restoreArchive}=require('../src/research/shortline-archive-shards');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const rejects=fn=>assert.throws(fn,/^Error: SHORTLINE_BYTE_PACK_INVALID$/);
function fixture(t,bytes=Buffer.alloc(MIN_PART_BYTES*2+17,42)){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-pack-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const sourceFile=path.join(root,'research.json');fs.writeFileSync(sourceFile,bytes,{mode:0o600});
 const expectedSha256=sha(bytes),pack={sourceFile,scratchRoot:root,packName:'pack',expectedSha256,partBytes:MIN_PART_BYTES};
 const restore={scratchRoot:root,packName:'pack',restoreName:'restore',expectedSha256};
 return {root,sourceFile,bytes,pack,restore,packDir:path.join(root,'pack'),output:path.join(root,'restore','restored-research.json')};
}
test('durable private byte chunks and independently read-back isolated restoration are exact',t=>{
 const f=fixture(t),p=packArchiveBytes(f.pack);assert.equal(p.partCount,3);assert.equal(p.maxBufferBytes,MIN_PART_BYTES);assert.equal(p.productionWrite,false);
 const m=JSON.parse(fs.readFileSync(path.join(f.packDir,'manifest.json'),'utf8'));assert.equal(m.parts[2].bytes,17);
 for(const name of fs.readdirSync(f.packDir))assert.equal(fs.statSync(path.join(f.packDir,name)).mode&0o077,0);
 const r=restoreArchiveBytes(f.restore);assert.equal(r.roundTripExact,true);assert.deepEqual(fs.readFileSync(f.output),f.bytes);
 assert.deepEqual(fs.readFileSync(f.sourceFile),f.bytes);assert.equal(fs.existsSync(path.join(f.root,'restore','restored.pending')),false);
});
test('wrong trusted source SHA cannot publish manifest; incomplete pack cannot restore',t=>{
 const f=fixture(t);rejects(()=>packArchiveBytes({...f.pack,expectedSha256:'0'.repeat(64)}));
 assert.equal(fs.existsSync(path.join(f.packDir,'manifest.json')),false);rejects(()=>restoreArchiveBytes(f.restore));assert.equal(fs.existsSync(f.output),false);
 assert.deepEqual(fs.readFileSync(f.sourceFile),f.bytes);
});
test('tampering, missing and extra parts fail closed without publishing restored data',t=>{
 for(const [i,change] of [p=>fs.writeFileSync(path.join(p,'part-000001.bin'),Buffer.alloc(MIN_PART_BYTES,1)),p=>fs.unlinkSync(path.join(p,'part-000001.bin')),p=>fs.writeFileSync(path.join(p,'unexpected'),'x',{mode:0o600})].entries()){
  const f=fixture(t);packArchiveBytes(f.pack);change(f.packDir);rejects(()=>restoreArchiveBytes({...f.restore,restoreName:'restore'+i}));
  assert.equal(fs.existsSync(path.join(f.root,'restore'+i,'restored-research.json')),false);assert.deepEqual(fs.readFileSync(f.sourceFile),f.bytes);
 }
});
test('manifest cannot be rewritten to redirect restore or replace externally anchored SHA',t=>{
 const f=fixture(t);packArchiveBytes(f.pack);const mf=path.join(f.packDir,'manifest.json'),original=fs.readFileSync(mf,'utf8');
 for(const edit of [m=>m.parts.reverse(),m=>m.parts[0].bytes--,m=>m.sourceSha256='0'.repeat(64),m=>m.parts[0].path='../research.json']){
  const m=JSON.parse(original);edit(m);fs.writeFileSync(mf,JSON.stringify(m));rejects(()=>restoreArchiveBytes(f.restore));assert.equal(fs.existsSync(f.output),false);
 }
 fs.writeFileSync(mf,original);rejects(()=>restoreArchiveBytes({...f.restore,expectedSha256:'0'.repeat(64)}));
 assert.equal(restoreArchiveBytes(f.restore).roundTripExact,true);
});
test('existing outputs, symlink paths, unsafe directory permissions and oversize inputs are rejected',t=>{
 const f=fixture(t);const link=path.join(f.root,'link');fs.symlinkSync(f.sourceFile,link);rejects(()=>packArchiveBytes({...f.pack,sourceFile:link}));
 rejects(()=>packArchiveBytes({...f.pack,packName:'../outside'}));rejects(()=>packArchiveBytes({...f.pack,partBytes:MIN_PART_BYTES-1}));
 fs.chmodSync(f.root,0o755);rejects(()=>packArchiveBytes(f.pack));fs.chmodSync(f.root,0o700);
 const huge=path.join(f.root,'huge');fs.writeFileSync(huge,'x',{mode:0o600});fs.truncateSync(huge,MAX_SOURCE_BYTES+1);rejects(()=>packArchiveBytes({...f.pack,sourceFile:huge}));
 packArchiveBytes(f.pack);rejects(()=>packArchiveBytes(f.pack));const old=path.join(f.root,'restore');fs.mkdirSync(old,{mode:0o700});
 const sentinel=path.join(old,'restored-research.json');fs.writeFileSync(sentinel,'sentinel',{mode:0o600});rejects(()=>restoreArchiveBytes(f.restore));assert.equal(fs.readFileSync(sentinel,'utf8'),'sentinel');
 const p=path.join(f.packDir,'part-000000.bin');fs.unlinkSync(p);fs.symlinkSync(f.sourceFile,p);rejects(()=>restoreArchiveBytes({...f.restore,restoreName:'other'}));
 assert.deepEqual(fs.readFileSync(f.sourceFile),f.bytes);
});
test('near-limit synthetic archive uses bounded buffers and reconstructs the trusted original bytes',t=>{
 const f=fixture(t,Buffer.from('x'));const block=Buffer.alloc(1024*1024,97),h=crypto.createHash('sha256');
 const fd=fs.openSync(f.sourceFile,'w');try{for(let i=0;i<63;i++){fs.writeSync(fd,block);h.update(block);}fs.writeSync(fd,Buffer.from('end'));h.update('end');}finally{fs.closeSync(fd);}
 const expectedSha256=h.digest('hex'),p=packArchiveBytes({...f.pack,expectedSha256,partBytes:2*1024*1024});
 const r=restoreArchiveBytes({...f.restore,expectedSha256});assert.equal(p.sourceBytes,63*1024*1024+3);assert.equal(p.partCount,32);assert.equal(r.maxBufferBytes,2*1024*1024);assert.equal(r.roundTripExact,true);
 const original=fs.statSync(f.sourceFile),restored=fs.statSync(f.output);assert.equal(original.size,restored.size);
});
test('legacy research envelope remains byte-identical and passes the original state digest and semantic rehearsal',t=>{
 const state={scope:'live',schemaVersion:1,revision:42,market:[{date:'2026-12-04',upLimit:1}],marketHistory:[],checks:[],plans:[],trades:[],explanations:[],candidates:[],versions:[],notes:[{text:'合成复盘'}],bars:[],corrections:[],checkins:[]};
 const raw=Buffer.from(JSON.stringify({digest:sha(JSON.stringify(state)),state})),f=fixture(t,raw);
 packArchiveBytes(f.pack);restoreArchiveBytes(f.restore);
 const restored=fs.readFileSync(f.output),parsed=JSON.parse(restored);
 assert.equal(sha(JSON.stringify(parsed.state)),parsed.digest);assert.deepEqual(parsed.state,state);assert.equal(sha(restored),f.pack.expectedSha256);
 const {manifest,parts}=splitArchive(restored,{expectedSha256:f.pack.expectedSha256});
 assert.deepEqual(restoreArchive(manifest,parts,{expectedSha256:f.pack.expectedSha256}),raw);
});
