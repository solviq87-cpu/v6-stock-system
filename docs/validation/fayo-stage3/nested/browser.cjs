'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {chromium}=require('playwright');
const {createFixture}=require('../../../../V6_BO/tests/helpers/v6-studio-fixture');
(async()=>{
 const out=process.argv[2];fs.mkdirSync(out,{recursive:true});
 const day='2026-11-25',now=Date.parse(day+'T10:10:00+08:00');
 const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-nested-')),clockFile=path.join(scratch,'clock');
 fs.writeFileSync(clockFile,String(now));
 const src=fs.readFileSync(path.resolve(__dirname,'../../../../V6_BO/server.js'),'utf8');
 const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
 const row={code:'600000',name:'隔离研究样本',price:10,score:80,pct:3,tradeDate:day,
   quoteAt:now-1000,receivedAt:now-500,strategyAt:now-500,quoteSource:'tencent'};
 const rows=[row,{...row,code:'600001',pct:9},{...row,code:'600002',pct:null},{...row,code:'600003',riskBlocked:true}];
 const seed='S.candidatePool='+JSON.stringify(rows)+'; S.poolBasis={day:'+JSON.stringify(day)+'};\n';
 const server=await createFixture({clockFile,count:0,serverSource:src.replace(anchor,seed+anchor)});
 let browser;
 try{
  const endpoint='/api/research/evidence-workbench',origin='http://127.0.0.1:'+server.port;
  browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
  const contexts=[],screens=[];
  for(const width of [1440,390]){
   const c=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',hasTouch:width===390});
   await c.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');},server.token);
   const p=await c.newPage();await p.clock.setFixedTime(new Date(now));
   await p.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
   const route=width===390?'/m':'/';await p.goto(origin+route);
   const ui=p.locator('#fy-decision-query');await ui.locator('summary').first().click();
   contexts.push(c);screens.push({p,ui,width,route});
  }
  const [desktop,mobile]=screens,ui=desktop.ui;
  await ui.getByText('图形化组合条件',{exact:true}).click();
  await ui.getByLabel('组合名称').fill('分组观察');
  await ui.getByLabel('条件指标',{exact:true}).first().selectOption('股价');
  await ui.getByLabel('条件数值',{exact:true}).first().fill('9');
  await ui.getByRole('button',{name:'添加条件分组',exact:true}).click();
  const group=ui.locator('fieldset').first();
  await group.getByLabel('组内判断').selectOption('全部');
  await group.getByLabel('条件指标',{exact:true}).first().selectOption('精选评分');
  await group.getByLabel('条件数值',{exact:true}).first().fill('75');
  await group.getByRole('button',{name:'组内添加分组',exact:true}).click();
  const negated=group.locator('fieldset');
  await negated.getByLabel('组内判断').selectOption('取反');
  await negated.getByLabel('条件指标',{exact:true}).selectOption('涨幅');
  await negated.getByLabel('条件数值',{exact:true}).fill('5');
  await ui.getByRole('button',{name:'应用组合',exact:true}).click();
  const raw=await ui.getByLabel('一句话选股指令').inputValue();
  assert.equal(raw,'组合【分组观察】全部：精选评分前10且股价>=9元且全部（精选评分>=75分、取反（涨幅>=5%））');
  await ui.getByRole('button',{name:'保存本次条件',exact:true}).click();
  await ui.getByRole('button',{name:raw,exact:true}).waitFor();
  const received=await server.request(endpoint+'?mode=templates');
  const saved=received.body.result.templates.find(t=>t.raw===raw);
  assert.equal(saved.conditionSet.tree.children[1].children[1].op,'not');
  assert.equal(saved.conditionSet.filters.length,3);
  const denied=await server.request(endpoint+'?mode=templates','GET',null,server.viewerToken);
  assert.equal(denied.body.result,undefined);
  const bad=await server.request(endpoint,'POST',{action:'save-template',raw:'组合【拒绝】全部：评分前3且取反（排除ST）',expectedRevision:0,requestId:'nested_invalid_001'});
  assert.equal(bad.body.ok,false);
  const views=[];
  for(const {p,ui,width,route} of screens){
   const shared=ui.getByRole('button',{name:raw,exact:true});
   if(width===390){await ui.getByRole('button',{name:'读取共享模板',exact:true}).click();await shared.waitFor();}
   await shared.click();await ui.getByRole('button',{name:'筛选股票',exact:true}).click();
   await ui.locator('.fy-command-results .fy-muted').first().waitFor();
   const codes=await ui.locator('.fy-command-stock').evaluateAll(els=>els.map(el=>el.dataset.code));
   assert.deepEqual(codes,['600000'],await ui.locator('.fy-command-results').innerText());
   const savedRow=shared.locator('..');await savedRow.getByRole('button',{name:'编辑条件',exact:true}).click();
   assert.deepEqual(await ui.getByLabel('组内判断',{exact:true}).evaluateAll(els=>els.map(el=>el.value)),['全部','取反']);
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
   const panel=ui.getByText('图形化组合条件',{exact:true}).locator('..');
   await panel.screenshot({path:path.join(out,'nested-'+width+'.png')});
   views.push({width,route,codes,reloadedGroupCount:2,status:await ui.getAttribute('data-command-status')});
  }
  for(const c of contexts)await c.close();
  const report={source:'isolated candidate population; actual native API, template journal and browser controls',
   views,raw,revision:saved.revision,conditionSet:saved.conditionSet,viewerDenied:true,invalidWriteRejected:true};
  fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(report,null,2)+'\n');
 }finally{await browser?.close();await server.close();fs.rmSync(scratch,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
