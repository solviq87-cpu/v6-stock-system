'use strict';
// Run via the same loopback-only network namespace used for api-reproduce.sh.
const path=require('node:path'), fs=require('node:fs'), os=require('node:os'), cp=require('node:child_process');
const crypto=require('node:crypto'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.resolve(process.argv[2]||process.cwd());
const {createFixture}=require(path.join(root,'V6_BO/tests/helpers/v6-studio-fixture'));
const sources=['V6_BO/server.js','V6_BO/public/nova/market.js','V6_BO/public/nova/operations.js','V6_BO/public/nova/app.js','V6_BO/tests/fayo-market-digest.test.mjs'];
const hash=filename=>crypto.createHash('sha256').update(fs.readFileSync(path.join(root,filename))).digest('hex');
const result={head:cp.execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),
  sourceDirty:cp.execFileSync('git',['-C',root,'status','--porcelain','--',...sources],{encoding:'utf8'}).trim().length>0,
  sha256:Object.fromEntries(sources.map(file=>[file,hash(file)])),
  interfaces:cp.execFileSync('ip',['-o','link','show'],{encoding:'utf8'}).split('\n').filter(Boolean).map(s=>s.split(':')[1].trim()),
  startedAt:new Date().toISOString(),inputs:'synthetic private records and accounts',externalBrowserRequests:0,realNotifications:0,cases:{}};
assert.deepEqual(result.interfaces,['lo']);
assert.equal(cp.execFileSync('ip',['route','show','default'],{encoding:'utf8'}).trim(),'');
const mark=(id,detail)=>{result.cases[id]={passed:true,...detail};};
(async()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-digest-')),clockFile=path.join(directory,'clock');
 const at=Date.parse('2026-12-02T10:00:00+08:00');fs.writeFileSync(clockFile,String(at));
 const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
 const original=fs.readFileSync(path.join(root,'V6_BO/server.js'),'utf8');assert.ok(original.includes(anchor));
 const seeded=original.replace(anchor,anchor+"\nS.stocksAt=Date.now(); S.idxDisc={day:'2026-12-01',signal:'exit',close:3033.25,prevHigh:3105,prevLow:3040,at:Date.now()-3600000}; S.mainline={items:[{sector:'合成行业'}]};");
 const f=await createFixture({clockFile,count:2,serverSource:seeded});
 let browser;
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
  const origin='http://127.0.0.1:'+f.port;
  async function open(role,token,width){
   const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'});
   await ctx.addInitScript(({role,token})=>{Object.defineProperty(Navigator.prototype,'onLine',{configurable:true,get:()=>true});localStorage.setItem('qd_device',token);localStorage.setItem('qd_role',role);},{role,token});
   await ctx.route('**/*',r=>{if(new URL(r.request().url()).origin===origin)return r.continue();result.externalBrowserRequests++;return r.abort();});
   const page=await ctx.newPage();page.setDefaultTimeout(9000);return page;
  }
  for(const [role,token,width] of [['edit',f.deviceToken,1200],['view',f.viewerToken,390]]){
   const page=await open(role,token,width);let reads=0;
   page.on('request',r=>{if(new URL(r.url()).pathname==='/api/mobile-digest')reads++;});
   await page.goto(origin+'/#/pulse/market-overview');const panel=page.locator('#fy-market-digest-details');await panel.waitFor();
   assert.equal(reads,0);const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/mobile-digest');
   await panel.locator('summary').click();const raw=await (await response).json();
   const fields=['day','signal','close','prevHigh','prevLow','fresh'];
   const projected=Object.fromEntries(fields.map(k=>[k,raw.idxDisc[k]]));
   assert.deepEqual(projected,{day:'2026-12-01',signal:'exit',close:3033.25,prevHigh:3105,prevLow:3040,fresh:false});
   await panel.getByText(/收盘低于前日最低点/).waitFor();
   const rendered=await panel.innerText();for(const text of ['2026-12-01','3,033.25','3,105.00','3,040.00','超过更新窗口','合成行业','已关闭','账户风控'])assert.ok(rendered.includes(text),text);
   assert.equal(reads,1);
   mark('discipline-'+role,{role,width,actualEndpoint:'/api/mobile-digest',readsBeforeExpand:0,readsAfterExpand:reads,original:projected,summarySilent:raw.digestSilent,mainline:raw.mainline.map(x=>x.sector),visibleHistory:true});
   await page.context().close();
  }
  const page=await open('edit',f.deviceToken,1200);
  const readCfg=()=>f.request('/api/config').then(r=>r.body);
  const digest=()=>f.request('/api/mobile-digest').then(r=>r.body.digestSilent);
  const initial=await readCfg();assert.equal(initial.cfgSet.digestSilent.value,false);assert.equal(await digest(),false);
  await page.goto(origin+'/#/settings/preferences');
  for(const target of [true,false]){
   const checkbox=page.locator('input[name="digestSilent"]'),form=page.locator('form').filter({has:checkbox});
   await checkbox.waitFor();await form.getByText(/开启后不再定时推送/).waitFor();
   assert.equal(await checkbox.isChecked(),!target);
   await checkbox.setChecked(target);
   const save=form.getByRole('button',{name:'保存',exact:true});
   assert.equal(await save.isDisabled(),false);
   await save.click();
   await form.getByRole('button',{name:'确认保存',exact:true}).waitFor();
   const wait=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/config'&&r.request().method()==='POST');
   await form.getByRole('button',{name:'确认保存',exact:true}).click();
   const res=await wait,patch=res.request().postDataJSON();
   assert.deepEqual(Object.keys(patch).sort(),['digestSilent','expectedRevision']);assert.equal(patch.digestSilent,target);
   const saved=await res.json();assert.equal(saved.ok,true);assert.equal((await readCfg()).cfgSet.digestSilent.value,target);assert.equal(await digest(),target);
   const readonly=await f.request('/api/config','POST',{digestSilent:!target,expectedRevision:saved.revision},f.viewerToken);
   assert.equal(readonly.body.ok,false);assert.equal(await digest(),target);
   await page.waitForFunction(expected=>{const checkbox=document.querySelector('input[name="digestSilent"]');return checkbox?.defaultChecked===expected&&checkbox.closest('form')?.querySelector('button[type="submit"]')?.disabled;},target);
   await page.goto(origin+'/#/pulse/market-overview');const panel=page.locator('#fy-market-digest-details');
   await panel.locator('summary').click();await panel.getByText(new RegExp('定时摘要静默：'+(target?'已开启':'已关闭'))).waitFor();
   mark('settings-digest-'+target,{originalCheckbox:'digestSilent',savedValue:target,patchKeys:Object.keys(patch).sort(),readBackConfig:target,readBackLegacyDigest:target,marketResultVisible:true,viewerWriteRejected:true});
   await panel.locator('summary').click();assert.equal(await panel.evaluate(n=>n.open),false);
   await page.goto(origin+'/#/settings/preferences');
  }
 }finally{if(browser)await browser.close();await f.close();fs.rmSync(directory,{recursive:true,force:true});}
 result.finishedAt=new Date().toISOString();assert.equal(result.externalBrowserRequests,0);
 console.log(JSON.stringify(result,null,2));
})().catch(e=>{result.failure=String(e.message).split('\n').filter(l=>!l.includes('http://')).slice(0,6).join(' ').slice(0,500);console.log(JSON.stringify(result,null,2));process.exitCode=1;});
