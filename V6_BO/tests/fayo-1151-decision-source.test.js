'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {buildDecisionCenter}=require('../src/core/decision-center');
const {dailyReview,freezeBoard}=require('../src/core/daily-pick-review');
const {readEvents}=require('../src/core/research-workspace-store');
const day='2026-11-25',now=Date.parse(day+'T10:00:00+08:00');
const code='600001',quoteAt=now-1000;
function setup(){
 const q={code,name:'同股原始报价',price:10,preClose:9.8,volume:123456,quoteAt,receivedAt:now-500,
  quoteSource:'tencent',quoteMode:'public-live-unverified',canTrade:true,canNotify:true};
 const pool=[{...q,poolDay:day,score:85,quoteAt:now-600000,receivedAt:now-599000,price:9.9,paths:['横盘放量'],
    pathWhy:{横盘放量:'成交量达到现有阈值'},sector:'芯片'}];
 return {trading:true,marketClock:{day,trading:true},pool,poolDay:day,decisionQuotes:[q],
  decisionLevels:{[code]:{code,levels:{ma5:9.8,stop:9.7,t1:11,r1:11.05},source:'原腾讯日 K',sourceAt:now-30000,
   throughDay:day,asOf:now,quoteAt}},
  decisionAccountEvidence:{source:'PAPER.pool / PAPER_CFG.pool',sourceAt:now-500,kind:'server-account-snapshot'},
  marketDistribution:{kind:'market-distribution-intraday',source:'打板客盘中涨跌分布',scope:'沪深京 A 股（含 ST）',
   day,quoteAt:now-30000,knownAt:now-20000,adv:3000,dec:1000,flat:100,observed:4100,total:4100,upLimit:70,downLimit:10},
  dabanke:{day,knownAt:now-20000,ecology:[{label:'当日封板',success:70,total:90}]},
  paper:{pool:{enabled:true,equity:100000,cash:100000,positions:[],executionPolicy:{maxPositions:5,allocationPct:19.6}}}};
}
function journal(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-c37-source-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 return {root:path.join(dir,'picks'),workspaceRoot:path.join(dir,'research'),authorize:()=>true,day,now};
}
const adverse=[{firstKnownAt:now+1},{knownAt:now+1},{validUntil:now-1},{expiresAt:now-1},
 {quality:{revoked:true}},{feed:{canNotify:false}},{quality:{tradeDate:'2026-11-24'}},
 {feed:{code:'600002'}},{feed:{receivedAt:now+1}},{quality:{status:'withdrawn'}},{partial:true}];

test('C37 each current-time peer and strategy anchor is checked, without creating a second denominator',async()=>{
 const {decisionQuoteGate,buildDecisionBoard}=await import('../src/core/decision-model.mjs');
 for(const edit of adverse)for(const slot of ['only','first','last','strategy']){
  const s=setup(),q={...s.decisionQuotes[0],...edit};
  if(slot==='only')s.decisionQuotes=[q];
  if(slot==='first')s.decisionQuotes.unshift(q);
  if(slot==='last')s.decisionQuotes.push(q);
  if(slot==='strategy')Object.assign(s.pool[0],edit);
  const before=structuredClone(s),board=await buildDecisionCenter(s,{now});
  assert.deepEqual(s,before);
  assert.equal(board.cards.length,0,slot+JSON.stringify(edit));
  assert.equal(board.conclusions[code].label,'回避');
  assert.equal(board.decisionLedger.denominator,1);
  assert.equal(board.decisionLedger.pending,1);
  assert.equal(board.decisionEntries[0].decisionId,null);
  assert.equal(board.decisionEntries[0].exclusionKind,'quote-gate');
  assert.equal(decisionQuoteGate(q,{day,now,poolDay:day}).ok,false);
  const base=setup();
  const clean={...base.pool[0],...base.decisionQuotes[0],levels:base.decisionLevels[code].levels};
  assert.equal(buildDecisionBoard({...s,pool:[clean]},{now}).cards.length,1);
  const bad={...clean,...edit};
  for(const rows of [[clean,bad],[bad,clean]])assert.equal(buildDecisionBoard({...s,pool:rows},{now}).cards.length,0);
 }
});

test('FD155–157 same-clock receipts use the intersection, preserve old anchor and freeze the original price',async t=>{
 const cfg=journal(t),s=setup();
 const q=s.decisionQuotes[0],anchor=s.pool[0];
 anchor.feed={quoteAt:anchor.quoteAt,code,quoteSource:anchor.quoteSource};
 anchor.firstKnownAt=now-40000;
 q.quality={firstKnownAt:new Date(now).toISOString(),validUntil:now+500};
 s.decisionQuotes.push({...q,receivedAt:now,quality:{firstKnownAt:now-20,expiresAt:now+600}});
 s.decisionQuotes.unshift({...q,quoteAt:quoteAt-500,withdrawn:true});
 const board=await buildDecisionCenter(s,{now});
 const card=board.cards[0];
 assert.equal(card.code,code);assert.equal(card.price,10);
 assert.equal(card.strategyAt,anchor.quoteAt);assert.equal(card.quoteAt,q.quoteAt);
 assert.equal(card.quoteBasis.validUntil,now+500);
 assert.equal(card.quoteBasis.quoteAvailableAt,now);
 assert.equal(board.decisionEntries[0].quoteBasis.validUntil,now+500);
 const {decisionExpiry}=await import('../public/nova/decision-brief.mjs');
 const {readDecisionBoard}=await import('../public/nova/decision-model.mjs');
 assert.equal(decisionExpiry(card,now),now+500);
 assert.equal(readDecisionBoard(board,{now:now+500}).cards.length,1);
 assert.equal(readDecisionBoard(board,{now:now+501}).cards.length,0);
 assert.throws(()=>freezeBoard(cfg.root,board,{...cfg,now:now+501}));
 const frozen=freezeBoard(cfg.root,board,cfg);
 const row=dailyReview({...cfg,now:now+1}).rows.find(r=>r.role==='selected');
 assert.equal(row.code,code);assert.equal(row.freezeHash,frozen.hash);assert.equal(row.price,10);
 const [event]=readEvents(path.join(cfg.root,day));
 assert.equal(event.data.selected[0].plan.validThrough,now+500);
 assert.equal(event.data.selected[0].quoteAvailableAt,now);
});

test('SYS06 frozen decisions and the client reject later contradictory quote declarations',async t=>{
 const cfg=journal(t),board=await buildDecisionCenter(setup(),{now});
 assert.equal(board.cards.length,1);
 const {readDecisionBoard}=await import('../public/nova/decision-model.mjs');
 for(const edit of adverse)for(const slot of ['card','basis','entry','ledger']){
  const altered=structuredClone(board),card=altered.cards[0];
  Object.assign(slot==='card'?card:slot==='basis'?card.quoteBasis:slot==='entry'?altered.decisionEntries[0]:altered.decisionEntries[0].quoteBasis,edit);
  assert.throws(()=>freezeBoard(cfg.root,altered,cfg),slot+JSON.stringify(edit));
  assert.equal(readDecisionBoard(altered,{now:now+200}).cards.length,0);
 }
 for(const edit of [{code:'600002'},{quoteAt:quoteAt-1},{price:11},{source:'eastmoney'}]){
  const altered=structuredClone(board);
  Object.assign(altered.decisionEntries[0].quoteBasis,edit);
  assert.throws(()=>freezeBoard(cfg.root,altered,cfg));
  assert.equal(readDecisionBoard(altered,{now}).cards.length,0);
 }
 for(const mutate of [rows=>rows.push({...rows[0]}),rows=>rows.pop(),rows=>delete rows[0].quoteBasis,
    rows=>rows[0].day='2026-11-24',rows=>rows[0].qualified=false,rows=>rows[0].plan.target=23,rows=>rows[0].score=1,rows=>rows[0].decisionId='f'.repeat(64)]){
  const altered=structuredClone(board);
  mutate(altered.decisionEntries);
  assert.throws(()=>freezeBoard(cfg.root,altered,cfg));
  assert.equal(readDecisionBoard(altered,{now}).cards.length,0);
 }
 const frozen=freezeBoard(cfg.root,board,cfg);
 assert.equal(dailyReview({...cfg,now:now+1}).rows[0].freezeHash,frozen.hash);
 assert.equal(readEvents(path.join(cfg.root,day)).length,1);
});

test('SYS06 redacted and pre-ledger receipts remain readable if the original basis is intact',async t=>{
 const cfg=journal(t),board=await buildDecisionCenter(setup(),{now});
 const {readDecisionBoard}=await import('../public/nova/decision-model.mjs');
 for(const edit of [{denominator:0},{qualified:0},{pending:1},{rejected:1},{status:'conflict'}]){
  const broken={...board,decisionLedger:{...board.decisionLedger,...edit}};
  assert.throws(()=>freezeBoard(cfg.root,broken,cfg));
  assert.equal(readDecisionBoard(broken,{now}).cards.length,0);
 }
 delete board.reviewControls;delete board.reviewStudy;
 assert.equal(readDecisionBoard(board,{now}).cards.length,1);
 delete board.decisionEntries;
 assert.equal(readDecisionBoard(board,{now}).cards.length,0);
 delete board.decisionLedger;
 assert.equal(readDecisionBoard(board,{now}).cards.length,1);
 assert.ok(freezeBoard(cfg.root,board,cfg).hash);
});

test('C37 same-print strategy veto remains effective when only its peer is refreshed',async()=>{
 for(const change of [...adverse,{price:10.1},{quoteSource:'sina'}])for(const position of ['unshift','push']){
  const state=setup();
  state.pool[position]({...state.pool[0],...change});
  const result=await buildDecisionCenter(state,{now});
  assert.equal(result.cards.length,0,position+JSON.stringify(change));
  assert.equal(result.conclusions[code].label,'回避');
  assert.equal(result.decisionLedger.pending,1);
  assert.equal(result.decisionLedger.denominator,1);
 }
 for(const position of ['unshift','push']){
  const state=setup();
  state.pool[position]({...state.pool[0],quality:{validUntil:now+50}});
  const result=await buildDecisionCenter(state,{now});
  assert.equal(result.cards.length,1);
  assert.equal(result.cards[0].quoteBasis.validUntil,now+50);
  assert.equal(result.decisionEntries[0].quoteBasis.validUntil,now+50);
 }
});

// Run the actual server projection, including ingestPx's compact envelope.
// No socket, source, account, journal or notification is involved here.
function projectedInput(edit=()=>{}){
 const vm=require('node:vm'),server=path.resolve(__dirname,'../server.js'),src=fs.readFileSync(server,'utf8');
 const section=(start,end)=>src.slice(src.indexOf(start),src.indexOf(end,src.indexOf(start)));
 class Clock extends Date{static now(){return now;}}
 const view=setup(),wire=view.decisionQuotes[0];
 const receivedAt=now-2000,rows=Array.from({length:31},(_,i)=>({
  date:new Date(now-(31-i)*86400000).toISOString().slice(0,10),open:10,high:11,low:9,close:10,volume:1e6
 }));
 const history={code,src:'tencent',adjust:'qfq',receivedAt,rows};
 const S={candidatePool:view.pool,lastPx:new Map(),klines:new Map([[code,history]])};
 let computed=0;
 const context={Date:Clock,Map,S,require:require('node:module').createRequire(server),
  sharedMarketRead:()=>({...view,now:now-500}),newsWarnsCode:()=>false,paperAuthorityCalendar:{isOpen:()=>true},
  decisionFinancialReader:()=>({read:()=>null}),approvedFactorCache:()=>({read:()=>null}),aShareCalendarDate:()=>day,
  SIGNAL_RULE_SOURCE_HASH:'f'.repeat(64),decisionCrossChecks:new Map(),_auctionResonanceCache:new Map(),
  A:{computeLevels:bars=>{computed++;assert.equal(bars.length,31);return {...view.decisionLevels[code].levels};}}};
 vm.runInNewContext(section('function ingestPx(rows)','function paperPrices()')+
   section('function decisionCenterInput(','async function decisionCenterFor('),context);
 context.ingestPx([wire]);
 const tick=S.lastPx.get(code);
 assert.ok(tick?.wireQuote);
 edit({tick,history,bar:rows.at(-2),strategy:S.candidatePool[0],receivedAt});
 const input=context.decisionCenterInput(true);
 return {input,computed};
}

test('C37 original wire and stored envelope agree before K or decision calculation',async()=>{
 const clean=projectedInput();
 assert.equal(clean.computed,1);
 assert.equal((await buildDecisionCenter(clean.input,{now})).cards.length,1);
 for(const edit of [...adverse,{priceConflict:true},{incompleteWire:true},{p:9.8},{symbol:'600002'},
   {quoteSource:'eastmoney'},{mode:'historical'},{receivedAt:now},{quoteAt:now-2000}]){
  const {input,computed}=projectedInput(({tick})=>Object.assign(tick,edit));
  assert.equal(computed,0,JSON.stringify(edit));
  assert.equal(input.decisionQuotes.length,0);
  assert.equal((await buildDecisionCenter(input,{now})).cards.length,0);
 }
 const denied=projectedInput(({strategy})=>{strategy.bad=true;});
 assert.equal((await buildDecisionCenter(denied.input,{now})).cards.length,0);
 const bounded=projectedInput(({tick})=>{tick.quality={validUntil:now+300};});
 assert.equal((await buildDecisionCenter(bounded.input,{now})).cards[0].quoteBasis.validUntil,now+300);
});

test('FD155–157 one revoked, contradictory or unavailable bar invalidates this geometry without deleting it from the source',async()=>{
 for(const slot of ['history','bar'])for(const edit of [
  {code:'600002'},{symbol:'600002'},{adjust:'hfq'},{frequency:'1m'},{firstKnownAt:now-1999},
  {capturedAt:now+1},{revoked:true},{feed:{status:'withdrawn'}},{quality:{revisedAt:now-1500}},{expiresAt:now-1}]){
  const {input,computed}=projectedInput(x=>Object.assign(x[slot],edit));
  assert.equal(computed,0,slot+JSON.stringify(edit));
  assert.equal(input.decisionQuotes.length,1);
  assert.equal(input.decisionLevels[code],undefined);
  assert.equal(input.decisionQualityHistory[code],undefined);
  assert.equal((await buildDecisionCenter(input,{now})).cards.length,0);
 }
 for(const patch of [{date:'2026-11-24'},{date:'2026-11-26'},{date:'2026-11-31'},{high:9},{close:0}])
  assert.equal(projectedInput(({bar})=>Object.assign(bar,patch)).computed,0);
 const {input}=projectedInput(({tick,history,bar,receivedAt})=>{
  bar.firstKnownAt=receivedAt;bar.quality={expiresAt:now+200};
  tick.validUntil=now+300;
  // Legacy caches may omit a declaration or a nonessential volume. A
  // forming tail is independent of measured pre-close completeness.
  delete history.code;delete bar.volume;
  history.rows.at(-1).date=day;history.rows.at(-1).final=false;
 });
 const board=await buildDecisionCenter(input,{now});
 assert.equal(board.cards.length,1);
 assert.equal(board.cards[0].quoteBasis.validUntil,now+200);
 assert.equal(board.cards[0].levelsEvidence.validUntil,now+200);
 assert.equal(board.decisionEntries[0].quoteBasis.validUntil,now+200);
});

test('C37 supplied levels cannot bypass receipt checks through the alternate evidence shape',async()=>{
 for(const slot of ['levels','basis','root'])for(const patch of [
   {symbol:'600002'},{firstKnownAt:now+1},{quality:{revoked:true}},{feed:{capturedAt:now+1}},{validUntil:now-1}]){
  const state=setup(),basis=state.decisionLevels[code],{levels}=basis;
  const root=state.decisionLevels[code]={evidence:basis,levels};
  Object.assign({levels,basis,root}[slot],patch);
  assert.equal((await buildDecisionCenter(state,{now})).cards.length,0,slot+JSON.stringify(patch));
 }
});
