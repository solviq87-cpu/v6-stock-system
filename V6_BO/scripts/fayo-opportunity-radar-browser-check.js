'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const {createFixture}=require('../tests/helpers/v6-studio-fixture');
const offset=Date.parse('2026-12-03T10:30:00+08:00')-Date.now();
const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
const injection=`
let radarBusy=false;
setInterval(async()=>{
 const file=path.join(__dirname,'radar-command');if(radarBusy||!fs.existsSync(file))return;
 radarBusy=true;const stage=fs.readFileSync(file,'utf8');fs.unlinkSync(file);
 try{
  fetchNewsPage=async()=>({data:{fastNewsList:[]}});await refreshNews();
  const now=Date.now(),price=stage==='near'?10.7:stage==='confirmed'?10.9:10.4;
  const q={code:'600321',name:'条件验收股票',price,pct:1,volume:100000,amount:1e7,turnover:1,mainInflow:null,
   quoteAt:now-(stage==='stale'?16000:200),receivedAt:now,quoteSource:'tencent',quoteMode:'public-live-unverified',canNotify:true,canTrade:true};
  S.stocks=[];S.candidatePool=[];S.stocksAt=now;em.fetchBatchSnapshot=async codes=>codes.includes(q.code)?[q]:[];
  await tick();fs.writeFileSync(path.join(__dirname,'radar-result'),JSON.stringify({stage,error:S.loop.lastError,queued:[...INTRADAY.buf.values()].map(entry=>({code:entry.row.code,signalId:entry.row.signalId,type:entry.row.type})),signalIds:S.signals.filter(row=>row.watchCondition).map(row=>row.signalId)}));
 }finally{radarBusy=false;}
},50).unref();
`;
(async()=>{
 const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');assert.equal(source.split(anchor).length,2);
 const f=await createFixture({count:1,clockOffsetMs:offset,serverSource:source.replace(anchor,anchor+injection)});
 const out=process.env.FAYO_RADAR_QA_DIR; if(out)fs.mkdirSync(out,{recursive:true});
 let browser;const receipts=[],errors=[];
 try{
  browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox']});
  const origin='http://127.0.0.1:'+f.port,clients=[];
  for(const width of [1440,390]){
   const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
   await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
   await context.addInitScript(({token,offset})=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');const Clock=Date;window.Date=class extends Clock{constructor(...args){super(...(args.length?args:[Clock.now()+offset]));}static now(){return Clock.now()+offset;}};},{token:f.token,offset});
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(origin+(width===390?'/m':'/')+'#/pulse/overview');
   const panel=page.getByRole('region',{name:'盘中新机会',exact:true});await panel.getByRole('heading',{name:'实时机会雷达',exact:true}).waitFor();assert.equal(await page.locator('.fy-home-layout>[data-opportunity-radar]').count(),1);assert.ok((await panel.boundingBox()).y<550,'independent radar is on the native first screen');clients.push({page,panel,width});
  }
  const editor=clients[0].panel;await editor.getByText('自定义价格观察',{exact:true}).click();
  await editor.getByLabel('条件股票代码',{exact:true}).fill('600321');await editor.getByLabel('观察价格',{exact:true}).fill('10.8');
  await editor.getByLabel('接近差值',{exact:true}).fill('0.2');await editor.getByLabel('观察截止时间',{exact:true}).fill('2026-12-03T11:30');
  await editor.getByRole('button',{name:'保存观察条件',exact:true}).click();await editor.getByText(/已保存并读回/).waitFor();
  async function stage(value,label){
   fs.writeFileSync(path.join(f.tmp,'radar-command'),value);
   for(const {page,panel,width} of clients){
    await panel.locator('[data-radar-code="600321"]').getByText(label,{exact:false}).first().waitFor();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    if(out)await panel.screenshot({path:path.join(out,value+'-'+width+'.png')});
   }
   const response=(await f.request('/api/state')).body.opportunityRadar,record=response.items.find(r=>r.code==='600321');
   const queued=JSON.parse(fs.readFileSync(path.join(f.tmp,'radar-result'),'utf8'));
   assert.equal(queued.error,null);
   assert.ok(queued.queued.some(entry=>record.signalIds.at(-1)===entry.signalId),'original private queue must retain the archived signal ID');
   receipts.push({queue:queued.queued,stage:value,rootSignalId:record.rootSignalId,firstPrice:record.firstPrice,kind:record.kind,currentPrice:record.currentPrice,signalIds:record.signalIds,history:record.history});
   const publicResponse=await f.request('/api/state','GET',null,f.viewerToken);
   assert.ok(!publicResponse.body?.opportunityRadar?.items?.some(row=>row.code==='600321'));
  }
  await stage('near','等待原条件');await stage('confirmed','原始触发记录');
  await editor.getByRole('button',{name:'标为已读',exact:true}).click();for(const {panel}of clients)await panel.getByRole('button',{name:'已读',exact:true}).waitFor();
  await editor.getByRole('button',{name:'重点关注',exact:true}).click();for(const {panel}of clients)await panel.getByRole('button',{name:'取消重点关注',exact:true}).waitFor();
  await stage('withdrawn','已失效');
  assert.equal(new Set(receipts.map(r=>r.rootSignalId)).size,1);assert.ok(receipts.every(r=>r.firstPrice===10.7));
  assert.deepEqual(errors,[]);
  const report={scope:'synthetic isolated session; real watch HTTP, journal, monitor and two native home pages; no actual gateway send',receipts,pageErrors:errors};
  if(out)fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }finally{await browser?.close();await f.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
