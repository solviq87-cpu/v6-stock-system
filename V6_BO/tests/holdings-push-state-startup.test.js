'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const createHoldings=require('../holdings');

function boot(t,{items=[],state,readError}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'holdings-state-startup-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const holdings=JSON.stringify({capital:0,items});
 fs.writeFileSync(path.join(dir,'holdings.json'),holdings);
 const stateFile=path.join(dir,'.holdings_push.json');
 if(state!==undefined)fs.writeFileSync(stateFile,state);
 const logs={info:[],warn:[],error:[]},previous={...console};
 const io=readError?Object.assign(Object.create(fs),{readFileSync(file,...args){
  if(file===stateFile)throw Object.assign(new Error('isolated read denied'),{code:readError});
  return fs.readFileSync(file,...args);
 }}):fs;
 try{
  console.info=(...args)=>logs.info.push(args.join(' '));
  console.warn=(...args)=>logs.warn.push(args.join(' '));
  console.error=(...args)=>logs.error.push(args.join(' '));
  createHoldings({fs:io,path,dir,S:{stocks:[],klines:new Map()},em:{},sseSend(){},sseSendEdit(){},
   pushAll(){assert.fail('startup cannot dispatch a notification');}});
 }finally{console.info=previous.info;console.warn=previous.warn;console.error=previous.error;}
 assert.equal(fs.readFileSync(path.join(dir,'holdings.json'),'utf8'),holdings);
 return {dir,stateFile,logs};
}

test('an empty first boot reports an uninitialized optional dedupe file without a false load failure',t=>{
 const h=boot(t);
 assert.equal(h.logs.error.length,0);assert.equal(h.logs.warn.length,0);
 assert.match(h.logs.info.join('\n'),/去重记录尚未建立/);
 assert.deepEqual(fs.readdirSync(h.dir),['holdings.json'],'boot does not manufacture delivery history');
});
test('missing dedupe history with existing positions keeps the replay limitation visible',t=>{
 const h=boot(t,{items:[{code:'600000',cost:10,shares:100}]});
 assert.equal(h.logs.error.length,0);
 assert.match(h.logs.warn.join('\n'),/去重记录缺失.*无法确认既往提醒.*重推/);
 assert.equal(fs.existsSync(h.stateFile),false);
});
test('a corrupt dedupe file is an actual error and is not replaced by an empty history',t=>{
 const h=boot(t,{state:'{"rep":'});
 assert.match(h.logs.error.join('\n'),/风控去重状态载入失败/);
 assert.equal(fs.readFileSync(h.stateFile,'utf8'),'{"rep":');
 assert.equal(h.logs.info.length,0);
});
test('permission errors remain visible instead of being classified as a first boot',t=>{
 const h=boot(t,{readError:'EACCES'});
 assert.match(h.logs.error.join('\n'),/风控去重状态载入失败/);
 assert.equal(h.logs.info.length,0);assert.equal(h.logs.warn.length,0);
});
test('a valid existing dedupe file is read without refresh, rewrite or reset',t=>{
 const state=JSON.stringify({rep:{'止损:600000':Date.now()-1000},once:['止盈:600001']});
 const h=boot(t,{state});
 assert.deepEqual(h.logs,{info:[],warn:[],error:[]});
 assert.equal(fs.readFileSync(h.stateFile,'utf8'),state);
});
