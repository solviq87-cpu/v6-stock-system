'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const ui=fs.readFileSync(require.resolve('../public/nova/muse-live.js'),'utf8');
const chart=fs.readFileSync(require.resolve('../public/nova/muse-charts.js'),'utf8');
const at=Date.parse('2026-12-17T14:30:00+08:00');
const availability={unavailable:0,notDispatched:0,withheld:0,blockedByDispute:0,consecutiveUnavailable:0};
const observation={batches:2,asOf:at,requested:10,inWindow:3,conflict:2,staleAtReceipt:1,expiredWaiting:1,
 invalid:1,noRow:2,consecutiveEmpty:0,coveragePct:30,...availability};

async function render(focusQuotes,patch={}){
 const response={ok:true,at,ts:new Date(at).toISOString(),backoff:{focusQuotes,
  marketRequests:Object.keys(focusQuotes).map(provider=>({provider}))}};
 Object.assign(response,patch);
 const {focusReceipt,comparisonReceipt}=await import('../public/nova/focus-receipt.mjs');
 const scope={focusReceipt,comparisonReceipt,document:{querySelector:()=>null},api:async()=>response};
 const slice=(s,start,end)=>s.slice(s.indexOf(start),s.indexOf(end,s.indexOf(start)));
 vm.runInNewContext(slice(chart,'var $=','function bar(')+slice(ui,'const main=','const catalog=')+
  slice(ui,'async function diagnostics(','async function identityPanel('),scope);
 const host={};
 await scope.diagnostics(host,{aborted:false});
 assert.ok(host.innerHTML,host.textContent);
 return host.innerHTML;
}

function source(html,provider){
 const start=html.indexOf('<summary>'+provider);
 assert.ok(start>=0,provider);
 return html.slice(start,html.indexOf('</details>',start));
}

function value(html,key){
 const field=[...html.matchAll(/<span>([^<]+)<\/span><b[^>]*>([^<]*)<\/b>/g)].find(([,label])=>label===key);
 assert.ok(field,key);
 return field[2];
}

test('focus receipt reports each source sample, withheld rows and cross-source disputes with the original denominators',async()=>{
 const tencent={...observation,requested:8,inWindow:1,noRow:0,invalid:0,unavailable:1,notDispatched:1,withheld:1,
  blockedByDispute:1,consecutiveEmpty:1,consecutiveUnavailable:1,coveragePct:12.5};
 const html=await render({eastmoney:observation,tencent});
 const primary=source(html,'eastmoney'),backup=source(html,'tencent');
 assert.equal(value(primary,'逻辑请求股次'),'10');
 assert.equal(value(primary,'15 秒时窗覆盖'),'30%');
 assert.equal(value(backup,'逻辑请求股次'),'8');
 assert.equal(value(backup,'可核对股次'),'5');
 assert.equal(value(backup,'15 秒时窗覆盖'),'12.5%');
 assert.equal(value(backup,'到达已过期'),'1');
 assert.equal(value(backup,'汇总等待过期'),'1');
 assert.equal(value(backup,'过期占比'),'25%');
 assert.equal(value(backup,'因争议拦下股次'),'2');
 assert.equal(value(backup,'其中因另一路争议拦下'),'1');
 assert.equal(value(backup,'争议拦下占比'),'25%');
 assert.equal(value(backup,'请求不可用股次'),'1');
 assert.equal(value(backup,'未派发股次'),'1');
 assert.equal(value(backup,'已返回但受限撤下股次'),'1');
 assert.equal(value(backup,'连续无时窗内报价批次（含不可用）'),'1');
 assert.equal(value(backup,'连续不可核批次'),'1');
 assert.match(backup,/全部逻辑请求股次为分母/);
 assert.match(backup,/腾讯仅补东财缺口[^<]*样本和批次窗各自独立/);
});

test('focus receipt shows unknown ratios without auditable responses, including on the old wire format',async()=>{
 const modern={...observation,requested:4,inWindow:0,conflict:0,staleAtReceipt:0,expiredWaiting:0,invalid:0,noRow:0,
  unavailable:2,notDispatched:1,withheld:1,consecutiveUnavailable:2,consecutiveEmpty:2,coveragePct:null};
 const old={...modern,unavailable:4,coveragePct:0};
 for(const key of ['notDispatched','withheld','blockedByDispute','consecutiveUnavailable'])delete old[key];
 const html=await render({eastmoney:modern,tencent:old});
 for(const provider of ['eastmoney','tencent']){
  const content=source(html,provider);
  assert.equal(value(content,'可核对股次'),'0');
  for(const key of ['15 秒时窗覆盖','过期占比','争议拦下占比'])assert.equal(value(content,key),'未知');
  assert.match(content,/未取得可核对的来源回执/);
 }
 for(const field of ['未派发股次','已返回但受限撤下股次']){
  assert.equal(value(source(html,'tencent'),field),'未知');
  assert.equal(value(source(html,'eastmoney'),field),'1');
 }
 const partial={...observation};delete partial.notDispatched;
 assert.match(source(await render({eastmoney:partial}),'eastmoney'),/时点或分母不一致/);
 const empty=source(await render({eastmoney:{...modern,noRow:4,unavailable:0,notDispatched:0,withheld:0,
  consecutiveUnavailable:0,coveragePct:0}}),'eastmoney');
 assert.equal(value(empty,'可核对股次'),'4');
 assert.equal(value(empty,'15 秒时窗覆盖'),'0%');
 assert.doesNotMatch(empty,/未取得可核对的来源回执/);
});

test('focus receipt rejects unreconciled counts, timestamps and the cross-source conflict subset',async()=>{
 for(const patch of [{requested:11},{notDispatched:1},{withheld:null},{blockedByDispute:3},
  {consecutiveUnavailable:1},{asOf:at+1},{coveragePct:70}]){
  const html=source(await render({tencent:{...observation,...patch}}),'tencent');
  assert.match(html,/时点或分母不一致/);
  assert.doesNotMatch(html,/因争议拦下股次|逻辑请求股次/);
 }
});

test('focus timing displays per-source receipt intervals, source advance and real zero delay',async()=>{
 const timing={eligible:3,outsideSession:0,unverified:0,withoutPrevious:1,reusedReceipt:0,abnormalOrder:0,
  received5To10:2,sourceRepeated:1,advancedReceived5To10:1,
  receivedGapMs:{count:2,min:5000,max:10000},sourceAdvanceMs:{count:1,min:5000,max:5000},receiveDelayMs:{count:1,min:0,max:0}};
 const html=await render({eastmoney:{...observation,timing:{...timing,code:'private-symbol',price:123.456}},tencent:observation});
 const primary=source(html,'eastmoney'),backup=source(html,'tencent');
 assert.equal(value(primary,'实收间隔'),'5,000–10,000 毫秒');
 assert.equal(value(primary,'实收间隔 5–10 秒'),'2');
 assert.equal(value(primary,'实收间隔超过 10 秒'),'未知');
 const mixed={...timing,received5To10:0,advancedReceived5To10:0,receivedOver10:1,receivedGapMs:{count:2,min:4991,max:11827}};
 const read=async t=>source(await render({eastmoney:{...observation,timing:t}}),'eastmoney');
 const panel=await read(mixed);
 assert.equal(value(panel,'实收间隔不足 5 秒'),'1');
 assert.equal(value(panel,'实收间隔超过 10 秒'),'1');
 assert.match(await read({...mixed,receivedOver10:0}),/收件时效样本不一致/);
 assert.equal(value(primary,'5–10 秒内且源时间推进'),'1');
 assert.equal(value(primary,'源时间重复'),'1');
 assert.equal(value(primary,'源时间推进间隔'),'5,000 毫秒');
 assert.equal(value(primary,'推进样本接收延迟'),'0 毫秒');
 assert.match(primary,/业务时效待实证/);
 assert.match(backup,/回执未提供收件时效样本/);
 assert.doesNotMatch(html,/private-symbol|123\.456/);
});

test('focus timing separates no pairs, zero advances with measured pairs, and invalid aggregates',async()=>{
 const missing={count:0,min:null,max:null};
 const timing={eligible:1,outsideSession:1,unverified:1,withoutPrevious:1,reusedReceipt:0,abnormalOrder:0,
  received5To10:0,sourceRepeated:0,advancedReceived5To10:0,receivedGapMs:missing,sourceAdvanceMs:missing,receiveDelayMs:missing};
 const content=async t=>source(await render({eastmoney:{...observation,timing:t}}),'eastmoney');
 const absent=await content(timing);
 assert.equal(value(absent,'实收间隔样本'),'0');
 assert.equal(value(absent,'实收间隔 5–10 秒'),'未知');
 assert.equal(value(absent,'源时间推进'),'未知');
 assert.equal(value(absent,'推进样本接收延迟'),'未知');
 const repeated=await content({...timing,withoutPrevious:0,sourceRepeated:1,received5To10:1,receivedGapMs:{count:1,min:5000,max:5000}});
 assert.equal(value(repeated,'源时间推进'),'0');
 assert.equal(value(repeated,'5–10 秒内且源时间推进'),'0');
 assert.equal(value(repeated,'推进样本接收延迟'),'未知');
 for(const patch of [{received5To10:1},{withoutPrevious:0},{receiveDelayMs:{count:0,min:0,max:0}},
  {advancedReceived5To10:1},{sourceAdvanceMs:{count:1,min:0,max:0}}]){
  const invalid=await content({...timing,...patch});
  assert.match(invalid,/收件时效样本不一致/);
  assert.doesNotMatch(invalid,/推进样本接收延迟/);
 }
});

test('diagnostic timestamp must belong to that receipt and false is not a delivery confirmation',async()=>{
 const ts=new Date(at).toISOString();
 const text=await render({},{notificationArchive:{receiverDeliveryCertified:false}});
 assert(text.includes(ts));assert(text.includes('未认证'));assert(text.includes('暂无财报档案'));
 for(const ts of [new Date(at-1).toISOString(),'bad',false,0,'',{}]){
  const html=await render({},{ts});
  assert(html.includes('生成时点不一致，待核对'));
 }
 assert((await render({},{ts:null})).includes('生成时点缺失'));
 assert((await render({},{at:null})).includes('生成时点缺失'));
});

test('daily guard summaries show real zero separately from absent counts and unrecorded event times',async()=>{
 const full=await render({},{dayGuard:{rebuilt:0,appended:2,lastAt:at,lastAppended:['private-value']}});
 assert.equal(value(full,'重建'),'0');assert.equal(value(full,'补入日线'),'2');
 assert.equal(value(full,'丢弃'),'未知');assert.doesNotMatch(full,/private-value/);
 for(const lastAt of [0,null,-1,at+1]){
  const x=await render({},{dayGuard:{lastAt}});
  assert.equal(value(x,'最近修正或丢弃'),'未记录');
 }
});

test('focus current period distinguishes receipt checks, last read expiry and disabled collection',async()=>{
 const timing={eligible:3,outsideSession:0,unverified:0,withoutPrevious:1,reusedReceipt:0,abnormalOrder:0,
  received5To10:2,sourceRepeated:1,advancedReceived5To10:1,
  receivedGapMs:{count:2,min:5000,max:10000},sourceAdvanceMs:{count:1,min:5000,max:5000},receiveDelayMs:{count:1,min:0,max:0}};
 const period={...observation,day:'2026-12-17',readAt:at,window:'afternoon-continuous-window',timing,
  latest:{requested:5,auditable:3,eligible15s:1},receiptDelayMs:{count:3,min:0,max:3000}};
 const show=async(p,isolated=false)=>source(await render({eastmoney:{...observation,currentSession:p}},
  {focusRuntime:{isolated,readAt:at}}),'eastmoney');
 const live=await show(period);
 assert.equal(value(live,'最近一批时效覆盖'),'20%');
 assert.equal(value(live,'15 秒时窗覆盖'),'30%');
 assert.equal(value(live,'本时段接收延迟'),'0–3,000 毫秒');
 assert.equal(value(live,'5–10 秒内且源时间推进'),'1');
 const offline=await show(null,true);
 assert.match(offline,/隔离预览已关闭定时采集/);assert.doesNotMatch(offline,/最近一批时效覆盖/);
 assert.match(await show(null),/未确认连续竞价时段/);
 assert.match(await show({...period,latest:null}),/没有可核对的最新批次/);
 for(const auditable of [0,3]){
  const html=await show({...period,latest:{requested:5,auditable,eligible15s:0}});
  assert.equal(value(html,'最近一批时效覆盖'),auditable?'0%':'未知');
 }
 for(const patch of [{noRow:1},{coveragePct:99},{day:'2026-12-16'},{readAt:at+1},{window:'morning-continuous-window'},
  {latest:{requested:3,auditable:0,eligible15s:1}},{receiptDelayMs:{count:3,min:0,max:15001}}]){
  const invalid=await show({...period,...patch});
  assert.match(invalid,/本时段时点或股次不一致/);assert.doesNotMatch(invalid,/最近一批时效覆盖/);
 }
});

test('comparison denominator uses original public verdicts, excludes unknowns and never exports codes',async()=>{
 const {fuseMultiSourcePrices}=require('../src/core/multi-source-price-consensus');
 const {publicComparisonSummary}=require('../src/core/quote-cross-check');
 const {comparisonReceipt}=await import('../public/nova/focus-receipt.mjs');
 const checks=new Map();
 const add=(code,prices)=>{
  const sources=prices.map((price,i)=>({id:['tencent','eastmoney','sina'][i],status:'fresh-unverified',
   quote:{code,exchange:'SH',currency:'CNY',adjustment:'unadjusted',status:'normal',price,previousClose:10,quoteAt:at-1000}}));
  checks.set(code,fuseMultiSourcePrices({code,now:at,sources}));
 };
 add('600519',[10]);
 assert.equal(publicComparisonSummary(checks,at).conflictPct,null);
 add('600001',[10,10]);
 add('600002',[10,10.6]);
 add('600003',[10,10,10.6]);
 add('600004',[10,10.02,10.04]);
 add('600005',[10,10]);
 checks.get('600005').sourceStatuses[1].upstreamGroup=checks.get('600005').sourceStatuses[0].upstreamGroup;
 const q=publicComparisonSummary(checks,at);
 assert.deepEqual(q,{scope:'retained-public-comparisons',retained:6,compared:4,agreement:1,partial:1,
  conflict:1,ambiguous:1,unknown:2,conflictPct:25,firstAt:at,lastAt:at});
 assert.equal(publicComparisonSummary(checks,at-1).compared,0);
 const show=patch=>comparisonReceipt({at,publicComparisons:{...q,...patch}});
 assert.equal(show({})[1].rows.at(-1)[1],'25%');
 for(const patch of [{compared:3},{conflictPct:0},{lastAt:at+1},{unknown:null}]){
  assert.match(show(patch)[1].message,/冲突率未知/);
 }
});

test('the first empty focus window has no request counters, and no invented rate',async()=>{
 const empty={batches:0,asOf:null,coveragePct:null,currentSession:null};
 const html=await render({eastmoney:empty,tencent:{...empty,requested:5}});
 assert.match(source(html,'eastmoney'),/覆盖率未知/);
 assert.doesNotMatch(source(html,'eastmoney'),/分母不一致/);
 assert.match(source(html,'tencent'),/分母不一致/);
});

test('route order at selection is distinct from the later preference and malformed reasons cannot be shown',async()=>{
 const lastRoute={selectedAt:at-1,publishedAt:at,first:'tencent',reason:'three-paired-recoveries',samePublicSample:false};
 const show=patch=>render({}, {backoff:{marketRequests:[{provider:'eastmoney'}],focusPricePreference:'eastmoney',
  focusQuotes:{eastmoney:{...observation,lastRoute:{...lastRoute,...patch}}}}});
 const ok=await show({});
 assert.equal(value(ok,'最近一批首选'),'腾讯');
 assert.equal(value(ok,'读取时建议首选'),'东方财富');
 for(const patch of [{selectedAt:at+1},{publishedAt:at-1},{reason:'insufficient-history'},{reason:'__proto__'}]){
  const bad=await show(patch);
  assert.match(bad,/首选来源待核/);assert.doesNotMatch(bad,/最近一批首选/);
 }
});

test('paired focus rounds distinguish missing quotes from unmatched source subsets',async()=>{
 const row={...observation,pairedBatches:1,pairedEmpty:1};
 const html=source(await render({eastmoney:row}),'eastmoney');
 assert.equal(value(html,'双源同名单批次'),'1');
 assert.equal(value(html,'其中两源均无时窗内报价'),'1');
 assert.match(await render({eastmoney:{...row,pairedEmpty:2}}),/分母不一致/);
});

test('C12 keeps historical service pauses separate from provider availability',async()=>{
 const {focusReceipt}=await import('../public/nova/focus-receipt.mjs');
 const circuit={probing:false,resumeAt:null,openings:0,refused:0,recoveries:0};
 const historyCircuit={...circuit,resumeAt:at+1000,openings:1,refused:9};
 const measurement={provider:'tencent',circuit,historyCircuit};
 const rows=()=>focusReceipt({at,backoff:{marketRequests:[{provider:'tencent',measurement}]}},'tencent')
   .find(x=>x.rows?.[0]?.[0]==='供应商整体')?.rows;
 assert.match(rows()[0][1],/^未熔断/);
 assert.match(rows()[1][1],/^暂停，累计熔断 1 次，拦截 9 次/);
 measurement.circuitScope='shared-provider-directory';
 const status=()=>JSON.stringify(focusReceipt({at,backoff:{marketRequests:[{provider:'tencent',measurement}]}},'tencent'));
 assert.match(status(),/共享，拦截仅计本进程/);
 measurement.historyCircuit=null;
 assert.match(status(),/共享熔断记录不可读，状态待核/);
 measurement.historyCircuit=historyCircuit;
 historyCircuit.openings=null;
 assert.equal(rows()[1][1],'待核');
 measurement.provider='eastmoney';
 assert.equal(rows(),undefined);
});
