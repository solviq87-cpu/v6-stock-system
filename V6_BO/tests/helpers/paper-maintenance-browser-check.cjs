'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {createFixture}=require('./v6-studio-fixture');
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
// Original native maintenance, HTTP, authority files and full server restarts.
// All opening records and projection faults are isolated test inputs.
async function checkPaperMaintenance({browser,output}){
 const results=[],pageErrors=[],externalRequests=[],source=fs.readFileSync(path.join(__dirname,'../../server.js'),'utf8');
 const now=Date.parse('2026-12-01T10:30:00+08:00'),buyAt=Date.parse('2026-11-30T10:30:00+08:00');
 const buy=(code,shares,price,t)=>({t,side:'买入',code,name:'隔离持仓'+code,price,shares,amount:shares*price,fee:5,basis:shares*price+5,pnl:null,reason:'synthetic historical opening; not a real trade'});
 const real=buy('600000',100,10,buyAt),ghost=buy('600000',100,12,buyAt+120000),other=buy('600001',200,11,buyAt);
 const priorArchive={...buy('600002',100,9,buyAt-86400000),archivedAt:buyAt,archivedReason:'retained synthetic prior archive'};
 const legacy=(initial,t,trades)=>({initial,cash:initial-t.amount-t.fee,realized:0,enabled:false,positions:{[t.code]:{code:t.code,name:t.name,buyPrice:t.price,buyTs:t.t,shares:t.shares,basis:t.basis,lastPrice:10.7}},trades,tradesArchive:[priorArchive]});
 const seed={pool:legacy(100000,real,[ghost,real]),pre:legacy(500000,other,[other])};seed.pre.positions['600001'].basis=2000;
 for(const width of [1366,390]){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-maintenance-browser-')),accounts=path.join(dir,'accounts'),clockFile=path.join(dir,'clock');fs.writeFileSync(clockFile,String(now));
  let fixture,context;
  const book=key=>JSON.parse(fs.readFileSync(path.join(accounts,key+'.json')));
  const bytes=()=>({pool:fs.readFileSync(path.join(accounts,'pool.json')),pre:fs.readFileSync(path.join(accounts,'pre.json')),compatibility:fs.readFileSync(path.join(fixture.tmp,'paper.json'))});
  const same=before=>{const after=bytes();for(const key of Object.keys(before))assert.deepEqual(after[key],before[key],key+' bytes must be unchanged');};
  const start=async(projectionFault=false)=>{
   // A stale compatibility file is deliberately restored before every startup;
   // the existing canonical files must remain the authoritative restart source.
   const prefix='process.env.V6_ORDER_ACCOUNTS_DIR='+JSON.stringify(accounts)+';\nrequire("node:fs").writeFileSync(require("node:path").join(__dirname,"paper.json"),'+JSON.stringify(JSON.stringify(seed))+');\n';
   const anchor='refreshPaperAuthority();\nfunction savePaper(';
   assert.equal(source.split(anchor).length,2);
   const fault=projectionFault==='incomplete'
     ? "PAPER.pool.tradesDropped=1;PAPER.pre.trades[0].side='未知';"
     : projectionFault==='conflicts'
     ? "PAPER.pool.trades=[];PAPER.pre.trades.unshift("+JSON.stringify(ghost)+");PAPER.pre.cash-=500;"
     : "PAPER.pool.positions['600000'].basis=900;";
   const injected=projectionFault?source.replace(anchor,"refreshPaperAuthority();\n"+fault+"\nfunction savePaper("):source;
   fixture=await createFixture({count:2,clockFile,serverSource:prefix+injected});
  };
  const openPage=async(token=fixture.token,role='edit')=>{
   const origin='http://127.0.0.1:'+fixture.port;
   context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
   await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():(externalRequests.push(new URL(route.request().url()).origin),route.abort()));
   await context.addInitScript(({token,role,now})=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role',role);Object.defineProperty(Navigator.prototype,'onLine',{get:()=>true});const D=Date;globalThis.Date=class extends D{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}};},{token,role,now});
   const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',error=>pageErrors.push(error.message));
   await page.goto(origin+'/nova/index.html'+'#/assets/paper');
   return page;
  };
  const closePage=async()=>{await context?.close();context=null;};
  try{
   await start();
   const original={pool:book('pool'),pre:book('pre')},initial=bytes();
   assert.equal((await fixture.request('/api/lock/status','GET',null,fixture.viewerToken)).body.role,null);
   for(const token of ['',fixture.viewerToken]){
    for(const action of ['repairPositions','archivePhantomTrades']){
     const denied=await fixture.request('/api/paper','POST',{account:'pool',action},token);assert.notEqual(denied.body?.ok,true);assert.equal(denied.body?.changed,undefined);same(initial);
    }
    const hidden=await fixture.request('/api/paper','GET',null,token);assert.notEqual(hidden.body?.ok,true);assert.equal(hidden.body?.paper,undefined);
   }
   let page=await openPage(fixture.viewerToken,'view');await page.locator('.fy-gate input[name=password]').waitFor();
   assert.equal(await page.evaluate(()=>localStorage.getItem('qd_device')),null);
   assert.equal(await page.getByRole('button',{name:'核对并修复仓位',exact:true}).count(),0);assert.equal(await page.getByRole('button',{name:'归档多余流水',exact:true}).count(),0);assert.doesNotMatch(await page.locator('body').innerText(),/隔离持仓60000[01]|497,795|98,995/);same(initial);await closePage();
   results.push({id:'paper.maintenance.permissions',width,anonymousDenied:true,retiredViewerDenied:true,privateRecordsHidden:true,authorityAndCompatibilityBytesUnchanged:true});
   page=await openPage();
   const pane=key=>page.locator('.fy-main section').filter({has:page.getByRole('heading',{name:key==='pool'?'A·跟单盘':'B·预选盘',exact:true})}).first();
   const maintenance=async key=>{const details=pane(key).locator('[data-paper-maintenance="'+key+'"]');await details.waitFor();if(!await details.evaluate(node=>node.open))await details.locator(':scope > summary').click();return details;};
   const labels={repairPositions:'核对并修复仓位',archivePhantomTrades:'归档多余流水'};
   let submitted=[];
   const count=request=>{if(request.method()==='POST'&&new URL(request.url()).pathname==='/api/paper')submitted.push(request.postDataJSON());};page.on('request',count);
   const action=async(key,operation,accepted,changed)=>{
    const controls=await maintenance(key),beforeCount=submitted.length;
    await controls.getByRole('button',{name:labels[operation],exact:true}).click();const review=page.getByRole('alertdialog');await review.waitFor();assert.equal(submitted.length,beforeCount,'preview must not submit');
    const [response]=await Promise.all([page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname==='/api/paper'&&r.request().postDataJSON()?.action===operation&&r.request().postDataJSON()?.account===key),review.getByRole('button',{name:'确认执行',exact:true}).click()]);
    const body=await response.json();assert.equal(response.status(),200);assert.equal(body.ok,accepted,JSON.stringify(body));assert.equal(submitted.length,beforeCount+1);
    if(accepted){assert.equal(body.changed,changed);await review.waitFor({state:'detached'});await page.getByText(body.msg+' · ',{exact:false}).filter({hasText:'已回读核对'}).first().waitFor();}
    else{assert.equal(body.changed,undefined);assert.ok(body.error);await review.waitFor({state:'detached'});await page.getByText(body.error,{exact:false}).filter({hasText:'请核对最新账本，勿重复提交'}).first().waitFor();}
    const fresh=await fixture.request('/api/paper');assert.equal(fresh.body.ok,true);
    return {body,paper:fresh.body.paper[key],status:response.status()};
   };
   const cancel=await maintenance('pool');await cancel.getByRole('button',{name:labels.archivePhantomTrades,exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();assert.equal(submitted.length,0);same(initial);
   // Hold the account GET, open a newer preview, then let the real response
   // and score read finish. Keep the original explicit cancel and write tests.
   const region=page.locator('.fy-region').filter({has:page.locator('[data-paper-maintenance="pool"]')}).last();
   const slow=await maintenance('pool');
   let release,intercepted;
   const gate=new Promise(resolve=>{release=resolve;});
   const pending=new Promise(resolve=>{intercepted=resolve;});
   await page.route('**/api/paper',async route=>{
    intercepted(route.request().method());
    await gate;await route.continue();
   },{times:1});
   const waitForRead=page.waitForRequest(r=>r.method()==='GET'&&new URL(r.url()).pathname==='/api/paper');
   try{
    await pane('pool').getByRole('button',{name:'刷新账户',exact:true}).click();
    await waitForRead;
    assert.equal(await pending,'GET');
    assert.equal(await region.getAttribute('aria-busy'),'true');
    await slow.getByRole('button',{name:labels.archivePhantomTrades,exact:true}).click();
    await page.getByRole('alertdialog',{name:'归档未匹配的流水'}).waitFor();
   }finally{release();}
   await page.locator('.fy-region[aria-busy="false"]').filter({has:page.locator('[data-paper-maintenance="pool"]')}).waitFor();
   const kept=page.getByRole('alertdialog',{name:'归档未匹配的流水'});
   await kept.getByRole('button',{name:'取消',exact:true}).click();
   assert.equal(submitted.length,0);same(initial);
   const cost=await action('pre','repairPositions',false);same(initial);assert.equal(cost.paper.positions.find(p=>p.code==='600001').basis,2000);assert.deepEqual(book('pre'),original.pre);
   results.push({id:'paper.repairPositions',scenario:'conflicting-cost-rejected',width,httpStatus:cost.status,businessAccepted:false,revision:book('pre').revision,cash:book('pre').account.cash,shares:200,basis:2000,originalTradesAndArchivePreserved:true,authorityAndCompatibilityBytesUnchanged:true,nativeConfirmation:true});
   const quantity=await action('pool','repairPositions',false);same(initial);assert.equal(quantity.paper.positions.find(p=>p.code==='600000').shares,100);assert.deepEqual(book('pool'),original.pool);
   results.push({id:'paper.repairPositions',scenario:'conflicting-quantity-rejected',width,httpStatus:quantity.status,businessAccepted:false,revision:book('pool').revision,shares:100,authorityAndCompatibilityBytesUnchanged:true,nativeConfirmation:true});
   const archived=await action('pool','archivePhantomTrades',true,1),afterArchive=book('pool');
   assert.equal(afterArchive.revision,original.pool.revision+1);assert.deepEqual(afterArchive.account,original.pool.account);assert.deepEqual(afterArchive.orders,original.pool.orders);assert.deepEqual(afterArchive.archives,original.pool.archives);assert.deepEqual(afterArchive.legacyOpeningTrades,[real]);assert.deepEqual(afterArchive.legacy.trades,[real]);
   assert.equal(afterArchive.legacy.tradesArchive.length,2);assert.deepEqual(afterArchive.legacy.tradesArchive[0],priorArchive);
   const {archivedAt,archivedReason,...retainedGhost}=afterArchive.legacy.tradesArchive[1];assert.deepEqual(retainedGhost,ghost);assert.equal(archivedAt,now);assert.match(archivedReason,/账户为权威/);
   assert.equal(archived.paper.cash,original.pool.account.cash);assert.equal(archived.paper.positions[0].shares,100);assert.equal(archived.paper.positions[0].basis,1005);assert.deepEqual(book('pre'),original.pre);
   const compatible=JSON.parse(fs.readFileSync(path.join(fixture.tmp,'paper.json')));assert.deepEqual(compatible.pool,afterArchive.legacy);
   results.push({id:'paper.archivePhantomTrades',scenario:'nonempty-archive-persists',width,httpStatus:archived.status,businessAccepted:true,changed:1,revision:afterArchive.revision,canonicalCashSharesCostsUnchanged:true,retainedTradeCount:1,archiveCount:2,originalArchivePreserved:true,originalGhostFieldsPreserved:true,nativeConfirmation:true,authoritySha256:hash(bytes().pool)});
   for(const operation of ['repairPositions','archivePhantomTrades']){
    const before=bytes(),unchanged=await action('pool',operation,true,0);same(before);assert.equal(unchanged.paper.positions[0].shares,100);assert.equal(unchanged.paper.positions[0].basis,1005);
    results.push({id:'paper.'+operation,scenario:'valid-nonempty-unchanged',width,httpStatus:unchanged.status,businessAccepted:true,changed:0,revision:book('pool').revision,authorityAndCompatibilityBytesUnchanged:true,nativeConfirmation:true});
   }
   if(output)await page.screenshot({path:path.join(output,'paper-maintenance-'+width+'.png'),fullPage:true});
   await closePage();const durable=bytes();await fixture.close();fixture=null;
   await start(true);assert.deepEqual(fs.readFileSync(path.join(accounts,'pool.json')),durable.pool);assert.deepEqual(fs.readFileSync(path.join(accounts,'pre.json')),durable.pre);
   const stale=(await fixture.request('/api/paper')).body.paper.pool;assert.equal(stale.positions[0].basis,900);assert.equal(book('pool').account.positions['600000'].lots[0].cost,1005);assert.deepEqual(book('pool').legacy.tradesArchive,afterArchive.legacy.tradesArchive);
   page=await openPage();submitted=[];page.on('request',count);
   const corrected=await action('pool','repairPositions',true,1),afterRepair=book('pool');assert.equal(corrected.paper.positions[0].basis,1005);assert.match(corrected.body.notes.join('\n'),/900元 -> 100股\/1005元/);
   assert.equal(afterRepair.revision,afterArchive.revision+1);assert.deepEqual(afterRepair.account,afterArchive.account);assert.deepEqual(afterRepair.orders,afterArchive.orders);assert.deepEqual(afterRepair.legacy.trades,afterArchive.legacy.trades);assert.deepEqual(afterRepair.legacy.tradesArchive,afterArchive.legacy.tradesArchive);assert.deepEqual(afterRepair.archives,afterArchive.archives);assert.deepEqual(book('pre'),original.pre);
   results.push({id:'paper.repairPositions',scenario:'nonauthoritative-projection-restored',width,httpStatus:corrected.status,businessAccepted:true,changed:1,previousProjectionBasis:900,canonicalBasis:1005,readbackBasis:1005,revision:afterRepair.revision,canonicalCashSharesCostsUnchanged:true,originalTradesAndArchivePreserved:true,nativeConfirmation:true});
   if(output)await page.screenshot({path:path.join(output,'paper-projection-repaired-'+width+'.png'),fullPage:true});
   await closePage();const finalBytes=bytes();await fixture.close();fixture=null;
   await start();assert.deepEqual(fs.readFileSync(path.join(accounts,'pool.json')),finalBytes.pool);assert.deepEqual(fs.readFileSync(path.join(accounts,'pre.json')),finalBytes.pre);
   const restarted=(await fixture.request('/api/paper')).body.paper;assert.equal(restarted.pool.positions[0].basis,1005);assert.equal(restarted.pool.positions[0].shares,100);assert.equal(restarted.pool.cash,98995);assert.equal(restarted.pre.positions[0].basis,2000);assert.deepEqual(book('pool'),afterRepair);assert.deepEqual(book('pre'),original.pre);
   page=await openPage();await pane('pool').getByText('隔离持仓600000',{exact:true}).first().waitFor();await pane('pre').getByText('隔离持仓600001',{exact:true}).first().waitFor();
   results.push({id:'paper.maintenance.restart',width,fullOriginalServiceRestarts:2,staleCompatibilityFileDidNotReplaceAuthority:true,originalArchiveAndTradesPersisted:true,nativeHoldingsVisible:true,revision:afterRepair.revision,authoritySha256:hash(finalBytes.pool)});
   await closePage();await fixture.close();fixture=null;
   await start('conflicts');page=await openPage();submitted=[];page.on('request',count);
   const snapshot=bytes();
   for(const [key,scenario] of [['pool','missing-trades'],['pre','trial-cash-mismatch']]){
    const rejected=await action(key,'archivePhantomTrades',false);
    assert.match(rejected.body.error,/归档未执行/);same(snapshot);
    assert.equal(rejected.paper.tradesTotal,key==='pool'?0:2);
    results.push({id:'paper.archivePhantomTrades',width,scenario,httpStatus:rejected.status,businessAccepted:false,nativeRejection:true,authorityAndCompatibilityBytesUnchanged:true});
   }
   await closePage();await fixture.close();fixture=null;
   await start('incomplete');page=await openPage();submitted=[];page.on('request',count);
   const incomplete=bytes();
   for(const [key,scenario] of [['pool','truncated-history'],['pre','unknown-side']]){
    for(const operation of Object.keys(labels)){
     const rejected=await action(key,operation,false);
     assert.match(rejected.body.error,/未执行维护/);same(incomplete);
     results.push({id:'paper.'+operation,width,scenario,httpStatus:rejected.status,businessAccepted:false,nativeRejection:true,authorityAndCompatibilityBytesUnchanged:true});
    }
   }
   await closePage();
  }finally{await context?.close();await fixture?.close();fs.rmSync(dir,{recursive:true,force:true});}
 }
 assert.deepEqual(pageErrors,[]);assert.deepEqual(externalRequests,[]);
 return {completed:true,scope:'synthetic nonempty opening records; original isolated server, native maintenance and HTTP; canonical files survive full service restarts',actualDevice:false,productionVerified:false,realTrades:0,realExternalMessages:0,pageErrors,externalRequests,results};
}
module.exports={checkPaperMaintenance};
