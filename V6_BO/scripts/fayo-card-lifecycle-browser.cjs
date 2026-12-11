'use strict';
// Actual DOM and source editor; no business APIs, fixtures or production data.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../public'),out=process.env.FAYO_LIFECYCLE_QA_DIR||(process.env.V6_UI_QA_DIR?path.join(process.env.V6_UI_QA_DIR,'card-lifecycle'):'/tmp/fayo-card-lifecycle');
(async()=>{
 fs.mkdirSync(out,{recursive:true});let browser;
 const server=http.createServer((req,res)=>{
  if(req.url==='/test'){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><html lang=zh-CN><meta charset=utf-8><body><p>隔离组件生命周期验收，无行情</p><main id=test></main></body></html>');}
  const file=path.resolve(root,'.'+req.url.split('?')[0]);if(!file.startsWith(root+path.sep)){res.writeHead(403);return res.end();}
  try{res.setHeader('Content-Type',file.endsWith('.css')?'text/css':'text/javascript');res.end(fs.readFileSync(file));}catch{res.writeHead(404);res.end();}
 });await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
  browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox']});const page=await browser.newPage();
  await page.goto('http://127.0.0.1:'+server.address().port+'/test');
  const preservation=await page.evaluate(async()=>{
   const {createWorkbenchEditor}=await import('/nova/workbench-editor.mjs'),{h}=await import('/nova/ui.js');
   const host=h('section'),controller=new AbortController(),state={made:0,disposed:0,writes:0,fail:false,messages:[]};document.getElementById('test').append(host);
   const editor=createWorkbenchEditor({host,signal:controller.signal,storage:{getItem:()=>null,setItem:()=>state.writes++},notify:s=>state.messages.push(s),
    defaultLayoutFactory:()=>({version:1,cards:[{id:'market',w:8,h:1},{id:'risk',w:4,h:1},{id:'chart',w:8,h:2}]}),
    renderCard:def=>{if(state.fail&&def.id==='market')throw Error('隔离坏组件');state.made++;const node=h('article',{},h('h2',{},def.label),h('input',{'aria-label':'原输入 '+def.id,value:'尚未保存'}));node.dispose=()=>state.disposed++;return node;}});
   editor.setEditing(true);const original=host.querySelector('[data-card-id=market]');state.fail=true;let threw=false;try{editor.rebuild('market');}catch{threw=true;}
   const preserved={noThrow:!threw,originalRetained:host.querySelector('[data-card-id=market]')===original,originalStillLive:state.disposed===0,draft:original.querySelector('input').value};state.fail=false;
   // Keep a real editor for the pointer/keyboard dialog continuation below.
   window.lifecycleQA={editor,state,host,controller};return preserved;
  });
  await page.getByRole('button',{name:'市场脉搏 · 替换',exact:true}).click();
  await page.getByRole('dialog',{name:'替换卡片',exact:true}).locator('.catalog-row').filter({hasText:'多策略共振'}).getByRole('button',{name:'替换为此卡片',exact:true}).click();
  await page.waitForFunction(()=>document.activeElement.closest('[data-card-id]')?.dataset.cardId==='resonance',{},{timeout:1500}).catch(()=>{});
  const continuation=await page.evaluate(()=>({id:document.activeElement.closest('[data-card-id]')?.dataset.cardId,action:document.activeElement.dataset.action}));
  const stopped=await page.evaluate(()=>{
   const {editor,state,host,controller}=lifecycleQA;editor.stop();const made=state.made,disposed=state.disposed,writes=state.writes;let thrown=0;editor.stop();controller.abort();
   for(const fn of [()=>editor.rebuild('risk'),()=>editor.save(),()=>editor.setEditing(false),()=>editor.add(),()=>editor.markSaved(editor.layout)])try{fn();}catch{thrown++;}
   return {noStoppedExceptions:thrown===0,noNewRenders:state.made===made,noDuplicateDispose:state.disposed===disposed,noStorageWrite:state.writes===writes,noDialog:!document.querySelector('dialog'),noLayoutMutation:editor.apply({type:'move',id:'chart',to:0})===false};
  });
  const report={scope:'isolated actual DOM/source editor; no business calls',preservation,continuation,stopped};fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));
  assert.deepEqual(preservation,{noThrow:true,originalRetained:true,originalStillLive:true,draft:'尚未保存'});
  assert.deepEqual(continuation,{id:'resonance',action:'replace'});for(const [key,value]of Object.entries(stopped))assert.equal(value,true,key);
  console.log(JSON.stringify(report));
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
