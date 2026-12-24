import {test} from 'node:test';
import a from 'node:assert/strict';
import {radarConfirmationTime,radarDisplayClock,radarSourceRules,firstRadarOrigin,notificationReceiptLines,runtimeLogReadout,publicationProgress,scanReadout,strategyReadout,publicReadoutClocks,nextSessionReadout,createNextSessionReader} from '../public/nova/radar-receipt-view.mjs';
const d='2026-12-04',now=Date.parse(d+'T10:30:00+08:00'),at=now-1000,code='600001',target='2026-12-07',end=Date.parse(target+'T16:00:00+08:00');
const ids=['market-discovery','prior-high','small-up','flow-trend','limit-observation'].map(x=>'radar/'+x);
const rule=id=>({id,matched:1,checkedNoHit:0,notChecked:0,reusedMatched:0,reusedCheckedNoHit:1,reusedNotChecked:0,reusedUnknown:0});
const radar=()=>({day:d,asOf:now,scanReceipt:{qualified:999,received:999},scanProgress:{schemaVersion:1,day:d,scope:'original-public-radar-readout',currentDay:true,work:{status:'pending-reported',pending:3,reportedAt:at,failure:null},lastBatch:{scope:'last-public-observation-batch',received:2,qualified:2,checkedAt:now,firstQuoteAt:at,lastQuoteAt:at,spanMs:0,ruleExecution:{scope:'original-public-sub-batch-rule-execution',receivedRows:2,distinctSecurities:2,modes:{evaluated:1,reused:1,duplicate:0,'quote-blocked':0,'older-quote':0},rules:ids.map(rule)}},archive:{scope:'public-archive-observed-strategies',available:true,securitiesWithVerifiedHits:1,securitiesWithMissingEvidence:1,strategies:[{id:ids[0],version:'v1',archivedSecurities:1}]},progressPercent:null,fullMarketCertified:false,canTrade:false}});
const row=()=>({code,sourceConclusions:[{scope:'public'},{scope:'private',strategyEvidence:[{id:'private-secret'}]}],publicStrategyReview:{schemaVersion:1,scope:'original-public-journal-strategy-review',day:d,available:true,priority:'confirmed-observation',archivedRuleCount:1,currentAlignedRuleCount:1,archivedOnlyRuleCount:0,missingEvidenceCount:0,rules:[{id:ids[0],version:'v1',state:'current-source-time-aligned',quoteAt:at,source:'tencent'}],conflicts:[],independentEvidenceCount:null,combinedScore:null,probability:null,rankingModified:false,canTrade:false}});
const result=()=>({schemaVersion:1,scope:'editor-original-radar-next-session',day:d,code,asOf:end,status:'available',rows:[{rootSignalId:'a'.repeat(64),targetDay:target,calendarHash:'c'.repeat(64),status:'observed-price-change',anchor:{rootSignalId:'a'.repeat(64),code,day:d,priceBasis:'unadjusted',price:10},close:10,changePct:0,receivedAt:end-100,binding:{rootSignalId:'a'.repeat(64),anchorArchiveId:'b'.repeat(64),calendarHash:'c'.repeat(64),targetBarArchiveHash:'d'.repeat(64),observationHash:'e'.repeat(64)}}],rootCount:1,observedCount:1,attribution:{scope:'requested-code-day-original-first-discovery-rules',performanceCertified:false,independentEvidenceCount:null,realizedProfit:null,winRate:null,strategies:[{id:ids[0],version:'v1',samples:1,observed:1,pending:0,unknown:0,positive:0,negative:0,flat:1,averagePriceChangePct:0,positiveRatePct:0}]},basis:'first-discovery-to-next-session-close-gross-price-change',returnPct:null,netReturn:null,realizedProfit:null,rankingModified:false,canTrade:false});
const join=x=>x.join('\n');
const patternDefinitions=[
 ['research/n-reversal','research-bar-patterns-v1','research'],
 ['fourteen/volume-left-peak','v6-fourteen-native-2','native'],
 ['fourteen/ma-glue-break','v6-fourteen-native-2','native'],
 ['research/web-box-break-close','research-bar-patterns-v1','research'],
 ['research/old-duck-head','research-bar-patterns-v1','research'],
 ['analysis/strong-trend-shape','native-analysis-shapes-v1','native']
];
function withPatterns(){
 const r=radar();
 r.scanProgress.lastBatch.ruleExecution.patternExecution={schemaVersion:1,scope:'original-public-sub-batch-pattern-execution',
  evaluated:1,reused:1,verifiedLive:false,sourceAndFinalityCertified:false,canTrade:false,canNotify:false,
  patterns:patternDefinitions.map(([id,version,kind])=>({...rule(id),version,kind,missingReasons:[]}))};
 return r;
}
test('the six original daily patterns keep identity, formula scope and cached counts separate',()=>{
 const s=join(scanReadout(withPatterns(),now));
 for(const label of ['N字反转（实验定义）','倍量过左峰（原第13条）','均线粘合突破（原第3条子条件）',
  '箱体突破（原WEB收盘重放）','老鸭头（实验定义）','强势趋势（原形态条件）'])a.ok(s.includes(label+':')||s.includes(label+'：'),label);
 a.ok(s.includes('实算 命中 1 / 未命中 0 / 未检查 0；缓存 命中 0 / 未命中 1'));
 a.ok(s.includes('市场异动：实算 命中 1'));a.ok(s.includes('不改变原信号、排名、推送或交易准入'));
 a.ok(!s.includes('N字涨停'));a.ok(!s.includes('原平台突破'));
});
test('legacy public branches do not imply that any of the six daily patterns executed',()=>{
 const s=join(scanReadout(radar(),now));a.ok(s.includes('六类形态本批识别回执未提供'));
 a.ok(s.includes('市场异动：实算 命中 1'));a.ok(!s.includes('老鸭头（实验定义）：实算'));
});
test('invalid pattern counters, identity, authority or unsupported reasons discard only the new readout',()=>{
 for(const mutate of [p=>p.evaluated=2,p=>p.reused=2,p=>p.patterns[0].matched=2,p=>p.patterns[0].version='unknown',
  p=>p.patterns[0].kind='native',p=>p.patterns[5]={...p.patterns[0]},p=>p.patterns.pop(),p=>p.canNotify=true,
  p=>p.canTrade=true,p=>p.verifiedLive=true,p=>p.sourceAndFinalityCertified=true,
  p=>p.patterns[0].missingReasons=[{reason:'private-owner-note',evaluated:1,reused:0}]]){
  const r=withPatterns();mutate(r.scanProgress.lastBatch.ruleExecution.patternExecution);const s=join(scanReadout(r,now));
  a.ok(s.includes('六类形态本批识别回执待核验'));a.ok(s.includes('市场异动：实算 命中 1'));
  a.ok(!s.includes('N字反转（实验定义）：实算'));a.ok(!s.includes('private-owner-note'));
 }
});
test('a six-pattern payload cannot outlive or repair its parent public batch identity',()=>{
 const r=withPatterns();r.scanProgress.lastBatch.ruleExecution.rules[0].matched=2;
 a.ok(!join(scanReadout(r,now)).includes('N字反转（实验定义）：实算'));
 const historical=withPatterns();historical.scanProgress.lastBatch.checkedAt=now+1;
 a.ok(!join(scanReadout(historical,now)).includes('N字反转（实验定义）：实算'));
});
test('pattern missing history is explicit and cannot be counted as a known no-hit',()=>{
 const r=withPatterns(),p=r.scanProgress.lastBatch.ruleExecution.patternExecution;
 Object.assign(p.patterns[4],{matched:0,notChecked:1,reusedCheckedNoHit:0,reusedNotChecked:1,
  missingReasons:[{reason:'history-window-insufficient',evaluated:1,reused:1}]});
 const s=join(scanReadout(r,now));
 a.ok(s.includes('老鸭头（实验定义）：实算 命中 0 / 未命中 0 / 未检查 1；缓存 命中 0 / 未命中 0 / 未检查 1'));
 a.ok(s.includes('老鸭头（实验定义） · 缺项：原日线窗口不足（实算 1 / 缓存 1）'));
 for(const mutate of [p=>p.patterns[4].missingReasons=[],p=>p.patterns[4].missingReasons[0].evaluated=0,
  p=>p.patterns[4].missingReasons.push({...p.patterns[4].missingReasons[0]}),p=>p.patterns[4].missingReasons[0].reused=0]){
  const broken=structuredClone(r);mutate(broken.scanProgress.lastBatch.ruleExecution.patternExecution);
  a.ok(join(scanReadout(broken,now)).includes('六类形态本批识别回执待核验'));
 }
});
test('legacy cached checks stay unknown and are never assigned a fabricated reason',()=>{
 const r=withPatterns(),p=r.scanProgress.lastBatch.ruleExecution.patternExecution;
 for(const x of p.patterns)Object.assign(x,{reusedCheckedNoHit:0,reusedUnknown:1});
 const s=join(scanReadout(r,now));a.ok(s.includes('/ 回执未知 1'));
 a.ok(!s.includes(' · 缺项：'));a.ok(!s.includes('六类形态本批识别回执待核验'));
});
test('dedicated public subbatch excludes the generic private receipt',()=>{const r=radar(),s=join(scanReadout(r,now));a.ok(s.includes('2/2 行合格'));a.ok(s.includes('实算 命中 1'));a.ok(s.includes('缓存 命中 0'));a.ok(!s.includes('999'));delete r.scanProgress;a.ok(!join(scanReadout(r,now)).includes('999'));});
test('stale and historical queue never imply current or full-market completion',()=>{const r=radar();a.ok(scanReadout(r,now+16000)[0].includes('时效待核验'));a.equal(scanReadout(r,now+86400000)[0],'原公开队列状态未知');r.scanProgress.work={status:'queue-empty-reported',pending:0,reportedAt:at};a.ok(scanReadout(r,now)[0].includes('非全市场扫描完成'));});
test('bad rule arithmetic and fabricated percent are rejected',()=>{const r=radar();r.scanProgress.lastBatch.ruleExecution.rules[0].matched=2;a.ok(join(scanReadout(r,now)).includes('逐策略原执行回执待核验'));r.scanProgress.progressPercent=100;a.equal(scanReadout(r,now)[0],'公开扫描回执待核验');});
test('available empty archive differs from unavailable archive',()=>{const r=radar();Object.assign(r.scanProgress.archive,{securitiesWithVerifiedHits:0,securitiesWithMissingEvidence:0,strategies:[]});a.ok(join(scanReadout(r,now)).includes('有规则证据 0 只'));r.scanProgress.archive.available=false;a.ok(join(scanReadout(r,now)).includes('统计未知'));});
test('public evidence excludes private IDs and expires independently of merged card',()=>{const r=row();a.ok(!join(strategyReadout(r,d,now)).includes('private-secret'));a.ok(join(strategyReadout(r,d,now+16000)).includes('仅归档观察'));a.ok(join(strategyReadout(r,d,now+16000)).includes('原确认对齐 0'));a.deepEqual(strategyReadout({...r,sourceConclusions:[{scope:'private'}]},d,now),[]);});
test('duplicated rule identities fail closed',()=>{const r=row();r.publicStrategyReview.rules.push({...r.publicStrategyReview.rules[0]});r.publicStrategyReview.archivedRuleCount=2;r.publicStrategyReview.currentAlignedRuleCount=2;a.deepEqual(strategyReadout(r,d,now),['公开策略证据待核验']);});
test('public work and confirmation clock deadlines are wired for expiry',()=>{const r=radar();r.items=[row()];a.deepEqual(publicReadoutClocks(r,now),[at,at]);a.deepEqual(publicReadoutClocks(r,now+16000),[]);});
test('genuine zero price change and zero positive rate remain visible',()=>{const s=join(nextSessionReadout(result(),{day:d,code}));a.ok(s.includes('0.00%'));a.ok(s.includes('已取得价格变化 1'));a.ok(s.includes('不是成交、实际盈亏或策略胜率'));});
test('wrong identity, basis, price arithmetic, clock or hash fails closed',()=>{for(const mutate of [r=>r.code='600002',r=>r.rows[0].anchor.priceBasis='qfq',r=>r.rows[0].changePct=4,r=>r.rows[0].receivedAt=r.asOf+1,r=>r.rows[0].binding.targetBarArchiveHash=null]){const r=result();mutate(r);a.deepEqual(nextSessionReadout(r,{day:d,code}),['次日复盘结果待核验']);}});
test('missing daily bar cannot be shown as zero outcome',()=>{const r=result();Object.assign(r.rows[0],{status:'missing-bar',changePct:null,close:null,binding:null});r.observedCount=0;r.attribution.strategies=[];const s=join(nextSessionReadout(r,{day:d,code}));a.ok(s.includes('原日线缺失'));a.ok(!s.includes('0.00%'));});
test('inconsistent attribution counts are not shown as performance',()=>{const r=result();r.attribution.strategies[0].observed=2;const s=join(nextSessionReadout(r,{day:d,code}));a.ok(s.includes('策略统计回执异常'));a.ok(!s.includes('已观察 2/1'));});
test('viewer sends no request and editor reads exactly one explicit GET',async()=>{const calls=[],states=[],ctx={role:'view',api:async(...args)=>{calls.push(args);return {ok:true,result:result()};}},r=createNextSessionReader(ctx,s=>states.push(s));r.sync(d);a.equal(await r.load(code,d),false);a.equal(calls.length,0);ctx.role='edit';r.sync(d);a.equal(calls.length,0);a.equal(await r.load(code,d),true);a.equal(calls.length,1);a.equal(calls[0][0],'/api/opportunity-radar?view=next-session-review&day='+d+'&code='+code);a.equal(calls[0][1].method,'GET');a.equal(states.at(-1).status,'received');});
test('day switch and role change discard pending response',async()=>{let resolve;const states=[],ctx={role:'edit',api:()=>new Promise(r=>resolve=r)},r=createNextSessionReader(ctx,s=>states.push(s));r.sync(d);let pending=r.load(code,d);r.sync('2026-12-03',true);resolve({ok:true,result:result()});a.equal(await pending,false);a.equal(states.at(-1).status,'idle');r.sync(d);pending=r.load(code,d);ctx.role='view';r.sync(d);resolve({ok:true,result:result()});a.equal(await pending,false);a.equal(states.at(-1).status,'idle');});
test('new selection supersedes old receipt and failure clears previous values',async()=>{const callbacks=[],states=[],ctx={role:'edit',api:()=>new Promise(r=>callbacks.push(r))},r=createNextSessionReader(ctx,s=>states.push(s));r.sync(d);const first=r.load(code,d),second=r.load('600002',d);callbacks[0]({ok:true,result:result()});a.equal(await first,false);callbacks[1]({ok:false});a.equal(await second,false);a.equal(states.at(-1).status,'unavailable');a.ok(!join(states.at(-1).lines).includes('0.00%'));});
test('native AbortController logout clears and rejects late response',async()=>{let resolve;const controller=new AbortController(),states=[],ctx={role:'edit',signal:controller.signal,api:()=>new Promise(r=>resolve=r)},r=createNextSessionReader(ctx,s=>states.push(s));r.sync(d);const pending=r.load(code,d);controller.abort();resolve({ok:true,result:result()});a.equal(await pending,false);a.deepEqual(states.at(-1).lines,[]);a.equal(await r.load(code,d),false);});

function listedReceipt(){
 return {schemaVersion:1,scope:'original-market-publication-dated-listing',day:d,snapshotVersion:'a'.repeat(64),rosterSha256:'b'.repeat(64),rosterReceivedAt:at-1000,receivedAt:at,checkedAt:now,
  listed:8,receivedListed:7,outsideRoster:1,missingListed:1,counts:{pending:1,evaluated:1,reused:1,duplicate:1,'quote-blocked':1,'older-quote':1,superseded:1,abandoned:0},
  processedListed:5,evaluatedListed:1,evaluationAccountedListed:2,processedPct:62.5,evaluatedPct:12.5,evaluationAccountedPct:25,status:'pending',
  fullMarketCertified:false,allRulesCertified:false,canTrade:false,tradablePopulation:null};
}
test('dated listing progress separates execution, cached and missing securities',()=>{
 const r=radar();r.scanProgress.publicationCoverage=listedReceipt();const s=join(scanReadout(r,now));
 a.ok(s.includes('名册实算覆盖 1/8 · 12.50%'));a.ok(s.includes('实算或缓存覆盖 25.00%'));
 a.ok(s.includes('实际经过原队列处理 5/8 · 62.50%'));a.ok(s.includes('名册内未收到 1 只'));a.ok(s.includes('被新报价替换 1'));
 a.ok(s.includes('挂牌分母非可交易总数'));
});
test('absent or forged listing coverage never shows a fake percentage',()=>{
 for(const patch of [null,{...listedReceipt(),evaluatedPct:100},{...listedReceipt(),listed:6},{...listedReceipt(),fullMarketCertified:true},
 {...listedReceipt(),checkedAt:now+1},{...listedReceipt(),counts:{...listedReceipt().counts,pending:0}},
 {...listedReceipt(),snapshotVersion:'bad'},{...listedReceipt(),allRulesCertified:true}]){
  const r=radar();r.scanProgress.publicationCoverage=patch;const s=join(scanReadout(r,now));a.ok(s.includes('交易所名册分母或同批扫描覆盖待核验'));a.ok(!s.includes('名册实算覆盖'));
 }
});
test('stale publication is labelled history and next-day receipt is not shown',()=>{
 const r=radar();r.scanProgress.publicationCoverage=listedReceipt();
 a.ok(join(scanReadout(r,now+16000)).includes('历史进度，非实时行情'));
 a.ok(!join(scanReadout(r,now+86400000)).includes('名册实算覆盖'));
 a.ok(publicReadoutClocks(r,now).includes(at));a.ok(!publicReadoutClocks(r,now+16000).includes(at));
});
test('known zero and fully accounted listing remain distinct from verified all-market strategies',()=>{
 const r=radar(),c=listedReceipt();r.scanProgress.publicationCoverage={...c,listed:2,receivedListed:2,missingListed:0,outsideRoster:0,counts:{pending:0,evaluated:0,reused:2,duplicate:0,'quote-blocked':0,'older-quote':0,superseded:0,abandoned:0},processedListed:2,evaluatedListed:0,evaluationAccountedListed:2,processedPct:100,evaluatedPct:0,evaluationAccountedPct:100,status:'settled-received-scope'};
 const s=join(scanReadout(r,now));a.ok(s.includes('名册实算覆盖 0/2 · 0.00%'));a.ok(s.includes('实算或缓存覆盖 100.00%'));
 a.ok(s.includes('不认证全部策略'));a.ok(!s.includes('全市场扫描已完成'));
});

test('runtime log shows original transitions newest first and retains genuine zeros',()=>{
 const r=radar();
 r.scanProgress.runtimeLog={schemaVersion:1,scope:'original-public-runtime-log',day:d,persistent:false,canTrade:false,truncated:false,entries:[
 {at,kind:'queue',pending:2,failure:null,publication:null},
 {at:now,kind:'public-batch',received:2,qualified:0,evaluated:0,reused:0}]};
 const lines=runtimeLogReadout(r,now);
 a.ok(lines[1].includes('0/2 行合格'));a.ok(lines[2].includes('待处理 2'));
 a.ok(!join(lines).includes('999'));
 a.ok(join(runtimeLogReadout(r,now+86400000)).includes('不可用'));
 r.scanProgress.runtimeLog.entries[1].qualified=3;
 a.deepEqual(runtimeLogReadout(r,now),['公开运行日志不可用；本进程不提供历史日志。']);
});
test('dynamic visual progress uses only the validated publication counts',()=>{
 const r=radar();r.scanProgress.publicationCoverage=listedReceipt();
 a.deepEqual(publicationProgress(r,now),{listed:8,processed:5,evaluated:1,historical:false});
 a.equal(publicationProgress(r,now+16000).historical,true);
 a.equal(publicationProgress(r,now+86400000),null);
 r.scanProgress.publicationCoverage.evaluatedPct=100;
 a.equal(publicationProgress(r,now),null);
});

test('notification readout distinguishes public and private transport without claiming actual delivery',()=>{
 const id='a'.repeat(64),other='b'.repeat(64),r={signalIds:[id,other],notifications:[
  {at,channel:'feishu-public',deliveryStatus:'gateway-accepted',gatewayAccepted:true,receiverConfirmed:false,attemptFailed:false,signals:[{id,scope:'public'}],scopeWarning:'none'},
  {at,channel:'feishu-private',deliveryStatus:'unconfirmed',gatewayAccepted:null,receiverConfirmed:false,attemptFailed:true,signals:[{id:other,scope:'private'}],scopeWarning:'none'}]};
 const s=join(notificationReceiptLines(r,'edit',now));
 a.ok(s.includes('飞书公共'));a.ok(s.includes('飞书私密'));a.ok(s.includes('通道失败记录'));a.ok(s.includes('接收端未确认'));a.deepEqual(notificationReceiptLines(r,'view',now),[]);
 r.notifications[0].receiverConfirmed=true;r.notifications[1].signals[0].id='c'.repeat(64);
 a.deepEqual(notificationReceiptLines(r,'edit',now),['原通知回执待核验；缺失不等于未发送。']);
});
test('notification readout keeps unknown and unsafe historical scope distinct',()=>{
 const id='b'.repeat(64),r={signalIds:[id],notifications:[{at,channel:'legacy-public-fallback',deliveryStatus:'not-sent',gatewayAccepted:false,receiverConfirmed:false,attemptFailed:false,signals:[{id,scope:'private'}],scopeWarning:'private-signal-nonprivate-channel'}]};
 a.ok(join(notificationReceiptLines(r,'edit',now)).includes('历史通道范围不一致'));
 r.notifications[0].scopeWarning='none';a.ok(join(notificationReceiptLines(r,'edit',now)).includes('待核验'));
});

function fullSession(){const r=result();Object.assign(r.rows[0],{ohlc:{open:10,high:12,low:9,close:10},sessionRange:{openChangePct:0,highChangePct:20,lowChangePct:-10,favorableExcursionPct:20,adverseExcursionPct:10}});return r;}
test('original OHLC and relative next-session range are visible without claiming execution or drawdown',()=>{const s=join(nextSessionReadout(fullSession(),{day:d,code}));a.ok(s.includes('原开/高/低/收'));a.ok(s.includes('次日最大有利/不利幅度 20.00%/10.00%'));a.ok(s.includes('不代表日内先后'));});
test('old close-only result explicitly lacks the full daily bar',()=>{const s=join(nextSessionReadout(result(),{day:d,code}));a.ok(s.includes('开高低及次日区间波动未提供'));a.ok(!s.includes('次日最大有利/不利幅度'));});
test('tampered OHLC or range metrics are rejected, not rendered',()=>{for(const mutate of [x=>delete x.ohlc,x=>x.ohlc.close=11,x=>x.ohlc.low=11,x=>x.sessionRange.favorableExcursionPct=100,x=>x.sessionRange.adverseExcursionPct=-10,x=>x.sessionRange.openChangePct=null]){const r=fullSession();mutate(r.rows[0]);a.deepEqual(nextSessionReadout(r,{day:d,code}),['次日复盘结果待核验']);}});
test('a missing bar cannot carry an observed OHLC or range',()=>{const r=fullSession();Object.assign(r.rows[0],{status:'missing-bar',changePct:null,close:null,binding:null});r.observedCount=0;a.deepEqual(nextSessionReadout(r,{day:d,code}),['次日复盘结果待核验']);});

function priceOnlySession(){
 const r=result(),x=r.rows[0];x.anchor.source='tencent';
 x.priceObservation={scope:'original-target-session-ohlc',code,targetDay:target,source:'tencent',priceBasis:'unadjusted',receivedAt:x.receivedAt,
  ohlc:{open:10,high:12,low:9,close:11},binding:{...x.binding}};
 Object.assign(x,{status:'corporate-action-unknown',changePct:null,close:null,ohlc:null,sessionRange:null,binding:null});r.observedCount=0;
 Object.assign(r.attribution.strategies[0],{observed:0,unknown:1,flat:0,averagePriceChangePct:null,positiveRatePct:null});return r;
}
test('verified target OHLC remains visible alongside its missing attribution evidence',()=>{
 for(const status of ['corporate-action-present','corporate-action-unknown','volume-unknown']){
  const r=priceOnlySession();r.rows[0].status=status;const s=join(nextSessionReadout(r,{day:d,code}));
  a.ok(s.includes('原开/高/低/收 10.00/12.00/9.00/11.00 元'));a.ok(s.includes('原供应商 tencent'));
  a.ok(s.includes(status==='corporate-action-present'?'原档声明发生公司行为':status==='corporate-action-unknown'?'公司行为证据未知':'成交量未知'));
  a.ok(s.includes('仅展示原日线，不计入价格变化战绩'));a.ok(s.includes('已取得价格变化 0'));a.ok(s.includes('未知 1'));
  a.ok(!s.includes('0.00%'));a.ok(!s.includes('次日最大有利/不利幅度'));
 }
});
test('price-only receipt identities, original hashes, clocks and unknown performance are checked before display',()=>{
 for(const mutate of [r=>r.status='partial',r=>r.rows[0].anchor=null,r=>r.rows[0].anchor.priceBasis='qfq',r=>r.rows[0].status='conflict',
  r=>r.rows[0].status='missing-bar',r=>r.rows[0].changePct=0,r=>r.rows[0].close=11,r=>r.rows[0].binding=r.rows[0].priceObservation.binding,
  r=>r.rows[0].priceObservation.code='600002',r=>r.rows[0].priceObservation.targetDay=d,r=>r.rows[0].priceObservation.source='eastmoney',
  r=>r.rows[0].priceObservation.priceBasis='qfq',r=>r.rows[0].priceObservation.receivedAt=end+1,
  r=>r.rows[0].priceObservation.receivedAt=Date.parse(target+'T15:09:59+08:00'),r=>r.rows[0].priceObservation.binding.rootSignalId='f'.repeat(64),
  r=>r.rows[0].priceObservation.binding.targetBarArchiveHash=null,r=>r.rows[0].priceObservation.binding.calendarHash='f'.repeat(64),
  r=>r.rows[0].priceObservation.ohlc.low=11]){
  const r=priceOnlySession();mutate(r);a.deepEqual(nextSessionReadout(r,{day:d,code}),['次日复盘结果待核验']);
 }
});

function confluenceRow(){const r=row(),v=r.publicStrategyReview;v.rules[0].price=10;v.rules.push({...v.rules[0],id:ids[1]});v.archivedRuleCount=2;v.currentAlignedRuleCount=2;v.confluence={scope:'original-public-same-quote-price-v1',status:'multiple-same-quote',ruleCount:2,missingPriceCount:0,source:'tencent',quoteAt:at,price:10,independentEvidenceCount:null,canTrade:false};return r;}
test('same-price original multi-rule confluence is displayed and expires without new data',()=>{const r=confluenceRow();a.ok(join(strategyReadout(r,d,now)).includes('同股同价共振：2 条原规则'));a.ok(join(strategyReadout(r,d,now+16000)).includes('无时效内原确认'));a.ok(!join(strategyReadout(r,d,now+16000)).includes('2 条原规则'));});
test('forged price group count or authority cannot become confluence',()=>{for(const mutate of [v=>v.confluence.price=11,v=>v.confluence.ruleCount=3,v=>v.rules[1].price=12,v=>v.confluence.canTrade=true,v=>v.confluence.status='single-rule']){const r=confluenceRow();mutate(r.publicStrategyReview);a.deepEqual(strategyReadout(r,d,now),['公开策略证据待核验']);}});
test('legacy price-free readout never invents same-price confluence',()=>{a.ok(join(strategyReadout(row(),d,now)).includes('原价格证据尚未提供'));});
test('only scope-consistent Feishu acceptance counts, and a local reason must have an explicit no-send receipt',()=>{
 const id='a'.repeat(64),s={id,scope:'private'};
 const log={at,channel:'feishu-public',signals:[s],deliveryStatus:'gateway-accepted',gatewayAccepted:true,
  receiverConfirmed:false,attemptFailed:false,scopeWarning:'private-signal-nonprivate-channel'};
 const read=n=>notificationReceiptLines({signalIds:[id],notifications:[n]},'edit',now).join(' ');
 a.match(read(log),/网关受理 0 项.*历史通道范围不一致/);
 a.match(read({...log,channel:'email'}),/网关受理 0 项/);
 a.match(read({...log,channel:'feishu-private',scopeWarning:'none'}),/网关受理 1 项.*触发时间待核/);
 for(const patch of [{stopReason:'subscription'},{triggerTimes:[]},{channel:['feishu-public']},{stopReason:'unknown-secret'}])
  a.doesNotMatch(read({...log,...patch}),/受理|订阅|secret/);
});

test('Muse radar detail follows the first observation, not a more recent merged rule',()=>{
 const first={firstSource:'tencent',firstQuoteAt:at,firstDiscoveredAt:now,rootSignalId:'a'.repeat(64),strategyVersion:'first'};
 const other={...first,firstDiscoveredAt:now+1,rootSignalId:'b'.repeat(64),strategyVersion:'later'};
 const row={...other,firstDiscoveredAt:now,code,firstPrice:10,sourceConclusions:[other,first]};
 const v=firstRadarOrigin(row,d,now+1);
 a.equal(v.signalId,first.rootSignalId);a.equal(v.strategyVersion,'first');a.equal(v.price,10);
 a.equal(firstRadarOrigin({...row,sourceConclusions:[other]},d,now+1),null);
 a.equal(firstRadarOrigin({...row,sourceConclusions:[first,{...other,firstDiscoveredAt:now}]},d,now+1),null);
 a.equal(firstRadarOrigin(row,target,now+1),null);
 a.equal(firstRadarOrigin(row,d,now-1),null);
 a.equal(firstRadarOrigin({...row,firstPrice:null},d,now+1).price,null);
});


test('source rule evidence keeps exact versions unique and rejects cross-day or future timestamps',()=>{
 const first={id:'radar/prior-high',version:'v1',source:'tencent',quoteAt:at-300,firstSeenAt:at};
 const copy={...first,firstSeenAt:at+300};
 const version={...first,version:'v2'};
 const rows=[copy,first,version,{...version,version:'old',quoteAt:at-86400000,firstSeenAt:at-86400000},
   {...version,version:'future',firstSeenAt:now+1}];
 a.deepEqual(radarSourceRules({strategyEvidence:rows},d,now),[first,version]);
 a.deepEqual(radarSourceRules({strategyEvidence:rows},target,end),[]);
});


test('a repaint keeps original receipt timestamps comparable as integer milliseconds',()=>{
 const clock=radarDisplayClock(now,now,2.739);
 a.deepEqual(clock,{valid:true,now:now+2});
 a.match(scanReadout(radar(),clock.now)[0],/报告待处理 3 只/);
 const elapsed=radarDisplayClock(now,now,16000.451);
 a.match(scanReadout(radar(),elapsed.now)[0],/时效待核验/);
 a.deepEqual(radarDisplayClock(now+15001,now,2.739),{valid:false,now});
});

test('restored confirmation uses supplier time, never processing time or another session',()=>{
 const frame={asOf:now,day:d},row={confirmedQuote:{quoteAt:now-15001},lastConfirmedAt:now-3000};
 a.equal(radarConfirmationTime(row,frame),now-15001);
 for(const patch of [{confirmedQuote:null},{confirmedQuote:{quoteAt:now-2000}},{lastConfirmedAt:now+1},
  {confirmedQuote:{quoteAt:now-86400000}},{lastConfirmedAt:null}]){
  a.equal(radarConfirmationTime({...row,...patch},frame),null);
 }
});
test('later revision quotes remain distinct from rule discovery and cannot postdate the revision',()=>{
 const hit={id:'market',version:'v2',source:'tencent',firstSeenAt:at-60000,quoteAt:at};
 const row={observedAt:at+100,strategyEvidence:[hit,hit]};
 a.deepEqual(radarSourceRules(row,d,now),[hit]);
 for(const observedAt of [undefined,at-1,now+1,at-86400000])a.deepEqual(radarSourceRules({...row,observedAt},d,now),[]);
});

test('pending radar review binds the original confirmation and refuses substituted quotes and elapsed targets',()=>{
 const r=result(),x=r.rows[0];
 Object.assign(r,{observedCount:0,asOf:now,attribution:null});
 Object.assign(x,{status:'pending-close',changePct:null,close:null,receivedAt:null,binding:null});
 Object.assign(x.anchor,{schemaVersion:1,scope:'public-first-confirmed-discovery',quoteAt:now-15000,receivedAt:now-1,
  discoveredAt:now,source:'tencent'});
 const read=()=>nextSessionReadout(r,{day:d,code}).join(' ');
 a.match(read(),/未复权原价 10 元.*下一交易日待收盘/);
 for(const change of [{quoteAt:now-15001},{receivedAt:now+1},{priceBasis:'qfq'},{code:'600002'},{rootSignalId:'e'.repeat(64)}]){
  const candidate=structuredClone(r);
  Object.assign(candidate.rows[0].anchor,change);
  a.deepEqual(nextSessionReadout(candidate,{day:d,code}),['次日复盘结果待核验']);
 }
 r.asOf=end;
 a.equal(read(),'次日复盘结果待核验');
});
