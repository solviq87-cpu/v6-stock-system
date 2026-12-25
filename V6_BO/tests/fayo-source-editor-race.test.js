'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function fixture(){
 const nodes=[],buttons=new Map(),reads=[],writes=[];let review;
 function el(tag,attrs={},...children){const n={tag,attrs,value:'',children,handlers:{},textContent:'',addEventListener(k,f){this.handlers[k]=f;},append(...xs){this.children.push(...xs);},querySelector(){return review?{remove(){review=null;}}:null;}};nodes.push(n);return n;}
 const context={editor:()=>true,el,select:(name,_options,value)=>Object.assign(el('select',{name}),{value}),notice:()=>el('note'),panel:(_title,_desc,...children)=>el('panel',{},...children),action:(label,fn)=>{const b={click:fn};buttons.set(label,b);return b;},request:(_ctx,path)=>new Promise(resolve=>reads.push({path,resolve})),mutation:async(_ctx,path,body)=>{writes.push({path,body});return{ok:true,time:1,file:body.file,revision:"b".repeat(64)};},review:(_ctx,_host,_title,_desc,run)=>{review={run};},download(){},text:String};
 const source=fs.readFileSync(require.resolve('../public/nova/operations.js'),'utf8'),start=source.indexOf('function sourceTools('),end=source.indexOf('function releaseTools(',start);assert.ok(start>=0&&end>start);
 vm.createContext(context);vm.runInContext(source.slice(start,end)+'\nthis.make=sourceTools;',context);
 const abort=new AbortController();context.make({auth:{role:"edit",editableFiles:["public/nova/app.js","public/nova/market.js","public/nova/research.js"]},signal:abort.signal,notify(){}});
 return{file:nodes.find(n=>n.tag==='select'),content:nodes.find(n=>n.tag==='textarea'),buttons,reads,writes,abort,get review(){return review;}};
}
test('native source editor excludes a late response from the previous file',async()=>{
 const f=fixture();f.file.value='public/nova/market.js';const old=f.buttons.get('读取文件').click();
 f.file.value='public/nova/research.js';f.file.handlers.change();const current=f.buttons.get('读取文件').click();
 f.reads[1].resolve({revision:'a'.repeat(64),file:f.file.value,content:'current source'});await current;
 f.reads[0].resolve({revision:'a'.repeat(64),file:'public/nova/market.js',content:'obsolete source'});await old;
 assert.equal(f.content.value,'current source');
});
test('native source save review cannot write after file or identity lifecycle changes',async()=>{
 for(const change of ['file','abort']){
  const f=fixture(),read=f.buttons.get('读取文件').click();f.reads[0].resolve({revision:'a'.repeat(64),file:f.file.value,content:'original source'});await read;
  f.buttons.get('预览保存').click();const old=f.review;assert.ok(old);
  if(change==='file'){f.file.value='public/nova/research.js';f.file.handlers.change();}
  if(change==='abort')f.abort.abort();
  await assert.rejects(old.run,/变化|失效|重新/);assert.equal(f.writes.length,0);
 }
});
test('editing a new draft preserves the explicitly reviewed snapshot without silently saving the new draft',async()=>{
 const f=fixture(),read=f.buttons.get('读取文件').click();f.reads[0].resolve({revision:'a'.repeat(64),file:f.file.value,content:'reviewed original'});await read;
 f.buttons.get('预览保存').click();const snapshot=f.review;f.content.value='unreviewed newer draft';f.content.handlers.input();
 await snapshot.run();assert.equal(f.writes[0].body.content,'reviewed original');assert.equal(f.content.value,'unreviewed newer draft');
});
test('native current source save keeps the exact reviewed file and content',async()=>{
 const f=fixture(),read=f.buttons.get('读取文件').click();f.reads[0].resolve({revision:'a'.repeat(64),file:f.file.value,content:'original'});await read;
 f.content.value='reviewed source';f.content.handlers.input();f.buttons.get('预览保存').click();await f.review.run();
 assert.equal(f.writes.length,1);assert.equal(f.writes[0].body.file,f.file.value);assert.equal(f.writes[0].body.content,'reviewed source');
});
test('without a valid revision the editor cannot issue a new confirmation',async()=>{
 const f=fixture(),read=f.buttons.get('读取文件').click();
 f.reads[0].resolve({file:f.file.value,content:'unversioned'});await read;
 assert.equal(f.content.value,'');f.buttons.get('预览保存').click();
 assert.equal(f.review,undefined);assert.equal(f.writes.length,0);
});
test('locking the desktop session invalidates pending source reads and clears the editor',async()=>{
 const recover=fs.readFileSync(require.resolve('../public/assets/app.js'));
 const render=require('../src/server/legacy-controller');
 const served=render(recover);
 assert.equal(require('node:crypto').createHash('sha256').update(served).digest('hex'),'2a08917a3facc0c6a61e50f9cad8cd560670aa63afab3ca611da66a28dc1b9f4');
 assert.deepEqual(render(served),served);
 assert.throws(()=>render(recover.subarray(0,-1)),/Unknown/);
 const src=served.toString('utf8');
 const nodes={srcEdit:{value:''},copySrcState:{textContent:'busy'},srcFile:{value:'themeMap.json'}};
 const lock={token:'local',unlocked:true};
 let release;
 const ctx={LOCK:lock,document:{getElementById:id=>nodes[id]},requireUnlock:async()=>true,
  fetch:()=>new Promise(resolve=>{release=resolve;}),pageMsg(){},post(){assert.fail('unexpected write');}};
 vm.createContext(ctx);vm.runInContext(src.slice(src.indexOf('let sourceTurn='),src.indexOf('// 复制所有源码')),ctx);
 const pending=ctx.loadSrc();await new Promise(resolve=>setImmediate(resolve));
 ctx.clearSourceSession();lock.token='';lock.unlocked=false;
 release({json:async()=>({ok:true,file:'themeMap.json',revision:'a'.repeat(64),content:'{}'})});
 await pending;assert.equal(nodes.srcEdit.value,'');assert.equal(nodes.copySrcState.textContent,'');
});
