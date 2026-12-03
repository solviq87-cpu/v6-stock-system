'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createPaperApplicationService}=require('../src/core/paper-application-service');
function fixture(t,legacy){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-paper-stage-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const file=path.join(root,'pool.json'),now=Date.parse('2026-11-16T10:00:00+08:00'),app=createPaperApplicationService({file,clock:()=>now,calendar:{isOpen:()=>true}});
 const quote={symbol:'600000',tradeDate:'2026-11-16',timestamp:now,quoteAt:now,receivedAt:now,provider:'tencent',quoteSource:'tencent',source:'simulated',suspended:false,tradable:true,volumeUnit:'shares',volume:10000,price:10,lowerLimit:9,upperLimit:11};
 let run;
 if(legacy){
  app.adoptLegacy({initial:100000,cash:100000,realized:0,enabled:true,positions:{},trades:[]});
  const input={...app.legacy(),cash:98995,positions:{'600000':{code:'600000',shares:100,buyTs:now,buyPrice:10,basis:1005}},trades:[{t:now,side:'买入',code:'600000',price:10,shares:100,amount:1000,fee:5,pnl:null,reason:'isolated stage ownership'}]};
  run=()=>app.saveLegacy(input,app.read().revision,{quotes:{'600000':quote}});
 }else{
  app.initialize(100000);app.submit({orderId:'buy',symbol:'600000',side:'buy',quantity:100,limitPrice:11,tradeDate:'2026-11-16'});
  run=()=>app.fill('buy','fill',quote);
 }
 return {root,file,app,run};
}
for(const legacy of [false,true])test('AUD-P1-002 '+(legacy?'automatic legacy':'manual research')+' fill cannot delete a foreign replacement staging directory',t=>{
 const f=fixture(t,legacy),before=fs.readFileSync(f.file),rename=fs.renameSync,prefix=legacy?'.legacy-stage-':'.paper-stage-';let foreign,attacked=false;
 t.mock.method(fs,'renameSync',(from,to)=>{
  const result=rename(from,to);let dir;
  if(typeof to==='string'&&path.basename(to)==='account.json')try{dir=fs.realpathSync(path.dirname(to));}catch{}
  if(!attacked&&dir&&path.basename(dir).startsWith(prefix)){
   attacked=true;rename(dir,dir+'.retained');fs.mkdirSync(dir);foreign=path.join(dir,'foreign.txt');fs.writeFileSync(foreign,'unowned directory must survive a failed fill');
  }
  return result;
 });
 let failure;try{f.run();}catch(error){failure=error;}finally{t.mock.restoreAll();}
 assert.equal(attacked,true);assert.equal(fs.readFileSync(foreign,'utf8'),'unowned directory must survive a failed fill');
 assert.ok(failure,'an unexpectedly replaced transaction stage cannot produce a committed fill');assert.match(failure.message,/变化/);
 assert.deepEqual(fs.readFileSync(f.file),before);assert.equal(f.app.read().account.events.length,0);
});
test('ordinary original fills work when retained helper directory descriptors are unavailable',t=>{
 const manual=fixture(t,false),automatic=fixture(t,true),open=fs.openSync;
 t.mock.method(fs,'openSync',(file,...args)=>{
  // Simulate only the new O_DIRECTORY retained-handle capability. Existing
  // account writers still use their original directory fsync operations.
  if(typeof args[0]==='number'&&(args[0]&fs.constants.O_DIRECTORY))throw Object.assign(Error('portable directory descriptor unavailable'),{code:'EISDIR'});
  return open(file,...args);
 });
 try{for(const f of [manual,automatic]){const book=f.run();assert.equal(book.account.cash,98995);assert.equal(book.account.events.length,1);assert.equal(book.account.positions['600000'].quantity,100);}}
 finally{t.mock.restoreAll();}
});
