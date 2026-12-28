'use strict';
// Run only against the pinned pre-change reader and private retained quotes.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const {createRequire}=require('node:module'),{createHash}=require('node:crypto');
const assert=require('node:assert/strict');
const {closingReference}=require('../src/server/closing-snapshot-reference');
const {createMarketSnapshotRuntime}=require('../src/server/market-snapshot-runtime');
const baseline='7f40179609b68f1a11dc701883cb3810ed4a1f88';
const source=execFileSync('git',['show',baseline+':V6_BO/em.js'],{cwd:__dirname,encoding:'utf8'});
const from=source.indexOf('const _snapRef ='),end=source.indexOf('// 快照 volume 单位换算',from);
assert(from>0&&end>from);
const raw=fs.readFileSync(process.argv[2]),rows=JSON.parse(raw).snapshot.stocks;
const at=Math.max(...rows.map(r=>r.receivedAt));
const root=fs.mkdtempSync(path.join(os.tmpdir(),'closing-ref-'));
try{
 const file=path.join(root,'stocks_snapshot.json');
 const runtime=createMarketSnapshotRuntime({file,fetchRows:async()=>rows,publish(){},now:()=>at});
 assert(runtime.save(rows));
 class ReplayDate extends Date {static now(){return at;}}
 const old=new Function('fs','path','__dirname','require','Date',source.slice(from,end)+'\nreturn _snapRefMap;')(
   fs,path,root,createRequire(require.resolve('../em')),ReplayDate);
 let reads=0;
 const io=Object.create(fs);
 io.readFileSync=(...args)=>{reads++;return fs.readFileSync(...args);};
 const read=closingReference(file,io);
 function run(get){
   const start=performance.now(),values=rows.map(row=>get()?.get(row.code));
   return {ms:Math.round(performance.now()-start),values};
 }
 const before=run(old),after=run(()=>read(at));
 assert.deepEqual(after.values,before.values);
 assert.equal(reads,1);
 const matched=after.values.filter(Boolean).length;
 assert(matched>0);
 const result={baseline,scope:'single isolated day-row reference lookup pass, not end-to-end scan',
  inputHash:createHash('sha256').update(raw).digest('hex'),at,lookups:rows.length,matched,reads,
  exact:true,beforeMs:before.ms,afterMs:after.ms};
 fs.writeFileSync(process.argv[3],JSON.stringify(result,null,2),{flag:'wx',mode:0o600});
 console.log(result);
}finally{fs.rmSync(root,{recursive:true,force:true});}
