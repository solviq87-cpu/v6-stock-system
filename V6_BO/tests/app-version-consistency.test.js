'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
function version(f){
 const m=read(f).match(/\bconst APP_VER\s*=\s*'([0-9]{8}[a-z]{2})'/);
 assert.ok(m,`缺少版本变量: ${f}`);return m[1];
}
test('server, official native desktop/phone entry and PWA cache use one deployment version',()=>{
 const versionMain=version('server.js');
 assert.equal(version('public/sw.js'),versionMain,'正式缓存版本不一致');
 const entry=read('public/nova/index.html');
 assert.equal(entry.match(/name="application-version" content="([^"]+)"/)?.[1],versionMain,'正式双端入口版本不一致');
 assert.ok(entry.includes('/nova/app.js?v='+versionMain));
 assert.ok(entry.includes('/nova/fayo.css?v='+versionMain));
});
test('legacy desktop JS and phone keep the retained recovery release version',()=>{
 assert.equal(version('public/assets/app.js'),'20261115dc');
 assert.equal(version('public/mobile.html'),'20261115dc');
 assert.ok(read('public/index.html').includes('/assets/app.js?v=20261115dc'));
});
test('UI14 recovery controllers use their own receipt and never remove the active service worker',async()=>{
 const vm=require('node:vm'),active=version('server.js');
 for(const [file,fn,end] of [['public/mobile.html','checkMobVer','function onPageVisible('],
  ['public/assets/app.js','checkAppVer','function applyUpdate(']]){
  const source=read(file),pinned=version(file);
  const refresh=source.slice(source.indexOf('function forceRefreshToLatest('),source.indexOf('\n}',source.indexOf('function forceRefreshToLatest('))+2);
  const check=source.slice(source.indexOf('async function '+fn+'('),source.indexOf(end));
  let receipt,navigated=0,workers=0;
  const ctx={APP_VER:pinned,URL,fetch:async()=>({json:async()=>receipt}),draftHas:()=>false,draftSnap(){},
   document:{},navigator:{serviceWorker:{getRegistrations(){workers++;return Promise.resolve([])}}},
   location:{pathname:'/legacy/m',href:'http://localhost/legacy/m',replace(){navigated++}}};
  const run=vm.runInNewContext(refresh+'\n'+check+'\n'+fn,ctx);
  for(const recoveryAppVer of [pinned,undefined,'<bad>']){
   receipt={appVer:active,recoveryAppVer};
   assert.equal(await run(),false);assert.equal(navigated,0);
  }
  receipt={appVer:pinned,recoveryAppVer:'20261231zz'};
  assert.equal(await run(),true);assert.equal(navigated,1);assert.equal(workers,0);
 }
});
