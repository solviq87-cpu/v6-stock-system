'use strict';
// No network, authority changes or external services. All files live in a
// disposable directory and use the original writers' serialization.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {day,clock,batch,write,writeBatch}=require('./fixtures/personal-inputs.cjs');
const {snapshotVersionOf}=require('../src/server/market-snapshot-runtime');
const {loadInputs,files}=require('../src/selection/inputs');
const {evaluateAuction}=require('../src/selection/auction');
const {captureAuction}=require('../src/selection/auction-capture');
const file='stocks_snapshot.json',now=clock('10:00:00');
function scratch(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'personal-inputs-'));
 t.after(()=>fs.rmSync(root,{force:true,recursive:true}));
 return root;
}
test('恢复原批次的摘要、时钟及行情范围，不把文件读取时间写成报价时点',t=>{
 const root=scratch(t),source=writeBatch(root,now);
 const S=loadInputs(root,now+30000);
 assert.equal(S.day,day);
 assert.equal(S.recovered,true);
 assert.equal(S.stocksAt,source.at);
 assert.equal(S.stocksVersion,source.snapshotVersion);
 assert.deepEqual(S.stocks,source.rows);
 assert.deepEqual(S.stockCoverage,{received:100,accepted:100,excluded:0});
 assert.equal(evaluateAuction(S,now+30000).intraday.items.length,20);
 assert.equal(evaluateAuction(S,now+620000).intraday.items.length,0);
 assert.deepEqual(fs.readdirSync(root),[file]);
 assert.equal(files.includes('ztPool_snapshot.json'),false);
 assert.equal(new Set(files).size,files.length);
});
test('私有权限、有界读取、符号链接与写入中断，任一拒绝即保留未知',t=>{
 const root=scratch(t);
 writeBatch(root,now);
 const filename=path.join(root,file);
 fs.chmodSync(filename,0o644);
 assert.equal(loadInputs(root,now).stocksVersion,null);
 fs.chmodSync(filename,0o600);
 write(root,file+'.write-pending',{});
 assert.equal(loadInputs(root,now).stocksVersion,null);
 fs.unlinkSync(filename+'.write-pending');
 fs.renameSync(filename,filename+'.copy');
 fs.symlinkSync(filename+'.copy',filename);
 assert.equal(loadInputs(root,now).stocksVersion,null);
 fs.unlinkSync(filename);
 fs.writeFileSync(filename,'{}',{mode:0o600});
 fs.truncateSync(filename,64*1024*1024+1);
 assert.equal(loadInputs(root,now).stocksVersion,null);
 const child=path.join(root,'public');
 writeBatch(child,now);
 assert.equal(loadInputs(child,now).stocksVersion,null);
});
test('原始快照不足 100 行、内容漂移、缺摘要、跨日、撤销或未来均不恢复',t=>{
 const root=scratch(t);
 for(const mutate of [
   b=>{b.rows.pop();b.snapshotVersion=snapshotVersionOf(b);},
   b=>b.rows[0].price++,b=>delete b.snapshotVersion,b=>b.revoked=true,b=>b.imported=true,
   b=>{b.at=now+1;b.snapshotVersion=snapshotVersionOf(b);},
   b=>{b.at-=86400000;b.snapshotVersion=snapshotVersionOf(b);}
 ]){
  const data=batch(now);
  mutate(data);
  write(root,file,data);
  const S=loadInputs(root,now);
  assert.equal(S.stocksVersion,null);
  assert.equal(S.stocksAt,null);
  assert.ok(S.inputWarnings.length);
  assert.deepEqual(S.stocks,[]);
 }
});
test('逐股冲突和重复剔除双方，同批其余已核证券仍可计算',t=>{
 const root=scratch(t),data=batch(now);
 const {rows}=data;
 rows[0].code=rows[1].code;
 rows[2].symbol='600009';
 rows[3].receivedAt=now+1;
 rows[4].quoteAt=now+1;
 rows[5].fixture=true;
 rows[6].tradeDate='2026-11-25';
 rows[7].priceBasis='qfq';
 rows[8].revoked=true;
 rows[9].quoteSource='imported';
 data.snapshotVersion=snapshotVersionOf(data);
 write(root,file,data);
 const S=loadInputs(root,now);
 assert.deepEqual(S.stocks,rows.slice(10));
 assert.deepEqual(S.stockCoverage,{received:100,accepted:90,excluded:10});
 assert.equal(S.stocksVersion,data.snapshotVersion);
 assert.equal(evaluateAuction(S,now).intraday.status,'partial');
});
test('同日撮合原件可以恢复但不能补发，篡改成交额或倒置时点不得拼接',t=>{
 const root=scratch(t),open=clock('09:25:45'),data=writeBatch(root,open);
 const a=loadInputs(root,open);
 const original=captureAuction(a,data.at,open);
 const archive={at:open,auction:original};
 write(root,'auction_snapshot.json',archive);
 writeBatch(root,now);
 const S=loadInputs(root,now),result=evaluateAuction(S,now).auction;
 assert.equal(S.auction.phase,3);
 assert.equal(result.items[0].openingEvidence.quoteAt,data.rows[0].quoteAt);
 assert.equal(result.items[0].canNotify,false);
 assert.equal(result.count,null);
 assert.ok(result.missing.some(text=>text.includes('开盘凭证')));
 write(root,'auction_snapshot.json',{...archive,at:open-1000});
 assert.equal(loadInputs(root,now).auction,null);
 original.strong[0].auctionAmount++;
 write(root,'auction_snapshot.json',archive);
 assert.equal(loadInputs(root,now).auction,null);
});
test('非当日行业、缓存反查、缺交易所原件及板块资金钟不转换为即时确认',t=>{
 const root=scratch(t),data=writeBatch(root,now),code=data.rows[0].code;
 const r={name:'半导体',code:'BK1001',source:'eastmoney',retrievedAt:now-2000,
  sourceTimestamp:null,tradeDate:null,mainInflow:3e8,canTrade:false,canNotify:false};
 write(root,'sectors.json',{rows:[r],ind:[r],day:'20261126',at:r.retrievedAt});
 write(root,'sector_history.json',{'20261125':[{name:r.name,mainInflow:1e7}],
  '20261126':[{name:r.name,mainInflow:1e7}],'20261127':[{name:r.name,mainInflow:1e7}]});
 write(root,'stock_industry.json',{at:now+1,n:1,map:{[code]:r.name}});
 write(root,'stockBoards.json',[[code,{time:now-1000,boards:[
  {name:r.name,code:r.code,source:'eastmoney',receivedAt:now-2000}
 ]}]]);
 write(root,'ztPool_snapshot.json',{day,rows:data.rows});
 const S=loadInputs(root,now);
 assert.equal(S.sectorClockIncomplete,true);
 assert.deepEqual(S.sectors,[r]);
 assert.deepEqual(Object.keys(S.sectorHistory),['20261125']);
 assert.equal(S.industry,undefined);
 assert.equal(S.boardMembers.get(r.code)[0].stale,true);
 assert.equal(S.boardMembers.get(r.code)[0].source,'local-cache');
 assert.equal(S.roster,null);
 assert.equal(S.ztDayProbed,undefined);
 assert.equal(S.ztPool,undefined);
 write(root,'sectors.json',{rows:[r],day:'20261125',at:r.retrievedAt});
 assert.deepEqual(loadInputs(root,now).sectors,[]);
});
test('旧新闻缓存不能放行、缩略日志不能回填竞价分时、冲突副本不产生记录',t=>{
 const root=scratch(t);
 writeBatch(root,now);
 const good={id:'N1',type:'good',title:'测试标题',publishedAt:now-1000,newsEvidence:{eventHash:'c'.repeat(64)}};
 write(root,'news.json',{goodAll:[good,{...good,publishedAt:now+1}],riskSnapshot:{status:'available'}});
 const log={date:day,code:'600007',ticks:{bars:[{t:'09:22',price:10}]}};
 write(root,'auction_log.json',[log]);
 write(root,'durable/auction_log.json',[{...log,name:'冲突'}]);
 write(root,'sentinel_log.json',[{code:log.code,type:'rush',at:now+1}]);
 const S=loadInputs(root,now);
 assert.deepEqual(S.news.goodAll,[good]);
 assert.equal(S.news.riskSnapshot,undefined);
 assert.equal(S.newsRisk.size,0);
 assert.equal(S.fundDays.size,0);
 assert.equal(S.ztSentLog,undefined);
 assert.equal(S.auctionLog,undefined);
 assert.deepEqual(S.auctionTicks,{});
 assert.ok(S.inputWarnings.some(x=>x.includes('冲突')));
});

// Exercise both the original projection and the actual immutable on-disk
// source/receipt pairing. No foreign HTTP response or live endpoint is used.
const {freezeResearchEvidenceBundle}=require('../src/core/research-evidence-bundle');
const {publicContextView}=require('../src/core/linked-market-intelligence');
const {stockFlowUrl,parseFlow}=require('../src/core/market-flow-parse');
const {attachLimits,files:rawFiles}=require('../src/selection/limit-input');
const {planFundWindow}=require('../src/core/fund-history-cache');
const code='600000',closeAt=clock('15:45:00'),receivedAt=closeAt-11000;
const dates=['2026-11-24','2026-11-25','2026-11-26'];
function archiveFunds(t,{patch={},alter=()=>{},at=receivedAt,recorded=closeAt-5000}={}){
 const root=scratch(t);
 const json={rc:0,data:{code,market:1,klines:dates.map(date=>
  [date,4e6,-2e6,-2e6,1e6,3e6,1,-0.5,-0.5,0.25,0.75,10.4,4,0,0].join(','))}};
 const raw=Buffer.from(JSON.stringify(json));
 const sha256=require('node:crypto').createHash('sha256').update(raw).digest('hex');
 const dir=path.join(root,rawFiles[1]),file=path.join(dir,sha256+'.json');
 fs.mkdirSync(dir,{mode:0o700,recursive:true});
 fs.writeFileSync(file,raw,{mode:0o600});
 const ref={sha256,source:'eastmoney:stockFlow',receivedAt:at,url:stockFlowUrl(code),byteLength:raw.length};
 const parsed=parseFlow(json,{date:day,historyDays:120,kind:'stock',receivedAt:at,secid:'1.600000'});
 const marketContext=publicContextView({source:'eastmoney',tradeDate:day,retrievedAt:at+100,
  stockFlow:{...parsed,symbol:code,retrievedAt:at,rawHash:sha256}},closeAt-8000);
 alter(ref,marketContext);
 t.mock.timers.setTime(recorded);
 const bundle=freezeResearchEvidenceBundle(path.join(root,rawFiles[0]),{symbol:code,
  provider:'tencent',priceBasis:'unadjusted',decisionAt:closeAt-8000,observationHash:'a'.repeat(64),
  sourceRefs:[ref],marketContext,trigger:'manual-research'});
 t.mock.timers.setTime(closeAt);
 writeBatch(root,closeAt,patch);
 const state=loadInputs(root,closeAt);
 return {state,root,bundle,file,ref,read:()=>attachLimits(state,root,closeAt)};
}
test('原归档日资金字节与投影逐股核验，准入原日线窗口，不升格为盘中资金',t=>{
 t.mock.timers.enable({apis:['Date'],now:closeAt});
 const {state,read,bundle,ref}=archiveFunds(t);
 const result=read(),rows=result.fundDays.get(code);
 assert.equal(result.fundDays.size,1);
 assert.deepEqual(rows.map(r=>r.date),dates);
 assert.deepEqual(rows.map(r=>r.main),[4e6,4e6,4e6]);
 assert.ok(rows.every(r=>r.sourceTimestamp===null&&r.retrievedAt===receivedAt&&
  r.canTrade===false&&r.canTrain===false&&r.canNotify===false&&r.researchOnly===true&&
  r.evidenceHash===bundle.hash&&r.rawHash===ref.sha256));
 assert.equal(planFundWindow(rows,state.stocks[0],dates.map(date=>({date})),closeAt).length,3);
 assert.equal(result.flowByCode.size,0);
 assert.equal(state.fundDays.size,0);
 assert.equal(result.ztPool,undefined);
});
test('资金跨股、占比或价格冲突、未结算、迟到、私有权限异常和原件损坏一律不恢复',t=>{
 t.mock.timers.enable({apis:['Date'],now:closeAt});
 for(const options of [
  {alter:r=>r.url=stockFlowUrl('600007')},
  {alter:(r,ctx)=>ctx.funds.stock.records[0].mainNetInflow++},
  {alter:(r,ctx)=>ctx.funds.stock.records[0].dailyResearchEligible=false},
  {alter:(r,ctx)=>ctx.funds.stock.partial=true},{alter:(r,ctx)=>ctx.funds.stock.sourceTimestamp=receivedAt},
  {at:clock('15:09:59')},{recorded:closeAt-1000},
  {patch:{amount:1e8}},{patch:{price:10.5}}
 ]){
  const {read}=archiveFunds(t,options);
  const observed=read();
  assert.equal(observed.fundDays.size,0);
  assert.equal(observed.flowByCode.size,0);
 }
 const {read,file}=archiveFunds(t);
 fs.chmodSync(file,0o644);
 assert.equal(read().fundDays.size,0);
 fs.chmodSync(file,0o600);
 fs.appendFileSync(file,' ');
 assert.equal(read().fundDays.size,0);
});
