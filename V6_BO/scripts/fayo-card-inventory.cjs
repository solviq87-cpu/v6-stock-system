const fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright');
const repo=process.cwd(),dir=process.argv[2];
if(!dir)throw Error('需要指定隔离核验输出目录');
const {createFixture}=require(path.join(repo,'V6_BO/tests/helpers/v6-studio-fixture'));
const map=fs.readFileSync('docs/validation/fayo-final-ui-20261201/FUNCTION_MAP.md','utf8');
const src=fs.readFileSync('V6_BO/public/nova/app.js','utf8').split('const WORKSPACE_ROUTES={')[1].split('const workspaceIndex=')[0];
const routes=new Set([...map.matchAll(/\| \/#\/([^ ]+) \|/g)].map(m=>m[1]));
for(const m of src.matchAll(/\['[^']+','(lab|pulse|settings|inbox|opportunities|assets)','([^']+)'/g))routes.add(m[1]+'/'+m[2]);
(async()=>{
 fs.mkdirSync(dir,{recursive:true});
 const {productRows}=await import(path.join(repo,'V6_BO/public/nova/product-workspaces.mjs'));
 for(const row of productRows)routes.add(row[2]+'/'+row[3]);
 const server=await createFixture({count:0}),origin='http://127.0.0.1:'+server.port;
 // Record the real component call site in this disposable fixture, including cards with no upstream records.
 const ui=path.join(server.tmp,'public/nova/ui.js'),source=fs.readFileSync(ui,'utf8');
 const hook='const node = document.createElement(tag);';
 if(source.split(hook).length!==2)throw Error('无法定位原生组件构造入口');
 fs.writeFileSync(ui,source.replace(hook,hook+String.raw`
  if(['section','article','details','button','h1','h2','h3','h4','a'].includes(tag)||String(attrs?.class||'').includes('card')){
   const origin=new Error().stack.split('\n').filter(line=>line.includes('/nova/')&&!line.includes('/nova/ui.js:'))[0];
   const loc=origin?.match(/(?:https?:\/\/[^/]+)(\/nova\/[^?)\s:]+)(?:\?[^:)\s]*)?:(\d+):(\d+)/);
   if(loc)node.dataset.qaComponent=loc[1]+':'+loc[2];
  }`));
 let browser;const reports=[];
 try{
  browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
  const sweep=async(width,role)=>{
   const context=await browser.newContext({viewport:{width,height:width===390?844:1000},serviceWorkers:'block'}),p=await context.newPage();
   const rows=[],faults=[],external=[],responses=[];let route='login';
   p.on('response',res=>{const u=new URL(res.url());if(u.origin===origin&&u.pathname.startsWith('/api/'))responses.push({path:u.pathname,status:res.status()});});
   await context.addInitScript(({token,role})=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role',role);},{token:role==='edit'?server.token:server.viewerToken,role});
   p.on('pageerror',e=>faults.push({route,error:e.message.slice(0,240)}));await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===origin)return r.continue();external.push(u.hostname);return r.abort();});
   const base=origin+(width===390?'/m':'/');
   await p.goto(base);await p.locator('.fy-product-title h1').waitFor();
   for(const r of routes){
    route=r; const since=responses.length;
    await p.goto(base+'#/'+r,{waitUntil:'domcontentloaded'});
    await p.waitForFunction(()=>document.querySelector('.fy-main>:not(.fy-loading)')&&document.querySelector('.fy-product-title h1')?.textContent.trim());
    await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    for(const target of await p.locator('[data-workspace-route]').evaluateAll(nodes=>nodes.map(n=>n.dataset.workspaceRoute)))routes.add(target);
    await p.locator('.fy-main > [data-pending-route]').waitFor({state:'detached',timeout:4000}).catch(()=>{});
    const row=await p.evaluate(expected=>{
     const body=document.querySelector('.fy-main').innerText;
     const active=document.querySelector('[data-workspace-route][aria-current="page"]')?.dataset.workspaceRoute||null;
     const main=document.querySelector('.fy-main');
     const selector='section,article,details,.fy-brief-tile,.fy-brief-watch li,[role="tabpanel"],[class$="-card"],[class*="-card "],[role="group"]';
     const elements=new Set(main.querySelectorAll(selector));
     for(const heading of main.querySelectorAll('h2,h3,h4'))if(!heading.closest(selector))elements.add(heading.parentElement);
     for(const action of main.querySelectorAll('a,button'))if(!action.closest(selector))elements.add(action);
     const cards=[...elements].map((el,index)=>{
      const label=el.querySelector(':scope > summary,.fy-brief-tile-label,h1,h2,h3,h4,button')?.textContent?.trim()||
        (el.matches('button,a')?el.textContent.trim():'');
      return {index,component:el.dataset.qaComponent||el.querySelector('[data-qa-component]')?.dataset.qaComponent||null,kind:el.tagName.toLowerCase(),class:el.className,label:(el.getAttribute('aria-label')||label||'未标名').slice(0,100),
       action:el.matches('button,a')?'操作或跳转':el.querySelector('button,a')?'包含操作':'展示',
       hasDisclosure:el.matches('details')||!!el.querySelector('details'),visible:!!el.getClientRects().length,
       excerpt:(el.innerText||el.textContent||'').trim().replace(/\s+/g,' ').slice(0,180)};
     });
     return {cards,route:expected,hash:location.hash,active,primary:document.querySelector('.fy-product-title h1').textContent,firstHeading:main.querySelector('h1,h2,h3')?.textContent||null,textLength:body.trim().length,loadError:body.includes('该工作空间暂时未能打开'),errorDetail:body.includes('该工作空间暂时未能打开')?body.slice(0,500):null,overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth)};
    },r);
    row.responsePaths=responses.slice(since);rows.push(row);
   }
   reports.push({width,role,rows,faults,external});await context.close();
  };
  // Independent sessions and fixture accounts, with no writes after login.
  for(const width of [1440,390])for(const role of ['edit','view'])await sweep(width,role);
  const issues=reports.flatMap(v=>v.rows.filter(r=>!r.textLength||r.loadError||r.overflow>1||r.hash!=='#/'+r.route||(r.active&&r.active!==r.route)).map(r=>({width:v.width,...r})));
  fs.writeFileSync(path.join(dir,'全部路由浏览器核对.json'),JSON.stringify({sha:require('node:child_process').execFileSync('git',['rev-parse','HEAD'],{cwd:repo,encoding:'utf8'}).trim(),scope:'Isolated editor/viewer. DOM cards and same-route responses. Requests shared through state/cache are not field-level proof.',reports,issues},null,2));
  console.log(JSON.stringify({routes:routes.size,issues,errors:reports.map(x=>x.faults),external:reports.map(x=>x.external)}));
 }finally{if(browser)await browser.close();await server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
