'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createHash}=require('node:crypto'),{spawnSync}=require('node:child_process');
const {inventoryReport}=require('../scripts/skills-manager');
const {registeredSourceRows}=require('../src/core/data-source-lineage');
const cfg=require('../config/intelligence-skills.json');
const {buildReport}=require('../scripts/system-governance');
const bs=require('../scripts/research-cross-source-history');
const F=require('../src/core/fayo-e3-financial-table');
const N=require('../src/core/fayo-e3-event-clues');
const {rollingPaperDiagnosis}=require('../src/core/strategy-health-monitor');
const {projectPushLogDelivery}=require('../src/core/notification-delivery-view');
const {normalizeRiskReceipt}=require('../src/core/risk-alert-lifecycle');
const {inspectReleaseProvenance}=require('../src/core/release-provenance');
const report=()=>inventoryReport(cfg,registeredSourceRows(),require('../package.json').scripts,()=>true);
test('A-share skills share exact quote routes while registered financial and funds routes grant no extra calls or publisher votes',()=>{
 const r=report(),ids=['astock-data-source','a-shares-data','a-stock-data'];
 for(const id of ids){
  const c=r.candidates.find(x=>x.id===id),a39=id==='a-shares-data';
  assert.deepEqual(c.sourceRoutes.map(x=>x.id),a39?['eastmoney','tencent','sina','eastmoney-public-history','cninfo','eastmoney-financials','eastmoney-stock-flow']:['eastmoney','tencent','sina']);
  assert.equal(c.exactRouteReview.uniqueRouteCount,a39?7:3);assert.equal(c.exactRouteReview.sharedRouteCount,a39?4:3);assert.equal(c.exactRouteReview.actualDispatchAllowed,false);
 }
 for(const id of ['eastmoney-financials','eastmoney-stock-flow']){
  const matches=r.sourceRouteReview.routes.filter(x=>x.id===id);assert.equal(matches.length,1);
  assert.equal(matches[0].upstreamGroup,'eastmoney');assert.equal(matches[0].access,'permission-review');
  assert.equal(matches[0].exactRouteAuthorization,'not-verified');assert.equal(matches[0].feeVerified,false);assert.equal(matches[0].actualCallVerified,false);assert.equal(matches[0].productionEnableAllowed,false);
 }
 for(const id of ['eastmoney','tencent','sina']){const matches=r.sourceRouteReview.routes.filter(x=>x.id===id);assert.equal(matches.length,1);assert.ok(ids.every(n=>matches[0].candidateIds.includes(n)));assert.equal(matches[0].exactRouteAuthorization,'not-verified');}
 assert.equal(r.sourceRouteReview.uniqueReferencedRoutes,new Set(cfg.candidates.flatMap(c=>c.routeIds)).size);assert.equal(r.sourceRouteReview.independentPublishersVerified,0);
 const g=buildReport(require('../config/system-governance.json'),r,()=>true);assert.equal(g.productionVerifiedCount,0);
});
test('global data classes and guarded historical registration are separate from quote rights',()=>{
 const r=report(),c=r.candidates[44],b=r.candidates[22];
 assert.equal(c.sourceRoutes.find(x=>x.id==='sec-edgar').dataClass,'us-disclosure');assert.equal(c.sourceRoutes.find(x=>x.id==='ecb').dataClass,'macro-rates');assert.equal(c.sourceRoutes.find(x=>x.id==='yfinance').dataClass,'global-quote');
 assert.equal(c.exactRouteReview.marketCoverageVerified,false);assert.equal(b.sourceRoutes[0].access,'guarded-research');assert.equal(b.sourceRoutes[0].exactRouteAuthorization,'not-verified');assert.equal(b.sourceRoutes[0].productionEnableAllowed,false);
});
test('BaoStock receipt selects one exact upstream and original adjustment',()=>{
 const x={provider:'baostock',status:'observed',data:{bars:[{}],upstream:'baostock',priceAdjustment:'unadjusted-requested'}},base={mode:'optional-research-sources',code:'600001',sources:[x]};
 assert.equal(bs.collectBaoStock(base).code,'600001');
 for(const sources of [[x,x],[{...x,data:{...x.data,upstream:'tencent'}}],[{...x,data:{...x.data,priceAdjustment:'qfq'}}]])assert.throws(()=>bs.collectBaoStock({...base,sources}));
});
test('BaoStock local evidence reader rejects invalid UTF8 and linked input',t=>{
 const d=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-b18-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));
 const p=path.join(d,'x.json'),link=path.join(d,'alias.json');fs.writeFileSync(p,'{"ok":true}');assert.equal(bs.readObject(p).ok,true);
 fs.symlinkSync(p,link);assert.throws(()=>bs.readObject(link));fs.writeFileSync(p,Buffer.from([123,34,120,34,58,34,255,34,125]));assert.throws(()=>bs.readObject(p),/UTF-8/);
});
const sha=s=>createHash('sha256').update(String(s)).digest('hex'),at=Date.parse('2026-12-01T12:00:00+08:00');
const table=(kind,month,range,line)=>['合并'+kind,'2026 年 '+range+' 月','编制单位：示例公司','单位：万元 币种：人民币','2026 年'+month+'    2025 年'+month,'项目','（'+range.replace('—','-')+' 月）    （'+range.replace('—','-')+' 月）',line,'公司负责人：示例'].join('\n');
const cash=table('现金流量表','前三季度','1—9','经营活动产生的现金流量净额    200    100'),profit=table('利润表','前三季度','1—9','净利润    100    50'),cashQ=table('现金流量表','第三季度','7—9','经营活动产生的现金流量净额    180    70'),bad=table('现金流量表','前三季度','1—9','经营活动产生的现金流量净额    999    100    20');
const financial=arr=>{const text='证券代码：600001\n示例公司第三季度报告\n'+arr.join('\n');return F.reviewFinancialReport({pages:[{pageNumber:1,text,textHash:sha(text)}],source:{sourceUrl:'https://static.cninfo.com.cn/finalpage/2026-12-01/1234.PDF',rawSha256:sha('pdf'),knownAt:at},symbol:'600001',asOf:at});};
test('single matched financial period stays valid; competing periods or malformed cells remain unknown',()=>{
 assert.equal(financial([profit,cash]).operatingCashToProfit.value,2);
 assert.equal(financial([profit,cash,cashQ]).operatingCashToProfit,null);
 assert.equal(financial([profit,cash,bad]).operatingCashToProfit,null);
});
test('truncated literal news clues cannot prove no changes',()=>{
 const body='订单'+'字'.repeat(1100),row={recordedAt:at-100,eventHash:sha('news'),evidence:{source:'publisher-a',eventId:'event1',sourceRevisionId:'v1',kind:'original',bodyScope:'declared-body',url:'https://example.org/a',title:'公告',securities:['000001'],publishedAt:at-5000,receivedAt:at-1000,body,bodyHash:sha(body)}};
 const r=N.projectEventDelta([row],{asOf:at,previousAsOf:at-1,symbol:'000001'});assert.equal(r.status,'projection-incomplete');assert.equal(r.reanalysisRequired,null);assert.equal(r.notificationSent,false);
});
const dates=Array.from({length:80},(_,i)=>new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10));
const rows=()=>dates.flatMap((signalDate,i)=>['600001','600002'].map(symbol=>({symbol,system:'fourteen',signalDate,verdict:'pass',evaluatorVersion:'v1',outcome:{status:'paper-estimate',entryDate:dates[i+1],exitDate:dates[i+2],netReturnPct:i<58?2:-2}})));
const options={sessionDates:dates,splitDate:dates[0],universeCount:2,marketQuality:{reviewReady:true}};
test('strategy windows reject mixed unknown identity and invalid outcomes without breaking valid windows',()=>{
 assert.equal(rollingPaperDiagnosis(rows(),options).status,'paper-deterioration-review');
 const a=rows();delete a[120].system;assert.equal(rollingPaperDiagnosis(a,options).status,'unknown');
 const b=rows();b[120].outcome={status:'invalid'};assert.equal(rollingPaperDiagnosis(b,options).reason,'inconsistent-window-evidence');
});
test('original holding comparison rejects evaluator input mutation and inconsistent dataset summaries',()=>{
 const script="const assert=require('node:assert/strict');const H=require('./src/core/historical-validation');let mode='mutate';H.runValidatedBacktest=input=>{if(mode==='mutate')input.stocks[0].bars[0].close=99;return {dataset:{stocks:1,barsPerStock:mode==='mismatch'&&input.holdDays===3?39:40,source:input.source,asOf:input.asOf},metrics:{closedTrades:0,returnPct:0,maxDrawdownPct:0},orders:[],trades:[],equity:[],openPositions:[],cashFlows:[],assumptions:{}}};const {runHoldingPeriodStudy}=require('./src/core/holding-period-comparison');const h={source:'fixture',asOf:'2026-12-01',stocks:[{symbol:'600001',bars:[{close:10}]}]};assert.equal(runHoldingPeriodStudy(h).comparison.status,'unavailable');assert.equal(h.stocks[0].bars[0].close,10);mode='mismatch';assert.equal(runHoldingPeriodStudy(h).comparison.status,'unavailable');";
 const r=spawnSync(process.execPath,['-e',script],{cwd:path.resolve(__dirname,'..'),encoding:'utf8',timeout:15000});assert.equal(r.status,0,r.stderr);
});
test('contradictory gateway and risk receipt flags never establish acceptance',()=>{
 assert.equal(projectPushLogDelivery({status:'✅ 已送达(私密)'}).deliveryStatus,'gateway-accepted');
 for(const p of [{gatewayAccepted:'true'},{ok:false},{blocked:true},{notSent:true}]){const r=projectPushLogDelivery({status:'✅ 已送达(私密)',...p});assert.equal(r.deliveryStatus,'unconfirmed');assert.equal(r.receiverConfirmed,false);}
 for(const p of [{ok:true,status:'invented'},{ok:true,status:[]},{status:'rejected',gatewayAccepted:true}])assert.equal(normalizeRiskReceipt(p).status,'unconfirmed');
 assert.equal(normalizeRiskReceipt({ok:true,msg:'ok'}).status,'gateway-accepted');
});
test('invalid release clock is an unverified receipt rather than an exception',()=>{
 for(const now of [0,-1,9e15,NaN]){const r=inspectReleaseProvenance({appRoot:path.resolve(__dirname,'..'),now});assert.equal(r.reason,'release-clock-unverified');assert.equal(r.verifiedInstalled,false);}
});
