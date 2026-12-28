'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const vm=require('node:vm');
const {buildFayoStatic,validateArtifact,SCOPE}=require('./build-fayo-static');
const {packPublicText}=require('./pack-fayo-public-text');
const {buildWorkBuddyStatic,parseStaticRelease,MAX_BYTES}=require('./build-workbuddy-static');
function fixture(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-artifact-')),frontend=path.join(dir,'nova');fs.mkdirSync(frontend);
 const source='<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>绯曜 FAYO · 独立研究空间</title><link rel="icon" href="/nova/mark.svg"><link rel="manifest" href="/manifest.json"><link rel="stylesheet" href="/nova/fayo.css"><script type="module" src="/nova/app.js"></script></head><body><main><img src="/nova/mark.svg" alt="绯曜"></main></body></html>';
 fs.writeFileSync(path.join(frontend,'index.html'),source);
 fs.writeFileSync(path.join(frontend,'fayo.css'),'body{background:#100917;color:#fff}.mark{background:url("/nova/mark.svg")}');
 fs.writeFileSync(path.join(frontend,'mark.svg'),'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><path d="M1 1h6v6H1z" fill="#f8c"/></svg>');
 fs.writeFileSync(path.join(frontend,'app.js'),`import {label} from './ui.js';\nglobalThis.fayoArtifactTest={label,mark:'/nova/mark.svg',literal:'</script><script>literal()',catalog:()=>fetch('/assets/model-library-catalog.json').then(r=>r.json()),catalogURL:()=>fetch(new URL('/assets/model-library-catalog.json',location.origin)).then(r=>r.json()),catalogRequest:()=>fetch(new Request(new URL('/assets/model-library-catalog.json',location.origin))).then(r=>r.json()),catalogPost:()=>fetch(new Request(new URL('/assets/model-library-catalog.json',location.origin),{method:'POST'})),state:options=>fetch('/api/state',options),lazy:()=>import('./lazy.mjs').then(m=>m.value)};\nif('serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});`);
 fs.writeFileSync(path.join(frontend,'shortline-sheet.css'),'section{display:block}');
 fs.writeFileSync(path.join(frontend,'ui.js'),"export const label='绯曜 FAYO';");
 fs.writeFileSync(path.join(frontend,'lazy.mjs'),"export const value='native evidence'; export const sheet='/nova/shortline-sheet.css';");
 const catalogFile=path.join(dir,'catalog.json');
 fs.writeFileSync(catalogFile,JSON.stringify({schemaVersion:1,reviewDate:'2026-11-15',entries:[{id:'A01',name:'公开 </script> 资料'}]}));
 return {dir,frontendDir:frontend,catalogFile,source,outputFile:path.join(dir,'review.html'),close:()=>fs.rmSync(dir,{recursive:true,force:true})};
}
function script(html){const value=[...html.matchAll(/<script\b[^>]*>([^]*?)<\/script\s*>/gi)];assert.equal(value.length,1,'exactly one executable script');return value[0][1];}

test('native modules, dynamic imports, CSS, logo and public catalog become one standalone document',async()=>{
 const f=fixture();try{
  const built=await buildFayoStatic(f),again=await buildFayoStatic({...f,outputFile:undefined});
  assert.equal(built.html,again.html,'identical source produces identical review bytes');
  assert.equal(fs.readFileSync(f.outputFile,'utf8'),built.html);
  assert.equal(built.scope,SCOPE);assert.equal(built.esbuildVersion,'0.25.12');assert.equal(built.embeddedCatalogCount,1);
  assert.match(built.html,/行情、账户与研究需要连接同源后台服务/);
  assert.match(built.html,/data:image\/svg\+xml;base64,/);
  assert.doesNotMatch(built.html,/<script[^>]*\bsrc=|<link[^>]*href=["']\//i);
  assert.doesNotMatch(script(built.html),/import\s*\(|navigator\.serviceWorker\.register\(/);
  assert.ok(built.sources.some(s=>s.file==='shortline-sheet.css'));assert.ok(built.sources.some(s=>s.file==='lazy.mjs'));assert.ok(built.sources.every(s=>/^[a-f\d]{64}$/.test(s.sha256)));
  assert.equal(fs.readFileSync(path.join(f.frontendDir,'index.html'),'utf8'),f.source,'canonical entry untouched');
  // The existing protected publisher validator remains unchanged and accepts
  // this file as --source; this test's SHA is synthetic, never a deployment.
  const release=buildWorkBuddyStatic({sourceFile:f.outputFile,sha:'a'.repeat(40)});
  assert.equal(parseStaticRelease(release.html).sha,'a'.repeat(40));
 }finally{f.close();}
});

test('embedded catalog avoids a network asset while actual API requests remain real and unchanged',async()=>{
 const f=fixture();try{
  const built=await buildFayoStatic(f),calls=[];let workerCalls=0;
  const location=new URL('https://actual-backend.example/review.html');
  const sandbox={location,URL,Request,Response,DOMException,Promise,console,navigator:{serviceWorker:{register(){workerCalls++;throw Error('review must not register a worker');}}},fetch:async(input,options)=>{calls.push({input,options});return new Response(JSON.stringify({ok:true,from:'actual backend'}),{headers:{'Content-Type':'application/json'}});}};
  vm.createContext(sandbox);vm.runInContext(script(built.html),sandbox);
  const api=sandbox.fayoArtifactTest;assert.equal(api.label,'绯曜 FAYO');assert.equal(api.literal,'</script><script>literal()');assert.match(api.mark,/^data:/);assert.equal(await api.lazy(),'native evidence');
  const catalog=await api.catalog();assert.equal(catalog.entries[0].name,'公开 </script> 资料');assert.equal(calls.length,0,'catalog is local public metadata');
  assert.equal((await api.catalogURL()).entries[0].id,'A01','URL objects use embedded catalog');
  assert.equal((await api.catalogRequest()).entries[0].id,'A01','Request objects use embedded catalog');
  assert.equal(calls.length,0,'all supported catalog input types avoid network');
  const options={headers:{Authorization:'Bearer synthetic-test-only'},cache:'no-store'};const result=await api.state(options);assert.equal((await result.json()).from,'actual backend');assert.equal(calls.length,1);assert.equal(calls[0].input,'/api/state');assert.equal(calls[0].options,options,'authorization and request semantics are not rewritten');assert.equal(workerCalls,0);
  await api.catalogPost();assert.equal(calls.length,2,'a Request POST is not silently replaced by an embedded GET');assert.equal(calls[1].input.method,'POST');
 }finally{f.close();}
});

test('legacy and out-of-tree module imports cannot enter the new product artifact',async()=>{
 const f=fixture();try{
  fs.writeFileSync(path.join(f.dir,'old-controller.js'),'export const old=true;');
  fs.writeFileSync(path.join(f.frontendDir,'app.js'),"import '../old-controller.js';");
  await assert.rejects(buildFayoStatic(f),/independent frontend|legacy|external/);
  assert.equal(fs.existsSync(f.outputFile),false);
 }finally{f.close();}
});

test('external CSS resources, active logo markup and ambiguous source assets fail before output',async()=>{
 const f=fixture();try{
  fs.writeFileSync(path.join(f.frontendDir,'fayo.css'),'@import "https://external.example/theme.css";');
  await assert.rejects(buildFayoStatic(f),/external CSS asset/);assert.equal(fs.existsSync(f.outputFile),false);
  fs.writeFileSync(path.join(f.frontendDir,'fayo.css'),'/* url(https://external.example/removed-comment.png) */ body{color:white}');
  await assert.rejects(buildFayoStatic(f),/external CSS asset/);assert.equal(fs.existsSync(f.outputFile),false,'compaction must not hide a forbidden source resource');
  fs.writeFileSync(path.join(f.frontendDir,'fayo.css'),'body{color:rgb(1, 2, 3)');
  await assert.rejects(buildFayoStatic(f),/cannot be compacted without warnings/);assert.equal(fs.existsSync(f.outputFile),false);
  fs.writeFileSync(path.join(f.frontendDir,'fayo.css'),'body{color:white}');
  fs.writeFileSync(path.join(f.frontendDir,'mark.svg'),'<svg onload="unsafe()"></svg>');
  await assert.rejects(buildFayoStatic(f),/passive self-contained SVG/);
  fs.writeFileSync(path.join(f.frontendDir,'mark.svg'),'<svg viewBox="0 0 8 8"><path d="M1 1h6v6H1z"/></svg>');
  fs.writeFileSync(path.join(f.frontendDir,'index.html'),f.source.replace('</head>','<link rel="stylesheet" href="/nova/extra.css"></head>'));
  await assert.rejects(buildFayoStatic(f),/assets are ambiguous/);
 }finally{f.close();}
});

test('embedded credential literals and private catalog fields are rejected without replacing prior output',async()=>{
 const f=fixture();try{
  fs.writeFileSync(f.outputFile,'previous-artifact');
  fs.appendFileSync(path.join(f.frontendDir,'app.js'),"\nglobalThis.api_key='synthetic-credential-must-not-publish';");
  await assert.rejects(buildFayoStatic(f),error=>/embedded credential/.test(error.message)&&!error.message.includes('synthetic-credential'));
  assert.equal(fs.readFileSync(f.outputFile,'utf8'),'previous-artifact');
  fs.writeFileSync(path.join(f.frontendDir,'app.js'),"globalThis.identity='绯曜 FAYO';");
  fs.appendFileSync(path.join(f.frontendDir,'app.js'),"\n/* api_key='synthetic-discarded-js-credential' */\n");
  await assert.rejects(buildFayoStatic(f),error=>/embedded credential/.test(error.message)&&
    !error.message.includes('synthetic-discarded-js-credential'));
  assert.equal(fs.readFileSync(f.outputFile,'utf8'),'previous-artifact','discarded JS comments cannot hide credentials');
  fs.writeFileSync(path.join(f.frontendDir,'app.js'),"globalThis.identity='绯曜 FAYO';");
  const stylesheet=path.join(f.frontendDir,'fayo.css'),originalStyles=fs.readFileSync(stylesheet,'utf8');
  fs.writeFileSync(stylesheet,originalStyles+"/* api_key='synthetic-css-credential-must-not-publish' */");
  await assert.rejects(buildFayoStatic(f),error=>/embedded credential/.test(error.message)&&!error.message.includes('synthetic-css-credential'));
  assert.equal(fs.readFileSync(f.outputFile,'utf8'),'previous-artifact','removed comments cannot bypass the original credential gate');
  // Pure rejection fixture: these declared host labels become only a temporary
  // CSS comment. This test never requests the host or adds a runtime dependency.
  const forbiddenHost=['api','openai','com'].join('.');
  fs.writeFileSync(stylesheet,originalStyles+'/* '+forbiddenHost+' */');
  await assert.rejects(buildFayoStatic(f),/OpenAI runtime API access is forbidden/);
  assert.equal(fs.readFileSync(f.outputFile,'utf8'),'previous-artifact');
  fs.writeFileSync(stylesheet,originalStyles);
  fs.writeFileSync(f.catalogFile,JSON.stringify({schemaVersion:1,reviewDate:'2026-11-15',entries:[{id:'A01',name:'公开项',privateToken:'synthetic-sensitive-value'}]}));
  await assert.rejects(buildFayoStatic(f),/catalog must not contain credentials/);
  assert.equal(fs.readFileSync(f.outputFile,'utf8'),'previous-artifact');
 }finally{f.close();}
});

test('source files and hard links to canonical bytes cannot be used as output targets',async()=>{
 const f=fixture();try{
  const source=path.join(f.frontendDir,'index.html');
  await assert.rejects(buildFayoStatic({...f,outputFile:source}),/outside the canonical frontend/);
  const alias=path.join(f.dir,'source-alias.html');fs.linkSync(source,alias);
  await assert.rejects(buildFayoStatic({...f,outputFile:alias}),/canonical source bytes/);
  assert.equal(fs.readFileSync(source,'utf8'),f.source);
 }finally{f.close();}
});

test('standalone review reserves publisher attestation space before replacing output',async()=>{
 const f=fixture();try{
  const original=await buildFayoStatic(f);
  // Legal comments remain inline during whitespace compaction, so this still
  // exercises the final artifact's exact byte boundary and publication reserve.
  fs.appendFileSync(path.join(f.frontendDir,'fayo.css'),'/*!'+'x'.repeat(MAX_BYTES-original.sizeBytes-512-5)+'*/');
  await assert.rejects(buildFayoStatic(f),/insufficient release metadata headroom/);
  assert.equal(fs.readFileSync(f.outputFile,'utf8'),original.html);
  fs.appendFileSync(path.join(f.frontendDir,'fayo.css'),'/*!'+'x'.repeat(1019)+'*/');
  await assert.rejects(buildFayoStatic(f),/artifact identity is invalid/,'the local HTML budget remains independent of release headroom');
  assert.equal(fs.readFileSync(f.outputFile,'utf8'),original.html);
 }finally{f.close();}
});

test('the actual native FAYO source passes the unchanged static publisher validation',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-real-artifact-'));
 try{
  const outputFile=path.join(dir,'fayo.html'),built=await buildFayoStatic({outputFile});
  assert.match(built.html,/<title>绯曜 FAYO/);assert.equal(built.embeddedCatalogCount,53);assert.ok(built.sizeBytes<=MAX_BYTES-1024,'standalone must reserve release metadata space');
  console.log('FAYO actual standalone bytes: '+built.sizeBytes+' / '+(MAX_BYTES-1024));
  assert.ok(built.sources.every(s=>s.file==='../assets/model-library-catalog.json'||!s.file.includes('..')));
  assert.ok(built.sources.some(s=>s.file==='research.js'));assert.ok(built.sources.some(s=>s.file==='operations.js'));
  for (const resource of ['shortline-sheet.css','shortline/overview.css','shortline/sample-kline.csv']) {
    const expected=fs.readFileSync(path.join(__dirname,'../public/nova',resource)).toString('base64');
    assert.ok(built.sources.some(source=>source.file===resource),resource+' recorded in build manifest');
    if(resource==='shortline/sample-kline.csv'){
      const packed=built.html.match(/const fayoEmbeddedSampleKlineUrl="data:text\/csv;charset=utf-8;base64,"\+unpack\("([A-Za-z0-9+/=]+)"\);/);
      assert.ok(packed,'sample download is embedded as losslessly packed bytes');
      assert.equal(require('node:zlib').inflateRawSync(Buffer.from(packed[1],'base64')).toString('utf8'),expected,'decoded original data URL payload must match every source byte');
      assert.equal(built.sources.find(source=>source.file===resource).sha256,require('node:crypto').createHash('sha256').update(Buffer.from(expected,'base64')).digest('hex'));
    }else assert.ok(built.html.includes(';base64,'+expected),resource+' is available offline');
    assert.ok(!built.html.includes('/nova/'+resource),resource+' no longer requires a separate request');
  }
  assert.doesNotThrow(()=>validateArtifact(built.html));
  const release=buildWorkBuddyStatic({sourceFile:outputFile,sha:'b'.repeat(40)});assert.equal(parseStaticRelease(release.html).scope,'static-frontend-only');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('actual standalone app executes after its root markup and reaches the native login gate',async()=>{
 const {JSDOM,VirtualConsole}=require('../../V6_WEB/node_modules/jsdom');
 const built=await buildFayoStatic();
 assert.ok(built.html.indexOf('id="fayo-root"')<built.html.indexOf('<script data-fayo-inline="application">'),'classic bundle follows the parsed app root');
 const errors=[],calls=[],consoleEvents=new VirtualConsole();consoleEvents.on('jsdomError',error=>errors.push(error.message));
 const dom=new JSDOM(built.html,{url:'https://fayo-backend.example/review.html',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:consoleEvents,beforeParse(window){
  window.Response=Response;window.Request=Request;window.Headers=Headers;window.TextDecoder=TextDecoder;
  window.scrollTo=()=>{};window.HTMLElement.prototype.scrollIntoView=()=>{};
  window.fetch=async(input,options)=>{calls.push({input:String(input),method:options?.method||'GET'});return new Response(JSON.stringify({ok:true,role:null,hasPassword:true,hasViewPassword:true}),{headers:{'Content-Type':'application/json'}});};
 }});
 try{
  for(let attempt=0;attempt<50&&!dom.window.document.querySelector('.fy-gate');attempt++)await new Promise(resolve=>setTimeout(resolve,10));
  assert.ok(dom.window.document.querySelector('.fy-gate'),'bundled native app renders login rather than retaining a null root; fixture errors: '+errors.join(' | '));
  assert.match(dom.window.document.getElementById('fayo-root').textContent,/欢迎来到绯曜/);
  assert.ok(calls.some(call=>call.input.includes('/api/lock/status')),'actual app still requests its real backend identity route');
  assert.deepEqual(errors,[]);
 }finally{dom.window.close();}
});

test('actual standalone models page renders the embedded catalog when network assets are denied',async()=>{
 const {JSDOM,VirtualConsole}=require('../../V6_WEB/node_modules/jsdom');
 const built=await buildFayoStatic(),errors=[],networkAssets=[],calls=[];
 const events=new VirtualConsole();events.on('jsdomError',error=>errors.push(error.message));
 for(const role of ['view','edit']){
 calls.length=0;
 const dom=new JSDOM(built.html,{url:'https://fayo-backend.example/review.html#/lab/models',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:events,beforeParse(window){
  window.Response=Response;window.Request=Request;window.Headers=Headers;window.TextDecoder=TextDecoder;
  window.localStorage.setItem('qd_device','offline-model-fixture');
  window.localStorage.setItem('qd_role',role);
  window.scrollTo=()=>{};window.HTMLElement.prototype.scrollIntoView=()=>{};
  window.fetch=async(input,options)=>{
   const url=new URL(typeof input==='string'?input:input.url||input.href,window.location.href);calls.push(url.pathname);
   if(!url.pathname.startsWith('/api/')){networkAssets.push(url.pathname);throw Error('all network assets denied');}
   let body;
   if(url.pathname==='/api/lock/status')body={ok:true,role,local:false,hasPassword:true};
   else if(url.pathname==='/api/state')body={sessionRole:role,authenticated:true,trading:false,isSnapshot:true,snapshotDay:'20261113',dashboard:{rows:[],indices:[],counts:{},mood:{},strategies:[]}};
   else if(url.pathname==='/api/stream')return new Response('',{status:503});
   else throw Error('unconfigured test endpoint');
   return new Response(JSON.stringify(body),{headers:{'Content-Type':'application/json'}});
  };
 }});
 try{
  if(role==='view'){
   for(let i=0;i<100&&!dom.window.document.querySelector('.fy-gate');i++)await new Promise(resolve=>setTimeout(resolve,10));
   assert.ok(dom.window.document.querySelector('.fy-gate'));
   assert.equal(dom.window.localStorage.getItem('qd_device'),null);
   assert.equal(dom.window.document.querySelectorAll('input[type=checkbox]').length,0);
   assert.ok(!calls.includes('/api/state'));
   continue;
  }
  for(let attempt=0;attempt<100&&!dom.window.document.querySelector('input[type=checkbox]');attempt++)await new Promise(resolve=>setTimeout(resolve,10));
  const page=dom.window.document;
  assert.equal(page.querySelectorAll('input[type=checkbox]').length,built.embeddedCatalogCount,'all committed public catalog records render offline from the standalone bundle; fixture errors: '+errors.join(' | '));
  assert.match(page.getElementById('fayo-root').textContent,/模型与方法资料库/);
  assert.deepEqual(networkAssets,[],'models does not request a catalog, module, image or stylesheet from the static host');
  assert.ok(calls.includes('/api/lock/status')&&calls.includes('/api/state'),'identity and real market state remain backed by the service');
  assert.deepEqual(errors,[]);
 }finally{dom.window.close();}
 }
});

test('approved product styles retain cascade order, source hashes and publisher asset guards',async()=>{
 const f=fixture();try{
  const {JSDOM}=require('../../V6_WEB/node_modules/jsdom');
  const shell='.fy-product-shell{background:#fffefa}';
  const brief='.fy-brief-hero{color:#ffffff}';
  const layout='\n\n  .fy-wrap .fy-equivalence { margin-left: calc(100% - 1px); --research-label: "two  spaces"; padding: 2px 4px; }\n\n';
  fs.writeFileSync(path.join(f.frontendDir,'product-shell.css'),shell+layout);
  fs.writeFileSync(path.join(f.frontendDir,'decision-brief.css'),brief);
  const links='<link rel="stylesheet" href="/nova/product-shell.css"><link rel="stylesheet" href="/nova/decision-brief.css">';
  fs.writeFileSync(path.join(f.frontendDir,'index.html'),f.source.replace('</head>',links+'</head>'));
  const built=await buildFayoStatic(f);
  assert.ok(built.html.indexOf(shell)<built.html.indexOf(brief),'preserve canonical cascade order');
  for(const file of ['fayo.css','product-shell.css','decision-brief.css']){
   const raw=fs.readFileSync(path.join(f.frontendDir,file));
   assert.equal(built.sources.find(row=>row.file===file)?.sha256,require('node:crypto').createHash('sha256').update(raw).digest('hex'),'source hash remains bound to original '+file);
  }
  const compact=built.html.match(/<style data-fayo-inline="theme">([^]*?)<\/style>/)[1];
  assert.ok(compact.includes('"two  spaces"'),'whitespace inside a CSS value remains significant');
  assert.ok(!compact.includes(layout),'only the emitted stylesheet is compacted');
  assert.equal(fs.readFileSync(path.join(f.frontendDir,'product-shell.css'),'utf8'),shell+layout);
  const markup='<div class="fy-wrap"><div class="fy-product-shell fy-brief-hero fy-equivalence"></div></div>';
  const originalDOM=new JSDOM('<style>'+shell+layout+brief+'</style>'+markup);
  const compactDOM=new JSDOM('<style>'+compact+'</style>'+markup);
  try{
   const before=originalDOM.window.getComputedStyle(originalDOM.window.document.querySelector('.fy-equivalence'));
   const after=compactDOM.window.getComputedStyle(compactDOM.window.document.querySelector('.fy-equivalence'));
   for(const name of ['background-color','color','margin-left','padding','--research-label']){
    assert.notEqual(before.getPropertyValue(name),'','the original fixture actually applies '+name);
    assert.equal(after.getPropertyValue(name),before.getPropertyValue(name),'compaction preserves computed '+name);
   }
  }finally{originalDOM.window.close();compactDOM.window.close();}
  assert.doesNotMatch(built.html,/<link[^>]*rel=["']stylesheet/);
  fs.appendFileSync(path.join(f.frontendDir,'decision-brief.css'),' body{background:url(https://unapproved.example/image.png)}');
  await assert.rejects(buildFayoStatic(f),/external CSS/);
  fs.writeFileSync(path.join(f.frontendDir,'decision-brief.css'),brief);
  fs.writeFileSync(path.join(f.frontendDir,'index.html'),f.source.replace('</head>',links+links+'</head>'));
  await assert.rejects(buildFayoStatic(f),/assets are ambiguous/);
 }finally{f.close();}
});

test('literal replacement metacharacters in generated script and CSS survive HTML insertion',async()=>{
 const f=fixture();try{
  const tokens=['$&','$$',"$'",'$'+String.fromCharCode(96),'$1'];
  fs.appendFileSync(path.join(f.frontendDir,'app.js'),'\nglobalThis.fayoReplacementTokens='+JSON.stringify(tokens)+';');
  fs.appendFileSync(path.join(f.frontendDir,'fayo.css'),' .token{--replacement:'+JSON.stringify(tokens.join(' '))+'}');
  const built=await buildFayoStatic(f);
  const sandbox={location:new URL('https://actual-backend.example/review.html'),URL,Request,Response,DOMException,Promise,console,navigator:{},fetch:async()=>new Response('{}')};
  vm.createContext(sandbox);vm.runInContext(script(built.html),sandbox);
  assert.deepEqual(JSON.parse(JSON.stringify(sandbox.fayoReplacementTokens)),tokens);
  assert.ok(built.html.includes(JSON.stringify(tokens.join(' '))),'CSS substitution tokens must remain literal');
 }finally{f.close();}
});

test('artifact-only identifier compaction preserves public properties, function and class names',async()=>{
 const f=fixture();try{
  const app=path.join(f.frontendDir,'app.js');
  fs.appendFileSync(app,"\nfunction NamedResearchReader(){return {sourceDay:'20261113',isSnapshot:true};} class EvidenceError extends Error{}; globalThis.compactionFixture={fn:NamedResearchReader.name,cls:EvidenceError.name,value:NamedResearchReader()};");
  const original=fs.readFileSync(app,'utf8'),built=await buildFayoStatic(f);
  const sandbox={location:new URL('https://fixture.invalid/'),URL,Request,Response,DOMException,Promise,console,navigator:{},fetch:async()=>new Response('{}')};
  vm.createContext(sandbox);vm.runInContext(script(built.html),sandbox);
  assert.equal(sandbox.compactionFixture.fn,'NamedResearchReader');
  assert.equal(sandbox.compactionFixture.cls,'EvidenceError');
  assert.equal(sandbox.compactionFixture.value.sourceDay,'20261113');
  assert.equal(sandbox.compactionFixture.value.isSnapshot,true);
  assert.equal(fs.readFileSync(app,'utf8'),original);
 }finally{f.close();}
});

test('standalone insertion preserves literal JavaScript replacement sequences',async()=>{
 const f=fixture();try{
  const literal=['$$','$&',"$'",'$'+String.fromCharCode(96),'$1'];
  fs.appendFileSync(path.join(f.frontendDir,'app.js'),'\nglobalThis.literalDollars='+JSON.stringify(literal)+';');
  const built=await buildFayoStatic(f),sandbox={location:new URL('https://test.example/review.html'),URL,Request,Response,DOMException,Promise,console,navigator:{},fetch:async()=>new Response('{}')};
  vm.createContext(sandbox);vm.runInContext(script(built.html),sandbox);
  assert.deepEqual(Array.from(sandbox.literalDollars),literal);
 }finally{f.close();}
});

test('packed public sample CSV reconstructs the exact original data URL without a network asset request',async()=>{
 const f=fixture();try{
  fs.mkdirSync(path.join(f.frontendDir,'shortline'));
  const csv='date,close,备注\r\n'+Array.from({length:512},(_,i)=>'2026-12-04,'+(100+i)+',样例\r\n').join('');
  const file=path.join(f.frontendDir,'shortline/sample-kline.csv');
  fs.writeFileSync(file,csv);
  fs.appendFileSync(path.join(f.frontendDir,'app.js'),"\nglobalThis.sampleDownload='/nova/shortline/sample-kline.csv';");
  const built=await buildFayoStatic(f),again=await buildFayoStatic({...f,outputFile:undefined});
  assert.equal(built.html,again.html);
  assert.doesNotMatch(built.html,/\/nova\/shortline\/sample-kline\.csv/);
  const calls=[],sandbox={location:new URL('https://actual-backend.example/review.html'),URL,Request,Response,DOMException,Promise,console,navigator:{},atob,btoa,TextDecoder,TextEncoder,fetch:async(...args)=>{calls.push(args);throw Error('network not allowed');}};
  vm.createContext(sandbox);vm.runInContext(script(built.html),sandbox);
  assert.equal(sandbox.sampleDownload,'data:text/csv;charset=utf-8;base64,'+Buffer.from(csv).toString('base64'));
  assert.equal(calls.length,0);
  assert.equal(fs.readFileSync(file,'utf8'),csv);
  assert.equal(built.sources.find(s=>s.file==='shortline/sample-kline.csv')?.sha256,require('node:crypto').createHash('sha256').update(csv).digest('hex'));
  const previous=fs.readFileSync(f.outputFile,'utf8');
  fs.writeFileSync(file,csv+"\napi_key='synthetic-not-for-publishing'");
  await assert.rejects(buildFayoStatic(f),/embedded credential/);
  assert.equal(fs.readFileSync(f.outputFile,'utf8'),previous);
 }finally{f.close();}
});

test('public prose packing preserves original values, syntax boundaries, property keys and directives',()=>{
 const ts=require('../../V6_WEB/node_modules/typescript'),{inflateRawSync}=require('node:zlib');
 const prose='研究记录必须保留完整原始数据来源与明确的交易日证据，未知状态不得冒充成功。';
 const key='这是一个很长的原始公开属性名称不能被改写或删除而影响对象身份';
 const values=Array.from({length:1200},(_,i)=>prose+' 第'+i+'条');
 const source='(()=>{"use strict";const values='+JSON.stringify(values)+';const obj={'+JSON.stringify(key)+':'+JSON.stringify(prose)+'};function report(){return'+JSON.stringify(prose)+';}globalThis.out={values,obj,name:report.name,message:report(),text:'+JSON.stringify(prose)+'+"！",other:"/api/research",template:'+String.fromCharCode(96)+prose+String.fromCharCode(96)+'};})();';
 const result=packPublicText(source,ts);
 assert.ok(result.packed&&result.count>1000);
 assert.ok(result.bundle.includes(JSON.stringify(key)));assert.ok(result.bundle.includes('"use strict"'));
 assert.ok(result.bundle.includes(String.fromCharCode(96)+prose+String.fromCharCode(96)));
 assert.ok(result.bundle.includes('"/api/research"'));assert.ok(result.bundle.includes('return(__fyT['));
 const a={},b={__fyT:Object.freeze(JSON.parse(inflateRawSync(Buffer.from(result.packed,'base64')).toString('utf8')))};
 vm.runInNewContext(source,a);vm.runInNewContext(result.bundle,b);
 assert.equal(JSON.stringify(a.out),JSON.stringify(b.out));assert.equal(b.out.name,'report');
 assert.equal(packPublicText('const x="短句";',ts).packed,null);
 assert.throws(()=>packPublicText('const __fyT=1;',ts),/Reserved/);
 assert.throws(()=>packPublicText('const a = ;',ts),/cannot be parsed/);
 assert.ok(Buffer.byteLength(result.bundle)+result.packed.length<Buffer.byteLength(source));
});

test('large native public text uses the shared offline decoder and leaves native files intact',async()=>{
 const f=fixture();try{
  const prose='研究记录必须保留完整原始数据来源与明确的交易日证据，未知状态不得冒充成功。';
  const messages=Array.from({length:1200},(_,i)=>prose+' 第'+i+'条');
  const app=path.join(f.frontendDir,'app.js');
  fs.appendFileSync(app,'\nglobalThis.fayoPublicTextFixture='+JSON.stringify(messages)+';');
  const source=fs.readFileSync(app,'utf8'),built=await buildFayoStatic(f),again=await buildFayoStatic({...f,outputFile:undefined});
  assert.equal(built.html,again.html);assert.match(built.html,/const __fyT=Object\.freeze\(JSON\.parse\(unpack\("/);
  assert.ok(!built.html.includes(messages[500]));
  const calls=[],sandbox={location:new URL('https://fixture.invalid/'),URL,Request,Response,DOMException,Promise,console,navigator:{},atob,btoa,TextDecoder,TextEncoder,fetch:async(...args)=>{calls.push(args);throw Error('network not allowed');}};
  vm.createContext(sandbox);vm.runInContext(script(built.html),sandbox);
  assert.deepEqual(Array.from(sandbox.fayoPublicTextFixture),messages);assert.equal(calls.length,0);
  assert.equal(fs.readFileSync(app,'utf8'),source);
  assert.doesNotThrow(()=>buildWorkBuddyStatic({sourceFile:f.outputFile,sha:'b'.repeat(40)}));
 }finally{f.close();}
});

test('repeated short public labels share a lossless dictionary while unique tiny text and property identities stay literal',()=>{
 const ts=require('../../V6_WEB/node_modules/typescript'),{inflateRawSync}=require('node:zlib');
 const repeated='原依据待核验',unique='尚待独立核验',tiny='保留原记录';
 const source='globalThis.labels='+JSON.stringify(Array(1600).fill(repeated).concat(unique,tiny))+
  ';globalThis.record={'+JSON.stringify(repeated)+':1};';
 const packed=packPublicText(source,ts);assert.ok(packed.packed);
 const dictionary=JSON.parse(inflateRawSync(Buffer.from(packed.packed,'base64')).toString('utf8'));
 assert.equal(dictionary.filter(value=>value===repeated).length,1);
 assert.equal(dictionary.includes(unique),false);assert.equal(dictionary.includes(tiny),false);
 assert.ok(packed.bundle.includes(JSON.stringify(unique)));assert.ok(packed.bundle.includes(JSON.stringify(tiny)));
 assert.ok(packed.bundle.includes(JSON.stringify(repeated)+':1'),'object keys retain the exact original identity');
 const before={},after={__fyT:Object.freeze(dictionary)};
 vm.runInNewContext(source,before);vm.runInNewContext(packed.bundle,after);
 assert.equal(JSON.stringify(after.labels),JSON.stringify(before.labels));assert.equal(JSON.stringify(after.record),JSON.stringify(before.record));
 assert.ok(Buffer.byteLength(packed.bundle)+packed.packed.length<Buffer.byteLength(source)-4096);
});

test('assigned and fallback public prose preserves setters, short circuit results and property identities',()=>{
 const ts=require('../../V6_WEB/node_modules/typescript'),{inflateRawSync}=require('node:zlib');
 const prose='原始研究说明必须保留完整证据与未知状态，页面读取不得改变正式判断。';
 const key='原始公开属性名称必须保持一致不可被压缩引用替换';
 const statements=Array.from({length:1200},(_,i)=>{
  const literal=JSON.stringify(prose+' 第'+i+'条');
  switch(i%5){
   case 0:return 'sink['+JSON.stringify(key)+']='+literal+';';
   case 1:return 'values.push(choose("")||'+literal+');';
   case 2:return 'values.push(choose("原值")||'+literal+');';
   case 3:return 'values.push(choose(null)??'+literal+');';
   default:return 'values.push(choose(0)??'+literal+');';
  }
 }).join('');
 const source='(()=>{"use strict";const values=[];let calls=0;const sink={set ['+JSON.stringify(key)+'](value){values.push(value)}};function choose(value){calls++;return value;}'+statements+'globalThis.out={values,calls,keys:Object.keys(sink)};})();';
 const packed=packPublicText(source,ts);assert.ok(packed.packed,'ordinary assignments and logical fallback values use the existing public dictionary');
 const dictionary=JSON.parse(inflateRawSync(Buffer.from(packed.packed,'base64')).toString('utf8'));
 for(let i=0;i<5;i++)assert.ok(dictionary.includes(prose+' 第'+i+'条'));
 assert.equal(dictionary.includes(key),false,'computed property identities stay literal');
 assert.ok(packed.bundle.includes('sink['+JSON.stringify(key)+']'));
 const before={},after={__fyT:Object.freeze(dictionary)};
 vm.runInNewContext(source,before);vm.runInNewContext(packed.bundle,after);
 assert.equal(JSON.stringify(after.out),JSON.stringify(before.out));
 assert.equal(after.out.calls,960,'original left operands are evaluated exactly once');
 assert.equal(after.out.values[2],'原值');assert.equal(after.out.values[4],0,'nullish fallback preserves an existing zero');
 assert.equal(packPublicText(source,ts).packed,packed.packed,'identical source yields deterministic dictionary bytes');
});

test('compact dictionary references preserve token boundaries, expression precedence and constructed argument values',()=>{
 const ts=require('../../V6_WEB/node_modules/typescript'),{inflateRawSync}=require('node:zlib');
 const prose='原始研究说明必须保留完整证据与未知状态，页面读取不得改变正式判断。',literal=JSON.stringify(prose);
 const values=Array.from({length:1200},(_,i)=>prose+' 第'+i+'条');
 const source='(()=>{"use strict";const values='+JSON.stringify(values)+';let assigned;assigned='+literal+';'+
  'function message(){return'+literal+';}function prefix(){return'+literal+'+1;}function Hold(value){this.value=value;}'+
  'function choose(value){return value;}globalThis.out={values,assigned,returned:message(),prefix:prefix(),suffix:2+'+literal+
  ',call:choose('+literal+'),constructed:new Hold('+literal+').value,conditional:true?'+literal+':"无",fallback:""||'+literal+
  ',kept:0??'+literal+',keys:Object.keys({'+literal+':1})};})();';
 const packed=packPublicText(source,ts);assert.ok(packed.packed);
 assert.ok(packed.bundle.includes('values=[__fyT['),'array references do not spend redundant grouping bytes');
 assert.ok(packed.bundle.includes('return(__fyT['),'adjacent keyword and reference retain their lexical boundary');
 const before={},after={__fyT:Object.freeze(JSON.parse(inflateRawSync(Buffer.from(packed.packed,'base64')).toString('utf8')))};
 vm.runInNewContext(source,before);vm.runInNewContext(packed.bundle,after);
 assert.equal(JSON.stringify(after.out),JSON.stringify(before.out));
 assert.equal(after.out.kept,0);assert.deepEqual(Array.from(after.out.keys),[prose]);
});

test('SYS42 embeds the original match history style and denies alternate or remote assets',async()=>{
 const f=fixture();
 try{
  const file='strategy-match-history.css';
  const css=fs.readFileSync(path.join(__dirname,'../public/nova',file));
  const style=path.join(f.frontendDir,file);
  fs.writeFileSync(style,css);
  const index=path.join(f.frontendDir,'index.html');
  const entry=name=>f.source.replace('</head>','<link rel="stylesheet" href="/nova/'+name+'"></head>');
  fs.writeFileSync(index,entry(file));
  const built=await buildFayoStatic(f);
  assert.match(built.html,/\.fy-match-history\s*\{/);
  assert.doesNotMatch(built.html,/href=["']\/nova\/strategy-match-history/);
  assert.equal(built.sources.find(s=>s.file===file)?.sha256,require('node:crypto').createHash('sha256').update(css).digest('hex'));
  fs.appendFileSync(style,'\n.fy-match-history{background:url(https://unapproved.example/photo.png)}');
  await assert.rejects(buildFayoStatic(f),/external CSS/);
  fs.writeFileSync(index,entry('strategy-match-history-copy.css'));
  await assert.rejects(buildFayoStatic(f),/assets are ambiguous/);
 }finally{f.close();}
});
