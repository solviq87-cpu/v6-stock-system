'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createRequire}=require('node:module');
const {runLinkedIntelligenceJob}=require('../src/server/linked-intelligence-job');
const {createResearchReadReply}=require('../src/server/research-read-reply');
const budget=require('../src/server/worker-admission-budget');
const GENERIC='联动研究输入或私有档案校验失败，原记录保留';
function root(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-linked-errors-'));fs.chmodSync(dir,0o700);
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;
}
function reply(value,allowed=()=>true){
 let status=null,body='';
 createResearchReadReply({writeHead(code){status=code;},end(text){body=text;}},allowed)(value.ok?200:422,value);
 return {status,body};
}
function actualInput(){
 const file=require.resolve('./linked-market-intelligence.test'),source=fs.readFileSync(file,'utf8');
 const boundary=source.indexOf("\ntest('connector preserves stock order");
 assert.ok(boundary>source.indexOf('function fixture(){'),'original linked fixture definitions');
 const holder={exports:{}};
 new Function('module','exports','require','__filename','__dirname',source.slice(0,boundary)+'\nmodule.exports=fixture;')(
  holder,holder.exports,createRequire(file),file,path.dirname(file));
 return holder.exports();
}
test('native worker failures never expose private paths through the original research reply',async t=>{
 const memoryRoot=root(t),file=path.join(memoryRoot,'600000');fs.writeFileSync(file,'{}',{mode:0o600});
 const before=fs.readFileSync(file),active=budget.stats().background.active;
 const value=await runLinkedIntelligenceJob({symbol:'600000'},{memoryRoot,action:'read-memory'});
 assert.equal(value.ok,false);
 // Compare booleans first: a baseline failure must not print the native error.
 assert.equal(typeof value.error==='string'&&value.error.includes(memoryRoot),false);
 assert.equal(/ENOTDIR|scandir/.test(value.error||''),false);assert.equal(value.error,GENERIC);
 const sent=reply(value);assert.equal(sent.status,422);
 assert.equal(sent.body.includes(memoryRoot),false);assert.equal(JSON.parse(sent.body).error,GENERIC);
 assert.deepEqual(fs.readFileSync(file),before);assert.equal(budget.stats().background.active,active);
});
test('original literal input guidance remains useful at the actual worker boundary',async()=>{
 const cases=[
  [{schemaVersion:1},'需要不晚于当前的明确研究时点'],
  [{schemaVersion:1,asOf:Date.now()-1000,stocks:[]},'需要1至20只股票'],
  [{schemaVersion:1,asOf:Date.now()-1000,stocks:[{symbol:'600000'},{symbol:'600000'}]},'股票代码必须为唯一六位代码'],
  [{schemaVersion:1,asOf:Date.now()-1000,stocks:[{symbol:'600000'}],persist:'yes'},'persist必须为布尔值']
 ];
 const invalidBar=actualInput();invalidBar.stocks[0].bars[0].low=1000;cases.push([invalidBar,'OHLCV无效']);
 for(const [input,message]of cases){const value=await runLinkedIntelligenceJob(input);
  assert.equal(value.ok,false);assert.equal(value.error,message);assert.equal(reply(value).status,422);
 }
 assert.equal(budget.stats().background.active,0);
});
test('successful linked research and empty private memory retain their original results and read-only behavior',async t=>{
 const input=actualInput(),memoryRoot=root(t);
 const expected=require('../src/core/linked-market-intelligence').buildLinkedIntelligence(input,{memoryRoot});
 const result=await runLinkedIntelligenceJob(input,{memoryRoot});
 assert.equal(result.ok,true);assert.deepEqual(result.result,expected);assert.equal(result.result.canTrade,false);
 const memory=await runLinkedIntelligenceJob({symbol:'600000'},{memoryRoot,action:'read-memory'});
 assert.equal(memory.ok,true);assert.equal(memory.result.totalRevisions,0);
 assert.deepEqual(fs.readdirSync(memoryRoot),[]);assert.equal(budget.stats().background.active,0);
});
