'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {workbenchLayout}=require('../src/server/user-config-store');
const {createFixtureService}=require('./helpers/worker-admission-fixture');

test('layout metadata is detached and independent of the installed UI catalogue',()=>{
 const card={id:'future-chart',w:6,h:2},layout={version:1,cards:[card]};
 const copy=workbenchLayout(layout);assert.deepEqual(copy,layout);assert.notEqual(copy.cards[0],card);
 const invalid=[null,[],{...layout,quote:10},{...layout,version:2},{version:1,cards:[]},
  {version:1,cards:[card,card]},{version:1,cards:Array.from({length:65},(_,i)=>({...card,id:'c'+i}))}];
 for(const patch of [{id:'constructor'},{id:'https://bad'},{id:'600000'},{id:'a'.repeat(65)},{w:'6'},{h:3},{w:5},{role:'edit'},{price:1}])
  invalid.push({version:1,cards:[{...card,...patch}]});
 for(const value of invalid)assert.throws(()=>workbenchLayout(value),{code:'CONFIG_INVALID'});
});

test('two original sync clients share editor CAS across a real isolated service restart',{
 skip:process.platform!=='linux',timeout:60000
},async t=>{
 const service=await createFixtureService();t.after(()=>service.close());
 const {createWorkbenchSync}=await import('../public/nova/workbench-sync.mjs');
 const {defaultLayout,changeLayout}=await import('../public/nova/workbench-layout.mjs');
 const editor=await service.login(),viewer=await service.login('view',editor),url='/api/config';
 const read=async token=>(await service.request(url,{token})).value;
 const before=await read(editor);
 assert.equal(before.workbenchLayout,null);
 const layout=changeLayout(defaultLayout(),{type:'move',id:'market',to:2});
 const body={expectedRevision:before.revision,workbenchLayout:layout};
 for(const opts of [{token:viewer},{token:editor,origin:'https://other.invalid'},{token:editor,body:{...body,favoriteWorkspaces:['home']}},
    {token:editor,body:{...body,workbenchLayout:{...layout,token:'not allowed'}}},{token:editor,body:{workbenchLayout:layout}}]){
  const reply=await service.request(url,{method:'POST',body,...opts});
  assert.notEqual(reply.value?.ok,true);
 }
 assert.equal((await read(editor)).revision,before.revision);
 function client(token){
  let local=defaultLayout(),draft=false;
  const sync=createWorkbenchSync({api:async(path,options)=>(await service.request(path,{...options,token})).value,
   role:()=> 'edit',getLayout:()=>local,hasDraft:()=>draft,markSaved:()=>{draft=false;},applyLayout:v=>{local=v;draft=false;}});
  return {sync,get layout(){return local;},edit(v){local=v;draft=true;}};
 }
 const one=client(editor),two=client(editor);
 await one.sync.read({initial:true});await two.sync.read({initial:true});
 one.edit(layout);assert.equal(await one.sync.save(),true);
 assert.equal(one.sync.state.status,'synced');
 two.edit(defaultLayout('c'));assert.equal(await two.sync.save(),false);
 assert.equal(two.sync.state.status,'conflict');assert.deepEqual(two.layout,defaultLayout('c'));
 assert.equal(await two.sync.read({apply:true}),true);assert.deepEqual(two.layout,layout);
 const config=await read(editor);
 assert.equal(config.revision,before.revision+1);
 assert.deepEqual(config.favoriteWorkspaces,before.favoriteWorkspaces);
 assert.deepEqual(config.investmentAssistant,before.investmentAssistant);
 await service.restart();
 const fresh=client(await service.login());
 assert.equal(await fresh.sync.read({initial:true}),true);assert.deepEqual(fresh.layout,layout);
 assert.equal(fresh.sync.state.status,'synced');
});
