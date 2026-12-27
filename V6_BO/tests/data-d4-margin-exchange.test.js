'use strict';
// D4 两融 A 档：沪深交易所汇总解析 fixture。
// 样本数值取 2026-12-15 本机实测交易所官网响应（2026-12-14 数据）：
//   沪 rzye=1153535532551 元（11535.36亿）、rqylje=18970250426 元；
//   深 jrrzye='10,403.74' 亿元、jrrjye='110.09' 亿元。合计融资 21939.10亿（不含北交所）。
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const vm=require('node:vm');
const EXT=require('../external_data');
const NOW=Date.parse('2026-12-15T19:30:00+08:00'),DAY='2026-12-14';
const sseRow=(p={})=>({opDate:'20261214',stockCode:null,rzye:1153535532551,rqylje:18970250426,
 rzmre:72760373908,rqmcl:78042290,rzrqjyzl:1172505782977,...p});
const sseJson=rows=>({pageHelp:{data:rows}});
const balanceLabels={jrrzye:'融资余额<br>(亿元)',jrrjye:'融券余额<br>(亿元)'};
const szseJson=(p={},meta={})=>[{metadata:{catalogid:'1837_xxpl',tabkey:'tab1',subname:DAY,
 cols:{...balanceLabels,jrrzrjye:'融资融券余额(亿元)',jrrzmr:'融资买入额(亿元)',jrrjmc:'融券卖出量(亿股)'},...meta},
 data:[{jrrzmr:'627.04',jrrzye:'10,403.74',jrrjmc:'0.36',jrrjyl:'13.68',jrrjye:'110.09',jrrzrjye:'10,513.84',...p}]}];
const appSource=fs.readFileSync(path.join(__dirname,'../public/assets/app.js'),'utf8');
function marginPanel(external){
 const box={innerHTML:''};
 const start=appSource.indexOf('    function renderExternal(ex) {'),end=appSource.indexOf('    // 涨停预选',start);
 assert.ok(start>=0&&end>start);
 const document={getElementById:id=>id==='external'?box:null};
 vm.runInNewContext(appSource.slice(start,end)+'\nrenderExternal(external);',{document,external},{timeout:1000});
 return box.innerHTML;
}
async function novaMarginPanel(external,role='edit'){
 const {renderMarket}=await import('../public/nova/market.js');
 class Element {
  constructor(){this.children=[];this.attrs={};}
  get textContent(){return this.children.map(x=>x instanceof Element?x.textContent:x).join(' ');}
  append(...children){this.children.push(...children);}
  setAttribute(key,value){this.attrs[key]=value;}
  contains(){return false;}
  addEventListener(){}
 }
 const {document,Node}=global;
 global.Node=Element;global.document={createElement:()=>new Element(),createTextNode:s=>s};
 try{
  const snapshot=Object.hasOwn(external.items.margin,'note')?external:EXT.displayExternalSnapshot(external,NOW);
  return renderMarket({sub:'global'},{state:{external:snapshot},role}).textContent;
 }
 finally{global.document=document;global.Node=Node;}
}

test('D4 SSE summary parses CNY amounts and sorts newest first',()=>{
 const rows=EXT.normalizeSseMarginSummary(sseJson([
  sseRow({opDate:'20261211',rzye:1151562360730,rqylje:18908346172,rzrqjyzl:1170470706902}),
  sseRow()]),NOW);
 assert.equal(rows.length,2);assert.equal(rows[0].date,DAY);
 assert.equal(rows[0].rzBalance,1153535532551);assert.equal(rows[0].rqBalance,18970250426);
 assert.equal(rows[0].unit,'CNY');
});
test('D4 SSE rejects future date, detail rows, unit drift and inconsistent total',()=>{
 for(const row of [sseRow({opDate:'20261216'}),sseRow({stockCode:'600000'}),
   sseRow({rzye:11535.36,rzrqjyzl:11725.06}), // 若上游改成亿元，量级守卫拒绝
   sseRow({rzrqjyzl:999999999999}),sseRow({rzye:'1153535532551junk'}),sseRow({opDate:'20260230'})]){
  assert.equal(EXT.normalizeSseMarginSummary(sseJson([row]),NOW).length,0);
 }
 assert.deepEqual(EXT.normalizeSseMarginSummary(null,NOW),[]);
 assert.deepEqual(EXT.normalizeSseMarginSummary({pageHelp:{data:'x'}},NOW),[]);
});
test('D4 SSE quarantines a conflicting date independent of row order, and retains raw unverified fields',()=>{
 const base=sseRow(),conflict=sseRow({rzye:1153535532552,rzrqjyzl:1172505782978});
 for(const rows of [[base,conflict],[conflict,base],[base,{...base,rzmre:99},base]]){
  assert.deepEqual(EXT.normalizeSseMarginSummary(sseJson(rows),NOW),[]);
 }
 const [row]=EXT.normalizeSseMarginSummary(sseJson([base,{...base}]),NOW);
 assert.equal(row.rzBuyAmount,null);assert.equal(row.rqSellShares,null);
 assert.equal(row.rawFields.rzmre.value,base.rzmre);assert.equal(row.rawFields.rqmcl.value,base.rqmcl);
});
test('D4 SZSE summary converts yi-CNY strings with thousand separators to CNY',()=>{
 const r=EXT.normalizeSzseMarginSummary(szseJson(),DAY,NOW);
 assert.equal(r.date,DAY);assert.equal(r.rzBalance,1040374000000);assert.equal(r.rqBalance,11009000000);
 assert.equal(r.rzBuyAmount,62704000000);assert.equal(r.rqSellShares,36000000);
});
test('D4 Shenzhen optional fields use their own exact units or remain unknown with raw input',()=>{
 const labels={jrrzye:'融资余额(亿元)',jrrjye:'融券余额(亿元)',jrrzrjye:'融资融券余额(元)',
  jrrzmr:'融资买入(元)',jrrjmc:'融券卖出(股)'};
 const fixture=szseJson({jrrzmr:'627',jrrjmc:'36',jrrzrjye:'1,051,383,000,000'},{cols:labels});
 const valid=EXT.normalizeSzseMarginSummary(fixture,DAY,NOW);
 assert.equal(valid.totalBalance,1051383000000);
 assert.equal(valid.rzBuyAmount,627);assert.equal(valid.rqSellShares,36);
 const missing=EXT.normalizeSzseMarginSummary(szseJson({},{cols:balanceLabels}),DAY,NOW);
 assert.equal(missing.rzBuyAmount,null);assert.equal(missing.rqSellShares,null);assert.equal(missing.totalBalance,null);
 assert.deepEqual(missing.rawFields.jrrzmr,{value:'627.04',label:null});
 const ambiguous=EXT.normalizeSzseMarginSummary(szseJson({},{cols:{...labels,
  jrrzmr:'融资净买入(元)',jrrjmc:'融券卖出(股/份)',jrrzrjye:'证券数量(亿份)'}}),DAY,NOW);
 assert.equal(ambiguous.rzBuyAmount,null);assert.equal(ambiguous.rqSellShares,null);assert.equal(ambiguous.totalBalance,null);
 assert.deepEqual(ambiguous.rawFields.jrrjmc,{value:'0.36',label:'融券卖出(股/份)'});
 const one=EXT.normalizeSzseMarginSummary(szseJson({jrrzmr:'0'},{cols:{...balanceLabels,jrrzmr:'融资买入额(元)'}}),DAY,NOW);
 assert.equal(one.rzBuyAmount,0);assert.equal(one.rqSellShares,null);
 const count=EXT.normalizeSzseMarginSummary(szseJson({jrrjmc:36},{cols:{...balanceLabels,jrrjmc:'融券卖出量(股)'}}),DAY,NOW);
 assert.equal(count.rqSellShares,36);assert.equal(count.rzBuyAmount,null);
});
test('D4 SZSE date mismatch, unpublished, unit-label change and bad numbers are refused',()=>{
 // 请求日与报表日不符（subname 为另一日）拒绝，不拿别日数据冒充请求日。
 assert.equal(EXT.normalizeSzseMarginSummary(szseJson({},{subname:'2026-12-11'}),DAY,NOW),null);
 // 未发布/非交易日实测形态：subname=''、data=[]
 assert.equal(EXT.normalizeSzseMarginSummary([{metadata:{catalogid:'1837_xxpl',tabkey:'tab1',subname:'',cols:{}},data:[]}],DAY,NOW),null);
 // 单位标签从亿元变成万元时拒绝，绝不按旧倍率换算。
 assert.equal(EXT.normalizeSzseMarginSummary(szseJson({},{cols:{jrrzye:'融资余额<br>(万元)',jrrjye:'融券余额<br>(万元)'}}),DAY,NOW),null);
 for(const p of [{jrrzye:'10403.74junk'},{jrrzye:'-1'},{jrrzye:10403.74},{jrrzrjye:'9,999.99'}]){
  assert.equal(EXT.normalizeSzseMarginSummary(szseJson(p),DAY,NOW),null);
 }
});
test('D4 same-date SSE+SZSE combine restores panel contract, scope excludes BSE',()=>{
 const sse=EXT.normalizeSseMarginSummary(sseJson([sseRow()]),NOW)[0];
 const szse=EXT.normalizeSzseMarginSummary(szseJson(),DAY,NOW);
 const r=EXT.combineMarginSummaries(sse,szse,NOW);
 assert.equal(r.date,DAY);assert.equal(r.partial,false);assert.equal(r.scope,'sse+szse-summary-ex-bse');
 assert.equal(r.rzBalance,2193909532551);assert.equal(r.rqBalance,29979250426);
 assert.equal(r.rzBalanceSzReported,1040374000000);
 assert.equal(r.canTrade,false);assert.equal(r.verifiedLive,false);assert.equal(r.quoteAt,null);
});
test('D4 single exchange is partial and never impersonates the SSE+SZSE total',()=>{
 const sse=EXT.normalizeSseMarginSummary(sseJson([sseRow()]),NOW)[0];
 const r=EXT.combineMarginSummaries(sse,null,NOW);
 assert.equal(r.partial,true);assert.equal(r.rzBalance,null);assert.equal(r.rqBalance,null);
 assert.equal(r.date,DAY);assert.equal(r.exchanges.sse.rzBalance,1153535532551);assert.equal(r.exchanges.szse,null);
 assert.match(r.scope,/partial-ex-bse/);
 const szse=EXT.normalizeSzseMarginSummary(szseJson(),DAY,NOW);
 const r2=EXT.combineMarginSummaries(null,szse,NOW);
 assert.equal(r2.partial,true);assert.equal(r2.rzBalance,null);assert.equal(r2.exchanges.szse.rzBalance,1040374000000);
});
test('D4 different exchange dates are not merged into one total',()=>{
 const sse=EXT.normalizeSseMarginSummary(sseJson([sseRow()]),NOW)[0];
 const szse={...EXT.normalizeSzseMarginSummary(szseJson(),DAY,NOW),date:'2026-12-11'};
 const r=EXT.combineMarginSummaries(sse,szse,NOW);
 assert.equal(r.partial,true);assert.equal(r.date,null);assert.equal(r.rzBalance,null);assert.equal(r.rqBalance,null);
 assert.equal(r.exchanges.sse.date,DAY);assert.equal(r.exchanges.szse.date,'2026-12-11');
 assert.equal(EXT.combineMarginSummaries(null,null,NOW),null);
});
test('D4 renders original legacy scope and date and labels only verified two-exchange totals',async()=>{
 const legacy={scope:'provider-reported-fields-unverified',date:'2026-12-11',rzBalance:1e12,rqBalance:1e10,
  rzBuy:337,reportName:'RPT_MARGIN_TRADE_SUM'};
 const previous={time:'2026-12-11',items:{margin:legacy}};
 const stale=EXT.mergeExt(previous,{time:'2026-12-15',items:{},fail:{margin:'temporary'}});
 assert.equal(stale.items.margin.rzBuy,337);assert.equal(stale.items.margin.scope,legacy.scope);
 assert.equal(stale.items.margin.rzBuyAmount,undefined);
 assert.equal(await novaMarginPanel(stale,'view'),'请先验证本人身份。');
 const staleHtml=await novaMarginPanel(stale);
 assert.match(staleHtml,/东财历史值 · 统计范围未核 · 2026-12-11/);
 assert.match(staleHtml,/10000\.00 亿元/);assert.doesNotMatch(staleHtml,/沪\+深，不含北交所/);
 assert.match(await novaMarginPanel({time:'2026-12-15',items:{margin:{...legacy,date:null,rzBalance:null}}}),/数据日期暂缺.*融资余额 暂缺/);
 const sse=EXT.normalizeSseMarginSummary(sseJson([sseRow()]),NOW)[0],szse=EXT.normalizeSzseMarginSummary(szseJson(),DAY,NOW);
 const combined=EXT.combineMarginSummaries(sse,szse,NOW);
 assert.equal(combined.rzBuy,undefined);assert.equal(combined.rzBuyAmount,null);
 assert.match(await novaMarginPanel({items:{margin:combined}}),/沪\+深，不含北交所 · 2026-12-14/);
 assert.doesNotMatch(await novaMarginPanel({items:{margin:{...combined,exchanges:{sse,szse:null}}}}),/沪\+深，不含北交所/);
 const partial=EXT.combineMarginSummaries(sse,null,NOW);
 const missing=EXT.mergeExt(previous,{items:{margin:partial},fail:{}});
 const html=await novaMarginPanel(missing);
 assert.match(html,/数据不完整（不含北交所）/);assert.match(html,/沪市.*2026-12-14.*深市暂缺/);
 assert.doesNotMatch(html,/沪\+深，不含北交所/);
 assert.match(html,/东财历史值 · 统计范围未核 · 2026-12-11/);
 assert.equal(missing.items.margin.rzBalance,null);
 assert.deepEqual(missing.items.margin.previousSummary,legacy);
 assert.deepEqual(EXT.mergeExt(missing,{items:{margin:partial},fail:{}}).items.margin.previousSummary,legacy);
 const foreign={items:{margin:{...combined,source:'fixture-private-source'}}};
 const before=JSON.stringify(foreign);
 const denied=EXT.displayExternalSnapshot(EXT.prepareExternalSnapshot(foreign));
 assert.equal(JSON.stringify(foreign),before);
 assert.equal(denied.items.margin.rzBalance,undefined);
 assert.doesNotMatch(JSON.stringify(denied),/fixture-private-source/);
 const conflict={items:{margin:{...combined,rzBalance:combined.rzBalance+1}}};
 const rejectedTotal=EXT.displayExternalSnapshot(EXT.prepareExternalSnapshot(conflict)).items.margin;
 assert.equal(rejectedTotal.rzBalance,null);assert.equal(rejectedTotal.scope,null);
 assert.equal(rejectedTotal.exchanges.sse.rzBalance,sse.rzBalance);
 assert.equal(rejectedTotal.exchanges.szse.rzBalance,szse.rzBalance);
 const project=(margin)=>EXT.displayExternalSnapshot(EXT.prepareExternalSnapshot({items:{margin}},NOW),NOW).items.margin;
 for(const changes of [{receivedAt:NOW+1},{receivedAt:'unknown'},{error:'failed-source'}]){
  const unavailable=project({...legacy,...changes});
  assert.ok(unavailable.error);assert.equal(unavailable.rzBalance,undefined);
 }
 const lateSse={...sse,receivedAt:NOW+1};
 const partialClock=project({...combined,exchanges:{...combined.exchanges,sse:lateSse}});
 assert.equal(partialClock.exchanges.sse,null);
 assert.equal(partialClock.exchanges.szse.rzBalance,szse.rzBalance);
 assert.equal(partialClock.rzBalance,null);
});
test('D4 an exchange error leaves only the other exchange in the same-snapshot display',()=>{
 const sse=EXT.normalizeSseMarginSummary(sseJson([sseRow()]),NOW)[0];
 const szse=EXT.normalizeSzseMarginSummary(szseJson(),DAY,NOW);
 const original=EXT.combineMarginSummaries(sse,szse,NOW);
 original.exchanges.sse.error='fixture-original-exchange-unavailable';
 const before=JSON.stringify(original);
 const captured=EXT.prepareExternalSnapshot({items:{margin:original}},NOW);
 const result=EXT.displayExternalSnapshot(captured,NOW).items.margin;
 assert.equal(result.partial,true);assert.equal(result.scope,'szse-only-partial-ex-bse');
 assert.equal(result.error,'沪深同日两融余额暂缺');assert.equal(result.rzBalance,null);assert.equal(result.rqBalance,null);
 assert.equal(result.exchanges.sse,null);assert.equal(result.exchanges.szse.rzBalance,szse.rzBalance);
 assert.equal(result.exchanges.szse.date,DAY);assert.equal(JSON.stringify(original),before);
});
test('D4 state HTTP keeps the exchange receipt and guards the historical renderer against unknown balances',async t=>{
 const {createFixture}=require('./helpers/v6-studio-fixture');
 const os=require('node:os'),temp=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-margin-display-'));
 const clock=path.join(temp,'clock'),input=path.join(temp,'external.json');
 t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
 const openedAt=Date.parse('2026-12-15T14:50:00+08:00'),publishedAt=openedAt-5000;
 const sse=EXT.normalizeSseMarginSummary(sseJson([sseRow({rqylje:0,rzrqjyzl:1153535532551})]),publishedAt)[0];
 const legacy={scope:'provider-reported-fields-unverified',date:'2026-12-11',rzBalance:1e12,rqBalance:1e10,rzBuy:337};
 const previous={time:'2026-12-11',items:{margin:legacy}};
 const original=EXT.mergeExt(previous,{time:'2026-12-15',items:{margin:EXT.combineMarginSummaries(sse,null,publishedAt)},fail:{}});
 original.items.margin.accountBalance=123456789;
 Object.assign(original.items.margin.exchanges.sse,{positions:['fixture-private-position'],receiver:'fixture-private-receiver',token:'fixture-private-token'});
 fs.writeFileSync(clock,String(openedAt));
 fs.writeFileSync(input,JSON.stringify(original),{mode:0o600});
 const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
 const entry='function buildDashboardState(_stEdit = false) {';
 assert.equal(source.split(entry).length,2);
 // Inject only the public synthetic receipt into the isolated original HTTP server.
 const stocks=[{code:'600000',price:10,quoteAt:openedAt-1000,receivedAt:openedAt-900,quoteSource:'tencent',priceBasis:'unadjusted'}];
 const seed='\n S.external=JSON.parse(fs.readFileSync('+JSON.stringify(input)+',"utf8")); S.stocks='+JSON.stringify(stocks)+';';
 const fixture=await createFixture({count:0,clockFile:clock,serverSource:source.replace(entry,entry+seed)});
 t.after(()=>fixture.close());
 assert.equal((await fixture.request('/api/state','GET',null,fixture.viewerToken)).status,403);
 const response=await fixture.request('/api/state');
 assert.equal(response.status,200);
 const external=response.body.external,margin=external.items.margin;
 assert.equal(margin.error,'沪深同日两融余额暂缺');
 assert.equal(margin.partial,true);
 assert.equal(margin.rzBalance,null);
 assert.equal(margin.rqBalance,null);
 assert.equal(margin.exchanges.sse.rzBalance,sse.rzBalance);
 assert.equal(margin.exchanges.sse.rqBalance,0);
 assert.equal(margin.exchanges.sse.date,DAY);
 assert.equal(margin.previousSummary.rzBuy,337);
 assert.equal(margin.previousSummary.date,legacy.date);
 assert.equal(margin.accountBalance,undefined);
 assert.doesNotMatch(JSON.stringify(external),/fixture-private-|publicMarginReceiptV1/);
 assert.match(marginPanel(external),/本次拉取失败/);
 assert.doesNotMatch(marginPanel(external),/融资 <b>0亿|融券 <b>0亿/);
 assert.match(await novaMarginPanel(external),/沪市 · 2026-12-14.*融券余额 0\.00 亿元/);

 const closedAt=Date.parse('2026-12-15T16:05:00+08:00');
 const laterSse={...sse,rzBalance:sse.rzBalance+1e8};
 const later=EXT.combineMarginSummaries(laterSse,null,closedAt-100);
 fs.writeFileSync(input,JSON.stringify({time:'later',items:{margin:later}}));
 fs.writeFileSync(clock,String(closedAt));
 assert.equal((await fixture.request('/api/state','GET',null,fixture.viewerToken)).status,403);
 const closed=await fixture.request('/api/state','GET',null,fixture.deviceToken);
 assert.equal(closed.status,200);
 assert.equal(closed.body.snapshotRetained,true);
 assert.deepEqual(closed.body.external.items.margin,margin);
 assert.equal(closed.body.external.items.margin.receivedAt,publishedAt);
 assert.notEqual(closed.body.external.items.margin.exchanges.sse.rzBalance,laterSse.rzBalance);
 assert.doesNotMatch(JSON.stringify(closed.body.external),/fixture-private-|publicMarginReceiptV1/);
});
test('D4 margin fetch is throttled to hourly and eastmoney dead reports are gone',()=>{
 assert.equal(EXT.MARGIN_MIN_INTERVAL_MS,60*60*1000);
 const src=fs.readFileSync(path.join(__dirname,'../external_data.js'),'utf8');
 assert.ok(!src.includes("reportName=${"),'no eastmoney datacenter margin request remains');
 assert.ok(src.includes("['margin', fetchMarginThrottled]"),'fetchAll uses throttled margin fetch');
 const sse=EXT.normalizeSseMarginSummary(sseJson([sseRow()]),NOW)[0];
 const szse=EXT.normalizeSzseMarginSummary(szseJson(),DAY,NOW);
 const note=other=>EXT.displayExternalSnapshot({items:{margin:EXT.combineMarginSummaries(sse,other,NOW)}},NOW).items.margin.note;
 assert.ok(note(szse).includes('沪+深，不含北交所'),'panel shows ex-BSE scope note');
 assert.ok(note(null).includes('数据不完整（不含北交所）'),'panel shows partial note instead of a fake total');
});

test('dated receipts preserve a sole exchange, validate totals and never replace the active snapshot',async t=>{
 const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'daily-margin-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const state={marketClock:{trading:false},closeSession:{day:DAY,archiveOnlyRead:true}};
 const file=path.join(dir,'margin-'+DAY+'.json');
 const read=receipt=>{
  fs.writeFileSync(file,JSON.stringify(receipt),{mode:0o600});
  return EXT.archivedMargin(state,dir)?.items.margin;
 };
 const result=await EXT.fetchMarginDay(DAY,async url=>url.includes('query.sse')?sseJson([sseRow()]):szseJson());
 assert.equal(result.partial,false);
 assert.equal(read(result).totalBalance,result.exchanges.sse.totalBalance+result.exchanges.szse.totalBalance);
 assert.equal(read({...result,totalBalance:1}).totalBalance,null);
 const partial=await EXT.fetchMarginDay(DAY,async url=>url.includes('query.sse')?sseJson([sseRow()]):null);
 assert.equal(read(partial).partial,true);
 assert.equal(read(partial).rzBalance,null);
 assert.match(read(partial).note,/深市暂缺/);
 assert.equal(read({...partial,canTrade:true}),undefined);
 assert.equal(read({...partial,date:'2026-12-01'}),undefined);
 state.external={items:{margin:{}}};
 assert.equal(read(result),undefined);
 await assert.rejects(EXT.fetchMarginDay(DAY,async()=>{throw Object.assign(Error('restricted'),{status:403});}));
});
