'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {closingReference}=require('../src/server/closing-snapshot-reference');
const {snapshotVersionOf}=require('../src/server/market-snapshot-runtime');
const tradeDate='2026-12-21',at=Date.parse(tradeDate+'T15:05:00+08:00');
const row={code:'600036',price:42.52,tradeDate,quoteAt:at-5000,receivedAt:at};
function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'reference-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const file=path.join(root,'stocks_snapshot.json'),io=Object.create(fs);
 function save(data){
  fs.writeFileSync(file+'.next',JSON.stringify(data));
  fs.renameSync(file+'.next',file);
 }
 const write=(rows,stamp=at)=>save({rows,at:stamp,snapshotVersion:snapshotVersionOf({rows,at:stamp})});
 write([row]);
 return {read:closingReference(file,io),io,save,write,file,marker:file+'.write-pending'};
}

test('one map per verified generation, never reused during interrupted writes, clock rollback or next session',t=>{
 const {read,write,marker,save,file}=fixture(t);
 const first=read(at);assert.deepEqual(first.get(row.code),row);
 assert.strictEqual(read(at+1),first);
 assert.equal(read(at-1),null);
 assert.equal(read(at+86400000),null);
 fs.writeFileSync(marker,'');
 assert.equal(read(at),null);
 fs.unlinkSync(marker);
 const mtime=fs.statSync(file).mtime;
 write([{...row,price:42.53}]);fs.utimesSync(file,mtime,mtime);
 assert.equal(read(at).get(row.code).price,42.53);
 save({at,rows:[row],snapshotVersion:'a'.repeat(64)});
 assert.equal(read(at),null);
 save({rows:[row]});assert.equal(read(at),null);
 fs.unlinkSync(file);assert.equal(read(at),null);
});

test('do not mix quote times, malformed identities, stale or conflicting rows in the shared reference',t=>{
 const {read,write}=fixture(t);
 for(const invalid of [{quoteAt:at-300001},{quoteAt:at+1},{receivedAt:at+1},{receivedAt:row.quoteAt-1},
  {tradeDate:'2026-12-18'},{code:'600036X'},{sourceConflict:true},{quoteFreshness:'stale'}]){
  write([{...row,...invalid}]);assert.equal(read(at),null);
 }
 write([row,{...row,price:43},row]);assert.equal(read(at),null);
 write([row,{...row,quoteAt:at-9000,volume:9}]);assert.deepEqual(read(at).get(row.code),row);
 write([{...row,receivedAt:at-1}],at-1);assert.equal(read(at),null);
});

test('interruption while reading prevents caching newly parsed data',t=>{
 const {io,marker,read}=fixture(t);
 io.readFileSync=(...args)=>{const text=fs.readFileSync(...args);fs.writeFileSync(marker,'');return text;};
 assert.equal(read(at),null);
 delete io.readFileSync;fs.unlinkSync(marker);
 assert.deepEqual(read(at).get(row.code),row);
});

test('same close uses existing three-lot comparison, preserves share precision and rejects larger differences',t=>{
 const {read,write}=fixture(t);
 const lots={...row,quoteSource:'tencent',volumeUnit:'lots',volume:400};
 const shares={...row,quoteSource:'sina',volumeUnit:'shares',volume:40300};
 for(const pair of [[lots,shares],[shares,lots]]){
  write(pair);assert.deepEqual(read(at).get(row.code),shares);
 }
 write([lots,{...shares,volume:40301}]);assert.equal(read(at),null);
 write([lots,{...shares,quoteSource:'tencent'}]);assert.equal(read(at),null);
});

test('adverse provenance declarations never enter the closing reference map',t=>{
 const {read,write}=fixture(t);
 for(const adverse of [
  {retracted:true},{withdrawn:true},{revoked:true},{invalidated:true},{superseded:true},{expired:true},
  {simulated:true},{synthetic:true},{fixture:true},{mock:true},{testSample:true},
  {retractedAt:at},{withdrawnAt:at},{revokedAt:at},{invalidatedAt:at},{supersededAt:at},{expiredAt:at},
  {quoteRetractedAt:at},{quoteWithdrawnAt:at},{quoteRevokedAt:at},{quoteInvalidatedAt:at},
  {quoteSupersededAt:at},{quoteExpiredAt:at},
  {evidenceStatus:'conflict'},{evidenceStatus:'conflicting'},{evidenceStatus:'retracted'},
  {evidenceStatus:'simulated'},{quoteStatus:'expired'},{quoteStatus:'mock'}]){
  write([{...row,...adverse}]);
  assert.equal(read(at),null,`不利声明 ${JSON.stringify(adverse)} 不应进入 reference`);
 }
});

test('clean rows and explicit false declarations keep the original reference behaviour',t=>{
 const {read,write}=fixture(t);
 write([row]);assert.deepEqual(read(at).get(row.code),row);
 write([{...row,retracted:false,simulated:false,expiredAt:null,evidenceStatus:'consistent-research-only'}]);
 assert.deepEqual(read(at).get(row.code).price,row.price);
 assert.equal(read(at).get(row.code).retracted,false);
});

test('an adverse row is skipped without poisoning clean codes or duplicate selection',t=>{
 const {read,write}=fixture(t);
 const clean={...row,code:'600519',price:1800};
 write([{...row,retracted:true},clean]);
 assert.equal(read(at).has(row.code),false);
 assert.deepEqual(read(at).get(clean.code),clean);
 write([row,{...row,retracted:true,quoteAt:at-4000}]);
 assert.deepEqual(read(at).get(row.code),row);
 write([{...row,quoteAt:at-4000},{...row,simulated:true}]);
 assert.deepEqual(read(at).get(row.code).quoteAt,at-4000);
});
