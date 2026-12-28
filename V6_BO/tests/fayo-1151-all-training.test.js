'use strict';
// #168 STR08. The actual all-market loader may yield while reading other
// cache files. Do not attach a replaced receipt to the old feature window.
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module');
const file=require.resolve('./learnall-passive-reuse.test.js'),src=fs.readFileSync(file,'utf8');
const end=src.indexOf("\ntest('");assert.ok(end>0);
const {fixture}=Function('require','__dirname',src.slice(0,end)+'\nreturn {fixture}')(createRequire(file),path.dirname(file));
const server=fs.readFileSync(require.resolve('../server.js'),'utf8');
const a=server.indexOf('async function runLearnallIngest() {'),b=server.indexOf('\n}',a);assert.ok(a>0&&b>a);
const code='600000',other='600001';
function staging(t){
 const f=fixture(t),snapshot={code,src:'tx',name:'样本',rows:f.rows.slice(0,60)};
 const env={S:{klines:new Map([[code,snapshot],[other,{...structuredClone(snapshot),code:other}]])},
   A:require('../analysis'),path,KLINE_CACHE:'isolated',SCAN_YIELD_EVERY:1,
   fs:{existsSync:()=>true,readdirSync:()=>['other.file']},setImmediate:callback=>callback(),
   LEARNALL:f.api,LA_DB:null,laRefresh:()=>{env.LA_DB=f.api.load();},_laCache:new Map(),console};
 env.laDb=()=>env.LA_DB;
 const train=vm.runInNewContext(server.slice(a,b+2)+'\nrunLearnallIngest',env);
 return {env,snapshot,train,read:f.api.load};
}
test('unrelated live changes keep both the original all-market inputs and inference cache',async t=>{
 const {train,env,read}=staging(t);
 env.setImmediate=go=>{env.S.stocks=[];go();};
 const r=await train();assert.equal(r.ok,true);assert.equal(r.added,116);
 const original=env._laCache;assert.equal((await train()).added,0);assert.equal(original,env._laCache);
 assert.equal(read().n,116);
});
for(const [name,edit] of Object.entries({
 replacement:({env,snapshot})=>env.S.klines.set(code,{...snapshot,withdrawn:true}),
 renamed:({snapshot})=>{snapshot.name='ST样本';},
 missing:({env})=>env.S.klines.delete(code),
 rebound:({snapshot})=>{snapshot.rows=structuredClone(snapshot.rows);snapshot.rows[11].feed={quality:{revoked:true}};},
 withdrawn:({snapshot})=>{snapshot.feed={quality:{withdrawn:true}};}
}))test('a '+name+' daily receipt is not paired with stale all-market bars',async t=>{
 const h=staging(t),original=structuredClone(h.snapshot);
 h.env.setImmediate=go=>{edit(h);go();};
 const r=await h.train();
 t.diagnostic(JSON.stringify({name,added:r.added,invalidCursor:h.read().prog[code]??null}));
 assert.equal(r.ok,false);assert.ok(r.pending[code]);assert.equal(r.added,58);
 const stocked=h.read();assert.equal(stocked.n,58);assert.equal(stocked.prog[code],undefined);
 assert.equal(stocked.prog[other],original.rows.at(-2).date);
 h.env.S.klines.set(code,original);h.env.setImmediate=go=>go();
 assert.equal((await h.train()).added,58);assert.equal(h.read().n,116);
 assert.equal((await h.train()).added,0);assert.equal(h.read().n,116);
});

test('losing every selected source preserves the previous all-market store and inference cache',async t=>{
 const h=staging(t);
 const original=await h.train();assert.equal(original.added,116);
 const cached=h.env._laCache,bytes=fs.readFileSync(h.env.LEARNALL.FILE);
 h.env.setImmediate=go=>{h.env.S.klines.clear();go();};
 const unavailable=await h.train();
 assert.equal(unavailable.ok,false);assert.equal(unavailable.total,116);assert.equal(unavailable.added,0);
 assert.deepEqual(Object.keys(unavailable.pending),[code,other]);
 assert.deepEqual(fs.readFileSync(h.env.LEARNALL.FILE),bytes);
 assert.equal(h.env._laCache,cached);
});
