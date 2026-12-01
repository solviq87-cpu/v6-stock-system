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
 let browser;const reports=[];
 try{
  browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
  const sweep=async(width,role)=>{
   const context=await browser.newContext({viewport:{width,height:width===390?844:1000},serviceWorkers:'block'}),p=await context.newPage();
   const rows=[],faults=[],external=[],responses=[],inFlight=new Set();let route='login',activity=0;
   p.on('request',req=>{const pathname=new URL(req.url()).pathname;
    if(pathname.startsWith('/api/')&&pathname!=='/api/stream'){inFlight.add(req);activity=Date.now();}});
   for(const event of ['requestfinished','requestfailed'])p.on(event,req=>{if(inFlight.delete(req))activity=Date.now();});
   await context.addInitScript(()=>{
    const origins=new WeakMap(),reads=new Map(),prepared=new WeakSet();
    function frames(){
     return [...new Error().stack.matchAll(/(?:https?:\/\/[^/]+)(\/nova\/[^?)\s:]+)(?:\?[^:)\s]*)?:(\d+):(\d+)/g)]
      .map(m=>m[1]+':'+m[2]).filter(x=>!x.startsWith('/nova/ui.js:')&&!x.startsWith('/nova/client.js:')).slice(0,5);
    }
    const create=document.createElement;
    document.createElement=function(tag,...args){
     const node=create.call(this,tag,...args);
     if(/^(section|article|div|li|details|button|a|h[1-4]|p|small|span|dd|strong|summary)$/i.test(tag))origins.set(node,frames());
     return node;
    };
    const parse=Response.prototype.json;
    Response.prototype.json=async function(){
     const result=await parse.call(this),url=new URL(this.url);
     if(url.origin!==location.origin||!url.pathname.startsWith('/api/'))return result;
     function track(object,prefix){
      if(!object||typeof object!=='object'||prepared.has(object))return object;
      prepared.add(object);
      for(const key of Object.keys(object)){
       let value=object[key];
       const field=Array.isArray(object)?prefix+'[]':prefix?prefix+'.'+key:key;
       Object.defineProperty(object,key,{enumerable:true,configurable:true,set(next){value=next;},get(){
        const loc=frames()[0];
        if(loc){
         const anchor=location.hash+' '+loc;
         if(!reads.has(anchor))reads.set(anchor,new Set());
         reads.get(anchor).add(url.pathname+' '+field);
        }
        return track(value,field);
       }});
      }
      return object;
     }
     return track(result,'');
    };
    window.fayoCardTrace=element=>{
     const direct=origins.get(element)||[],anchors=new Set(direct);
     for(const child of element.querySelectorAll('h2,h3,h4,p,small,dd,strong,span,summary'))
      for(const frame of origins.get(child)||[])anchors.add(frame);
     const used=new Set();
     for(const anchor of anchors)for(const field of reads.get(location.hash+' '+anchor)||[])used.add(field);
     return {component:direct.find(f=>!f.startsWith('/nova/app.js:'))||direct[0]||null,renderFrames:direct,observedFields:[...used].sort()};
    };
   });
   p.on('response',res=>{const u=new URL(res.url());if(u.origin===origin&&u.pathname.startsWith('/api/'))responses.push({path:u.pathname,status:res.status()});});
   await context.addInitScript(({token,role})=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role',role);},{token:role==='edit'?server.token:server.viewerToken,role});
   p.on('pageerror',e=>faults.push({route,error:e.message.slice(0,240)}));await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===origin)return r.continue();external.push(u.hostname);return r.abort();});
   const base=origin+(width===390?'/m':'/');
   await p.goto(base);await p.locator('.fy-product-title h1').waitFor();
   for(const r of routes){
    route=r; activity=Date.now();const since=responses.length;
    await p.goto(base+'#/'+r,{waitUntil:'domcontentloaded'});
    await p.waitForFunction(()=>document.querySelector('.fy-main>:not(.fy-loading)')&&document.querySelector('.fy-product-title h1')?.textContent.trim());
    await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    for(const target of await p.locator('[data-workspace-route]').evaluateAll(nodes=>nodes.map(n=>n.dataset.workspaceRoute)))routes.add(target);
    await p.locator('.fy-main > [data-pending-route]').waitFor({state:'detached',timeout:4000}).catch(()=>{});
    const until=Date.now()+1800;
    while((inFlight.size||Date.now()-activity<90)&&Date.now()<until)await new Promise(resolve=>setTimeout(resolve,30));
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
      return {index,...window.fayoCardTrace(el),kind:el.tagName.toLowerCase(),class:el.className,label:(el.getAttribute('aria-label')||label||'未标名').slice(0,100),
       action:el.matches('button,a')?'操作或跳转':el.querySelector('button,a')?'包含操作':'展示',
       hasDisclosure:el.matches('details')||!!el.querySelector('details'),visible:!!el.getClientRects().length,
       excerpt:(el.innerText||el.textContent||'').trim().replace(/\s+/g,' ').slice(0,180)};
     });
     return {cards,route:expected,hash:location.hash,active,primary:document.querySelector('.fy-product-title h1').textContent,firstHeading:main.querySelector('h1,h2,h3')?.textContent||null,textLength:body.trim().length,loadError:body.includes('该工作空间暂时未能打开'),errorDetail:body.includes('该工作空间暂时未能打开')?body.slice(0,500):null,overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth)};
    },r);
    row.pendingApiAtCapture=inFlight.size;row.responsePaths=responses.slice(since);rows.push(row);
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
