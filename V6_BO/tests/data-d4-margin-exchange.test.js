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
test('D4 renders original legacy scope and date and labels only verified two-exchange totals',()=>{
 const legacy={scope:'provider-reported-fields-unverified',date:'2026-12-11',rzBalance:1e12,rqBalance:1e10,
  rzBuy:337,reportName:'RPT_MARGIN_TRADE_SUM'};
 const previous={time:'2026-12-11',items:{margin:legacy}};
 const stale=EXT.mergeExt(previous,{time:'2026-12-15',items:{},fail:{margin:'temporary'}});
 assert.equal(stale.items.margin.rzBuy,337);assert.equal(stale.items.margin.scope,legacy.scope);
 assert.equal(stale.items.margin.rzBuyAmount,undefined);
 const staleHtml=marginPanel(stale);
 assert.match(staleHtml,/东财历史值 · 统计范围未核 · 2026-12-11/);
 assert.match(staleHtml,/10000亿/);assert.doesNotMatch(staleHtml,/沪\+深，不含北交所/);
 assert.match(marginPanel({time:'2026-12-15',items:{margin:{...legacy,date:null,rzBalance:null}}}),/融资 <b>暂缺.*数据日期暂缺/);
 const sse=EXT.normalizeSseMarginSummary(sseJson([sseRow()]),NOW)[0],szse=EXT.normalizeSzseMarginSummary(szseJson(),DAY,NOW);
 const combined=EXT.combineMarginSummaries(sse,szse,NOW);
 assert.equal(combined.rzBuy,undefined);assert.equal(combined.rzBuyAmount,null);
 assert.match(marginPanel({items:{margin:combined}}),/沪\+深，不含北交所 · 2026-12-14/);
 assert.doesNotMatch(marginPanel({items:{margin:{...combined,exchanges:{sse,szse:null}}}}),/沪\+深，不含北交所/);
 const partial=EXT.combineMarginSummaries(sse,null,NOW);
 const missing=EXT.mergeExt(previous,{items:{margin:partial},fail:{}});
 const html=marginPanel(missing);
 assert.match(html,/数据不完整（不含北交所）/);assert.match(html,/沪市融资.*2026-12-14.*深市暂缺/);
 assert.doesNotMatch(html,/沪\+深，不含北交所/);
 assert.match(html,/东财历史值 · 统计范围未核 · 2026-12-11/);
 assert.equal(missing.items.margin.rzBalance,null);
 assert.deepEqual(missing.items.margin.previousSummary,legacy);
 assert.deepEqual(EXT.mergeExt(missing,{items:{margin:partial},fail:{}}).items.margin.previousSummary,legacy);
});
test('D4 margin fetch is throttled to hourly and eastmoney dead reports are gone',()=>{
 assert.equal(EXT.MARGIN_MIN_INTERVAL_MS,60*60*1000);
 const src=fs.readFileSync(path.join(__dirname,'../external_data.js'),'utf8');
 assert.ok(!src.includes("reportName=${"),'no eastmoney datacenter margin request remains');
 assert.ok(src.includes("['margin', fetchMarginThrottled]"),'fetchAll uses throttled margin fetch');
 const app=fs.readFileSync(path.join(__dirname,'../public/assets/app.js'),'utf8');
 assert.ok(app.includes('沪+深，不含北交所'),'panel shows ex-BSE scope note');
 assert.ok(app.includes('数据不完整（不含北交所）'),'panel shows partial note instead of a fake total');
});
