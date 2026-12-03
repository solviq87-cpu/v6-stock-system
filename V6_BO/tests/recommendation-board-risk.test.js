'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {createRequire}=require('node:module');
const {assessRecommendationBoardRisk:assess}=require('../src/core/recommendation-board-risk');
const {reviewRecommendationEvidence:review}=require('../src/core/recommendation-evidence-review');
const now=Date.parse('2026-12-02T10:30:00+08:00'),day='2026-12-02';
const open=d=>![0,6].includes(d.getUTCDay());
const previous=d=>{for(let at=d.getTime()-86400000;;at-=86400000)if(open(new Date(at)))return new Date(at).toISOString().slice(0,10);};
const calendar={isTradeDay:open,previousTradeDay:previous};
const quote=(patch={})=>({code:'600000',name:'正常股票',price:15.37,pct:5,quoteAt:now-1000,receivedAt:now,quoteSource:'eastmoney',quoteMode:'public-live-unverified',tradeDate:day,canNotify:true,canTrade:true,volume:500000,amount:5e8,...patch});
function history(n=4){
 const dates=[];for(let at=Date.parse('2026-12-01T12:00:00+08:00');dates.length<8;at-=86400000)if(open(new Date(at)))dates.unshift(new Date(at).toISOString().slice(0,10));
 let close=10;return {code:'600000',src:'eastmoney',receivedAt:Date.parse('2026-12-01T15:10:00+08:00'),rows:dates.map((date,i)=>{const before=close;if(i>=dates.length-n)close=Math.round(close*110)/100;return {date,open:before,close,low:before,high:close,pct:Math.round((close/before-1)*10000)/100,volume:1000000};})};
}
const read=(h=history(),row=quote(),clock=now)=>assess(row,{history:h,now:clock,...calendar});
test('the original three/four/five-board boundary is a veto, not a score',()=>{
 for(const n of [3,4,5]){
  const r=read(history(n));assert.equal(r.maximumKnownConsecutive,n);assert.equal(r.blocked,n>=4);assert.equal(r.sourceAuthenticityCertified,false);assert.equal(r.canTrade,false);
  const result=review(quote({score:100,prob:99.9}),{purpose:'intraday-recommendation',now,boardRisk:r});assert.equal(result.canRecommend,n<4);
  if(n>=4)assert.equal(result.contra[0].code,'FOUR_CONSECUTIVE_LIMIT_UPS');
 }
});
test('unknown, stale, unordered, wrong-security and explicit incomplete history stay unknown',()=>{
 const cases=[null,{rows:[]},history(),history(),history(),history(),history(),history()];
 cases[2].rows.pop();cases[3].rows.reverse();cases[4].rows.at(-1).code='600001';cases[5].rows.at(-1).closed=false;
 cases[6].code='600001';cases[7].rows.push({...cases[7].rows.at(-1)});
 for(const h of cases){const r=read(h);assert.equal(r.status,'unknown');assert.equal(r.maximumKnownConsecutive,null);assert.equal(r.blocked,false);assert.ok(r.missing.length);}
 const legacy=review(quote(),{purpose:'intraday-recommendation',now});assert.equal(legacy.canRecommend,true);assert.equal(legacy.boardRisk.status,'unknown');
});
test('a current unfinished day does not erase yesterday four boards and does not create a completed extra board',()=>{
 for(const n of [3,4]){
  const h=history(n),last=h.rows.at(-1).close;h.rows.push({date:day,open:last,close:last,low:last,high:last,pct:0,volume:100,closed:false});
  const r=read(h);assert.equal(r.maximumKnownConsecutive,n);assert.equal(r.blocked,n>=4);assert.equal(r.evidence[0].tradeDate,'2026-12-01');
 }
});
test('a genuinely completed later close can confirm the break without rewriting the frozen decision',()=>{
 const h=history(4),frozen=read(h),bytes=JSON.stringify(frozen),at=Date.parse(day+'T15:10:00+08:00'),last=h.rows.at(-1).close;
 h.rows.push({date:day,open:last,close:last,low:last,high:last,pct:0,volume:100,closed:true,receivedAt:at});h.receivedAt=at;
 const r=read(h,quote({boardRiskEvidence:frozen}),at);assert.equal(r.maximumKnownConsecutive,0);assert.equal(r.blocked,false);assert.equal(JSON.stringify(frozen),bytes);
});
test('all explicit source and receipt clocks are checked, including later aliases',()=>{
 for(const patch of [{availableAt:now-1,receivedAt:now+1},{firstKnownAt:now+1},{receivedAt:'2026-02-30T08:00:00Z'},
  {quoteAt:'2026-12-02'},{recordedAt:null}])assert.equal(read({...history(),...patch}).status,'unknown',JSON.stringify(patch));
 const h=history();h.rows.at(-1).knownAt=now+1;assert.equal(read(h).status,'unknown');
 assert.equal(read({...history(),sourceTimestamp:null,quoteAt:null}).blocked,true,'nullable source clocks are unknown, not substituted receipts');
});
test('missing source receipts remain legacy-unverified and never become a current receipt',()=>{
 const h=history();delete h.receivedAt;const r=read(h);assert.equal(r.blocked,true);assert.equal(r.evidence[0].knownAt,null);assert.equal(r.evidence[0].receiptStatus,'legacy-clock-unverified');
});
test('the original exchange calendar handles holidays and missing sessions instead of natural-day age',()=>{
 const h=history(4);const original=h.rows.at(-1).date;h.rows.pop();
 const holidayOpen=d=>open(d)&&d.toISOString().slice(0,10)!==original;
 const previousHoliday=d=>{for(let at=d.getTime()-86400000;;at-=86400000)if(holidayOpen(new Date(at)))return new Date(at).toISOString().slice(0,10);};
 const r=assess(quote(),{history:h,now,isTradeDay:holidayOpen,previousTradeDay:previousHoliday});assert.notEqual(r.status,'unknown');
 const gap=history(4);gap.rows.splice(-3,1);assert.equal(read(gap).status,'unknown');
});
test('the same original quote can declare board count but lb and multi-day totals cannot',()=>{
 assert.equal(read(null,quote({limitUpCount:4})).blocked,true);
 for(const patch of [{lb:4},{score:100},{limitUpCount:'4'},{limitUpCount:4,streakCont:false},{limitUpCount:4,quoteAt:now-15001},{limitUpCount:4,canNotify:false}]){
  const r=read(null,quote(patch));assert.equal(r.status,'unknown',JSON.stringify(patch));assert.equal(r.blocked,false);
 }
});
test('a lower simultaneous quote, amended history or caller score cannot cancel the known higher-risk source',()=>{
 assert.equal(read(history(4),quote({limitUpCount:0})).blocked,true);
 assert.equal(read(history(0),quote({limitUpCount:4})).blocked,true);
 const frozen=read(history(4)),r=read(history(0),quote({limitUpCount:0,boardRiskEvidence:frozen}));assert.equal(r.blocked,true);assert.equal(r.maximumKnownConsecutive,4);
 assert.ok(Object.isFrozen(frozen.evidence[0]));
});
test('history and future stock identities cannot be laundered by a frozen proof',()=>{
 const frozen=read(history(4));
 assert.equal(read(null,quote({code:'600001',boardRiskEvidence:frozen})).status,'unknown');
 assert.equal(read(null,quote({boardRiskEvidence:{...frozen,reviewedAt:now+1}})).status,'unknown');
});
test('a real completed close can retire an earlier intraday board declaration, but an unfinished bar cannot',()=>{
 const frozen=read(null,quote({limitUpCount:4})),h=history(3),last=h.rows.at(-1).close,at=Date.parse(day+'T15:10:00+08:00');
 h.rows.push({date:day,open:last,close:last,high:last,low:last,pct:0,volume:1,closed:false});assert.equal(read(h,quote({boardRiskEvidence:frozen})).blocked,true);
 h.rows.at(-1).closed=true;h.rows.at(-1).receivedAt=at;h.receivedAt=at;
 assert.equal(read(h,quote({boardRiskEvidence:frozen}),at).blocked,false);
});
test('the unchanged original 15-second quote boundary and dated/fact uses remain separate',()=>{
 assert.equal(review(quote({quoteAt:now-15000,limitUpCount:3}),{purpose:'intraday-recommendation',now}).canRecommend,true);
 assert.equal(review(quote({quoteAt:now-15001,limitUpCount:3}),{purpose:'intraday-recommendation',now}).canRecommend,false);
 const row=quote({limitUpCount:5,researchEvidence:{source:'eastmoney',tradeDate:day,receivedAt:now},factEvidence:{source:'eastmoney',tradeDate:day,observedAt:now,kind:'limit-up-observation'}});
 assert.equal(review(row,{purpose:'dated-observation',now}).canObserve,true);assert.equal(review(row,{purpose:'fact-broadcast',now}).canBroadcast,true);
});
test('bounded shared history calculation is reused, and in-place corrections invalidate the old result',t=>{
 const A=require('../analysis'),original=A.limitUpStreak;let calls=0;A.limitUpStreak=(...args)=>{calls++;return original(...args);};t.after(()=>A.limitUpStreak=original);
 const h=history(4);assert.equal(read(h).blocked,true);assert.equal(read(h).blocked,true);assert.equal(read(h,quote(),now+100).blocked,true);assert.equal(calls,1);
 h.rows.at(-1).pct=0;assert.equal(read(h).maximumKnownConsecutive,0);assert.equal(calls,2);
});
test('all original central governance strategy/event types reject four boards before quota or learning writes',()=>{
 const source=fs.readFileSync(require.resolve('../server.js'),'utf8'),realRequire=createRequire(require.resolve('../server.js'));
 const take=name=>{const i=source.indexOf('function '+name+'('),j=source.indexOf('\n}\n',i)+2;assert.ok(i>=0&&j>i);return source.slice(i,j);};
 class Clock extends Date{static now(){return now;}}
 for(const type of ['pool','bazi','gpt','python','trendsig','ztprob','fastin','bigmoney','similar']){
  const c=vm.createContext({Date:Clock,require:realRequire,S:{klines:new Map([['600000',history(4)]])},isTradeDay:open,prevTradeDay:previous});
  vm.runInContext(take('reviewRecommendation')+'\n'+take('govTake'),c);const row=quote({score:100,prob:99.9});
  const result=c.govTake(row.code,type,true,99.9,row);assert.equal(result.ok,false,type);assert.match(result.why,/四连板/);assert.equal(result.governanceEvidence.decision.reason,'RECOMMENDATION_EVIDENCE_REJECTED');
  assert.equal(result.governanceEvidence.review.boardRisk.blocked,true);assert.equal(result.governanceEvidence.review.boardRisk.maximumKnownConsecutive,4);
 }
});
