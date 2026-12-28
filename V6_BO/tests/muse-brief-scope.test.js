'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync(require.resolve('../server.js'),'utf8');
const block=src.slice(src.indexOf('function klineMaOf('),src.indexOf('\n}',src.indexOf('function briefOfDay('))+2);

function batchReceiptReadout(acquisition,day='2026-12-17',exchangeListing,marketQuoteGovernance){
 const ui=fs.readFileSync(require.resolve('../public/nova/muse-live.js'),'utf8');
 const charts=fs.readFileSync(require.resolve('../public/nova/muse-charts.js'),'utf8');
 const numLine=ui.split('\n').find(line=>line.includes('const main='));
 const stampLine=ui.split('\n').find(line=>line.startsWith('const stamp='));
 const textLine=ui.split('\n').find(line=>line.startsWith('const text='));
 const scope={document:{querySelector:()=>null},state:{marketClock:{day},marketAcquisition:acquisition,exchangeListing,marketQuoteGovernance}};
 vm.runInNewContext(charts.slice(0,charts.indexOf('function bar(')),scope);
 const timing=fs.readFileSync(require.resolve('../public/nova/market-batch-timing.mjs'),'utf8');
 return vm.runInContext([numLine,stampLine,textLine,
  timing.slice(timing.indexOf('function backupPublicationBreakdown('),timing.indexOf('export function batchCoverage(')),
  ui.slice(ui.indexOf('function cadenceReadout('),ui.indexOf('function fundsPanel(')),
  'Object.assign(acquisitionPanel,{summary:()=>cadenceReadout(state),speed:()=>speedCoverageReadout(state),minuteSpeedReadout,nativeQuoteFields,fastMoveReadout})'].join('\n'),scope);
}
const matchReceipt=(html,label,content)=>assert.ok(html.includes('<span>'+label+'</span><b class="">'+content+'</b>'),label+' → '+content);

function rosterReadout(state){
 const ui=fs.readFileSync(require.resolve('../public/nova/muse-live.js'),'utf8');
 const charts=fs.readFileSync(require.resolve('../public/nova/muse-charts.js'),'utf8');
 const market=fs.readFileSync(require.resolve('../public/nova/market.js'),'utf8');
 const scope={...require('../public/nova/exchange-turnover.mjs'),document:{querySelector:()=>null},state};
 vm.runInNewContext(charts.slice(0,charts.indexOf('function bar(')),scope);
 return vm.runInContext([
  ...ui.split('\n').filter(line=>['const main=','const stamp=','const text='].some(prefix=>line.startsWith(prefix))),
  market.slice(market.indexOf('function reviewDate('),market.indexOf('function closeSessionDayValue(')),
  ui.slice(ui.indexOf('function dateOf('),ui.indexOf('function sameDayRows(')),
  ui.slice(ui.indexOf('function sourceMeasurements('),ui.indexOf('// The server calendar,')),
  'Object.assign(overview,{measurements:sourceMeasurements})'
 ].join('\n'),scope);
}

test('C02 roster detail separates the same-day denominator, overlapping classifications, reported notices and absent codes',()=>{
 const day='2026-12-18',at=Date.parse(day+'T10:00:00+08:00');
 const listing={day,listed:20,receivedAt:at,byBoard:{'沪市主板':5,'科创板':3,'深市主板':6,'创业板':4,'北交所':2},
  identity:{st:2,starSt:1,newListings:0,excludedDepositary:1,archiveCount:7,verifiedMembership:true},
  announcements:{source:'eastmoney-suspension-announcements',scope:'reported-suspension-intervals',receivedAt:at,
   datedReportRows:4,overlappingListed:2,tradableCount:18},
  changes:{status:'reconciled',previousDay:'2026-12-17',added:['000017'],removed:['600018'],unexplainedAdded:[],unexplainedRemoved:[]},
  quotes:{absent:1,absentCodes:['000099'],batchAt:at,evaluatedAt:at+1000,dated:15}};
 const state={exchangeListing:listing,marketClock:{day,trading:true}},render=rosterReadout(state),html=render();
 for(const [label,value] of [['上交所','8'],['深交所','10'],['北交所','2'],['沪市主板','5'],['科创板','3'],
  ['深市主板','6'],['创业板','4'],['北交所板块','2'],['普通 ST','2'],['*ST','1'],['当日上市','0'],
  ['按交易所原档重算成员','一致'],['东财停复牌披露记录','4'],['披露停牌区间覆盖该日的名册证券','2'],
  ['名册内未返回','1']])matchReceipt(html,label,value);
 assert.match(html,/全市场实际停牌数待独立核对/);
 assert.match(html,/从名册移除 1 只 · 600018/);
 assert.match(html,/仅凭名册移除无法确认退市/);
 assert.match(html,/>000099<\/p>/);
 listing.quotes.absentCodes=['000099','000099'];
 assert.match(render(),/缺码清单未知/);
 listing.quotes.absentCodes=['<img>'];
 assert.doesNotMatch(render(),/<img>/);
 delete listing.identity;
 delete listing.quotes.absentCodes;
 matchReceipt(render(),'*ST','未知');
 matchReceipt(render(),'名册内未返回','1');
 listing.byBoard['北交所']=3;
 matchReceipt(render(),'上交所','未知');
 listing.changes={...listing.changes,status:'differences-pending',unexplainedRemoved:['600018']};
 assert.match(render(),/移除原因待核（退市未证） 1 只 · 600018/);
 matchReceipt(render(),'名册内未返回','未知');
});

test('C02 refuses wrong-day roster or batch data and marks retained exchange rosters with their source day',()=>{
 const day='2026-12-18',at=Date.parse(day+'T10:00:00+08:00');
 const listing={day,listed:20,receivedAt:at,
  announcements:{source:'eastmoney-suspension-announcements',scope:'reported-suspension-intervals',receivedAt:at-86400000,datedReportRows:99},
  changes:{status:'differences-pending',previousDay:'2026-12-19',removed:['999999']},
  quotes:{absent:1,absentCodes:['000099'],batchAt:at-86400000,evaluatedAt:at,measurements:[{provider:'tencent'}]}};
 const state={exchangeListing:listing,marketClock:{day:'2026-12-19',trading:true}},render=rosterReadout(state);
 assert.match(render(),/市场范围待核/);
 assert.doesNotMatch(render(),/2026-12-18|000099|999999/);
 assert.equal(render.measurements(),'');
 state.marketClock.trading=false;
 assert.match(render(),/2026-12-18 · 保留交易日/);
 assert.doesNotMatch(render(),/000099|999999/);
 matchReceipt(render(),'东财停复牌披露记录','未知');
 listing.changes=null;
 assert.match(render(),/缺少与名册同交易日的有效行情批次/);
 assert.equal(render.measurements(),'');
 state.marketClock.day='2026-12-17';
 assert.match(render(),/市场范围待核/);
 state.marketClock.day=day;
 listing.receivedAt=at-86400000;
 assert.match(render(),/市场范围待核/);
});

test('C02 shows only reconciled Shenzhen close turnover samples under the matching Tencent batch',()=>{
 const day='2026-12-18',at=Date.parse(day+'T15:30:00+08:00');
 const s={source:'szse',scope:'szse-a-share-list',sourceHash:'a'.repeat(64),tradeDate:day,
  receivedAt:at+1000,availableAt:at+1000,observed:8,consistent:3,different:2,zeroVolume:1,unavailable:2};
 const row={provider:'tencent',dated:15,earliest:at-1000,latest:at-500,fields:{turnover:{present:13,zero:1}},szseTurnover:s};
 const quotes={batchAt:at,evaluatedAt:at+2000,measurements:[row]};
 const listing={day,receivedAt:at,listed:20,quotes};
 const render=rosterReadout({exchangeListing:listing,marketClock:{day}}).measurements;
 const html=render();
 assert.match(html,/id="sourceCoverage"/);
 assert.match(html,/data-szse-summary/);
 for(const [label,value] of [['交易日',day],['纳入样本','8 只'],['与腾讯原报两位一致','3 只'],['与腾讯原报不同','2 只'],
  ['腾讯报零成交量','1 只'],['无法比较','2 只'],['深交所名册接收',day+' 15:30:01'],['证据齐备',day+' 15:30:01']]){
  matchReceipt(html,label,value);
 }
 assert.ok(html.includes(s.sourceHash));
 assert.match(html,/深交所名册提供流通股本，成交量来自腾讯/);
 assert.match(html,/范围限本批符合条件的深市样本/);
 assert.match(html,/独立实时行情尚未认证/);
 assert.match(html,/换手率 · 来源有值 14 \/ 15/);
 row.szseTurnover={...s,observed:0,consistent:0,different:0,zeroVolume:0,unavailable:0,receivedAt:at-1000,availableAt:at};
 matchReceipt(render(),'纳入样本','0 只');
 matchReceipt(render(),'证据齐备',day+' 15:30:00');
 for(const patch of [{source:'tencent'},{scope:'market-close'},{sourceHash:'A'.repeat(64)},{tradeDate:'2026-12-17'},
  {receivedAt:at-86400000},{receivedAt:at+3000,availableAt:at+3000},{availableAt:at},
  {observed:7},{observed:16,unavailable:10},{consistent:'3'},{different:-1,unavailable:5},{zeroVolume:0.5,unavailable:2.5}]){
  row.szseTurnover={...s,...patch};
  assert.doesNotMatch(render(),/data-szse-summary/,JSON.stringify(patch));
 }
 row.szseTurnover=s;
 row.provider='eastmoney';
 assert.doesNotMatch(render(),/data-szse-summary/);
 row.provider='tencent';
 quotes.batchAt=Date.parse(day+'T14:59:59+08:00');
 assert.doesNotMatch(render(),/data-szse-summary/);
 delete row.szseTurnover;
 assert.match(render(),/换手率 · 来源有值 14 \/ 15/);
});

test('C01 and C12 honor the reported speed denominator and separate available native speed and backup',()=>{
 const at=Date.parse('2026-12-17T10:00:00+08:00');
 const speed={expected:100,received:80,sourceReported:10,sourceUsable:5,expired:4,computed:0,backup:2,usable:5,missing:95,
  providers:[{source:'<img>原源',received:80,reported:10,usable:5,noField:69,invalid:1}],
  missingFields:{speed:69,amount:0,turnover:4,mainInflow:75,mainPct:81,
   price:0,open:1,high:2,low:3,superNet:4,bigNet:5,midNet:6,smallNet:7,change:8,amplitudePct:9}};
 const a={snapshotVersion:'speed-receipt',publishedAt:at+2000,listings:{expected:100},speedCoverage:speed};
 const render=batchReceiptReadout(a),html=render();
 assert.match(render.speed(),/原策略可用 5 \/ 100 · 缺 95 · 供应商原速可用 5（备用 2）/);
 matchReceipt(html,'原速因时效过期','4');
 matchReceipt(html,'原策略同窗补算可用','0');
 matchReceipt(html,'来源涨速','69');
 matchReceipt(html,'成交额','0');
 matchReceipt(html,'涨跌幅','未知');
 matchReceipt(html,'主力净占比','未知');
 for(const [label,value] of [['最新价','0'],['开盘','1'],['最高','2'],['最低','3'],['超大单净额','4'],['大单净额','5'],
  ['中单净额','6'],['小单净额','7'],['涨跌额','8'],['振幅','9'],['量比','未知'],['五分钟涨跌幅','未知']])matchReceipt(html,label,value);
 assert.match(render.speed(),/行情字段 12 项有缺 \/ 14 项有统计 · 8 项未核/);
 assert.match(html,/&lt;img>原源/);
 assert.doesNotMatch(html,/<img>/);
 for(const patch of [{expected:101},{sourceUsable:null},{usable:4},{backup:6},{expired:11},{missing:93}]){
  a.speedCoverage={...speed,...patch};
  assert.match(render.speed(),/本轮涨速覆盖 · 未核/);
  assert.doesNotMatch(render(),/备用来源原速可用/);
 }
 a.speedCoverage=null;
 assert.match(render(),/覆盖与缺项未知/);
 a.speedCoverage=speed;
 assert.match(batchReceiptReadout(a,'2026-12-18').speed(),/未核/);
 const old={...speed,missingFields:{}};
 a.speedCoverage=old;
 assert.match(render.speed(),/行情字段缺项未核/);
 matchReceipt(render(),'最新价','未知');
});

test('stock funds UI keeps THS estimates, upstream update and system receipt separate from Eastmoney fields',()=>{
 const ui=fs.readFileSync(require.resolve('../public/nova/muse-live.js'),'utf8');
 const charts=fs.readFileSync(require.resolve('../public/nova/muse-charts.js'),'utf8');
 const scope={document:{querySelector:()=>null}};
 vm.runInNewContext(charts.slice(0,charts.indexOf('function bar(')),scope);
 const render=vm.runInContext([
  ...ui.split('\n').filter(line=>['const main=','const stamp=','const text='].some(prefix=>line.startsWith(prefix))),
  ui.slice(ui.indexOf('function fundsPanel('),ui.indexOf('const banner=')),'fundsPanel'
 ].join('\n'),scope);
 const code='000001',providerTradeDate='2026-12-18',providerUpdatedAt=Date.parse(providerTradeDate+'T10:00:01+08:00');
 const retrievedAt=providerUpdatedAt+2500,now=retrievedAt+1000;
 const ths={code,source:'ths',fundsMethod:'vendor-active-order-estimate',providerTradeDate,providerUpdatedAt,retrievedAt,sourceTimestamp:null,
  activeNetAmt:0,activePct:-2.5,today:123,mainPct:99,superNet:1000};
 const d={code,flowObservation:ths,flowWhy:'东财未返回有效字段'};
 const html=render(d,now);
 assert.match(html,/同花顺 · 主动买卖估算/);
 matchReceipt(html,'来源更新','2026-12-18 10:00:01');
 const minute={...ths,providerTimePrecision:'minute',providerUpdatedAt:providerUpdatedAt-1000};
 matchReceipt(render({...d,flowObservation:minute},now),'来源更新','2026-12-18 10:00（分钟）');
 matchReceipt(html,'系统接收','2026-12-18 10:00:03');
 matchReceipt(html,'主动净买额','0 元');
 matchReceipt(html,'主动净买占比','-2.5%');
 assert.doesNotMatch(html,/123 元|99%|1,000 元|超大单净额/);
 for(const patch of [{retrievedAt:null},{providerUpdatedAt:retrievedAt+1},{providerTradeDate:'2026-12-17'},{activeNetAmt:null}]){
  matchReceipt(render({...d,flowObservation:{...ths,...patch}},now),'主动净买额','未知');
 }
 const stale=render(d,providerUpdatedAt+180001);
 matchReceipt(stale,'主动净买占比','未知');
 assert.match(stale,/观察已过期或回执口径待核/);
 assert.match(render({...d,code:'000002'},now),/证券代码与当前页面不符/);
 const em={source:'em',sourceTimestamp:null,retrievedAt,today:0,mainPct:null,superNet:-30};
 const fallback=render({code,flowObservation:em},now);
 assert.match(fallback,/东方财富 · 订单分类估算 · 保留观察 · 原始时点未知/);
 matchReceipt(fallback,'系统接收','2026-12-18 10:00:03');
 matchReceipt(fallback,'主力净额','0 元');
 matchReceipt(fallback,'主力净占比','未知');
 assert.doesNotMatch(fallback,/主动净买额/);
 assert.match(render({code,flowObservation:{...em,sourceTimestamp:retrievedAt+1}},now),/字段待核对/);
});

test('C38 and stock minute speed retain the same source evidence and age it from the endpoint quote',()=>{
 const baseAt=Date.parse('2026-12-17T10:00:00+08:00'),quoteAt=baseAt+60000;
 const row={code:'000001',kind:'computed-60s',value:2,windowMs:60000,source:'<img>原源',baseAt,basePrice:10,
  baseReceivedAt:baseAt+100,quoteAt,price:10.2,receivedAt:quoteAt+800,computedAt:quoteAt+1000,
  baseRecordId:'<b>起点',recordId:'<b>末端'};
 const s={marketClock:{day:'2026-12-17',trading:true},fastStockMoves:{minuteSpeeds:[row,{...row,code:'000002'}]}};
 const read=batchReceiptReadout(null).minuteSpeedReadout;
 const radar=read(s,null,quoteAt+14999),detail=read(s,row.code,quoteAt+14999);
 assert.match(radar,/000002 · 2%/);
 assert.doesNotMatch(detail,/000002 · 2%|<img>|<b>(?:起点|末端)/);
 assert.match(detail,/000001 · 2%/);
 assert.match(detail,/data-minute-speed-expiry="\d+"/);
 matchReceipt(detail,'来源','&lt;img>原源');
 matchReceipt(detail,'起点接收','2026-12-17 10:00:00.100');
 matchReceipt(detail,'末端报价时点','2026-12-17 10:01:00.000');
 matchReceipt(detail,'末端价格','10.2 元');
 assert.match(detail,/起点记录 &lt;b>起点<br>末端记录 &lt;b>末端/);
 assert.match(read(s,row.code,quoteAt+15000),/历史观察 · 非实时/);
 assert.match(read({...s,marketClock:{...s.marketClock,trading:false}},row.code,quoteAt+5000),/历史观察 · 非实时/);
 assert.match(read({...s,marketClock:{...s.marketClock,day:'2026-12-18'}},row.code,quoteAt+5000),/尚无可核对/);
 for(const patch of [{windowMs:59999},{baseAt:baseAt+1},{baseReceivedAt:baseAt+15001},{receivedAt:quoteAt-1},
  {computedAt:quoteAt+15001},{value:1.8},{baseRecordId:row.recordId},{source:''}]){
  s.fastStockMoves.minuteSpeeds=[{...row,...patch}];
  assert.match(read(s,row.code,quoteAt+16000),/尚无可核对/);
 }
 delete s.fastStockMoves.minuteSpeeds;
 assert.match(read(s,row.code,quoteAt+5000),/尚无可核对/);
});

test('C01 and C12 show reported cadence and keep scan duration, scan interval and coverage independent',()=>{
 const at=Date.parse('2026-12-17T10:00:00+08:00');
 const cadence={baseMs:600000,focusMs:5000,focusMaxGapMs:10000,instantMaxAgeMs:15000,
  elapsedMs:600000,publicationGapMs:610000,withinBudget:true,rosterComplete:false,missing:9};
 const a={snapshotVersion:'batch-layered',publishedAt:at+600000,startedAt:at,cadence,listingWithinWindow:15,listings:{expected:100},baseInputs:{sameRound:91,complete:0,missingSpeed:91}};
 const render=batchReceiptReadout(a),html=render();
 assert.match(render.summary(),/本批配置已记录.*全市场 10 分钟一轮.*重点股定向采集目标 5–10 秒（计划按 5 秒调度）.*15 秒.*回执发布 2026-12-17 10:10:00/);
 matchReceipt(html,'本轮开始至发布','600,000 毫秒');
 matchReceipt(html,'本轮耗时核对','在 10 分钟内');
 matchReceipt(html,'相邻发布间隔（同一连续竞价时段及名册）','610,000 毫秒 · 超过 10 分钟');
 matchReceipt(html,'名册覆盖','不完整');
 matchReceipt(html,'本轮名册缺码','9');
 matchReceipt(html,'原异动初筛五字段齐备','0');
 matchReceipt(html,'缺来源涨速','91');
 matchReceipt(html,'名册内报价距发布 15 秒内','15');
 assert.match(html,/扫描之间及未覆盖股票会有盲区。重点股达标须核对实际请求间隔及来源更新时间。原始盘口异动、板块异动未核实。全市场 15 秒覆盖仅作历史批次诊断/);
 a.publishedAt+=1;
 a.cadence={...cadence,elapsedMs:600001,publicationGapMs:null,withinBudget:false,rosterComplete:true,missing:0};
 const complete=render();
 matchReceipt(complete,'本轮耗时核对','超过 10 分钟');
 matchReceipt(complete,'相邻发布间隔（同一连续竞价时段及名册）','未知');
 matchReceipt(complete,'名册覆盖','完整');
 matchReceipt(complete,'本轮名册缺码','0');
 a.cadence={...cadence,elapsedMs:null,publicationGapMs:null,withinBudget:null,rosterComplete:null,missing:null};
 matchReceipt(render(),'本轮开始至发布','未知');
 matchReceipt(render(),'本轮耗时核对','未核');
 matchReceipt(render(),'名册覆盖','未核');
 a.cadence={...cadence,rosterComplete:true};
 matchReceipt(render(),'本轮耗时核对','未核');
 matchReceipt(render(),'名册覆盖','未核');
 for(const legacy of [null,{...cadence,baseMs:90000},{...cadence,focusMaxGapMs:null}]){
  a.cadence=legacy;
  assert.match(render.summary(),/运行配置未核/);
  assert.doesNotMatch(render.summary(),/本批配置已记录|回执发布/);
  assert.match(render(),/运行配置未核.*全市场 10 分钟一轮/);
  matchReceipt(render(),'名册内报价距发布 15 秒内','15');
 }
 a.cadence=cadence;
 const stale=batchReceiptReadout(a,'2026-12-18');
 assert.match(stale.summary(),/运行配置未核/);
 assert.match(stale(),/未取得本交易日对应版本的发布回执.*运行配置未核/);
});

test('Muse batch receipts show local timing differences, preserve raw clocks and keep unknowns distinct from zero',()=>{
 const at=Date.parse('2026-12-17T10:00:00+08:00');
 const acquisition={snapshotVersion:'batch-test',publishedAt:at+600,startedAt:at};
 const render=batchReceiptReadout(acquisition);
 const read=patch=>{
  acquisition.batchTimings=[{provider:'eastmoney',page:2,outcome:'returned',returned:12,
   enqueuedAt:at+10,workStartedAt:at+25,historyStartedAt:at+30,historyGroups:2,
   firstDecisionAt:at+25,firstHistoryDecisionAt:at+130,historyCompletedAt:at+430,...patch}];
  return render();
 };
 const match=matchReceipt;
 const queue='计算排队耗时',first='开始读日线至首条有日线的判定',comparison='首条有日线的判定与末组返回相比';
 const positive=read();
 assert.match(positive,/第 1 批 · eastmoney 第 2 页 · 有返回 · 提交 12 条/);
 const repaired=read({repairRound:1,newSymbols:4,recoveredAtPublication:3});
 match(repaired,'补页新增证券','4');
 match(repaired,'同名册发布时初筛有效','3');
 assert.doesNotMatch(positive,/补页新增证券/);
 match(positive,'首条有日线的判定','10:00:00.130');
 match(positive,'末组日线返回','10:00:00.430');
 match(positive,queue,'15 毫秒');
 const last=read({receivedAt:at+8,strategyReadAt:at+24,completedAt:at+430});
 match(last,'本批末笔收到至策略首次读取','16 毫秒');
 match(last,'本批末笔收到至整轮发布','592 毫秒');
 match(last,'本批处理完成至整轮发布','170 毫秒');
 match(positive,'本批末笔收到至策略首次读取','时点缺失');
 match(positive,'本批末笔收到至整轮发布','时点缺失');
 match(read({completedAt:at+601}),'本批处理完成至整轮发布','时点顺序异常');
 match(read({receivedAt:at+600}),'本批末笔收到至整轮发布','0 毫秒');
 match(positive,first,'100 毫秒');
 match(positive,comparison,'提前 300 毫秒');
 match(read({historyCompletedAt:at+100}),comparison,'晚于末组返回 30 毫秒');
 const zero=read({workStartedAt:at+10,historyStartedAt:at+130,historyCompletedAt:at+130});
 match(zero,queue,'0 毫秒');
 match(zero,first,'0 毫秒');
 match(zero,comparison,'同一毫秒');
 const missing=read({workStartedAt:null,firstHistoryDecisionAt:null});
 match(missing,queue,'时点缺失');
 match(missing,first,'时点缺失');
 match(missing,comparison,'时点缺失');
 match(read({historyCompletedAt:null}),comparison,'时点缺失');
 const invalid=read({workStartedAt:at+5,firstHistoryDecisionAt:at+20});
 match(invalid,queue,'时点顺序异常');
 match(invalid,first,'时点顺序异常');
 match(invalid,comparison,'时点顺序异常');
 match(read({historyCompletedAt:at+29}),comparison,'时点顺序异常');
 match(read({workStartedAt:String(at+25)}),queue,'时点异常');
});

test('Muse batch receipts distinguish actual session, timing-only diagnostics and local determinations',()=>{
 const date='2026-12-17T',inWindow='morning-continuous-window',lunch='lunch-break';
 const verified={status:'continuous',startWindow:inWindow,endWindow:inWindow,sameSessionFresh:540,backupInSession:0};
 const acquisition={snapshotVersion:'batch-test',startedAt:Date.parse(date+'11:30:47+08:00'),publishedAt:Date.parse(date+'11:31:00+08:00'),
  captureSession:{...verified,status:'outside',startWindow:lunch,endWindow:lunch},listings:{expected:5582},listingWithinWindow:540,
  received:5582,assessedInBatches:0,matchedStocks:0,patterns:[{id:'p',version:'1',checked:0,hits:0}],
  movement:{publication:{candidates:0,evaluated:0,hits:0}},sourceComparison:{outcome:'failed',backupPublished:540,backupRescued:540}};
 const render=batchReceiptReadout(acquisition),match=matchReceipt;
 const fresh='发布时同一连续时段内且符合 15 秒及基础字段',backup='同一连续时段腾讯补回（仅时效与基础字段）';
 const outside=render();
 assert.match(outside,/午间休市 · 不计入盘中/);
 assert.match(outside,/东财本轮请求失败，缺少可供对照的东财报价，无法独立校价/);
 match(outside,'采集开始与发布时段','午间休市 → 午间休市');
 match(outside,'接收条数','5,582');
 match(outside,'发布时腾讯符合时差','540');
 match(outside,'腾讯补回且符合发布时差','540');
 match(outside,fresh,'无法核算');match(outside,backup,'无法核算');
 match(outside,'本地观察命中股票','未判定');match(outside,'其中已知命中','未判定');
 assert.match(outside,/已查 0 · 命中 未判定/);
 for(const [captureSession,label] of [
  [{...verified,status:'crossed',endWindow:lunch},'跨时段 · 不计入盘中'],
  [{...verified,status:'closed'},'休市 · 不计入盘中'],
  [{...verified,status:'unknown'},'采集时段未核 · 不计入盘中'],
  [{...verified,endWindow:lunch},'采集时段未核 · 不计入盘中'],
  [undefined,'采集时段未核 · 不计入盘中']
 ]){
  acquisition.captureSession=captureSession;
  const html=render();
  assert.ok(html.includes(label));match(html,fresh,'无法核算');match(html,backup,'无法核算');
 }
 acquisition.startedAt=Date.parse(date+'10:00:00+08:00');
 acquisition.publishedAt=Date.parse(date+'10:00:13+08:00');
 acquisition.captureSession={...verified,sameSessionFresh:null};
 const missing=render();
 match(missing,fresh,'无法核算');match(missing,backup,'0');
 acquisition.captureSession=verified;
 const beforeChecks=render();
 assert.match(beforeChecks,/同一连续竞价时段/);
 match(beforeChecks,fresh,'540');match(beforeChecks,backup,'0');
 match(beforeChecks,'本地观察命中股票','未判定');match(beforeChecks,'其中已知命中','未判定');
 acquisition.assessedInBatches=2;
 acquisition.patterns[0].checked=2;
 acquisition.movement.publication={candidates:2,evaluated:2,hits:0};
 const checked=render();
 match(checked,'本地观察命中股票','0');match(checked,'其中已知命中','0');
 assert.match(checked,/已查 2 · 命中 0/);
 acquisition.captureSession={...verified,status:'crossed',endWindow:lunch};
 acquisition.matchedStocks=1;acquisition.patterns[0].hits=1;
 const crossed=render();
 match(crossed,'本地观察命中股票','1（仅批内记录）');
 assert.match(crossed,/已查 2 · 命中 1（仅批内记录）/);
 match(crossed,fresh,'无法核算');
});

test('Muse batch receipts only show prior continuous aggregates for an earlier snapshot of the current roster',()=>{
 const day='2026-12-17',at=time=>Date.parse(day+'T'+time+'+08:00');
 const sha256='a'.repeat(64),exchangeListing={day,sha256,listed:5582,receivedAt:at('09:00:00')};
 const previousContinuous={day,rosterSha256:sha256,snapshotVersion:'morning-v1',publishedAt:at('11:29:59'),expected:5582,
  sameSessionFresh:310,backupInSession:0,beforeReceipt:2,afterReceipt:3,unclassified:null,absent:1,outside:4,conflict:5,primaryAbsent:6};
 const acquisition={snapshotVersion:'lunch-v1',rosterSha256:sha256,startedAt:at('11:30:47'),publishedAt:at('11:31:00'),
  listings:{day,expected:5582,receivedAt:exchangeListing.receivedAt},listingWithinWindow:540,previousContinuous,
  captureSession:{status:'outside',startWindow:'lunch-break',endWindow:'lunch-break'}};
 const render=batchReceiptReadout(acquisition,day,exchangeListing),match=matchReceipt;
 const header=/上次连续竞价回执 · 历史记录/;
 const history=render();
 assert.match(history,header);
 match(history,'上次发布',day+' 11:29:59');
 match(history,'上次快照版本','morning-v1');
 match(history,'上次发布时同一连续时段符合时效及基础字段','310');
 match(history,'上次同一连续时段腾讯补回','0');
 assert.ok(history.includes('<span>过期原因未明</span><b class="">无法核算</b>'));
 match(history,'名册内报价距发布 15 秒内','540');
 for(const patch of [{day:'2026-12-16'},{expected:5581},{rosterSha256:'b'.repeat(64)},
  {snapshotVersion:'lunch-v1'},{publishedAt:acquisition.startedAt},{publishedAt:at('11:30:48')},
  {publishedAt:previousContinuous.publishedAt-86400000}]){
  acquisition.previousContinuous={...previousContinuous,...patch};
  assert.doesNotMatch(render(),header);
 }
 acquisition.previousContinuous=undefined;
 assert.doesNotMatch(render(),header);
 acquisition.previousContinuous=previousContinuous;
 exchangeListing.receivedAt+=1;
 assert.doesNotMatch(render(),header);
});

function run(signals=[],paper=false){
 const trades=[{code:'000001',side:'买入',price:30,t:1}];
 const scope={S:{signals},PAPER_CFG:{x:{}},PAPER:{x:{positions:{},trades}},dayKeyOf:()=> '20261224'};
 vm.runInNewContext(block,scope);
 const rows=Array.from({length:24},(_,i)=>({date:'202612'+(i+1+'').padStart(2,'0'),close:10+i,high:11+i,low:9+i}));
 const marks=scope.klineMarksOf('000001',rows,paper);
 return {marks,brief:props=>scope.briefOfDay([...rows.slice(0,-1),{...rows.at(-1),...props}],23,marks)};
}
test('viewer cannot read private fills from nested focus or brief',()=>{
 const v=run(),e=run([],true);
 assert.equal(v.brief().trades.length,0);assert.doesNotMatch(v.brief().brief,/模拟盘/);
 assert.equal(e.brief().trades.length,1);assert.match(e.brief().brief,/模拟盘买入/);
});
test('a later signal does not label earlier MA20 candles',()=>{
 const {marks}=run([{code:'000001',date:'20261224',type:'pool'}]);
 assert.equal(marks.algo.lock.length,1);assert.equal(marks.algo.lock[0].date,'20261224');
});
test('unknown OHLCV does not silently become 0 and legitimate zero survives',()=>{
 const {brief}=run();
 assert.match(brief({close:null,turnover:null}).brief,/收 未知（涨跌幅未知） · 量 未知 · 换手 未知/);
 assert.match(brief({pct:0,volume:0,turnover:0}).brief,/\+0.00%.*量 0手 · 换手 0%/);
 assert.match(brief({volume:1200,volumeUnit:'shares',turnover:0.002}).brief,/1200股 · 换手 0.002%/);
});
test('same-sized replacement roster cannot reuse listing identity from previous snapshot',()=>{
 const start=src.indexOf('let _ldIdx =');
 const scope={S:{stocks:[{code:'000001',listedDate:'20260101'}],stocksVersion:1}};
 vm.runInNewContext(src.slice(start,src.indexOf('A.setNoLimitFn',start)),scope);
 assert.equal(scope.listedDateOf('000001'),'20260101');
 scope.S.stocks=[{code:'000002',listedDate:'20261217'}];
 assert.equal(scope.listedDateOf('000001'),0);assert.equal(scope.listedDateOf('000002'),'20261217');
 scope.S.stocks[0].listedDate='20261101';scope.S.stocksVersion++;
 assert.equal(scope.listedDateOf('000002'),'20261101');
});

test('Muse trend readout requires the same stock, cutoff and rounded total for three-session funds',()=>{
 const quoteAt=Date.parse('2026-12-04T10:00:00+08:00');
 const {trendDetails:read}=poolRenderers(quoteAt+1000);
 const days=[0,10000,25000].map((main,i)=>({main,date:'2026-12-0'+(i+1),source:'eastmoney',unit:'CNY',retrievedAt:quoteAt-500}));
 const r={code:'600001',poolDay:'2026-12-04',quoteAt,why:'<unsafe>',fund3dSum:4,
  trendEvidence:{code:'600001',quoteAt,computedAt:quoteAt+200,historyThrough:days[2].date,days}};
 const html=read(r);
 assert.match(html,/2026-12-01 · eastmoney · 0/);
 assert.ok(!html.includes('<unsafe>'));
 for(const patch of [{code:'600002'},{quoteAt:quoteAt-1},{fund3dSum:3},{trendEvidence:null}]){
  const result=read({...r,...patch});
  assert.ok(!result.includes('eastmoney'));assert.match(result,/缺同股同报价/);
 }
 days[0].retrievedAt=quoteAt+1;
 assert.ok(!read(r).includes('eastmoney'));
});

test('Muse keeps the original daily chart during brief outage and refuses a revised anchor or a late selection',async()=>{
 const ui=fs.readFileSync(require.resolve('../public/nova/muse-live.js'),'utf8');
 const select={replaceChildren(){},add(){}},body={},code='000586',date='2026-12-16';
 const minuteSpeed={hidden:false,dataset:{historicalPage:'false'}};
 const bar={date,close:10.24,low:10,open:10.1,high:10.45,volumeShares:0,periodComplete:true};
 const receipt={source:'tx',receivedAt:Date.parse('2026-12-17T17:39:47+08:00')};
 const original={ok:true,code,historySource:receipt.source,historyReceivedAt:receipt.receivedAt,priceBasis:'qfq',asOf:date,focusBar:{...bar},focus:{date,brief:'same-bar'}};
 const ctx={$:s=>({'#focusDate':select,'#focusBody':body,'#stockMinuteSpeed':minuteSpeed})[s],Option:class{},request:1,api:async()=>original,
  dateOf:v=>v,text:String,num:String,kv:JSON.stringify};
 vm.runInNewContext(ui.slice(ui.indexOf('let focusTurn='),ui.indexOf('function wireTrackingArchive(')),ctx);
 ctx.wireHistory(code,[bar],'shares',receipt);select.value=date;await select.onchange();
 assert.equal(minuteSpeed.hidden,true);
 assert.match(body.innerHTML,/same-bar/);
 for(const patch of [{priceBasis:'raw'},{code:'000585'},{asOf:'2026-12-17'},
   {historySource:'ths'},{historyReceivedAt:receipt.receivedAt+1},{historyReceivedAt:null},
   {focusBar:{...bar,amountMethod:'reported'}},{focusBar:{...bar,volumeUnit:'lots'}},
   {focusBar:{...bar,close:10.25}},{focusBar:{...bar,volumeShares:null}},{focusBar:{...bar,symbol:'000585'}}]){
  ctx.api=async()=>({...original,...patch});await select.onchange();
  assert.doesNotMatch(body.innerHTML,/same-bar/);assert.match(body.innerHTML,/待核对/);assert.match(body.innerHTML,/10.24/);
 }
 ctx.api=async()=>{throw Error('offline')};await select.onchange();
 assert.match(body.innerHTML,/简析暂不可用/);assert.match(body.innerHTML,/10.24/);
 let done;ctx.api=()=>new Promise(resolve=>{done=resolve});
 const prior=select.onchange();ctx.request++;body.innerHTML='different-stock';done(original);await prior;
 assert.equal(body.innerHTML,'different-stock');
 select.value='';await select.onchange();
 assert.equal(minuteSpeed.hidden,false);
 minuteSpeed.dataset.historicalPage='true';await select.onchange();
 assert.equal(minuteSpeed.hidden,true);
});
test('analysis refresh can reuse only a chart for the same stock, period, time, source and adjustment',()=>{
 const ui=fs.readFileSync(require.resolve('../public/nova/muse-live.js'),'utf8');
 const c={Date:{now:()=>1797500414167}};vm.runInNewContext(ui.slice(ui.indexOf('function sameAnalysisHistory('),ui.indexOf('async function detail(')),c);
 const code='000586',d={code,historyThrough:'2026-12-17',historySource:'tx',historyReceivedAt:1797500414067};
 const chart={code,period:'day',priceBasis:'qfq',asOf:d.historyThrough,dataQuality:{securityIdentity:'matched',source:'tx',receivedAt:d.historyReceivedAt}};
 assert.equal(c.sameAnalysisHistory(code,d,chart),true);
 for(const securityIdentity of [undefined,null,'missing','conflict'])
  assert.equal(c.sameAnalysisHistory(code,d,{...chart,dataQuality:{...chart.dataQuality,securityIdentity}}),false);
 for(const receivedAt of [0,-1,1797500414168])
  assert.equal(c.sameAnalysisHistory(code,{...d,historyReceivedAt:receivedAt},{...chart,dataQuality:{securityIdentity:'matched',source:'tx',receivedAt}}),false);
 for(const bad of [{code:'600000'},{period:'month'},{priceBasis:'raw'},{asOf:'2026-12-16'},
  {dataQuality:{...chart.dataQuality,source:'em'}},{dataQuality:{...chart.dataQuality,receivedAt:d.historyReceivedAt+1}}])
  assert.equal(c.sameAnalysisHistory(code,d,{...chart,...bad}),false);
});

test('review groups reconcile the two source populations and their intersection without treating null as zero',()=>{
 const ui=fs.readFileSync(require.resolve('../public/nova/muse-live.js'),'utf8');
 const scope={};vm.runInNewContext(ui.slice(ui.indexOf('function reviewGroupCoverage('),ui.indexOf('function sourceReviewDetails(')),scope);
 const {mergeLimitReviewPools,buildLimitReviewPool}=require('../src/core/limit-review-pool');
 const day='2026-12-17',receivedAt=Date.parse(day+'T15:30:00+08:00');
 const row=(code,src)=>({code,tradeDate:day,sourceTradeDate:day,receivedAt,src});
 const eastmoneyRows=['000001','000002'].map(c=>row(c,'em'));
 const cls={status:'available',complete:true,source:'cls',tradeDate:day,totalCount:2,fetchedCount:2,uniqueCount:2,
   items:['000002','000003'].map(c=>row(c,'cls'))};
 const {rows,meta}=mergeLimitReviewPools({tradeDate:day,eastmoneyRows,eastmoneyMeta:{totalCount:2,receivedAt},cls});
 const check=(patch={},items=rows)=>scope.reviewGroupCoverage({...meta,...patch},items,day).complete;
 assert.equal(meta.totalCount,null);assert.equal(rows.length,3);assert.equal(check(),true);
 for(const patch of [{intersectionCount:0},{partial:true},{tradeDate:'2026-12-16'},{status:'retained'},
    {sources:[meta.sources[0],meta.sources[0]]},{heldSourceRecordCount:1},{derivedCount:1}])assert.equal(check(patch),false);
 assert.equal(check({},rows.slice(1)),false);
 assert.equal(check({},[rows[0],rows[0],rows[1]]),false);
 const single=buildLimitReviewPool(eastmoneyRows,{providerMeta:{totalCount:2},tradeDate:day});
 assert.equal(scope.reviewGroupCoverage({...single.meta,status:'retained'},single.rows,day).complete,true);
});

const poolDay='2026-12-17';
const quoteAt=Date.parse(poolDay+'T14:30:00+08:00');
const evaluatedAt=quoteAt+3000;
function poolRenderers(now=evaluatedAt+1000){
 const ui=fs.readFileSync(require.resolve('../public/nova/muse-live.js'),'utf8');
 const chart=fs.readFileSync(require.resolve('../public/nova/muse-charts.js'),'utf8');
 const scope={document:{querySelector:()=>null,createElement:()=>({})},Date:class extends Date{static now(){return now}},
  reviewDate:d=>d.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3')};
 const between=(s,start,end)=>s.slice(s.indexOf(start),s.indexOf(end,s.indexOf(start)));
 vm.runInNewContext(between(chart,'var $=','function bar(')+between(ui,'const main=','const catalog=')+
  between(ui,'function dateOf(','function review(')+between(ui,'function archivedLevel(','function selectPool(')+
  between(ui,'function fourteenReadout(','function reviewGroupCoverage(')+
  between(ui,'function trendDetails(','function poolReadout(')+
  between(ui,'function sameAnalysisHistory(','async function detail('),scope);
 return scope;
}

function fourteenStock(stockFields={},sector={name:'<em>样本板块',ztCount:0,pct:0}){
 const {evaluateOne,DEFAULTS}=require('../myrules');
 const stock={code:'600101',name:'样本股',price:20,floatCap:6e9,limitUpCount:0,...stockFields};
 const rows=Array.from({length:61},(_,i)=>({close:10+i/4,high:10.1+i/4,pct:0,volume:i===60?2000:1000}));
 const result=evaluateOne({stock,rows,sector});
 return {...result,fromPool:'十四条件',poolSource:'state:myrules',poolDay,tradeDate:poolDay,
  quoteAt,receivedAt:quoteAt+200,historyThrough:poolDay,historyReceivedAt:quoteAt+1000,
  evaluatedAt,minHits:DEFAULTS.minHits,inputSource:'<source>行情'};
}

test('Muse renders all original fourteen rule outcomes, including unobserved rules and zero values',()=>{
 const {fourteenReadout,poolJudgement}=poolRenderers(),row=fourteenStock();
 assert.equal(row.pass,true);
 assert.ok(row.hits>0&&row.missList.length>0&&row.unknown>0);
 const html=fourteenReadout(row,poolDay);
 assert.match(poolJudgement(row),/十四条件[^<]*600101/);
 for(const [label,count] of [['命中',row.hits],['未命中',row.missList.length],['未判定',row.unknown]]){
  assert.match(html,new RegExp(`${label} ${count}\\b`));
 }
 assert.match(html,/600101/);
 assert.match(html,/2026-12-17/);
 assert.match(html,/符合体系/);
 const rendered=[...html.matchAll(/>(\d+) · [^<]+ · (未判定|未命中|命中)</g)];
 assert.deepEqual(rendered.map(([,i,status])=>[Number(i),status]),row.items.map(item=>
  [item.i,item.unknown?'未判定':item.ok?'命中':'未命中']));
 assert.match(html,/原始判定值[^<]*zt 0[^<]*sp 0/);
 assert.match(html,/原始判定值 未知/);
 assert.match(html,/&lt;em[^<]*样本板块/);
 assert.match(html,/&lt;source[^<]*行情/);
 assert.doesNotMatch(html,/<(?:em|source)>/);
 const pending=fourteenStock({limitUpCount:null});
 assert.equal(pending.verdict,'unknown');
 assert.match(fourteenReadout(pending,poolDay),/待核对/);
});

test('Muse refuses inconsistent fourteen rule identity, history dates and summary evidence',()=>{
 const {fourteenReadout,poolJudgement}=poolRenderers(),row=fourteenStock();
 for(const patch of [{code:'60010x'},{tradeDate:'2026-12-16'},{historyThrough:'2026-12-16'},
  {evaluatedAt:quoteAt-1},{historyReceivedAt:evaluatedAt+1},{hits:row.hits+1},
  {known:row.known-1},{unknown:row.unknown-1},{hitList:row.hitList.slice(1)},
  {items:[row.items[0],...row.items.slice(0,13)]},{pass:false},{minHits:row.hits+1}]){
  const html=fourteenReadout({...row,...patch},poolDay);
  assert.match(html,/不一致|待核对/);
  assert.doesNotMatch(html,/符合体系|原始判定值|样本板块/);
 }
 const noDate=poolJudgement({...row,poolDay:null});
 assert.match(noDate,/待核对/);
 assert.doesNotMatch(noDate,/原始判定值/);
});

test('Muse renders only same-stock same-day pool conditions and discloses missing evidence',()=>{
 const {poolJudgement}=poolRenderers();
 const row={code:'600101',fromPool:'竞价引力',poolSource:'/api/auction-resonance',poolDay,tradeDate:poolDay,quoteAt,
  reasons:['<img>原始依据','第二条原始依据'],mainInflow:0};
 const condition={id:'auction',label:'<b>竞价原门槛',value:3,operator:'>=',threshold:2,source:'<cite>原策略',
  code:row.code,tradeDate:poolDay,updatedAt:evaluatedAt};
 const checks=[condition,{...condition,label:'串股线索',code:'600102'},
  {...condition,label:'跨日线索',tradeDate:'2026-12-16'},
  {...condition,label:'旧日时点',updatedAt:evaluatedAt-86400000},
  {...condition,label:'提前判定',updatedAt:quoteAt-1},
  {...condition,label:'未来判定',updatedAt:evaluatedAt+2000}];
 const coverage={missing:[{id:'板块缺档',source:'原批次'}]};
 const html=poolJudgement({...row,conditionEvidence:checks,conditionCoverage:coverage});
 assert.match(html,/入池评分及条件依据[^<]*600101/);
 assert.match(html,/竞价原门槛[^<]*3[^<]*2/);
 assert.match(html,/原策略/);
 assert.match(html,/原始依据/);
 assert.match(html,/第二条原始依据/);
 assert.match(html,/主力净额(?:<[^>]*>)*0 元/);
 assert.match(html,/尚缺依据[^<]*板块缺档/);
 assert.match(html,/待核对/);
 assert.doesNotMatch(html,/串股线索|跨日线索|旧日时点|提前判定|未来判定|<(?:img|cite)>|<b>竞价原门槛/);
 assert.match(poolJudgement({...row,reasons:[],conditionCoverage:coverage}),/尚缺依据[^<]*板块缺档/);
 assert.doesNotMatch(poolJudgement({...row,reasons:[]}),/竞价原门槛|条件已命中|零命中/);
 assert.doesNotMatch(poolJudgement({...row,tradeDate:'2026-12-16',conditionEvidence:[condition]}),/竞价原门槛|原始依据/);
});

test('Muse rejects inverted verdicts even when the pass flag and verdict agree with each other',()=>{
 const {fourteenReadout}=poolRenderers();
 const rows=[
  {original:fourteenStock(),originalVerdict:'pass',forged:{pass:false,verdict:'fail'}},
  {original:fourteenStock({limitUpCount:null}),originalVerdict:'unknown',forged:{pass:false,verdict:'fail'}},
  {original:fourteenStock({limitUpCount:4}),originalVerdict:'fail',forged:{pass:false,verdict:'unknown'}}
 ];
 for(const {original,originalVerdict,forged} of rows){
  assert.equal(original.verdict,originalVerdict);
  assert.match(fourteenReadout(original,poolDay),/原始判定值/);
  const html=fourteenReadout({...original,...forged},poolDay);
  assert.match(html,/不一致/);
  assert.doesNotMatch(html,/原始判定值/);
 }
});

function closingRulesFixture(sector=null,boardFields={limitUpCount:null}){
 const close=Date.parse(poolDay+'T15:00:00+08:00'),historyReceivedAt=close+600000;
 const {closedRulesPanel}=poolRenderers(historyReceivedAt+10000);
 const base=fourteenStock(boardFields,sector),code=base.code;
 const quote={code,tradeDate:poolDay,price:base.price,quoteRecordId:'close-id',quoteAt:close,receivedAt:close+500,quoteSource:'腾讯'};
 const receipt={...base,status:'available',retrospective:true,canTrade:false,canNotify:false,canTrain:false,
  quoteAt:quote.quoteAt,receivedAt:quote.receivedAt,quoteRecordId:quote.quoteRecordId,inputSource:quote.quoteSource,
  historyPriceBasis:'qfq',historySource:'tx',historyReceivedAt,evaluatedAt:historyReceivedAt+500};
 const analysis={code,currentQuote:quote,fourteenReview:receipt,historySource:receipt.historySource,historyThrough:poolDay,historyReceivedAt};
 const chart={code,period:'day',priceBasis:'qfq',asOf:poolDay,dataQuality:{securityIdentity:'matched',source:analysis.historySource,receivedAt:historyReceivedAt}};
 const render=(patch={},bars=chart)=>closedRulesPanel(code,{...analysis,...patch},bars);
 return {code,close,historyReceivedAt,quote,receipt,chart,render};
}

test('Muse close-only rules require the original closing quote and the matching finalized chart',()=>{
 const {close,historyReceivedAt,quote,receipt,chart,render}=closingRulesFixture();
 const good=render();
 assert.match(good,/收盘[^<]*20 元/);
 assert.match(good,/复算判定/);
 assert.match(good,/原始判定值 未知/);
 assert.match(good,/close-id/);
 const noEvidence=render({fourteenReview:null});
 assert.match(noEvidence,/缺少[^<]*未复算/);
 const unavailable=render({fourteenReview:{status:'unavailable',reason:'<img>缺失日线'}});
 assert.match(unavailable,/&lt;img[^<]*缺失日线/);
 assert.doesNotMatch(unavailable,/<img>/);
 const conflict=render({quoteReview:{status:'conflict'}});
 assert.match(conflict,/报价冲突/);
 for(const rejected of [
  render({},null),render({currentQuote:null}),render({currentQuote:{...quote,quoteRecordId:'other-close'}}),
  render({fourteenReview:{...receipt,code:'600102'}}),render({fourteenReview:{...receipt,receivedAt:receipt.receivedAt+1}}),
  render({}, {...chart,dataQuality:{...chart.dataQuality,securityIdentity:'missing'}}),
  render({}, {...chart,asOf:'2026-12-16'}),render({}, {...chart,dataQuality:{...chart.dataQuality,receivedAt:historyReceivedAt-1}}),
  render({currentQuote:{...quote,quoteAt:close-1},fourteenReview:{...receipt,quoteAt:close-1}})
 ]){
  assert.match(rejected,/未能对齐|暂不展示/);
  assert.doesNotMatch(rejected,/原始判定值|close-id/);
 }
});

test('Muse stock archive keeps original Eastmoney window days separate from continuous boards',()=>{
 const {archivedLevel,archiveBoardReadout,kv}=poolRenderers();
 const entry={src:'em',limitUpCount:2,streak:8,breakCount:0};
 const html=kv(archiveBoardReadout(entry));
 assert.match(html,/连续板位(?:<[^>]*>)*2 连板/);
 assert.match(html,/原始统计区间(?:<[^>]*>)*8 天/);
 assert.doesNotMatch(html,/8 板/);
 assert.match(kv(archiveBoardReadout({...entry,limitUpCount:1})),/连续板位(?:<[^>]*>)*首板/);
 assert.match(kv(archiveBoardReadout({...entry,limitUpCount:null})),/连续板位(?:<[^>]*>)*板位未知/);
 assert.match(kv(archiveBoardReadout({...entry,streakCont:false})),/连续板位(?:<[^>]*>)*板位未知/);
 assert.match(kv(archiveBoardReadout({...entry,streak:null})),/原始统计区间(?:<[^>]*>)*未知/);
 assert.doesNotMatch(kv(archiveBoardReadout({...entry,src:'cls'})),/原始统计区间|8 天/);
 for(const patch of [{streak:1},{streak:0},{streak:2.5},{streak:'8'}]){
  const rejected=kv(archiveBoardReadout({...entry,...patch}));
  assert.equal(archivedLevel({...entry,...patch}),'unknown');
  assert.match(rejected,/连续板位(?:<[^>]*>)*板位未知/);
  assert.match(rejected,/原始统计区间(?:<[^>]*>)*待核对/);
  assert.doesNotMatch(rejected,/2 连板|8 天/);
 }
});

test('Muse closing board reads the original continuous boards, window days and observed zero openings',()=>{
 const boardFields={limitUpCount:2,breakCount:0,sealAmount:176236318,amount:600000000};
 const {code,close,receipt,render}=closingRulesFixture(null,boardFields);
 const board={code,source:'eastmoney',tradeDate:poolDay,price:receipt.price,receivedAt:close+30000,...boardFields,windowDays:8};
 const show=(nextBoard,items=receipt.items)=>render({fourteenReview:{...receipt,board:nextBoard,items}});
 const html=show(board);
 assert.match(html,/连板数(?:<[^>]*>)*2 板/);
 assert.match(html,/原始统计区间(?:<[^>]*>)*8 天/);
 assert.match(html,/开板次数(?:<[^>]*>)*0 次/);
 assert.match(html,/11 · 排除4连板以上 · 命中<\/b><br>2板，未超限/);
 assert.doesNotMatch(html,/8 板|8板，/);
 assert.match(show({...board,windowDays:null}),/原始统计区间(?:<[^>]*>)*未知/);
 for(const patch of [{windowDays:1},{windowDays:0},{windowDays:2.5},{windowDays:'8'},{limitUpCount:-1},{breakCount:0.5}]){
  const rejected=show({...board,...patch});
  assert.match(rejected,/未能对齐/);
  assert.doesNotMatch(rejected,/原始判定值/);
 }
 const withVal=(id,val)=>receipt.items.map(item=>item.i===id?{...item,val}:item);
 for(const rejected of [show(null),show({...board,limitUpCount:null}),
  show(board,withVal(11,8)),show(board,withVal(9,{lb:8,brk:0})),show(board,withVal(9,{lb:2,brk:1}))]){
  assert.match(rejected,/第 9、11 条与原始涨停记录未能对齐/);
  assert.doesNotMatch(rejected,/原始判定值/);
 }
});

test('Muse shows the original Eastmoney industry observations and leaves the closing rule undecided',()=>{
 const {code,close,receipt,render}=closingRulesFixture();
 const board={code,source:'eastmoney',tradeDate:poolDay,price:receipt.price,receivedAt:close+30000};
 const industry={name:'<b>通信设备',scope:'eastmoney-limit-up-pool',tradeDate:poolDay,receivedAt:board.receivedAt,
  reportedCount:48,members:[{code,name:'样本股'},{code:'000586',name:'<img>同标签股'}]};
 const html=render({fourteenReview:{...receipt,board:{...board,industry}}});
 assert.match(html,/东方财富涨停池[^<]*原始行业[^<]*&lt;b>通信设备/);
 assert.match(html,/同标签观察只数(?:<[^>]*>)*2 只/);
 assert.match(html,/全池来源返回总数(?:<[^>]*>)*48 只/);
 assert.match(html,/样本股[^<]*600101[^<]*&lt;img>同标签股[^<]*000586/);
 assert.match(html,/2026-12-17[^<]*15:00:30/);
 assert.match(html,/非市场全量[^<]*不折算第 5 条/);
 assert.match(html,/5 · 热点题材板块效应 · 未判定/);
 assert.doesNotMatch(html,/<(?:b>通信设备|img>)|5 · 热点题材板块效应 · 命中/);
});

test('Muse closing rule 5 requires same-batch mapped evidence and matching original count',()=>{
 const sector={name:'<em>原策略题材',ztCount:2};
 const {code,close,receipt,render}=closingRulesFixture(sector);
 const board={code,source:'eastmoney',tradeDate:poolDay,price:receipt.price,receivedAt:close+30000};
 const strategySector={name:sector.name,scope:'mapped-strategy-sector',tradeDate:poolDay,receivedAt:board.receivedAt,
  reportedCount:48,threshold:2,ztCount:2,members:[{code,name:'样本股'},{code:'000586',name:'映射个股'}]};
 const industry={...strategySector,scope:'eastmoney-limit-up-pool',name:'通信设备',members:strategySector.members.slice(0,1)};
 const show=(nextBoard=board,items=receipt.items)=>render({fourteenReview:{...receipt,board:nextBoard,items}});
 const html=show({...board,industry,strategySector});
 assert.match(html,/策略题材[^<]*&lt;em>原策略题材/);
 assert.match(html,/系统题材归类[^<]*涨停记录来自东方财富涨停池/);
 assert.match(html,/映射个股[^<]*000586/);
 assert.match(html,/5 · 热点题材板块效应 · 命中/);
 assert.match(html,/原始判定值 zt 2 · sp 未知/);
 assert.doesNotMatch(html,/<em>/);

 const malformedGroups=[{tradeDate:'2026-12-16'},{receivedAt:board.receivedAt+1},{name:' '},{name:'未知'},
  {members:[strategySector.members[0],strategySector.members[0]]},{members:strategySector.members.slice(1)},
  {members:[strategySector.members[0],{code:'00058x',name:'不合法代码'}]},
  {members:[strategySector.members[0],{code:'000586',name:' '}]},{reportedCount:1},{reportedCount:'48'}];
 const invalid=[
  show(null),show({...board,industry}),
  show({...board,strategySector:{...strategySector,threshold:0}}),
  show({...board,strategySector:{...strategySector,threshold:3,ztCount:null}}),
  show({...board,strategySector:{...strategySector,ztCount:3}}),
  show({...board,strategySector,industry:{...industry,reportedCount:49}}),
  show({...board,strategySector:{...strategySector,scope:industry.scope}}),
  show({...board,strategySector,industry:{...industry,scope:strategySector.scope}}),
  ...malformedGroups.flatMap(patch=>[show({...board,strategySector:{...strategySector,...patch}}),
   show({...board,strategySector,industry:{...industry,members:strategySector.members,...patch}})]),
  show({...board,strategySector},receipt.items.map(item=>item.i===5?{...item,val:{...item.val,zt:3}}:item))
 ];
 for(const rejected of invalid){
  assert.match(rejected,/未能对齐/);
  assert.doesNotMatch(rejected,/5 · 热点题材板块效应 · 命中|原始判定值/);
 }
 const pending=closingRulesFixture();
 const belowThreshold={...strategySector,members:strategySector.members.slice(0,1),ztCount:null};
 for(const group of [null,belowThreshold,strategySector]){
  const output=pending.render({fourteenReview:{...pending.receipt,board:{...board,strategySector:group}}});
  assert.match(output,/5 · 热点题材板块效应 · 未判定/);
 }
});

test('Muse rules batch keeps thirty retained rows apart from evaluated and undecided totals',()=>{
 const scope=poolRenderers();
 const pending=fourteenStock({limitUpCount:null});
 const all=Array.from({length:30},(_,i)=>({...pending,code:String(600101+i)}));
 const batch={date:poolDay,evaluatedAt,candidates:41,scanned:37,evaluated:37,withoutInputs:4,undecided:37,count:0,items:[],all};
 assert.equal(scope.rulesBatch(batch,poolDay),batch);
 const receipt=m=>{
  scope.state={myrules:m,marketClock:{day:poolDay}};
  let html='';
  scope.poolReceipt({snapshotDay:poolDay},['conditions'],{append(el){html=el.innerHTML}});
  return html;
 };
 const html=receipt(batch);
 assert.match(html,/30 条可核记录/);
 assert.match(html,/送评范围内符合体系(?:<[^>]*>)*0</);
 assert.match(html,/结论待核对(?:<[^>]*>)*37</);
 assert.match(html,/输入不足未送评(?:<[^>]*>)*4</);
 assert.equal([...html.matchAll(/十四条件 · (\d{6})/g)].length,30);
 for(const code of [all[0].code,all.at(-1).code])assert.match(html,new RegExp(`十四条件 · ${code}`));
 assert.doesNotMatch(html,/零命中|全市场零/);
 const withoutReceipt={...batch,evaluatedAt:null};
 assert.equal(scope.rulesBatch(withoutReceipt,poolDay),null);
 assert.match(receipt(withoutReceipt),/送评范围内符合体系(?:<[^>]*>)*未知</);
 for(const patch of [
  {date:'2026-12-16'},{evaluatedAt:evaluatedAt+2000},{all:all.slice(1)},{all:[...all,all[0]]},
  {undecided:29},{withoutInputs:0},{all:[all[0],...all.slice(0,29)]},
  {all:[{...all[0],evaluatedAt:evaluatedAt-1},...all.slice(1)]},
  {all:[{...all[0],historyThrough:'2026-12-16'},...all.slice(1)]}
 ])assert.equal(scope.rulesBatch({...batch,...patch},poolDay),null);
 const passed=fourteenStock({code:all[0].code});
 const mixed={...batch,count:1,undecided:36,all:[passed,...all.slice(1)],items:[passed]};
 assert.equal(scope.rulesBatch(mixed,poolDay),mixed);
 assert.equal(scope.rulesBatch({...mixed,items:[{...passed,code:'600900'}]},poolDay),null);
});
test('candle readouts keep real zero, estimate, missing, conflict and exact lot precision distinct',()=>{
 const chart=fs.readFileSync(require.resolve('../public/nova/muse-charts.js'),'utf8');
 const scope={kPeriod:'day'};
 vm.runInNewContext(chart.slice(chart.indexOf('function candleMetrics('),chart.indexOf('function drawKline(')),scope);
 const read=scope.candleMetrics;
 assert.match(read({volumeShares:0,amountStatus:'reported',amount:0,turnover:0}),/精确量 0 股 · 成交额 0 元（实报） · 换手 0%/);
 assert.match(read({volumeShares:326276240,volumeUnit:'lots',volume:3262762.4}),/326,276,240 股（3,262,762.4 手） · 成交额 未知/);
 assert.match(read({amountStatus:'estimate',estimated:93389314}),/成交额 未知（收盘价×成交量估算 93,389,314 元，未作实报）/);
 for(const status of ['conflict','invalid','unknown-method','unknown-unit','unverified-zero','missing']){
  const s=read({amountStatus:status,amount:123456,estimated:123456});
  assert.match(s,/成交额 未知/);assert.doesNotMatch(s,/（实报）|123,456/);
 }
});
test('C07 and C38 share the authenticated watch readout, malformed lists are not empty subscriptions',async()=>{
 const {validWatchList}=await import('../public/nova/account-write.mjs');
 const ui=fs.readFileSync(require.resolve('../public/nova/muse-live.js'),'utf8');
 const read=vm.runInNewContext(ui.slice(ui.indexOf('async function watchReadout('),ui.indexOf('async function mountPanel('))+';watchReadout',
  {validWatchList,document:{createElement:()=>({})},valid:c=>/^\d{6}$/.test(c),num:String,kv:JSON.stringify,link:x=>x.code,stamp:String});
 let calls=0,node;
 async function run(canEdit,packet,aborted=false){
  await read({append:n=>{node=n}},{canEdit,api:async()=>{calls++;return packet},signal:{aborted}});
  return node.innerHTML||node.textContent;
 }
 assert.match(await run(false),/核验所有者身份/);assert.equal(calls,0);
 const r={ok:true,items:[],limit:20};
 assert.match(await run(true,r),/记录数","0".*上限","20"/);
 for(const patch of [{ok:false},{limit:null},{limit:0},{items:[{}]},{items:[{code:'000001'},{code:'000001'}]}])
  assert.match(await run(true,{...r,...patch}),/无法取得/);
 assert.equal(await run(true,r,true),'读取盯盘记录…');
});
test('server date, collection time and retained date stay independent even after a day boundary',()=>{
 const ui=fs.readFileSync(require.resolve('../public/nova/muse-live.js'),'utf8');
 const read=vm.runInNewContext(ui.slice(ui.indexOf('function snapshotReadout('),ui.indexOf('function render(){'))+';snapshotReadout',
  {dateOf:d=>d,num:String,text:String,stamp:t=>'collected-'+t});
 const s={marketClock:{day:'2026-12-18',trading:false},snapshotDay:'2026-12-17',
  dashboard:{observedAt:84},now:85,snapshotSchemaVersion:1,sessionRole:'view'};
 assert.match(read(s),/服务端日期 2026-12-18 · 非交易时段 · 快照日期 2026-12-17 · 面板采集 collected-84（非个股报价时间）/);
 assert.match(read({...s,dashboard:{},snapshotDay:null}),/快照日期 未提供 · 面板采集 未知/);
 assert.match(read({...s,snapshotDay:'2026-12-19',dashboard:{observedAt:86}}),/日期异常，待核对 · 面板采集 时点异常，待核对/);
 assert.match(read({...s,marketClock:{...s.marketClock,trading:true},sessionRole:'edit'}),/交易时段内.*所有者（本页只读）/);
});

function museNavigation(){
 const ui=fs.readFileSync(require.resolve('../public/nova/muse-live.js'),'utf8');
 const slice=(start,end)=>ui.slice(ui.indexOf(start),ui.indexOf(end,ui.indexOf(start)));
 const entries=[null],animations=[],renders=[],nodes={};
 let position=0,backCalls=0,key=0;
 const scope={
  cur:'command',navStack:[],scrollY:0,current:'',origin:null,request:0,chartTurn:0,focusTurn:0,refreshTurn:0,
  poolQuery:'',poolGroup:'',poolLevel:'',poolOrder:'original',selectedPool:'limits',moduleId:null,
  moduleFlight:null,poolFlight:null,selectionFlight:null,selection:[],
  crypto:{getRandomValues:values=>values.fill(++key)},
  history:{
   replaceState(state){entries[position]=structuredClone(state)},
   pushState(state){entries.splice(++position,entries.length,structuredClone(state))},
   back(){backCalls++}
  },
  main:{scrollTop:0,replaceChildren(){renders.push('cleared')}},
  $:selector=>nodes[selector]??={value:'',replaceChildren(){}},
  closeKlineFull(){},closeSearch(){},closeSheet(){},renderNav(){},openSearch(){},scrollTo(){},poll(){},
  requestAnimationFrame:fn=>animations.push(fn),render:()=>renders.push(scope.cur),detail:code=>renders.push(code),
  valid:code=>/^\d{6}$/.test(code)
 };
 vm.runInNewContext(slice('let navigationKey=','function dateOf(')+slice('function selectPool(','async function mountSelection(')+
  slice('function openStock(','function analysisPanel(')+'\nresetNavigation();navigationReady=true;',scope);
 return {scope,entries,renders,animations,backCalls:()=>backCalls,travel(to){position=to;scope.onNavigationPop({state:entries[to]})},
  restart(){vm.runInNewContext('clearNavigationContext();resetNavigation();go("command",true)',scope)}};
}

test('Muse browser Back, Forward and page return share one stack and restore pool filters',()=>{
 const {scope,entries,animations,travel,backCalls}=museNavigation();
 scope.selectPool('limits');
 Object.assign(scope,{poolQuery:'002045',poolGroup:'通信设备',poolLevel:'2',poolOrder:'sealAmount',
  selection:[{code:'002045',fromPool:'涨停图谱',privateFact:'hidden'}]});
 scope.main.scrollTop=420;
 scope.openStock('002045','pool');
 assert.equal(scope.cur,'stock');assert.equal(scope.origin.privateFact,'hidden');
 assert.equal(entries.length,3);
 for(const [index,entry] of entries.entries()){
  assert.deepEqual(Object.keys(entry).sort(),['muse','position']);
  assert.equal(entry.position,index);
  assert.equal(entry.muse,entries[0].muse);
 }
 assert.doesNotMatch(JSON.stringify(entries),/002045|通信设备|涨停图谱|hidden/);
 travel(1);animations.shift()();
 assert.equal(scope.cur,'pick');assert.equal(scope.main.scrollTop,420);
 assert.deepEqual([scope.poolQuery,scope.poolGroup,scope.poolLevel,scope.poolOrder],['002045','通信设备','2','sealAmount']);
 travel(2);assert.equal(scope.cur,'stock');assert.equal(scope.origin.privateFact,'hidden');
 scope.goBack();scope.goBack();assert.equal(backCalls(),1);assert.equal(scope.cur,'stock');
 travel(1);assert.equal(scope.cur,'pick');assert.equal(scope.navStack.length,1);
 scope.go('market');assert.equal(entries.length,3);assert.equal(scope.cur,'market');
 travel(0);assert.equal(scope.cur,'command');
 scope.goBack();assert.equal(backCalls(),1);
});

test('Muse stale browser history after refresh or identity reset cannot restore prior content or repaint a late frame',()=>{
 const {scope,entries,renders,animations,travel,restart}=museNavigation();
 scope.selectPool('limits');scope.openStock('002045',{code:'002045',radar:true});
 const stale=entries[2];
 travel(1);const previousScroll=animations.at(-1);
 restart();assert.notEqual(entries[1].muse,stale.muse);
 scope.main.scrollTop=17;previousScroll();assert.equal(scope.main.scrollTop,17);
 travel(2);assert.equal(scope.cur,'command');assert.equal(scope.origin,null);assert.equal(scope.current,'');
 assert.equal(entries.length,3);assert.equal(scope.navStack.length,0);
 scope.openStock('002046',{code:'002046',radar:true});
 const before=scope.request;
 scope.retireNavigation();scope.retireNavigation();
 assert.ok(scope.request>before);assert.equal(scope.origin,null);
 const atReset=renders.length;
 travel(1);scope.openStock('002045');scope.goBack();
 assert.equal(renders.length,atReset);assert.equal(scope.current,'');
});

test('a held primary is explicitly distinguished from an empty response or a valid rescue count',()=>{
 const at=Date.parse('2026-12-17T10:00:00+08:00');
 const a={snapshotVersion:'blocked-v1',publishedAt:at+10,startedAt:at,primarySkipped:'transport-circuit',
  batchTimings:[{provider:'eastmoney',page:1,outcome:'circuit-held',receivedAt:null}]};
 const markup=batchReceiptReadout(a)();
 assert.match(markup,/东财首批请求被熔断拦截/);
 assert.match(markup,/熔断未发出/);
 a.primarySkipped='not-dispatched';a.batchTimings[0].outcome='admission-held';
 const restricted=batchReceiptReadout(a)();
 assert.match(restricted,/东财首批请求未发出/);
 assert.match(restricted,/请求受限未发出/);
 assert.doesNotMatch(restricted,/腾讯补回且符合发布时差|熔断未发出|请求失败/);
 assert.doesNotMatch(markup,/腾讯补回且符合发布时差|请求失败|有返回/);
});

test('THS pool estimates retain the original clocks, never promote an old alias into main funds',()=>{
 const {poolJudgement}=poolRenderers();
 const row={code:'600101',fromPool:'大单',poolSource:'state:bigMoney',poolDay,tradeDate:poolDay,quoteAt,
  source:'ths',providerTradeDate:poolDay,providerUpdatedAt:quoteAt,retrievedAt:quoteAt+100,
  mainPct:82,mainInflow:82720,activePct:6.3,activeNetAmt:5780};
 const html=poolJudgement(row);
 assert.match(html,/同花顺主动买卖估算/);assert.match(html,/6\.3%/);
 const minute=poolJudgement({...row,providerUpdatedAt:Math.floor(quoteAt/60000)*60000,providerTimePrecision:'minute'});
 assert.match(minute,/\d{2}:\d{2}（分钟）/);
 assert.doesNotMatch(html,/82%|82,720|82720/);
 assert.doesNotMatch(poolJudgement({...row,providerTradeDate:'2026-11-03'}),/6\.3%/);
});

test('C38 and C06 keep the five-minute calculation distinct and bound to the same security, clock and basis',()=>{
 const baseAt=Date.parse('2026-12-17T10:00:00+08:00'),quoteAt=baseAt+300000;
 const row={code:'000001',kind:'computed-300s',value:0,windowMs:300000,source:'tencent',baseAt,basePrice:10,
  baseReceivedAt:baseAt+100,quoteAt,price:10,receivedAt:quoteAt+800,computedAt:quoteAt+900,
  unit:'percent',priceBasis:'unadjusted',baseRecordId:'first',recordId:'last',canNotify:false,canTrade:false};
 const read=batchReceiptReadout(null).minuteSpeedReadout;
 const render=(patch={},code=row.code,at=quoteAt+1000)=>read({marketClock:{day:'2026-12-17',trading:true},
  fastStockMoves:{fiveMinuteReturns:[{...row,...patch}] }},code,at);
 assert.match(render(),/尚无可核对的同日精确 60 秒端点/);
 assert.match(render(),/5 分钟涨幅.*f11.*000001 · 0%/);
 assert.match(render({},row.code,quoteAt+15001),/历史观察 · 非实时/);
 assert.doesNotMatch(render({},'600000'),/000001 ·/);
 for(const patch of [{windowMs:60000},{kind:'computed-60s'},{baseAt:baseAt-1},{priceBasis:'qfq'},
  {receivedAt:quoteAt-1},{unit:'ratio'},{value:1.2},{canTrade:true},{canNotify:true}]){
  assert.doesNotMatch(render(patch),/000001 ·/);
 }
});

test('the same-day state poll updates only the active C38 or C06 speed evidence',async()=>{
 const ui=fs.readFileSync(require.resolve('../public/nova/muse-live.js'),'utf8');
 const day='2026-12-17',now=Date.parse(day+'T10:00:00+08:00');
 const original={now,sessionRole:'edit',snapshotSchemaVersion:1,marketClock:{day,trading:true},stocksAt:now-60000};
 for(const cur of ['radar','stock']){
  const radar={id:'radarFastMoves'},stock={id:'stockMinuteSpeed',dataset:{code:'000001'},hidden:true};
  const draws=[],calls=[],notices=[];
  let next=original;
  const scope={state:original,cur,current:'000001',fastMoveFrame:null,navigationReady:true,
   api:async path=>{calls.push(path);return next},assertAuthoritySnapshot:x=>x,
   renderFastMoveEvidence:(...args)=>draws.push(args),refreshQuoteLabels(){},notice:v=>notices.push(v),
   $:s=>s==='#radarFastMoves'?radar:s==='#stockMinuteSpeed'?stock:null,
   retireNavigation:()=>notices.push('retired'),location:{reload:()=>notices.push('reload')}};
  vm.runInNewContext(ui.slice(ui.indexOf('function updateFastMoveFrame('),ui.indexOf('function acquisitionPanel('))+
   ui.slice(ui.indexOf('let refreshTurn='),ui.indexOf("window.addEventListener('popstate'")),scope);
  const checkedAt=now+5000;
  const pair={code:'000001',recordId:'original-endpoint'};
  next={...original,now:checkedAt,fastStockMoves:{checkedAt,fiveMinuteReturns:[pair]}};
  await scope.poll();
  assert.equal(draws[0][0],cur==='radar'?radar:stock);
  assert.equal(draws[0][1].fastStockMoves.fiveMinuteReturns[0],pair);
  assert.equal(scope.state,original,'the existing page snapshot does not change');
  assert.equal(stock.hidden,true,'historical selection stays hidden');
  next={...next,now:checkedAt+4000};
  await scope.poll();
  assert.equal(draws.length,1,'reading the same batch does not redraw evidence');
  next={...next,now:checkedAt+5000,fastStockMoves:{checkedAt:checkedAt+5000,fiveMinuteReturns:[]}};
  await scope.poll();
  assert.deepEqual(draws[1][1].fastStockMoves.fiveMinuteReturns,[]);
  next={...original,now:checkedAt,fastStockMoves:{checkedAt,fiveMinuteReturns:[pair]}};
  await scope.poll();
  assert.equal(draws.length,2,'a late response cannot restore an old endpoint');
  next={...next,now:checkedAt+6000,sessionRole:'view'};
  await scope.poll();
  assert.equal(draws.length,2);
  assert.deepEqual(notices.slice(-2),['retired','reload']);
  assert.deepEqual(calls,Array(5).fill('/api/state'));
 }
});

test('C06 and C38 bind native values and their evidence to the same original price receipt',()=>{
 const day='2026-12-17',quoteAt=Date.parse(day+'T10:00:00+08:00'),code='000001';
 const row={code,quoteAt,receivedAt:quoteAt+200,price:10,priceBasis:'unadjusted',quoteSource:'tencent',
  quoteRecordId:'a'.repeat(64),canNotify:false,canTrade:false};
 const f={kind:'native',field:'f22',source:'eastmoney',unit:'percent',code,quoteAt,receivedAt:quoteAt+300,
  price:row.price,priceBasis:row.priceBasis,priceRecordId:row.quoteRecordId,recordId:'b'.repeat(64),
  supplemented:true,canNotify:false,canTrade:false,value:0};
 const {nativeQuoteFields,fastMoveReadout}=batchReceiptReadout(null);
 const read=(ticks,selected=code,now=quoteAt+1000)=>fastMoveReadout({marketClock:{day,trading:true},
  fastStockMoves:{nativeTicks:ticks}},selected,now);
 const withFields={...row,sourceFields:{speed:f,fiveMinuteChangePct:{...f,field:'f11',value:-1.4}}};
 assert.equal(nativeQuoteFields(withFields,quoteAt+1000).speed.value,0);
 for(const selected of [null,code]){
  const html=read([withFields],selected);
  assert.match(html,/重点批供应商原字段/);
  assert.match(html,/原生涨速 0% · 原生五分钟涨跌幅 -1\.4%/);
  assert.match(html,RegExp('报价编号 '+row.quoteRecordId));
  assert.match(html,RegExp('字段记录 '+f.recordId));
 }
 for(const patch of [{priceRecordId:'c'.repeat(64)},{recordId:'bad'},{quoteAt:quoteAt-1},{receivedAt:quoteAt+1001},
  {code:'600000'},{price:10.01},{supplemented:false},{canNotify:true},{unit:'ratio'}]){
  const invalid={...row,sourceFields:{speed:{...f,...patch}}};
  assert.equal(nativeQuoteFields(invalid,quoteAt+1000).speed,undefined);
  assert.doesNotMatch(read([invalid]),/重点批供应商原字段|原生涨速 0%/);
 }
 assert.doesNotMatch(read([withFields],'600000'),/重点批供应商原字段/);
 assert.doesNotMatch(read([withFields],code,quoteAt+15001),/重点批供应商原字段/);
 assert.doesNotMatch(read([]),/重点批供应商原字段/);
 const boundary=Date.parse(day+'T11:29:59+08:00');
 const last={...row,quoteAt:boundary,receivedAt:boundary+200,sourceFields:{speed:{...f,quoteAt:boundary,receivedAt:boundary+300}}};
 assert.match(read([last],code,boundary+999),/重点批供应商原字段/);
 assert.doesNotMatch(read([last],code,boundary+1000),/重点批供应商原字段/);
});

test('C38 and C06 retain only the exact morning close endpoint as historical evidence',()=>{
 const day='2026-12-17',code='000001',close=Date.parse(day+'T11:30:00+08:00');
 const afternoonClose=Date.parse(day+'T15:00:00+08:00');
 const auction=Date.parse(day+'T14:57:00+08:00');
 const read=batchReceiptReadout(null).minuteSpeedReadout;
 for(const [windowMs,kind,key] of [[60000,'computed-60s','minuteSpeeds'],[300000,'computed-300s','fiveMinuteReturns']]){
  const render=(quoteAt,patch={},now=quoteAt+1000,activeCode=code,marketDay=day)=>{
   const baseAt=quoteAt-windowMs;
   const row={code,kind,windowMs,baseAt,basePrice:10,baseReceivedAt:baseAt+100,quoteAt,price:10,
    receivedAt:quoteAt+200,computedAt:quoteAt+999,value:0,source:'tencent',unit:'percent',priceBasis:'unadjusted',
    baseRecordId:'first',recordId:'last',canTrade:false,canNotify:false,...patch};
   return read({marketClock:{day:marketDay,trading:true},fastStockMoves:{[key]:[row]}},activeCode,now);
  };
  const closed=render(close);
  assert.match(closed,/000001 · 0% · <span>历史观察 · 非实时/);
  matchReceipt(closed,'末端报价时点',day+' 11:30:00.000');
  matchReceipt(closed,'计算时间',day+' 11:30:00.999');
  assert.doesNotMatch(closed,/data-minute-speed-expiry|原时点观察/);
  for(const t of [close+1,auction,afternoonClose])assert.doesNotMatch(render(t),/000001 ·/);
  for(const patch of [{computedAt:close+1000},{receivedAt:close+1000,computedAt:close+1000},
   {receivedAt:close-1},{computedAt:close+100},{baseReceivedAt:close-windowMs+15001},
   {recordId:'first'},{source:''},{priceBasis:'qfq'},{canNotify:true}]){
   assert.doesNotMatch(render(close,patch),/000001 ·/);
  }
  assert.doesNotMatch(render(close,{},close+1000,'600001'),/000001 ·/);
  assert.doesNotMatch(render(close,{},close+1000,code,'2026-12-18'),/000001 ·/);
  const opening=render(close-2000,{},close-1000);
  assert.match(opening,new RegExp('data-minute-speed-expiry="'+close+'"'));
  assert.match(render(close-2000,{},close),/历史观察 · 非实时/);
 }
});

test('a next-day display exposes only aligned historical rule inputs with no whole-stock verdict',()=>{
 const day='2026-12-17',time=Date.parse(day+'T15:30:00+08:00'),later=Date.parse('2026-12-18T10:00:00+08:00');
 const code='000586',q={code,tradeDate:'2026-12-18',quoteAt:later,receivedAt:later+100,quoteRecordId:'today'};
 const chart={code,period:'day',priceBasis:'qfq',asOf:day,rows:[{close:10}],dataQuality:{securityIdentity:'matched',source:'tx',receivedAt:time,learningEligible:true,dailyBarFinalityUsable:true}};
 const items=Array.from({length:14},(_,i)=>({i:i+1,name:'条件'+(i+1),note:'<b>原始说明',unknown:i!==10,ok:i===10,val:i===10?2:null}));
 const inputs={items,code,tradeDate:day,source:'tx',receivedAt:time,priceBasis:'qfq',evaluatedAt:later+200,
  board:{source:'eastmoney',code,tradeDate:day,receivedAt:time,limitUpCount:2,price:10}};
 const {closedRulesPanel}=poolRenderers(later+500);
 const show=(patch={},extra={})=>closedRulesPanel(code,{code,currentQuote:q,historyThrough:day,historyReceivedAt:time,
  historySource:'tx',fourteenReview:{status:'unavailable',reason:'缺收盘报价',canTrade:false,canNotify:false,canTrain:false,
  retrospective:true,archivedInputs:{...inputs,...patch}},...extra},chart);
 assert.match(show(),/十四项输入 · 1 项有独立依据/);assert.match(show(),/11 · 条件11 · 单项满足/);
 assert.doesNotMatch(show(),/复算判定|符合体系|<b>原始说明/);
 for(const x of [{code:'600000'},{tradeDate:q.tradeDate},{receivedAt:time+1},{board:{...inputs.board,price:12}},
   {items:items.slice(1)},{items:[{...items[0],unknown:false},...items.slice(1)]}]){
  assert.equal(show(x),'缺收盘报价');
 }
 assert.equal(show({},{currentQuote:{...q,receivedAt:later+1500}}),'缺收盘报价');
});

test('C06 retains flow and MA evidence without echoing retired viewer or untrusted private fields',async()=>{
 const ui=fs.readFileSync(require.resolve('../public/nova/muse-live.js'),'utf8');
 const scope={stockResearchLines:(await import('../public/nova/news-risk-receipt.mjs')).stockResearchLines,card:(a,b,html)=>html,text:String,stamp:String,dateOf:v=>v,num:String,kv:()=>'',state:{sessionRole:'view'}};
 vm.runInNewContext(ui.slice(ui.indexOf('function analysisPanel('),ui.indexOf('let focusTurn=')),scope);
 const reason='模拟盘成交层属私密数据，只读（观看）权限不可查看',day='2026-12-17';
 const d={brief:{date:day},asOf:day,historyThrough:day,paperHidden:reason,flowWhy:'历史日线不混用当前资金流'};
 const html=scope.analysisPanel(d);
 assert.ok(!html.includes(reason)&&html.includes(d.flowWhy)&&html.includes('算术平均'));
 for(const data of [{...d,paper:['PRIVATE']},{...d,paperHidden:'PRIVATE'},{...d,paperHidden:null}]){
  const fallback=scope.analysisPanel(data);
  assert.ok(!fallback.includes('PRIVATE')&&!fallback.includes(reason)&&fallback.includes(d.flowWhy));
 }
 scope.state.sessionRole='edit';
 assert.doesNotMatch(scope.analysisPanel({...d,paper:['PRIVATE']}),/PRIVATE|data-paper-visibility/);
});

test('MD13 C02 and C12 use a separately reconciled 10-minute numerator even when the old diagnostic is zero',()=>{
 const day='2026-12-17',at=Date.parse(day+'T10:00:00+08:00');
 const scope={expected:100,eligible:96,expired:2,unverified:2,maxAgeMs:600000,checkedAt:at};
 const l={day,receivedAt:at-5000,listed:100,quotes:{dated:99,batchAt:at,evaluatedAt:at,within15s:0,base10m:scope}};
 const state={marketClock:{day,trading:true},exchangeListing:l};
 const render=rosterReadout(state);
 assert.match(render(),/读取时基础覆盖 96%/);
 assert.doesNotMatch(render(),/读取时 15 秒内/);
 const a={publishedAt:at,startedAt:at-1000,snapshotVersion:'base',listings:{expected:100},base10m:scope,
  cadence:{baseMs:600000,focusMs:5000,focusMaxGapMs:10000,instantMaxAgeMs:15000,withinBudget:true,elapsedMs:1000}};
 matchReceipt(batchReceiptReadout(a)(),'10 分钟基础覆盖','96%');
 scope.eligible=95;
 assert.doesNotMatch(render(),/读取时基础覆盖 95%/);
 assert.match(batchReceiptReadout(a)(),/基础有效覆盖待核/);
});

test('Tencent post-market candidate counts are separate from accepted quote coverage',()=>{
 const publishedAt=Date.parse('2026-12-17T15:04:00+08:00');
 const a={publishedAt,startedAt:publishedAt-10000,snapshotVersion:'c'.repeat(64),rosterSha256:'b'.repeat(64),
  listings:{day:'2026-12-17',expected:10},captureSession:{startWindow:'post-market',endWindow:'post-market',status:'outside'},
  tencentFieldCheck:{observed:10,ratioNumbers:7,ratioZero:1,limitsWithin:7,limitsOutside:0}};
 const html=batchReceiptReadout(a)();
 assert.match(html,/腾讯盘后同笔核对 10 条/);assert.match(html,/量比候选有数 7，含零 1/);
 assert.match(html,/未计入合格覆盖和信号/);
 a.tencentFieldCheck.ratioNumbers=11;
 assert.doesNotMatch(batchReceiptReadout(a)(),/腾讯盘后同笔核对/);
});

test('Muse trend proof binds the scored order-size observation to its stock, tick, unit and original horizon',()=>{
 const {poolJudgement}=poolRenderers(quoteAt+90000);
 const flow={code:'600101',day:poolDay,source:'eastmoney',method:'vendor-order-size-estimate',unit:'CNY',
  sourceAt:quoteAt,quoteAt,receivedAt:quoteAt+1000,checkedAt:quoteAt+60000,scope:'base',status:'eligible'};
 const row={code:flow.code,fromPool:'趋势轨道',poolSource:'state:trendPool',poolDay,tradeDate:poolDay,quoteAt,
  mainInflow:123456,mainPct:11};
 const render=patch=>poolJudgement({...row,candidateFlow:{...flow,...patch}});
 assert.match(render({}),/东财按订单规模估算/);
 assert.match(render({}),/资金源时点/);
 assert.match(render({status:'conflict'}),/冲突，未计分/);
 for(const patch of [{code:'600102'},{day:'2026-12-16'},{sourceAt:quoteAt-1},{receivedAt:quoteAt-2},
  {scope:'instant'},{method:'vendor-active-order-estimate'},{unit:'万元'},{status:'missing'},{status:'conflict'}]){
  const html=render(patch);
  assert.doesNotMatch(html,/123,?456|东财按订单规模估算/);
  assert.match(html,/主力净额(?:<[^>]*>)*未知/);
 }
});

test('Muse trend accordion and stock detail share the original same-day order-size readout',()=>{
 const {poolJudgement,trendDetails}=poolRenderers(quoteAt+90000);
 const candidateFlow={code:'600101',day:poolDay,source:'eastmoney',method:'vendor-order-size-estimate',unit:'CNY',
  sourceAt:quoteAt,quoteAt,receivedAt:quoteAt+1000,checkedAt:quoteAt+60000,scope:'base',status:'eligible'};
 const trendEvidence={code:candidateFlow.code,quoteAt,computedAt:candidateFlow.checkedAt};
 const row={code:candidateFlow.code,fromPool:'趋势轨道',poolSource:'state:trendPool',poolDay,tradeDate:poolDay,
  quoteAt,mainInflow:123456,mainPct:11,candidateFlow,trendEvidence};
 for(const html of [trendDetails(row),poolJudgement(row)]){
  assert.match(html,/证券代码[^]*?600101[^]*?入池交易日[^]*?2026-12-17[^]*?资金来源[^]*?东财/);
  assert.match(html,/资金源时点[^]*?14:30:00[^]*?资金接收[^]*?14:30:01[^]*?入池核对[^]*?14:31:00/);
  assert.match(html,/主力净额(?:<[^>]*>)*123,?456 元/);
  assert.match(html,/主力净占比(?:<[^>]*>)*11%/);
 }
 assert.match(trendDetails(row),/当日订单规模估算/);
 assert.doesNotMatch(trendDetails(row),/资金依据待核验/);
 for(const patch of [{poolDay:null},{poolDay:'2026-12-16'},{tradeDate:'2026-12-16'},
  {trendEvidence:{...trendEvidence,code:'600102'}},
  {trendEvidence:{...trendEvidence,computedAt:candidateFlow.checkedAt-1}},
  {candidateFlow:{...candidateFlow,day:'2026-12-16'}},{candidateFlow:null}]){
  const html=trendDetails({...row,...patch});
  assert.doesNotMatch(html,/123,?456|东财按订单规模估算/);
  assert.match(html,/主力净额(?:<[^>]*>)*未知/);
 }
 const amountOnly=trendDetails({...row,mainInflow:0,mainPct:null,candidateFlow:{...candidateFlow,status:'amount-only'}});
 assert.match(amountOnly,/主力净额(?:<[^>]*>)*0 元/);
 assert.match(amountOnly,/来源未提供净占比/);
 const active={...row,candidateFlow:{...candidateFlow,status:'missing'},fundSource:'ths',thsNetAmt:5000,
  mainInflow:null,mainPct:null,activeNetAmt:5000,activePct:3.5,providerTimePrecision:'minute',
  providerUpdatedAt:quoteAt,providerTradeDate:poolDay,retrievedAt:quoteAt+2000,sourceTimestamp:null};
 const ths=trendDetails(active);
 for(const show of [trendDetails,poolJudgement]){
  assert.match(show(active),/3\.5%/);
  for(const patch of [{activeNetAmt:123},{providerTradeDate:'2026-12-16'},{retrievedAt:candidateFlow.checkedAt+1}]){
   const html=show({...active,...patch});assert.doesNotMatch(html,/3\.5%|5,?000 元/);
  }
 }
 assert.match(ths,/同花顺主动净买（外内盘估算，非主力净额）(?:<[^>]*>)*5,?000 元/);
 assert.match(ths,/未取得当日资金，未计分/);
 assert.match(ths,/主力净额(?:<[^>]*>)*未知/);
});
test('C03 reuses the big-money scan without mixing source meanings or restoring late prices',()=>{
 const {bigMoneySnapshot,bigMoneyEvidence}=poolRenderers();
 const r={name:'隔离样本',code:'000001',price:8,source:'em',quoteAt,receivedAt:quoteAt+10,quoteSource:'eastmoney',
  mainInflow:5e7,mainPct:8,candidateFlow:{code:'000001',day:poolDay,quoteAt,sourceAt:quoteAt,receivedAt:quoteAt+10,
   checkedAt:evaluatedAt,scope:'base',status:'eligible',method:'vendor-order-size-estimate',source:'eastmoney',unit:'CNY'}};
 const a={day:poolDay,asOf:evaluatedAt,publishAt:evaluatedAt+300,shortlisted:2,expiredOrWithdrawn:1,flowStatus:{eligible:2,unverified:1}};
 const snapshot=(row,extra={})=>({bigMoney:{source:row.source,items:[row],fundsReview:{...a,...extra}}});
 const data=snapshot(r),html=bigMoneyEvidence(data);
 assert.match(html,/东财按订单规模估算/);assert.match(html,/排名不完整/);assert.match(html,/50,000,000 元/);
 assert.equal(bigMoneySnapshot(data).rows[0].canNotify,false);assert.equal(bigMoneySnapshot(data).rows[0].canTrade,false);
 assert.equal(bigMoneySnapshot({...data,snapshotFieldDays:{bigMoney:'20261216'}}),null);
 assert.match(bigMoneyEvidence({}),/无法判断入池数量/);
 for(const row of [{...r,quoteAt:quoteAt-1},{...r,sourceConflict:true},{...r,candidateFlow:{...r.candidateFlow,sourceAt:null}},
  {...r,source:'ths'},{...r,source:'none'}]){
  assert.equal(bigMoneySnapshot(snapshot(row)).rows.length,0);
  assert.doesNotMatch(bigMoneyEvidence(snapshot(row)),/50,000,000 元/);
 }
 const active={...r,source:'ths',mainInflow:null,mainPct:null,candidateFlow:null,fundsMethod:'vendor-active-order-estimate',
  providerTradeDate:poolDay,providerUpdatedAt:quoteAt,sourceTimestamp:null,retrievedAt:quoteAt+50,activeNetAmt:3e7,activePct:9};
 const activeData=snapshot(active,{flowStatus:{missing:3}});
 assert.match(bigMoneyEvidence(activeData),/30,000,000 元/);
 assert.equal(bigMoneySnapshot(snapshot({...active,providerUpdatedAt:quoteAt-180000})).rows.length,0);
});
test('selected daily bar binds EM archived measures to the same TX receipt and independent calculation',async()=>{
 const ui=fs.readFileSync(require.resolve('../public/nova/muse-live.js'),'utf8');
 const select={replaceChildren(){},add(){}},body={},code='000586',date='2026-12-16';
 const bar={date,close:10,low:9,open:9,high:10,volumeShares:1e7,volumeStatus:'reported',periodComplete:true,
  amountYuan:null,amountStatus:'estimate',turnover:null};
 const receipt={source:'tx',receivedAt:Date.parse('2026-12-17T17:39:47+08:00')};
 const m={source:'eastmoney',scope:'eastmoney-limit-up-pool',historySource:'tx',code,tradeDate:date,
  price:10,volumeShares:1e7,floatCapYuan:5e9,reportedTurnover:2,turnover:2,turnoverUnit:'percent',amountUnit:'CNY',amountYuan:99e6,
  historyReceivedAt:receipt.receivedAt,receivedAt:Date.parse(date+'T16:00:00+08:00'),availableAt:receipt.receivedAt,
  checkedAt:receipt.receivedAt+1000,canTrade:false,canNotify:false,canTrain:false,retrospective:true};
 const original={ok:true,code,historySource:receipt.source,historyReceivedAt:receipt.receivedAt,priceBasis:'qfq',asOf:date,focusBar:{...bar},focus:{date,brief:'日线'}};
 const ctx={$:s=>({'#focusDate':select,'#focusBody':body})[s],Option:class{},request:1,
  dateOf:v=>v,text:String,num:String,kv:JSON.stringify,stamp:String,Date:class extends Date{static now(){return receipt.receivedAt+1000}}};
 vm.runInNewContext(ui.slice(ui.indexOf('let focusTurn='),ui.indexOf('function wireTrackingArchive(')),ctx);
 ctx.wireHistory(code,[bar],'shares',receipt);select.value=date;
 const show=async patch=>{ctx.api=async()=>({...original,poolMeasures:{...m,...patch}});await select.onchange();return body.innerHTML;};
 const html=await show({});assert.match(html,/东财归档实报成交额/);assert.match(html,/东财归档换手率/);assert.match(html,/99000000/);
 for(const bad of [{code:'000001'},{tradeDate:'2026-12-15'},{historyReceivedAt:m.historyReceivedAt+1},
  {checkedAt:m.checkedAt+1},{volumeShares:1e5},{amountUnit:'USD'},{reportedTurnover:5},{canNotify:true}]){
  assert.doesNotMatch(await show(bad),/东财归档换手率|99000000/);
 }
 assert.equal(bar.turnover,null);assert.equal(bar.amountYuan,null);
});

function selectedDailyReviewFixture(){
 const ui=fs.readFileSync(require.resolve('../public/nova/muse-live.js'),'utf8');
 const select={replaceChildren(){},add(){}},body={set textContent(value){this.innerHTML=value}},code='000586',date='2026-12-16';
 const bar={date,close:10,low:9,open:9,high:10,volumeShares:1e7,volumeStatus:'reported',periodComplete:true,
  amountYuan:null,amountStatus:'estimate',turnover:null};
 const receipt={source:'tx',receivedAt:Date.parse('2026-12-17T17:39:47+08:00')};
 const close=Date.parse(date+'T15:00:00+08:00'),now=receipt.receivedAt+2000;
 const review={source:'ashareapi',scope:'historical-research',code,tradeDate:date,historyReceivedAt:receipt.receivedAt,
  receivedAt:receipt.receivedAt+1000,volumeBasis:'lots',turnover:1.23,turnoverStatus:'reported',amountStatus:'unchecked',
  canTrade:false,canNotify:false,canTrain:false};
 const original={ok:true,code,historySource:receipt.source,historyReceivedAt:receipt.receivedAt,priceBasis:'qfq',asOf:date,
  focusBar:{...bar},focus:{date,brief:'原日线简析'}};
 const pool={source:'eastmoney',scope:'eastmoney-limit-up-pool',historySource:'tx',code,tradeDate:date,
  price:10,volumeShares:1e7,floatCapYuan:5e9,reportedTurnover:2,turnover:2,turnoverUnit:'percent',amountUnit:'CNY',amountYuan:99e6,
  historyReceivedAt:receipt.receivedAt,receivedAt:close+1000,availableAt:receipt.receivedAt,
  checkedAt:receipt.receivedAt+1000,canTrade:false,canNotify:false,canTrain:false,retrospective:true};
 const urls=[];
 const ctx={$:s=>({'#focusDate':select,'#focusBody':body})[s],Option:class{},request:1,detailQuote:null,
  dateOf:v=>v,text:String,num:(v,unit='')=>v==null?'未知':v+unit,kv:JSON.stringify,stamp:String,
  Date:class extends Date{static now(){return now}}};
 vm.runInNewContext(ui.slice(ui.indexOf('let focusTurn='),ui.indexOf('function wireTrackingArchive(')),ctx);
 ctx.wireHistory(code,[bar,{...bar,date:'2026-12-15'}],'shares',receipt);
 const show=async(patch={},response={},day=date)=>{
  select.value=day;ctx.api=async url=>{urls.push(url);return {...original,dailyReview:{...review,...patch},...response}};
  await select.onchange();return body.innerHTML;
 };
 return {bar,close,code,date,now,original,pool,review,show,urls};
}

test('selected daily review keeps candidate turnover, units and conflicting archive amount traceable',async()=>{
 const {bar,code,date,pool,review,show,urls}=selectedDailyReviewFixture();
 const html=await show({price:123456789,volumeShares:123456789,amountYuan:123456789});
 assert.match(html,/data-supplement-review/);
 assert.match(html,/日线换手率","未知/);
 assert.match(html,/候选来源实报换手率","1\.23%/);
 assert.ok(html.includes(date)&&html.includes(String(review.receivedAt)));
 assert.match(html,/文档标为股，观察值以手计（不采纳成交量）/);
 assert.match(html,/多个上游，来源是否独立待核实/);
 assert.doesNotMatch(html,/123456789/);
 assert.deepEqual(urls,['/api/kline-marks?code='+code+'&date='+date]);
 const diff=await show({amountStatus:'different',turnoverStatus:'different',turnover:null,volumeBasis:'shares'},{poolMeasures:pool});
 assert.match(diff,/东财归档实报成交额（待核对）","99000000 元/);
 assert.match(diff,/东财归档换手率","2%/);
 assert.match(diff,/换手率核对","与原值不同，待核对/);
 assert.match(diff,/观察值以股计（不采纳成交量）/);
 assert.match(diff,/暂不计入已核实数据/);
 assert.equal(bar.turnover,null);assert.equal(bar.amountYuan,null);
 const zero=await show({turnover:0,turnoverStatus:'check'});
 assert.match(zero,/候选来源实报换手率","0%/);
});

test('selected daily review rejects mismatched and incomplete candidate receipts',async()=>{
 const {close,now,original,review,show}=selectedDailyReviewFixture();
 for(const bad of [{code:'000001'},{tradeDate:'2026-12-15'},{historyReceivedAt:review.historyReceivedAt+1},
  {receivedAt:close-1},{receivedAt:now+1},{receivedAt:null},{source:'eastmoney'},{scope:'live'},
  {volumeBasis:'unknown'},{turnover:'1.23'},{turnover:-1},{turnover:null},{turnoverStatus:'approved'},
  {turnoverStatus:['reported']},{turnoverStatus:'missing'},{turnoverStatus:'different'},{amountStatus:'confirmed'},
  {canTrade:true},{canNotify:true},{canTrain:undefined}]){
  assert.doesNotMatch(await show(bad),/data-supplement-review/);
 }
 assert.doesNotMatch(await show({}, {focusBar:{...original.focusBar,close:11}}),/data-supplement-review/);
 assert.doesNotMatch(await show({}, {historyReceivedAt:review.historyReceivedAt+1}),/data-supplement-review/);
 assert.match(await show({turnover:null,turnoverStatus:'missing'}),/候选来源未报/);
 assert.doesNotMatch(await show({}, {},'2026-12-15'),/data-supplement-review/);
});

function closeMeasuresFixture(barPatch={},code='000586'){
 const date='2026-12-16',otherDay='2026-12-15';
 const closeAt=Date.parse(date+'T15:00:00+08:00');
 const receipt={source:'tx',receivedAt:closeAt+600000};
 const bar={date,close:10,low:9,open:9,high:10,volumeShares:1e7,volumeStatus:'reported',periodComplete:true,
  amountYuan:null,amount:98234567,amountStatus:'estimate',turnover:null,...barPatch};
 const measures={source:'tencent',scope:'market-close',historySource:'tx',code,tradeDate:date,
  price:10,volumeShares:1e7,floatCapYuan:5e9,turnover:2.004,recomputedTurnover:2,turnoverStatus:'consistent',
  turnoverUnit:'percent',amountUnit:'CNY',amountYuan:99e6,amountStatus:'within',
  quoteAt:closeAt+700000,receivedAt:closeAt+710000,publishedAt:closeAt+720000,historyReceivedAt:receipt.receivedAt,
  availableAt:closeAt+720000,checkedAt:closeAt+730000,quoteRecordId:'a'.repeat(64),snapshotVersion:'b'.repeat(64),
  canTrade:false,canNotify:false,canTrain:false,retrospective:true};
 const original={ok:true,code,historySource:receipt.source,historyReceivedAt:receipt.receivedAt,priceBasis:'qfq',asOf:date,
  focusBar:{...bar},focus:{date,brief:'原日线简析'}};
 const ui=fs.readFileSync(require.resolve('../public/nova/muse-live.js'),'utf8');
 const select={replaceChildren(){},add(){}},body={},urls=[];
 const ctx={...require('../public/nova/exchange-turnover.mjs'),$:selector=>({'#focusDate':select,'#focusBody':body})[selector],Option:class{},request:1,
  dateOf:v=>v,text:String,num:(v,unit='')=>v==null?'未知':v+unit,kv:JSON.stringify,stamp:String,
  Date:class extends Date{static now(){return measures.checkedAt}}};
 vm.runInNewContext(ui.slice(ui.indexOf('let focusTurn='),ui.indexOf('function wireTrackingArchive(')),ctx);
 ctx.wireHistory(code,[bar,{...bar,date:otherDay}],'shares',receipt);
 const show=async(patch={},response={},day=date)=>{
  select.value=day;ctx.api=async url=>{urls.push(url);return {...original,closeMeasures:{...measures,...patch},...response}};
  await select.onchange();return body.innerHTML;
 };
 return {bar,closeAt,code,date,measures,original,otherDay,show,urls};
}

test('selected daily close measures distinguish Tencent reports, same-source checks and absent values',async()=>{
 const {bar,code,date,measures,show,urls}=closeMeasuresFixture();
 const html=await show();
 assert.match(html,/data-close-measures/);
 assert.match(html,/原日线简析/);
 assert.match(html,/日线实际成交额","未知/);
 assert.match(html,/日线换手率","未知/);
 assert.match(html,/腾讯实报成交额","99000000 元/);
 assert.match(html,/按日内高低价折算的区间内/);
 assert.match(html,/腾讯实报换手率","2\.004%/);
 assert.match(html,/复算换手率","2\.00%/);
 assert.match(html,/保留两位小数一致/);
 assert.match(html,/同源对照，独立验证尚缺/);
 assert.match(html,/仅供盘后复盘/);
 assert.doesNotMatch(html,/98234567/);
 for(const key of ['quoteAt','receivedAt','publishedAt','historyReceivedAt','availableAt','checkedAt','quoteRecordId','snapshotVersion']){
  assert.ok(html.includes(String(measures[key])),key);
 }
 assert.deepEqual(urls,['/api/kline-marks?code='+code+'&date='+date]);
 const diff=await show({amountYuan:98700000,amountStatus:'different',turnover:2.1,turnoverStatus:'different'});
 assert.match(diff,/腾讯实报成交额","98700000 元/);
 assert.match(diff,/与日线实报不同，待核对/);
 assert.match(diff,/腾讯实报换手率","2\.1%/);
 assert.match(diff,/实报与复算值或日线实报不同，待核对/);
 const unknown=await show({amountYuan:0,amountStatus:'review',turnover:0,turnoverStatus:'unknown',floatCapYuan:null,recomputedTurnover:null});
 assert.match(unknown,/腾讯实报成交额","0 元/);
 assert.match(unknown,/超出折算区间，待核对/);
 assert.match(unknown,/腾讯实报换手率","0%/);
 assert.match(unknown,/缺少复算依据，待核对/);
 const missing=await show({amountYuan:null,amountStatus:'missing',turnover:null,turnoverStatus:'missing'});
 assert.match(missing,/来源未提供实报金额/);
 assert.match(missing,/来源未提供实报换手率/);
 assert.equal(bar.turnover,null);
 assert.equal(bar.amountYuan,null);
});

test('selected daily close measures reject mismatched or untraceable evidence',async()=>{
 const {closeAt,measures,original,otherDay,show}=closeMeasuresFixture();
 for(const patch of [{code:'000585'},{tradeDate:otherDay},{source:'eastmoney'},{scope:'live'},{historySource:'tencent'},
  {historyReceivedAt:closeAt+599999},{quoteAt:closeAt-1},{receivedAt:measures.quoteAt-1},
  {publishedAt:measures.receivedAt-1},{availableAt:measures.availableAt+1},{checkedAt:measures.availableAt-1},
  {checkedAt:measures.checkedAt+1},{quoteRecordId:'bad'},{snapshotVersion:null},{price:11},{volumeShares:123},
  {amountUnit:'USD'},{amountYuan:null},{turnoverUnit:'basis-point'},{turnover:2.01},{recomputedTurnover:0},
  {retrospective:false},{canTrade:true},{canTrain:true},{canNotify:undefined}]){
  assert.doesNotMatch(await show(patch),/data-close-measures/,JSON.stringify(patch));
 }
 assert.doesNotMatch(await show({}, {focusBar:{...original.focusBar,amountStatus:'reported'}}),/data-close-measures/);
 assert.doesNotMatch(await show({}, {closeMeasures:undefined}),/data-close-measures/);
 assert.doesNotMatch(await show({}, {},otherDay),/data-close-measures/);
 for(const barPatch of [{periodComplete:false},{volumeStatus:'unknown'}]){
  assert.doesNotMatch(await closeMeasuresFixture(barPatch).show(),/data-close-measures/);
 }
});

test('selected close rechecks claimed range and daily conflicts in the browser without discarding a good sibling',async()=>{
 const {show}=closeMeasuresFixture();
 for(const amountYuan of [0,1,5000,9e7-0.01,1e8+0.01,99999999.999]){
  const html=await show({amountYuan});
  assert.doesNotMatch(html,/实报金额在按日内高低价折算的区间内/);
  assert.match(html,/成交额核对结果与当前日线不符，待核对/);
  assert.match(html,/与复算值保留两位小数一致/);
 }
 for(const boundary of [9e7,1e8])assert.match(await show({amountYuan:boundary}),/实报金额在按日内高低价折算的区间内/);
 const both=await closeMeasuresFixture({amountYuan:98e6,amountStatus:'reported',turnover:2.01}).show();
 assert.doesNotMatch(both,/实报金额在按日内高低价折算的区间内|与复算值保留两位小数一致/);
 assert.match(both,/换手核对结果与当前日线不符，待核对/);
 const zero=await closeMeasuresFixture({turnover:0}).show();
 assert.match(zero,/换手核对结果与当前日线不符，待核对/);
 assert.match(zero,/实报金额在按日内高低价折算的区间内/);
});

function selectedExchangeTurnover(){
 const {code,date,closeAt,measures,show,otherDay}=closeMeasuresFixture();
 const exchange={code,tradeDate:date,source:'szse',scope:'szse-a-share-list',sourceHash:'c'.repeat(64),
  receivedAt:closeAt-1,availableAt:measures.availableAt,floatShares:1600000000,volumeShares:measures.volumeShares,
  recomputedTurnover:0.63,comparison:'consistent',canTrade:false,canTrain:false,canNotify:false};
 const render=(patch={},quote={})=>show({turnover:0.63,turnoverStatus:'different',exchangeTurnover:{...exchange,...patch},...quote});
 return {exchange,measures,otherDay,render};
}

test('selected close reports the exchange float-share calculation beside the original Tencent comparison',async()=>{
 const {exchange,measures,render}=selectedExchangeTurnover();
 const html=await render();
 assert.match(html,/实报与复算值或日线实报不同，待核对/);
 const panel=html.slice(html.indexOf('<div data-szse-turnover>'));
 assert.match(panel,/深交所名册 · 流通股本复算/);
 assert.match(panel,/名册 A 股流通股本","1600000000 股/);
 assert.match(panel,/腾讯成交股数","10000000 股/);
 assert.match(panel,/按流通股本复算换手率","0\.63%/);
 assert.match(panel,/与腾讯原报保留两位小数一致/);
 assert.match(panel,/股本口径是否等价尚待核实，仅供盘后复盘/);
 assert.ok(panel.includes(String(exchange.receivedAt)));
 assert.ok(panel.includes(String(exchange.availableAt)));
 assert.ok(panel.includes(exchange.sourceHash));
 const delayed=measures.availableAt+1;
 const different=await render({receivedAt:delayed,availableAt:delayed,comparison:'different'},{turnover:0.64});
 assert.match(different,/与腾讯原报不同，待核对/);
 assert.match(different,new RegExp('证据首次可知","'+delayed+'"'));
 const missing=await render({comparison:'missing'},{turnover:null,turnoverStatus:'missing'});
 assert.match(missing,/缺少可比的腾讯原报/);
 assert.match(missing,/按流通股本复算换手率","0\.63%/);
});

test('selected close omits unbound exchange evidence and retains the Tencent evidence',async()=>{
 const {exchange,measures,otherDay,render}=selectedExchangeTurnover();
 for(const patch of [{code:'000585'},{tradeDate:otherDay},{source:'tencent'},{scope:'market-close'},
  {sourceHash:'invalid'},{sourceHash:'C'.repeat(64)},{receivedAt:Date.parse(otherDay+'T23:59:59.999+08:00')},
  {receivedAt:measures.checkedAt+1},{availableAt:exchange.availableAt+1},{floatShares:0},{floatShares:1.5},
  {floatShares:Number.MAX_SAFE_INTEGER+1},{volumeShares:exchange.volumeShares+1},{recomputedTurnover:0.625},
  {recomputedTurnover:0.62},{comparison:'different'},{comparison:'missing'},{canTrade:true},{canTrain:undefined},{canNotify:true}]){
  const html=await render(patch);
  assert.doesNotMatch(html,/data-szse-turnover/,JSON.stringify(patch));
  assert.match(html,/data-close-measures/);
 }
 assert.doesNotMatch(await render({}, {exchangeTurnover:undefined}),/data-szse-turnover/);
});

test('C05 search distinguishes receipt time, original time, missing stock, restricted observations and real zero',()=>{
 const ui=fs.readFileSync(require.resolve('../public/nova/muse-live.js'),'utf8');
 const read=vm.runInNewContext([
  ...ui.split('\n').filter(line=>['const main=','const stamp=','const text='].some(prefix=>line.startsWith(prefix))),
  ui.slice(ui.indexOf('function observationStatus('),ui.indexOf('async function renderSearch(')),
  'searchObservation'].join('\n'),{$:()=>null,esc:String});
 const code='000586',quoteAt=Date.parse('2026-12-18T15:00:00+08:00');
 const q={code,price:12,pct:0,quoteAt,quoteSource:'tencent',receivedAt:quoteAt+4500,
   quoteStatus:'stale',missingReason:'stale-original-time',priceBasis:'unadjusted'};
 const label=read({code,currentQuote:q});
 for(const part of ['12 元','0%','原时点观察 · tencent · 2026-12-18 15:00:00','接收 2026-12-18 15:00:04','已超出实时有效期'])assert.ok(label.includes(part));
 assert.match(read({code,currentQuote:{...q,quoteStatus:'unknown',missingReason:'observation-only-source'}}),/原始记录仅供观察/);
 for(const other of [null,{...q,code:'002045'}])assert.equal(read({code,price:12,currentQuote:other}),'暂无有效报价 · 缺同股记录');
 assert.doesNotMatch(read({code,price:10,currentQuote:q}),/12 元|0%/);
});

test('C02 BSE count keeps every contributing roster page separate and fails closed on mixed provenance',()=>{
 const {turnoverDetails}=require('../public/nova/exchange-turnover.mjs');
 const day='2026-12-21',at=Date.parse(day+'T16:00:00+08:00');
 const pages=[{sourceHash:'a'.repeat(64),receivedAt:at-10},{sourceHash:'b'.repeat(64),receivedAt:at-2}];
 const sample={source:'bse',scope:'bse-listed-company',tradeDate:day,sourceHash:null,pages,receivedAt:at-2,
  availableAt:at,observed:4,consistent:2,different:1,zeroVolume:1,unavailable:0};
 const listing={day,listed:4,identity:{verifiedMembership:true},receivedAt:at-1};
 function read(patch={},options={},now=at){
  return turnoverDetails({marketClock:{day,trading:false},exchangeListing:{...listing,quotes:{
   batchAt:at,evaluatedAt:at,measurements:[{provider:'tencent',dated:4,bseTurnover:{...sample,...patch}}]}},...options},now);
 }
 const nextOpenAt=Date.parse('2026-12-22T09:15:00+08:00');
 const marketClock={trading:false,day:'2026-12-22',nextOpenAt};
 const closeSession={archiveOnlyRead:true,day};
 assert.match(read({},{marketClock,closeSession},nextOpenAt-1),/data-bse-summary/);
 for(const invalid of [null,{day},{...closeSession,day:'2026-12-18'}])
  assert.equal(read({},{marketClock,closeSession:invalid},nextOpenAt-1),'');
 for(const until of [undefined,NaN,nextOpenAt])
  assert.equal(read({},{marketClock:{...marketClock,nextOpenAt:until},closeSession},nextOpenAt),'');
 assert.equal(read({},{marketClock:{...marketClock,trading:true},closeSession},nextOpenAt-1),'');
 const html=read();
 assert.match(html,/data-bse-summary/);
 for(const page of pages)assert.ok(html.includes(page.sourceHash));
 for(const patch of [{pages:[]},{pages:[pages[0],pages[0]]},{sourceHash:pages[0].sourceHash},
  {scope:'szse-a-share-list'},{receivedAt:at},{pages:[pages[0],{...pages[1],sourceHash:'<tag>'}]},
  {observed:5},{tradeDate:'2026-12-18'},{availableAt:at+1}])assert.equal(read(patch),'');
 assert.equal(read({},{marketClock:{day,trading:true}}),'');
});

test('C06 BSE capital cannot be relabeled as Shenzhen, divided by lots or rounded to match a wrong result',async()=>{
 const {code,date,closeAt,measures,show}=closeMeasuresFixture({},'920000');
 const capital={code,tradeDate:date,source:'bse',scope:'bse-listed-company',sourceHash:'a'.repeat(64),
  receivedAt:closeAt-1,availableAt:measures.availableAt,floatShares:1600000000,volumeShares:measures.volumeShares,
  recomputedTurnover:0.63,comparison:'different',canTrade:false,canTrain:false,canNotify:false};
 const render=patch=>show({exchangeTurnover:{...capital,...patch}});
 const html=await render({});
 assert.match(html,/data-bse-turnover/);
 assert.match(html,/北交所名册 · 流通股本复算/);
 assert.match(html,/与腾讯原报不同，待核对/);
 for(const patch of [{source:'szse',scope:'szse-a-share-list'},{volumeShares:100000},{comparison:'consistent'},
  {recomputedTurnover:0.625},{floatShares:0}])assert.doesNotMatch(await render(patch),/data-bse-turnover/);
});

test('C06 chart turnover is bound to the Tencent daily version, closing price, volume and page',()=>{
 const {focusTurnoverText}=require('../public/nova/exchange-turnover.mjs');
 const {code,date,measures:m,bar,closeAt}=closeMeasuresFixture({},'920000');
 const quality={securityIdentity:'matched',source:'tx',receivedAt:m.historyReceivedAt};
 m.exchangeTurnover={code,tradeDate:date,source:'bse',scope:'bse-listed-company',sourceHash:'a'.repeat(64),
  receivedAt:closeAt-5,availableAt:m.availableAt,floatShares:1600000000,volumeShares:m.volumeShares,
  recomputedTurnover:0.63,comparison:'different',canTrade:false,canTrain:false,canNotify:false};
 const text=(patch={},q={})=>focusTurnoverText({...m,...patch},code,bar,{...quality,...q},m.checkedAt);
 assert.match(text(),/北交所流通股本 1600000000 股，复算换手率 0.63%，与腾讯原报不同/);
 for(const patch of [{code:'920001'},{price:11},{volumeShares:1},{snapshotVersion:null},{canTrain:true},
  {receivedAt:closeAt-1},{checkedAt:m.checkedAt+1},{exchangeTurnover:null}])assert.equal(text(patch),'');
 assert.equal(text({},{receivedAt:quality.receivedAt-1}),'');
 assert.equal(text({},{securityIdentity:'unknown'}),'');
});

test('WB04 Muse consumes the committed governance projection without granting live authority',()=>{
 const day='2026-12-17',at=Date.parse(day+'T10:00:00+08:00');
 const quoteGovernance={schemaVersion:1,status:'projected',snapshotVersion:'governance-receipt',complete:false,dispatchStatus:'not-dispatched',
  coverage:{denominator:2,covered:1,missing:1,invalid:0,conflictCount:1,undispatched:true},
  observationStates:{observed:1,stale:1,unknown:0},duplicateRows:0,
  normalized:{unresolvedUpstream:0,missingFields:{price:0,volume:1,turnover:0,upRatio:0,speed:2}},
  consistency:{batches:[{conflicts:[]}],inconsistentBatches:0}};
 const a={snapshotVersion:'governance-receipt',publishedAt:at,startedAt:at-1000,
  listings:{day,expected:2,covered:1,missing:1,receivedAt:at-2000},quoteGovernance};
 const html=batchReceiptReadout(a)();
 assert.match(html,/id="quoteGovernance"/);assert.match(html,/未完整认证/);
 matchReceipt(html,'发布时有效观察','1');matchReceipt(html,'发布时未覆盖','1');
 matchReceipt(html,'来源或价格冲突','1');matchReceipt(html,'主源回执','主源未派发');
 assert.match(html,/volume 1 · speed 2/);assert.match(html,/不补零/);assert.match(html,/不是独立行情、实时交易或最终成交量认证/);
 const without={...a};delete without.quoteGovernance;
 assert.match(batchReceiptReadout(without)(),/本次发布未提供规范行情投影/);
 const fallback=batchReceiptReadout(without,'2026-12-17',undefined,quoteGovernance)();
 assert.match(fallback,/id="quoteGovernance"/);matchReceipt(fallback,'发布时有效观察','1');
 const mismatched={...quoteGovernance,snapshotVersion:'other-receipt'};
 assert.match(batchReceiptReadout(without,'2026-12-17',undefined,mismatched)(),/本次发布未提供规范行情投影/);
 const orphan=batchReceiptReadout(null,'2026-12-17',undefined,quoteGovernance)();
 assert.match(orphan,/未取得本交易日对应版本的发布回执/);assert.match(orphan,/id="quoteGovernance"/);
 matchReceipt(orphan,'发布时有效观察','1');
});

test('MD13 same-stock detail uses a real batch intersection and refuses inconsistent nested counts',()=>{
 const {createMarketBatchEvidence}=require('../src/core/market-batch-evidence');
 const day='2026-12-17',at=Date.parse(day+'T10:10:00+08:00');
 const stage=createMarketBatchEvidence({clock:()=>at,active:()=>true,candidates:()=>[],prior:()=>null,
  readFunds:()=>null,readHistory:()=>new Map(),sessionAt:()=>({day:'20261217',openDay:true})});
 const rows=[{},{volume:0,amount:0},{turnover:null},{volume:null},{amount:null}].map((extra,i)=>({
  code:String(600000+i),quoteSource:'eastmoney',quoteAt:at,receivedAt:at,priceBasis:'unadjusted',price:10,
  pct:1,speed:0,volume:100,volumeUnit:'lots',amount:100000,amountUnit:'CNY',amountMethod:'reported',turnover:3,...extra}));
 const roster={day,receivedAt:at-1,codes:new Set([...rows.map(q=>q.code),'600005']),sha256:'b'.repeat(64)};
 const a=stage.commit(rows,'a'.repeat(64),at,roster).result;
 const html=batchReceiptReadout(a)();
 matchReceipt(html,'同股价格与成交量 / 名册','4 / 6');
 matchReceipt(html,'其中成交量为零','1');
 matchReceipt(html,'有成交且有报送金额','2');
 matchReceipt(html,'其中有报送换手率','1');
 matchReceipt(html,'量价、金额及换手率齐备','1');
 assert.match(html,/流通股本独立复算另列/);
 for(const change of [x=>x.speedCoverage.sameStock.withTurnover=4,x=>x.speedCoverage.sameStock.zeroVolume=-1,
   x=>x.speedCoverage.providers[0].sameStock.withAmount=0,x=>x.speedCoverage.byField.volume.usable=1,
   x=>x.rosterSha256='missing',x=>x.captureSession.status='crossed',x=>delete x.speedCoverage.sameStock]){
  const b=structuredClone(a);
  change(b);
  const detail=batchReceiptReadout(b)();
  assert.match(detail,/同股量价覆盖待核/);
  assert.doesNotMatch(detail,/同股价格与成交量/);
 }
 assert.doesNotMatch(batchReceiptReadout(a,'2026-12-18')(),/同股价格与成交量/);
});

test('MD15 survey and quote detail agree on request, gap, recovery and unverified upstream independence',async()=>{
 const {batchCoverage}=await import('../public/nova/market-batch-timing.mjs');
 const day='2026-12-17',at=Date.parse(day+'T10:00:00+08:00');
 const a={publishedAt:at,startedAt:at-1000,snapshotVersion:'a'.repeat(64),rosterSha256:'b'.repeat(64),
  listings:{day,expected:10,receivedAt:at-2000,covered:10,missing:0},
  captureSession:{status:'continuous',startWindow:'morning-continuous-window',endWindow:'morning-continuous-window'},
  rosterQuality:{absent:0,duplicate:0,outside:0,conflict:0},sourceComparison:{outcome:'returned',returned:7,absent:3},
  base10m:{expected:10,eligible:10,expired:0,unverified:0,maxAgeMs:600000,checkedAt:at,primaryEligible:6,backupRecovered:4,
   backupAudit:{requested:4,alreadyCovered:0,recoveredAbsent:3,recoveredIncomplete:1,verifiedIndependent:false,netIndependent:null}},
  cadence:{baseMs:600000,focusMs:5000,focusMaxGapMs:10000,instantMaxAgeMs:15000,withinBudget:true,elapsedMs:1000}};
 const read=()=>batchReceiptReadout(a)();
 matchReceipt(read(),'备用实际补回','4');
 matchReceipt(read(),'补回主源缺报','3');
 matchReceipt(read(),'补回主源不完整报价','1');
 assert.match(read(),/上游独立性未核，独立净补回未知/);
 assert.match(batchCoverage(a,day),/备源补回 4 .*可核请求 4 .*上游独立性未核/);
 const saved=a.base10m.backupAudit;
 for(const patch of [{recoveredAbsent:4},{requested:3},{requested:-1},{alreadyCovered:1},
   {netIndependent:4},{verifiedIndependent:true},{recoveredIncomplete:'1'}]){
  a.base10m.backupAudit={...saved,...patch};
  assert.match(read(),/备用请求与补回明细待核/);
  matchReceipt(read(),'备用实际补回','未知');
  assert.doesNotMatch(batchCoverage(a,day),/备源补回/);
 }
});

test('MD02 source details distinguish board observations, missing fields, explicit lack of verified fields and zero',()=>{
 const day='2026-12-18',at=Date.parse(day+'T10:00:00+08:00');
 const byBoard={'沪市主板':5,'科创板':3,'深市主板':6,'创业板':4,'北交所':2};
 const sha256='c'.repeat(64);
 const boardCoverage={scope:'cn-a-share-observations',day,batchAt:at,rosterSha256:sha256,
  rows:Object.entries(byBoard).map(([board,listed],i)=>({board,listed,exchange:['SSE','SSE','SZSE','SZSE','BSE'][i],
   dated:1,withVolume:1,zeroVolume:0,withAmount:1,withTurnover:1}))};
 const source={provider:'tencent',dated:5,earliest:at,latest:at,fields:{},boardCoverage,
   screeningFields:{speed:{present:0,zero:1,missing:1,noVerifiedField:3,invalid:0,unverified:0,notEligible:0}},
   screeningAttribution:{speed:{native:0,supplemented:1}}};
 const quotes={batchAt:at,evaluatedAt:at+2000,dated:5,measurements:[source]};
 const listing={day,receivedAt:at,sha256,listed:20,byBoard,identity:{verifiedMembership:true},quotes};
 const read=()=>rosterReadout({exchangeListing:listing,marketClock:{day}}).measurements();
 const html=read();
 assert.match(html,/沪深北 A 股 · 按板块核对/);
 matchReceipt(html,'同日报价 / 板块名册','1 / 5');
 assert.match(html,/来源涨速 · 初筛可核 1 \/ 5/);
 matchReceipt(html,'来源原报','0');
 matchReceipt(html,'同刻另笔补入（东财）','1');
 matchReceipt(html,'当前接口无已核字段','3');
 matchReceipt(html,'其中零值','1');
 for(const change of [b=>b.rows[0].dated=2,b=>b.rows[0].board='北交所',b=>b.rows[0].exchange='SZSE',
  b=>b.rows[0].withVolume=0,b=>b.rows[0].withAmount=-1,b=>b.batchAt=at-1,b=>b.rosterSha256='e'.repeat(64)]){
  const b=structuredClone(boardCoverage);change(b);source.boardCoverage=b;
  assert.doesNotMatch(read(),/同日报价 \/ 板块名册/);
  assert.match(read(),/来源与交易所名册未能逐项核对/);
 }
 source.screeningAttribution.speed.native=1;
 assert.doesNotMatch(read(),/来源涨速 · 初筛可核/);
});
