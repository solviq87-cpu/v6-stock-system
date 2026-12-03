'use strict';
// Original operator import -> original immutable journal -> original authorized
// HTTP -> native research page. Explicit synthetic PDFs pass actual original
// bwrap/Poppler worker; text extraction is never injected or bypassed.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {chromium}=require('playwright'),{createFixture}=require('../tests/helpers/v6-studio-fixture');
const {runDocumentCommand}=require('../src/core/cninfo-document-import');
const pdfFixture=require('../tests/helpers/financial-pdf-fixture');
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const report={complete:false,fixtureOnly:true,productionMessages:0,actualPhoneDelivery:false,pdfWorker:{originalSandbox:true,textInjection:false,syntheticPdf:true},externalRequests:[],pageErrors:[],viewports:[]};
(async()=>{let app,browser,dir;try{
 if(process.env.V6_UI_QA_DIR)fs.mkdirSync(process.env.V6_UI_QA_DIR,{recursive:true});
 app=await createFixture({count:0});dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-disclosure-ui-'));
 const at=Date.now()-10000,day=new Date(at+28800000).toISOString().slice(0,10),id='1234',url='https://static.cninfo.com.cn/finalpage/'+day+'/'+id+'.PDF';
 const title='隔离示例公司2026年第三季度报告',body='证券代码：600001\n'+title+'\n审计意见\n会计师对本公司2025年度合并财务报表出具了标准无保留意见的审计报告。\n业绩预告修正\n本次业绩预告修正了前次预计范围。\n商誉及减值\n本公司2025年度计提商誉减值损失人民币0万元。\n本公司2025年度转回资产减值损失人民币(12.50)万元。\n本公司2025年度未计提信用减值损失。\n本公司2025年度业绩承诺未完成。\n本公司2025年度未发生重大会计估计变更。\n分部信息\n编制单位：隔离示例公司（证券代码：600001）\n2025年度 合并口径\n单位：万元 币种：人民币\n业务    营业收入    营业成本\n产品甲    120.50    80.25\n内部抵销    (20.50)    (10.25)\n合计    100.00    70.00\n主要客户及供应商情况\n本公司2025年度前五名客户合计销售金额占年度销售总额比例为12.34%。\n本公司2025年度前五名供应商合计采购金额占年度采购总额比例为0%。\n利润分配方案\n公司拟派发现金红利，尚未实施。\n重大合同\n本公司已确认收入，但尚未回款。\n附件：审计报告及财务报表\n合并利润表\n2026 年 1—9 月\n编制单位：隔离示例公司\n单位：万元 币种：人民币\n2026 年前三季度    2025 年前三季度\n项目\n（1-9 月）    （1-9 月）\n净利润    100.12    80.50\n公司负责人：隔离\n合并现金流量表\n2026 年 1—9 月\n编制单位：隔离示例公司\n单位：元 币种：人民币\n2026 年前三季度    2025 年前三季度\n项目\n（1-9 月）    （1-9 月）\n经营活动产生的现金流量净额    2,002,400.00    805,000.00\n购建固定资产、无形资产和其他长期资产支付的现金    300.45    0\n公司负责人：隔离\f';
 const pdf=pdfFixture(body),catalogue=JSON.stringify({announcements:[{announcementId:id,secCode:'600001',secName:'隔离示例公司',announcementTime:at-3600000,announcementTitle:title,adjunctUrl:'finalpage/'+day+'/'+id+'.PDF',adjunctType:'PDF'}]});
 const receipt={permissionRef:'isolated-financial-ui-fixture',permissionScope:'private-research-archive',code:'600001',announcementId:id,url,catalogueSha256:sha(catalogue),pdfSha256:sha(pdf)};
 const files=['receipt.json','catalogue.json','source.pdf'].map(n=>path.join(dir,n));[JSON.stringify(receipt),catalogue,pdf].forEach((s,i)=>fs.writeFileSync(files[i],s));
 const saved=runDocumentCommand('import-cninfo',files,{root:path.join(app.tmp,'data/news-evidence'),clock:()=>at});
 assert.equal(saved.financialReview.disclosureReview.sections.length,7);assert.equal(saved.financialReview.freeCashflow.valueCnyDecimal,'2002099.55');assert.equal(saved.financialReview.statementComparability.status,'unknown');
 const saveForecast=(eventId,number,suffix,reference='')=>{
  const title='隔离示例公司2026年第三季度业绩预告'+suffix,body='证券代码：600001\n公告编号：'+number+'\n'+title+'\n业绩预告期间：2026年7月1日至2026年9月30日\n业绩预告修正\n'+reference+'\n'+(suffix?'本次预计归属于上市公司股东的净利润：盈利人民币1,200万元至1,500万元。':'本次预计归属于上市公司股东的净利润：盈利人民币1,000万元至1,200万元。')+'\n仅隔离测试材料，预告数值未核验，不能作为已经实现的利润。\f';
  const pdf=pdfFixture(body),adjunctUrl='finalpage/'+day+'/'+eventId+'.PDF',catalogue=JSON.stringify({announcements:[{announcementId:eventId,secCode:'600001',secName:'隔离示例公司',announcementTime:at-3600000,announcementTitle:title,adjunctUrl,adjunctType:'PDF'}]});
  const receipt={permissionRef:'isolated-forecast-fixture',permissionScope:'private-research-archive',code:'600001',announcementId:eventId,url:'https://static.cninfo.com.cn/'+adjunctUrl,catalogueSha256:sha(catalogue),pdfSha256:sha(pdf)};
  [JSON.stringify(receipt),catalogue,pdf].forEach((s,i)=>fs.writeFileSync(files[i],s));
  return runDocumentCommand('import-cninfo',files,{root:path.join(app.tmp,'data/news-evidence'),clock:()=>at});
 };
 const priorForecast=saveForecast('1235','2026-001',''),newForecast=saveForecast('1236','2026-002','修正公告','原业绩预告公告编号：2026-001');
 const finalTitle='隔离示例公司2026年第三季度报告（正式报表数值合成例）';
 const finalBody='证券代码：600001\n公告编号：2026-003\n'+finalTitle+'\n报告期间：2026年7月1日至2026年9月30日\n原业绩预告公告编号：2026-002\n合并利润表\n2026 年 7—9 月\n编制单位：隔离示例公司（证券代码：600001）\n单位：万元 币种：人民币\n2026 年第三季度    2025 年第三季度\n项目\n（7-9 月）    （7-9 月）\n归属于母公司所有者的净利润    0    99\n公司负责人：隔离\f';
 const finalPdf=pdfFixture(finalBody),finalUrl='https://static.cninfo.com.cn/finalpage/'+day+'/1237.PDF';
 const finalCatalogue=JSON.stringify({announcements:[{announcementId:'1237',secCode:'600001',secName:'隔离示例公司',announcementTime:at-3600000,announcementTitle:finalTitle,adjunctUrl:'finalpage/'+day+'/1237.PDF',adjunctType:'PDF'}]});
 const finalReceipt={permissionRef:'isolated-final-table-fixture',permissionScope:'private-research-archive',code:'600001',announcementId:'1237',url:finalUrl,catalogueSha256:sha(finalCatalogue),pdfSha256:sha(finalPdf)};
 [JSON.stringify(finalReceipt),finalCatalogue,finalPdf].forEach((v,i)=>fs.writeFileSync(files[i],v));runDocumentCommand('import-cninfo',files,{root:path.join(app.tmp,'data/news-evidence'),clock:()=>at});
 const auditBoundaries=[
  ['1238','跨年度意见原文合成例','会计师对本公司2025年度财务报表的审计正在进行；会计师对本公司2024年度合并财务报表出具了标准无保留意见的审计报告。'],
  ['1239','异主体意见原文合成例','会计师对本公司2025年度财务报表的审计正在进行；会计师对乙公司2025年度合并财务报表出具了标准无保留意见的审计报告。']
 ];
 for(const [id,suffix,line]of auditBoundaries){
  const boundaryTitle='隔离示例公司2025年年度报告（'+suffix+'）',boundaryBody='证券代码：600001\n'+boundaryTitle+'\n审计意见\n'+line+'\f',pdf=pdfFixture(boundaryBody),adjunctUrl='finalpage/'+day+'/'+id+'.PDF',
   catalogue=JSON.stringify({announcements:[{announcementId:id,secCode:'600001',secName:'隔离示例公司',announcementTime:at-3600000,announcementTitle:boundaryTitle,adjunctUrl,adjunctType:'PDF'}]}),
   receipt={permissionRef:'isolated-audit-binding-fixture',permissionScope:'private-research-archive',code:'600001',announcementId:id,url:'https://static.cninfo.com.cn/'+adjunctUrl,catalogueSha256:sha(catalogue),pdfSha256:sha(pdf)};
  [JSON.stringify(receipt),catalogue,pdf].forEach((v,i)=>fs.writeFileSync(files[i],v));runDocumentCommand('import-cninfo',files,{root:path.join(app.tmp,'data/news-evidence'),clock:()=>at});
 }


 const good=await app.request('/api/research/news-evidence?symbol=600001');assert.equal(good.status,200);assert.equal(good.headers['cache-control'],'no-store');
 assert.equal(good.body.result.rows.find(r=>r.eventHash===saved.eventHash).financialReview.disclosureReview.sourceRevisionId,sha(pdf));
 const concentration=good.body.result.rows.find(r=>r.eventHash===saved.eventHash).financialReview.disclosureReview.sections.find(s=>s.taskId==='C04').statements;
 assert.equal(concentration[0].concentrationStatement.ratioPctDecimal,'12.34');assert.equal(concentration[1].concentrationStatement.ratioPctDecimal,'0');assert.equal(concentration[1].concentrationStatement.relatedPartyRatioPctDecimal,null);
 const segment=good.body.result.rows.find(r=>r.eventHash===saved.eventHash).financialReview.disclosureReview.sections.find(s=>s.taskId==='C03').segmentTable;
 assert.equal(segment.rows[0].computedGrossProfit.valueCnyDecimal,'402500');assert.equal(segment.rows[1].revenueCnyDecimal,'-205000');assert.equal(segment.rows[2].role,'reported-total');assert.equal(segment.sumOfSegments,null);
 const impairments=good.body.result.rows.find(r=>r.eventHash===saved.eventHash).financialReview.disclosureReview.sections.find(s=>s.taskId==='C06').statements;
 assert.equal(impairments[0].impairmentStatement.amountCnyDecimal,'0');assert.equal(impairments[1].impairmentStatement.amountCnyDecimal,'-125000');assert.equal(impairments[1].impairmentStatement.operation,'reversal-declared');assert.equal(impairments[2].impairmentStatement.amountCnyDecimal,null);assert.equal(impairments[3].commitmentStatement.auditedConclusion,null);
 for(const [id]of auditBoundaries){
  const statement=good.body.result.rows.find(r=>r.evidence.eventId===id).financialReview.disclosureReview.sections[0].statements[0];
  assert.equal(statement.auditOpinionType,null);assert.notEqual(statement.stage,'reported-audit-opinion');if(id==='1238')assert.equal(statement.auditPeriod,null);
 }
 const correctedRow=good.body.result.rows.find(r=>r.evidence.eventId==='1236'),finalRow=good.body.result.rows.find(r=>r.evidence.eventId==='1237');
 assert.equal(correctedRow.financialReview.disclosureReview.forecastChain.references[0].eventHash,priorForecast.eventHash);
 assert.equal(correctedRow.financialReview.disclosureReview.forecastChain.forecastValue.lowerCnyDecimal,'12000000');assert.equal(finalRow.financialReview.disclosureReview.forecastChain.realizedProfit.exactValueCnyDecimal,'0');assert.equal(correctedRow.financialReview.disclosureReview.forecastChain.forecastValue.midpointCnyDecimal,null);assert.equal(finalRow.financialReview.disclosureReview.forecastChain.realizedProfit.canTrade,false);
 for(const token of ['',app.viewerToken]){const denied=await app.request('/api/research/news-evidence?symbol=600001','GET',null,token);assert.notEqual(denied.body?.ok,true);assert.equal(denied.raw.includes('标准无保留'),false);}
 browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});const origin='http://127.0.0.1:'+app.port;
 for(const width of [1366,390]){
  const context=await browser.newContext({viewport:{width,height:960},serviceWorkers:'block'});
  await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():(report.externalRequests.push(new URL(r.request().url()).origin),r.abort()));
  await context.addInitScript(({token})=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');Object.defineProperty(Navigator.prototype,'onLine',{get:()=>true});},{token:app.token});
  const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>report.pageErrors.push(e.message));
  const cdp=await context.newCDPSession(page);await cdp.send('Network.enable');await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
  await page.goto(origin+(width===390?'/m':'/')+'#/lab/evidence');await page.locator('.fy-main').waitFor();
  const room=page.locator('.fy-main section').filter({has:page.getByRole('heading',{name:'原文证据室',exact:true})}).first();
  const input=room.getByLabel('证券代码（留空查看全部）',{exact:true});await input.fill('600001');
  const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/research/news-evidence'&&r.request().method()==='GET');
  await room.getByRole('button',{name:'读取新闻与公告证据',exact:true}).click();assert.equal((await(await response).json()).ok,true);
  const originalCard=room.locator('section').filter({has:page.getByRole('heading',{name:title,exact:true})}).last();
  await originalCard.getByText('披露口径自由现金流',{exact:true}).click();await originalCard.getByText('2002099.55',{exact:true}).waitFor();
  await originalCard.getByText('两期财报可比性 · 未认证',{exact:true}).click();await originalCard.getByText('净利润 · 两列原值',{exact:true}).click();
  assert.match(await originalCard.innerText(),/主体连续性、合并范围、会计基础版本、重述状态/);assert.match(await originalCard.innerText(),/未知；不以同一 PDF 上期列推定可比/);
  const panel=originalCard.locator('section').filter({has:page.getByRole('heading',{name:'财报与公告原文核对',exact:true})}).first();await panel.waitFor();
  await panel.getByText('审计与持续经营 · 原文待核',{exact:true}).click();await panel.getByText('第 1 页 · 原文片段 1',{exact:true}).first().click();
  await panel.getByText('会计师对本公司2025年度合并财务报表出具了标准无保留意见的审计报告。',{exact:true}).waitFor();
  await panel.getByText('原文声明的意见类型',{exact:true}).waitFor();assert.match(await panel.innerText(),/无保留意见字样/);assert.match(await panel.innerText(),/2025年度/);assert.match(await panel.innerText(),/完整审计件及外部核验未完成/);
  await panel.getByText('客户与供应商 · 原文待核',{exact:true}).click();
  const c04=panel.locator('details').filter({has:page.getByText('客户与供应商 · 原文待核',{exact:true})}).first();
  await c04.getByText('第 1 页 · 原文片段 1',{exact:true}).click();await c04.getByText('第 1 页 · 原文片段 2',{exact:true}).click();
  assert.match(await c04.innerText(),/12.34%（百分比，非金额）/);assert.match(await c04.innerText(),/0%（百分比，非金额）/);assert.match(await c04.innerText(),/年度销售总额/);assert.match(await c04.innerText(),/年度采购总额/);assert.match(await c04.innerText(),/未知；未提及不等于零/);
  await panel.getByText('分部经营 · 原文待核',{exact:true}).click();await panel.getByText('同页分部表 · 原文金额，未认证',{exact:true}).click();
  const segments=panel.locator('details').filter({has:page.getByText('同页分部表 · 原文金额，未认证',{exact:true})}).last();
  for(const label of ['产品甲 · 业务披露行','内部抵销 · 内部抵销披露行','合计 · 报告合计行（不自动加总）'])await segments.getByText(label,{exact:true}).click();
  assert.match(await segments.innerText(),/1205000/);assert.match(await segments.innerText(),/802500/);assert.match(await segments.innerText(),/402500/);assert.match(await segments.innerText(),/-205000/);assert.match(await segments.innerText(),/非净利润/);assert.match(await segments.innerText(),/未计算；抵销、合计和业务行分别保留/);
  await panel.getByText('商誉、减值与承诺 · 原文待核',{exact:true}).click();
  const c06=panel.locator('details').filter({has:page.getByText('商誉、减值与承诺 · 原文待核',{exact:true})}).first();
  for(let i=1;i<=5;i++)await c06.getByText('第 1 页 · 原文片段 '+i,{exact:true}).click();
  assert.match(await c06.innerText(),/-125000/);assert.match(await c06.innerText(),/资产冲回或转回声明/);assert.match(await c06.innerText(),/明确未计提，金额未知/);assert.match(await c06.innerText(),/未计提不等于零金额/);assert.match(await c06.innerText(),/未完成字样，未认证/);assert.match(await c06.innerText(),/未发生字样，未认证/);assert.match(await c06.innerText(),/不据此认定财务异常/);
  assert.match(await panel.innerText(),/附件引用.*尚未核验/);assert.match(await panel.innerText(),/不代表未披露/);
  assert.equal(await panel.getByRole('link',{name:'打开 PDF 原文逐页核对',exact:true}).getAttribute('href'),url);
  await panel.getByText('订单与合同兑现 · 原文待核',{exact:true}).click();
  await panel.getByText('第 1 页 · 原文片段 1',{exact:true}).last().click();assert.match(await panel.innerText(),/收入确认字样/);assert.doesNotMatch(await panel.innerText(),/现金回收字样/);
  const corrected=room.locator('section').filter({has:page.getByRole('heading',{name:'隔离示例公司2026年第三季度业绩预告修正公告',exact:true})}).last();
  const chain=corrected.locator('section').filter({has:page.getByRole('heading',{name:'业绩预告原文关联',exact:true})}).first();await chain.waitFor();
  await chain.getByText('原文引用 2026-001',{exact:true}).click();assert.match(await chain.innerText(),new RegExp(priorForecast.eventHash));
  assert.match(await chain.innerText(),/2026-07-01 至 2026-09-30/);assert.match(await chain.innerText(),/未计算，关联不代表/);
  await chain.getByText('本次预告原文金额（元）',{exact:true}).click();assert.match(await chain.innerText(),/12000000 至 15000000/);assert.match(await chain.innerText(),/原文范围，不取中位数/);
  const finalCard=room.locator('section').filter({has:page.getByRole('heading',{name:finalTitle,exact:true})}).last();
  await finalCard.getByText('正式报表披露金额（元，未经独立认证）',{exact:true}).click();assert.match(await finalCard.innerText(),/原文精确值，含明确零值/);assert.match(await finalCard.innerText(),/未认证，不等于模拟或实盘收益/);
  assert.equal(await chain.getByRole('link',{name:'查看对应原文',exact:true}).getAttribute('href'),'https://static.cninfo.com.cn/finalpage/'+day+'/1235.PDF');
  for(const [,suffix]of auditBoundaries){
   const boundaryCard=room.locator('section').filter({has:page.getByRole('heading',{name:'隔离示例公司2025年年度报告（'+suffix+'）',exact:true})}).last();
   await boundaryCard.getByText('审计与持续经营 · 原文待核',{exact:true}).click();await boundaryCard.getByText('第 1 页 · 原文片段 1',{exact:true}).click();
   const fragment=boundaryCard.locator('details').filter({has:page.getByText('第 1 页 · 原文片段 1',{exact:true})}).last();
   const opinion=fragment.locator('dt').filter({hasText:'原文声明的意见类型'});assert.equal(await opinion.count(),1,'exactly the selected issuer/event source paragraph');assert.equal(await opinion.evaluate(el=>el.nextElementSibling.textContent),'未知');
   if(suffix.startsWith('跨年度'))assert.equal(await fragment.locator('dt').filter({hasText:'该段明示期间'}).evaluate(el=>el.nextElementSibling.textContent),'未知');
  }
  const overflow=await page.evaluate(()=>Math.max(0,document.documentElement.scrollWidth-innerWidth));assert.ok(overflow<=1,'native disclosure must fit '+width+': '+overflow);
  if(process.env.V6_UI_QA_DIR){fs.mkdirSync(process.env.V6_UI_QA_DIR,{recursive:true});await panel.scrollIntoViewIfNeeded();await page.screenshot({path:path.join(process.env.V6_UI_QA_DIR,'financial-disclosure-'+width+'.png')});}
  await input.fill('600002');assert.equal(await room.getByRole('heading',{name:'财报与公告原文核对',exact:true}).count(),0,'switching issuer clears private prior result');
  report.viewports.push({width,overflow,realImport:true,immutableJournal:true,privateHttp:true,nativePanel:true,sourceLink:true,sourcePageAndHash:true,wrongIssuerCleared:true,explicitForecastReference:true,noInferredQuarter:true,currentFcfPreserved:true,originalComparabilityGate:true,typedAuditSource:true,forecastRangeSource:true,formalProfitZeroSource:true,noMidpointOrSurprise:true,typedConcentrationSource:true,zeroSupplierRatio:true,segmentOriginalColumns:true,eliminationAndTotalSeparated:true,impairmentSourceZeroAndNegative:true,noRecognitionNotZero:true,commitmentAndEstimateUncertified:true,auditMixedPeriodRejected:true,otherIssuerAuditRejected:true});await context.close();
 }
 assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.externalRequests,[]);report.complete=true;
}finally{await browser?.close();await app?.close();if(dir)fs.rmSync(dir,{recursive:true,force:true});if(process.env.V6_UI_QA_DIR)fs.writeFileSync(path.join(process.env.V6_UI_QA_DIR,'financial-disclosure-browser.json'),JSON.stringify(report,null,2)+'\n');}
console.log(JSON.stringify(report,null,2));})().catch(error=>{console.error(error);process.exitCode=1;});
