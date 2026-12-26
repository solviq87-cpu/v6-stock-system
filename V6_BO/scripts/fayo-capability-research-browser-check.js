'use strict';
// Only provider transport bytes are synthetic. Original parser, archive,
// research workers, permissions and native page consumers execute unchanged.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright'),{createFixture}=require('../tests/helpers/v6-studio-fixture');
const report={completed:false,scope:'original native/local HTTP with synthetic provider bytes; not a real supplier connection, production or forward evaluation',cases:[],pageErrors:[],externalRequests:[]};
async function reveal(target){for(let i=0;i<8&&!await target.isVisible();i++){const closed=target.locator('xpath=ancestor::details[not(@open)]').last();if(!await closed.count())break;await closed.locator(':scope > summary').click();}await target.waitFor();}
(async()=>{let f,browser,frozen;try{
 const fixed=Date.parse('2026-12-02T10:30:00+08:00'),clockOffsetMs=fixed-Date.now();
 const sessions=require('../config/research-calendar-2026.json').sessions.filter(x=>x.open&&x.date<='2026-12-01').slice(-60).map(x=>x.date);
 const history={rc:0,data:{code:'600000',market:1,name:'合成传输研究股',klines:sessions.map((d,i)=>[d,10,10+i/100,11,9,10000,10000000,3,1,.1,1].join(','))}};
 const curl=`#!${process.execPath}\nconst fs=require('node:fs'),args=process.argv.slice(2),u=new URL(args.at(-1));let body;
 if(u.origin+u.pathname==='https://push2his.eastmoney.com/api/qt/stock/kline/get')body=${JSON.stringify(history)};
 else if(['17','79','29'].some(n=>u.origin==='https://'+n+'.push2.eastmoney.com')&&u.pathname==='/api/qt/clist/get'){
 const member=u.hostname.startsWith('29.'),concept=u.hostname.startsWith('79.');body={rc:0,data:{total:1,diff:[{f12:member?'600000':concept?'BK0002':'BK0001',f13:1,f14:member?'合成传输研究股':concept?'合成概念':'合成行业',f3:2,f6:10000000,f62:100000,f66:20000,f72:30000,f124:${fixed/1000}}]}};
 }else if(u.origin+u.pathname==='https://push2his.eastmoney.com/api/qt/stock/fflow/daykline/get')body={rc:0,data:{code:u.searchParams.get('secid').split('.')[1],market:Number(u.searchParams.get('secid').split('.')[0]),klines:['2026-12-01,'+Array(14).fill('1').join(',')]}};
 // Automatic context reads share the same supplier breaker. They have
 // no observations in this fixture. Return explicit empty transport receipts
 // instead of turning unrelated requests into a provider outage.
 else if(u.origin+u.pathname==='https://datacenter-web.eastmoney.com/api/data/v1/get')body={success:true,result:{data:[],count:0,pages:0}};
 else if(u.origin==='https://push2ex.eastmoney.com'&&['/getTopicZTPool','/getTopicZBPool','/getTopicDTPool'].includes(u.pathname))body={rc:0,data:{pool:[],tc:0}};
 else if(u.origin+u.pathname==='https://qt.gtimg.cn/q=sh600000')body=null;
 else process.exit(2);
 const output=args[args.indexOf('--output')+1];if(args.indexOf('--output')<0||!output)process.exit(3);fs.writeFileSync(output,body===null?'':JSON.stringify(body));
 const header=args[args.indexOf('--dump-header')+1],receipt='HTTP/1.1 200 OK\\r\\nContent-Type: application/json\\r\\n\\r\\n';
 if(header==='-')process.stdout.write(receipt);
 else if(args.includes('--dump-header')&&args.includes('--write-out')){fs.writeFileSync(header,receipt);process.stdout.write('200');}
 else process.exit(4);\n`;
 // Exercise the original news transport with one empty logical page and one failure.
 const newsFixtureSource=`const originalNewsGet=require('./em').get;
 require('./em').get=async function(target,...args){const u=new URL(target);if(u.origin+u.pathname!=='https://np-weblist.eastmoney.com/comm/web/getFastNewsList')return originalNewsGet.call(this,target,...args);
 if(u.searchParams.get('fastColumn')==='101')return{data:{fastNewsList:[],sortEnd:''}};const e=Error('isolated-news-unavailable');e.code='ECONNRESET';throw e;};\n`;
 // Public current boards are not interchangeable with a point-in-time
 // membership archive. Supply the existing synthetic capture fixture separately.
 const {fixture,disk}=require('../tests/helpers/sector-replay-fixture');
 const series=fixture(70);const dates=new Set([...sessions,'2026-12-02']);
 series.entries=series.entries.filter(e=>dates.has(e.archive.tradeDate));
 frozen=disk(series);
 f=await createFixture({count:3,clockOffsetMs,extraGuard:'process.env.V6_RESEARCH_SECTOR_CAPTURE_DIR='+JSON.stringify(frozen.captureRoot)+';',serverSource:newsFixtureSource+fs.readFileSync(path.join(__dirname,'../server.js'),'utf8')});
 // Only this child sees the synthetic transport. Never expose the host's curl.
 fs.writeFileSync(path.join(f.tmp,'fixture-bin','curl'),curl,{mode:0o700,flag:'wx'});
 const refreshedNews=await f.request('/api/refresh','POST',{module:'news'});assert.equal(refreshedNews.status,200);
 require('../src/core/news-evidence-journal').appendBatch(path.join(f.tmp,'data/news-evidence'),[{schemaVersion:1,source:'eastmoney-fast-news',eventId:'isolated-native-news',sourceRevisionId:'first',kind:'original',supersedes:null,url:'https://example.test/fixture-only',title:'隔离公告 <img src=x onerror=alert(1)>',body:'合成公告正文，不代表真实市场事实。',securities:['600000'],publishedAt:fixed-2000,receivedAt:fixed-1000,revisedAt:null}],{now:fixed});
 browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});const origin='http://127.0.0.1:'+f.port;
 for(const width of [1366,390]){
  const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():(report.externalRequests.push(new URL(r.request().url()).origin),r.abort()));
  await context.addInitScript(({token,clockOffsetMs})=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');Object.defineProperty(Navigator.prototype,'onLine',{get:()=>true});const D=Date;globalThis.Date=class extends D{constructor(...a){super(...(a.length?a:[D.now()+clockOffsetMs]));}static now(){return D.now()+clockOffsetMs;}};},{token:f.token,clockOffsetMs});
  const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>report.pageErrors.push(e.message));const cdp=await context.newCDPSession(page);await cdp.send('Network.enable');await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
   page.on('dialog',async dialog=>{
    if(new URL(page.url()).origin===origin&&dialog.type()==='confirm'&&(dialog.message()==='确认检查已到期证据？缺少的目标日历史K线会尝试补采。'||/^确认启动(自适应研究任务|完整实验任务)？仅执行研究，不触发交易或通知。$/.test(dialog.message())))await dialog.accept();
    else await dialog.dismiss();
   });
  const main=page.locator('.fy-main'),panel=title=>main.locator('section').filter({has:page.getByRole('heading',{name:title,exact:true})}).first();
  const record=(id,data)=>{report.cases.push({id,width,...data});if(process.env.V6_UI_QA_DIR)fs.writeFileSync(path.join(process.env.V6_UI_QA_DIR,'research-path-progress.json'),JSON.stringify(report,null,2));};
  const pending=(endpoint,method='POST')=>page.waitForResponse(r=>new URL(r.url()).pathname===endpoint&&r.request().method()===method,{timeout:50000});
  const go=async hash=>page.evaluate(hash=>location.hash=hash,hash);
  const paste=async(region,payload)=>{const first=region.getByText('补充自己的历史资料（可选）',{exact:true});await reveal(first);await first.click();await region.getByText('或粘贴完整证据',{exact:true}).click();await region.locator('textarea').fill(JSON.stringify(payload));};
  const action=async(region,label,endpoint,method='POST')=>{const response=pending(endpoint,method),button=region.getByRole('button',{name:label,exact:true});await button.click();const data=await(await response).json();assert.equal(data.ok,true,JSON.stringify(data));await page.waitForFunction(el=>!el.disabled,await button.elementHandle());return data;};
  // initialSnapshot coalesces an early stream handshake with the first
   // state read. Require both real authorities, independent of arrival order.
   const startup=Promise.all(['/api/state','/api/stream'].map(endpoint=>
    page.waitForResponse(r=>new URL(r.url()).pathname===endpoint&&r.status()===200)));
   await page.goto(origin+'/nova/index.html'+'#/lab/sources');await (await startup)[0].finished();
  const capture=panel('建立逐股证据包');await capture.getByLabel('证券代码',{exact:true}).fill('600000');await capture.getByLabel('采集来源',{exact:false}).selectOption('eastmoney');await capture.getByLabel('历史天数',{exact:true}).fill('60');
  const captured=await action(capture,'采集并研究','/api/research/observe-stock');const observation=captured.result??captured;assert.equal(observation.stock.symbol,'600000');assert.equal(observation.stock.bars.length,60);assert.equal(observation.canTrade,false);await capture.getByRole('heading',{name:(observation.stock.name||'研究股票')+' 600000',exact:true}).waitFor();record('capture',{symbol:'600000',bars:60,canTrade:false,nativeStockVisible:true,syntheticTransportOnly:true});
  const read=await action(capture,'核对原始历史','/api/research/stock-observations','GET');const old=read.result??read;assert.equal(old.stock.symbol,'600000');assert.equal(old.stock.bars.length,60);await capture.getByRole('heading',{name:(old.stock.name||'研究股票')+' 600000',exact:true}).waitFor();record('captureRead',{symbol:'600000',bars:60,readOriginalArchive:true});
  const queue=await action(capture,'读取采集和复访队列','/api/research/stock-observation-status','GET');assert.ok(queue.result??queue);await capture.locator('output').getByText('已读取研究结果',{exact:true}).waitFor();record('captureStatus',{nativeQueueRead:true,noMaturedClaim:true});
  const sector=panel('行业与概念取证');const catalogue=await action(sector,'联网获取板块目录','/api/research/public-sectors');const catalog=catalogue.result??catalogue;assert.equal(catalog.catalogue.records.length,2);await sector.getByLabel('合成行业 · BK0001',{exact:true}).check();record('sectorCapture',{catalogue:2,syntheticBytesOnly:true});
  const boards=await action(sector,'采集已选板块','/api/research/public-sectors');const boardResult=boards.result??boards;assert.ok(boardResult.current.boards.some(x=>x.code==='BK0001'&&x.members.includes('600000')));
  const saved=await action(sector,'读取服务端已存板块','/api/research/public-sectors','GET');assert.ok((saved.result??saved).current.boards.some(x=>x.code==='BK0001'));record('sectorSaved',{selected:'BK0001',member:'600000',originalArchiveReadback:true});
  const relations=panel('冻结板块关系实验');await relations.getByLabel('冻结板块代码',{exact:true}).fill('BS_GROUP_0');await relations.getByRole('button',{name:'加入关系实验',exact:true}).click();const relation=await action(relations,'分析所选冻结板块','/api/research/sector-capture-relations');assert.ok(relation.result.report,relation.result.reason);assert.equal(relation.result.canTrade,false);assert.equal(relation.result.canNotify,false);await relations.getByRole('button',{name:'导出板块关系证据',exact:true}).waitFor();record('sectorRelations',{status:relation.result.status,nativeResult:true,noCausalClaim:true});
  await go('#/lab/memory');const memory=panel('个股研究记忆');await memory.getByLabel('证券代码',{exact:true}).fill('600000');const remembered=await action(memory,'读取已归档记忆','/api/research/stock-memory','GET');assert.equal(remembered.result.symbol,'600000');assert.ok(remembered.result.totalRevisions>=1);record('stockMemory',{symbol:'600000',revisions:remembered.result.totalRevisions,originalCaptureConsumed:true});
  const publicContext=await action(memory,'读取公开上下文','/api/research/public-context');const flow=publicContext.result??publicContext;
  assert.equal(flow.tradeDate,'2026-12-01');assert.equal(flow.stockFlow.symbol,'600000');assert.equal(flow.canTrade,false);assert.equal(flow.canNotify,false);
  await memory.getByRole('heading',{name:'公开资金核对 · '+flow.tradeDate,exact:true}).waitFor();record('publicContext',{nativeResult:true,missingExternalInputsRemainUnknown:true});
  const linked=panel('市场、板块与个股联动');const linkedInput={schemaVersion:1,asOf:Date.now()+clockOffsetMs-1,tradeDates:sessions,stocks:[{symbol:'600000',name:'合成联动股',source:'http-fixture',priceBasis:'unadjusted',observedAt:fixed,bars:sessions.map(date=>({date,open:10,high:11,low:9,close:10,volume:1000}))}]};await paste(linked,linkedInput);await linked.getByLabel('保存本次研究版本',{exact:true}).check();const linkedResult=await action(linked,'分析联动证据','/api/research/linked-intelligence');assert.equal(linkedResult.result.canTrade,false);assert.equal(linkedResult.result.stocks[0].memory.status,'saved');await linked.getByText('导出本次证据',{exact:true}).waitFor();record('linkedIntelligence',{symbol:'600000',memorySaved:true,canTrade:false});
  const workspaceRead=pending('/api/research/workspace','GET');await go('#/lab/records');const workspace=await(await workspaceRead).json();assert.equal(workspace.ok,true);assert.ok(workspace.result.runs.rows.length>0);await main.getByRole('tablist',{name:'研究记录内容',exact:true}).waitFor();record('workspaceRead',{runs:workspace.result.runs.rows.length,nativeArchive:true});
  const objective=main.getByLabel('研究目标',{exact:true}),goal='隔离研究目标-'+width;
  await reveal(objective);await objective.fill(goal);
  // Saving already causes the native workspace to reload. Check its actual
  // readback and distinct per-viewport value instead of issuing a second GET.
  const [savedPreference,readPreference]=await Promise.all([
   pending('/api/research/workspace'),pending('/api/research/workspace','GET'),
   main.getByRole('button',{name:'保存偏好',exact:true}).click()
  ]);
  assert.equal((await savedPreference.json()).ok,true);
  const preferenceRead=await readPreference.json();assert.equal(preferenceRead.ok,true);
  assert.equal(preferenceRead.result.preferences.value.objective,goal);
  assert.equal(await objective.inputValue(),goal);
  record('workspaceWrite',{objectivePersisted:true,notProductionPolicy:true});
  await go('#/lab/evidence');const news=panel('原文证据室');await news.getByLabel('证券代码（留空查看全部）',{exact:true}).fill('600000');const newsResult=await action(news,'读取新闻与公告证据','/api/research/news-evidence','GET');assert.ok(newsResult.result.rows.some(x=>x.evidence.eventId==='isolated-native-news'));await news.getByText('隔离公告 <img src=x onerror=alert(1)>',{exact:true}).waitFor();assert.equal(await news.locator('img[src="x"]').count(),0);const coverage=newsResult.result.retrievalCoverage;assert.equal(coverage.counts.visible,2);assert.equal(coverage.counts.failedPages,1);assert.equal(coverage.counts.returnedRows,0);
  const coverageView=news.locator('[data-news-retrieval]');await coverageView.waitFor({state:'attached'});await coverageView.locator(':scope > summary').click();
  assert.match(await coverageView.innerText(),/失败逻辑页/);assert.match(await coverageView.innerText(),/传输失败/);assert.match(await coverageView.innerText(),/本次返回空数组/);assert.match(await coverageView.innerText(),/非不可变历史证明/);
  record('newsEvidence',{originalJournalRead:true,titleEscaped:true,syntheticAnnouncementOnly:true,actualLogicalAttempts:2,failedPages:1,returnedRows:0,nativeCoverageConsumer:true});
  await go('#/lab/strategies');const study=panel('战法实验台');await study.getByLabel('研究股票',{exact:true}).fill('600000');await paste(study,{stock:{code:'600000'},asOf:fixed});const evaluated=await action(study,'检验导入证据','/api/research/strategy36');assert.equal(evaluated.result.matched,0);assert.equal(evaluated.result.canNotify,false);await study.getByText('导出本次证据',{exact:true}).waitFor();record('strategy36Evaluate',{matched:0,missingEvidenceNotPromoted:true});
  const observed=await action(study,'采集并检验所选股票','/api/research/strategy36/observe');assert.equal(observed.result.stock.symbol,'600000');assert.equal(observed.result.canTrade,false);assert.equal(await study.getByText('导出本次证据',{exact:true}).count(),1);await study.getByRole('heading',{name:'36项规则观察',exact:true}).waitFor();record('strategy36Observe',{nativeRead:true,syntheticTransportOnly:true});
  const factor=panel('因子与研究代理');const agent=await action(factor,'读取代理状态','/api/research/agent-status','GET');assert.equal(agent.agent.status,'unconfigured');assert.equal(agent.catalog.length,4);await factor.getByText('导出本次证据',{exact:true}).waitFor();record('agentStatus',{status:'unconfigured',catalog:4,noInferenceClaim:true});
  await paste(factor,{schemaVersion:1,stocks:[{symbol:'600000'}]});const factors=await action(factor,'计算公开因子','/api/research/public-factors');assert.equal(factors.result.observations[0].status,'unavailable');assert.ok(Object.values(factors.result.observations[0].values).every(x=>x===null));await factor.getByText('导出本次证据',{exact:true}).waitFor();assert.ok(!(await factor.innerText()).includes('undefined undefined'));record('publicFactors',{missingValuesStayNull:true,nativeResult:true});
  const adaptive=panel('自适应研究');await paste(adaptive,require('../tests/helpers/adaptive-fixture').fixture(35));const adaptiveRun=await action(adaptive,'运行自适应研究','/api/research/adaptive-market');assert.equal(adaptiveRun.result.canTrade,false);assert.equal(adaptiveRun.result.indexModels.shanghai.latest.upProbability,null);await adaptive.getByText('导出本次证据',{exact:true}).waitFor();record('adaptiveRun',{insufficientSampleProbability:null,canTrade:false,explicitSimulatedCalendar:true});
  const latest=await action(adaptive,'读取最新归档','/api/research/adaptive-latest','GET');assert.equal(latest.status,'unconfigured');assert.equal(latest.canTrade,false);await adaptive.getByText('自适应归档目录未配置，无法核验是否已有报告。',{exact:true}).first().waitFor();record('adaptiveLatest',{status:'unconfigured',manualExperimentNotPublishedToMonitor:true,noArchiveFabricated:true});
  await go('#/lab/desk');const risk=panel('交叉风险观察');const riskReport=await action(risk,'读取交叉风险证据','/api/research/risk-center','GET');assert.equal(riskReport.result.mode,'research-risk-center-readonly');assert.equal(riskReport.result.canTrade,false);await risk.getByRole('heading',{name:'已有观察',exact:true}).waitFor();record('riskCenter',{readOnly:true,canTrade:false,nativeSupportAndOpposition:true});
  await go('#/lab/learning');await main.getByRole('button',{name:'已有学习进度',exact:true}).click();const learning=panel('学习进度与复访');const learned=await action(learning,'处理已到期证据','/api/learn-status');const progress=learned.result??learned.status??learned;assert.equal(progress.counts.matured,0);await learning.getByText('无效证据不是预测错误。成熟记录数不等于独立成熟样本数。样本外效果须核对原验证报告。',{exact:true}).waitFor();record('learnRun',{maturedResults:progress.counts.matured,total:progress.counts.total,noNewTrainingClaim:true});
  await context.close();
 }
 assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.externalRequests,[]);report.completed=true;
}finally{await browser?.close();await f?.close();if(frozen)fs.rmSync(frozen.dir,{recursive:true,force:true});if(process.env.FAYO_CAPABILITY_RESEARCH_OUTPUT)fs.writeFileSync(process.env.FAYO_CAPABILITY_RESEARCH_OUTPUT,JSON.stringify(report,null,2)+'\n');}
console.log(JSON.stringify(report,null,2));})().catch(e=>{console.error(e);process.exitCode=1;});
