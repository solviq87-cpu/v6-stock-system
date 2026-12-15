'use strict';
// D4 两融 A 档：沪深交易所汇总解析 fixture。
// 样本数值取 2026-12-15 本机实测交易所官网响应（2026-12-14 数据）：
//   沪 rzye=1153535532551 元（11535.36亿）、rqylje=18970250426 元；
//   深 jrrzye='10,403.74' 亿元、jrrjye='110.09' 亿元。合计融资 21939.10亿（不含北交所）。
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const EXT=require('../external_data');
const NOW=Date.parse('2026-12-15T19:30:00+08:00'),DAY='2026-12-14';
const sseRow=(p={})=>({opDate:'20261214',stockCode:null,rzye:1153535532551,rqylje:18970250426,
 rzmre:72760373908,rqmcl:78042290,rzrqjyzl:1172505782977,...p});
const sseJson=rows=>({pageHelp:{data:rows}});
const szseJson=(p={},meta={})=>[{metadata:{catalogid:'1837_xxpl',tabkey:'tab1',subname:DAY,
 cols:{jrrzye:'融资余额<br>(亿元)',jrrjye:'融券余额<br>(亿元)'},...meta},
 data:[{jrrzmr:'627.04',jrrzye:'10,403.74',jrrjmc:'0.36',jrrjyl:'13.68',jrrjye:'110.09',jrrzrjye:'10,513.84',...p}]}];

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
test('D4 SZSE summary converts yi-CNY strings with thousand separators to CNY',()=>{
 const r=EXT.normalizeSzseMarginSummary(szseJson(),DAY,NOW);
 assert.equal(r.date,DAY);assert.equal(r.rzBalance,1040374000000);assert.equal(r.rqBalance,11009000000);
 assert.equal(r.rzBuy,62704000000);assert.equal(r.rqSellShares,36000000);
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
test('D4 margin fetch is throttled to hourly and eastmoney dead reports are gone',()=>{
 assert.equal(EXT.MARGIN_MIN_INTERVAL_MS,60*60*1000);
 const src=fs.readFileSync(path.join(__dirname,'../external_data.js'),'utf8');
 assert.ok(!src.includes("reportName=${"),'no eastmoney datacenter margin request remains');
 assert.ok(src.includes("['margin', fetchMarginThrottled]"),'fetchAll uses throttled margin fetch');
 const app=fs.readFileSync(path.join(__dirname,'../public/assets/app.js'),'utf8');
 assert.ok(app.includes('沪+深，不含北交所'),'panel shows ex-BSE scope note');
 assert.ok(app.includes('数据不完整（不含北交所）'),'panel shows partial note instead of a fake total');
});
