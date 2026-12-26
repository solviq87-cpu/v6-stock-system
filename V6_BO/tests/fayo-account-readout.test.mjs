import test from 'node:test';
import assert from 'node:assert/strict';
import {paperTrackingConfirmed,accountRows,ledgerReadout,accountOverview,authorityPositionReadout,authorityAvailability,authorityRuleReadout} from '../public/nova/account-readout.mjs';

test('only an explicit well-formed collection can be shown as an empty account',()=>{
 for(const value of [undefined,null,false,0,'',{},[null],[false],[1]])assert.equal(accountRows(value),null);
 assert.deepEqual(accountRows([]),[]);
 assert.deepEqual(accountRows([{code:'600001'}]),[{code:'600001'}]);
 assert.deepEqual(accountRows({},{keyed:true}),[]);
 assert.deepEqual(accountRows({'600001':{code:'600001'}},{keyed:true}),[{code:'600001'}]);
 assert.equal(accountRows({'600001':null},{keyed:true}),null);
});
test('modern accounting remains authoritative when older fallback fields contradict its evidence',()=>{
 const value={accounting:{cash:0,realizedPnl:0,positions:null,auditStatus:'incomplete'},positions:[],events:null,ledger:[],audit:{ok:true}};
 const before=JSON.stringify(value),v=ledgerReadout(value);
 assert.equal(v.totals.cash,0);assert.equal(v.totals.realizedPnl,0);
 assert.equal(v.positions,null);assert.equal(v.events,null);assert.equal(v.audit,'对账证据不完整');
 assert.equal(JSON.stringify(value),before);
});
test('explicit authoritative empty collections and a passed audit are preserved',()=>{
 const v=ledgerReadout({accounting:{cash:0,positions:[],auditStatus:'passed'},events:[]});
 assert.deepEqual(v.positions,[]);assert.deepEqual(v.events,[]);assert.equal(v.audit,'已核对');
});
test('replica and missing accounting cannot acquire a successful audit from old fields',()=>{
 for(const accounting of [null,{}, {auditStatus:'replica'}]){
  const v=ledgerReadout({accounting,summary:{cash:9},positions:[],audit:{ok:true}});
  assert.equal(v.positions,null);assert.equal(v.totals.cash,undefined);
  assert.notEqual(v.audit,'已核对');
 }
});
test('old explicitly keyed holdings and event arrays remain readable without inventing missing arrays',()=>{
 const v=ledgerReadout({summary:{cash:0},positions:{'600001':{code:'600001'}},ledger:[],audit:{ok:true}});
 assert.equal(v.totals.cash,0);assert.equal(v.positions.length,1);assert.deepEqual(v.events,[]);assert.equal(v.audit,'已核对');
 assert.equal(ledgerReadout({summary:{cash:1}}).positions,null);
});
test('overview preserves independent account results and respects the private hidden marker',()=>{
 const pre={equity:0,totalPct:0};
 assert.deepEqual(accountOverview({pre}),{pool:null,pre,hidden:false});
 assert.deepEqual(accountOverview({pre,hidden:true}),{pool:null,pre:null,hidden:true});
 assert.equal(accountOverview({pool:false}).pool,null);
});
test('authority position displays remaining batch cost with fees once and leaves cached sellability unknown',()=>{
 const p={quantity:300,sellable:100,lots:[{quantity:100,price:10,cost:1005,fee:5},{quantity:200,price:11,cost:2205,fee:5}]};
 const before=JSON.stringify(p),view=authorityPositionReadout(p);
 assert.equal(view.cost,3210);assert.equal(view.costSource,'remaining-lots');assert.equal(view.quantity,300);
 assert.equal(view.currentSellable,null);assert.equal(JSON.stringify(p),before);
 assert.equal(authorityPositionReadout({quantity:100,lots:[{quantity:100,cost:0,price:0}]}).cost,0,'explicit corporate zero cost is valid');
 assert.equal(authorityPositionReadout({quantity:0,lots:[]}).cost,0,'explicit empty position is valid');
 assert.equal(authorityPositionReadout({quantity:200,lots:[{quantity:100,cost:0.1},{quantity:100,cost:0.2}]}).cost,0.3,'add integer cents');
});
test('authority position will not estimate unknown costs or hide contradictory batch quantities',()=>{
 for(const p of [null,{}, {quantity:100,lots:null},{quantity:100,lots:[]},
  {quantity:100,lots:[{quantity:100,price:10,fee:5}]},
  {quantity:100,lots:[{quantity:100,cost:null}]},
  {quantity:100,lots:[{quantity:100,cost:-1}]},
  {quantity:100,lots:[{quantity:100,cost:1.001}]},
  {quantity:100,lots:[{quantity:200,cost:1005}]},
  {quantity:100,lots:[{quantity:100,cost:Number.MAX_SAFE_INTEGER}]},
  {quantity:100,costBasis:null,lots:[{quantity:100,cost:1005}]}]){
  assert.equal(authorityPositionReadout(p).cost,null,JSON.stringify(p));
 }
 assert.equal(authorityPositionReadout({quantity:100,costBasis:0,lots:[{quantity:100,cost:1005}]}).cost,0);
 assert.equal(authorityPositionReadout({quantity:100,basis:42.05,lots:[]}).cost,42.05,'compatible explicit account total');
});
test('current available quantity requires original same snapshot, both fingerprints and dated readonly evidence',()=>{
 const now=Date.parse('2026-11-17T10:00:00+08:00'),snapshot={revision:3,fingerprint:'a'.repeat(64),account:{fingerprint:'b'.repeat(64),positions:{'000001':{quantity:300,sellable:0}}}};
 const receipt={version:1,accountRevision:3,snapshotFingerprint:snapshot.fingerprint,accountFingerprint:snapshot.account.fingerprint,
  tradeDate:'2026-11-17',checkedAt:now,readOnly:true,canTrade:false,source:'original-authority-lots-and-orders',
  positions:[{symbol:'000001',quantity:300,sellableQuantity:300,lotReservedQuantity:0,pendingSellQuantity:100,availableQuantity:200}]};
 const view=authorityAvailability(snapshot,receipt,{now});assert.equal(view.positions.get('000001').availableQuantity,200);
 for(const patch of [{version:2},{accountRevision:2},{snapshotFingerprint:'c'.repeat(64)},{accountFingerprint:'c'.repeat(64)},
  {tradeDate:'2026-11-16'},{checkedAt:now+1},{checkedAt:now-86400000},{readOnly:false},{canTrade:true},{positions:[]},
  {positions:[{...receipt.positions[0],quantity:400}]},{positions:[{...receipt.positions[0],availableQuantity:undefined}]},
  {positions:[{...receipt.positions[0],pendingSellQuantity:-1}]},{positions:[receipt.positions[0],receipt.positions[0]]}]){
  assert.equal(authorityAvailability(snapshot,{...receipt,...patch},{now}),null,JSON.stringify(patch));
 }
 assert.equal(authorityAvailability(snapshot,receipt,{now:now+86400000}),null,'cross-day cached evidence is not current permission');
 assert.equal(authorityAvailability(snapshot,null,{now}),null,'old server contract remains unknown');
 const partlyUnknown=authorityAvailability(snapshot,{...receipt,positions:[{...receipt.positions[0],pendingSellQuantity:null,availableQuantity:null}]},{now});
 assert.equal(partlyUnknown.positions.get('000001').sellableQuantity,300);
 assert.equal(partlyUnknown.positions.get('000001').availableQuantity,null,'an explicitly unknown overflow result is not zero');
});
test('rule explanation remains a bounded official source reference and cannot approve account actions',()=>{
 const now=Date.parse('2026-12-03T19:00:00+08:00'),value={version:1,asOf:'2026-12-03',checkedAt:now,scope:'exchange-rule-shadow-reference',
  researchOnly:true,ruleApprovalGranted:false,canTrade:false,canNotify:false,originalExecutionGatesUnchanged:true,
  evidence:[{ruleId:'SSE-2026-main-cage',exchange:'SSE',sourceUrl:'https://www.sse.com.cn/official.docx',sourceSha256:'a'.repeat(64),
   observedAt:'2026-12-03T10:00:00.000Z',clauses:['3.3.14'],scope:'A-share',effectiveFrom:'2026-07-06',reviewedThrough:'2026-12-03',
   status:'bounded-official-text-inspected',originalConsumers:['research-price-cage.priceCage']}],
  availability:{priceCage:'input-not-certified',listingStage:'input-not-certified',afterHours:'channel-and-state-not-certified'}};
 const before=JSON.stringify(value),view=authorityRuleReadout(value,{now});
 assert.match(view.evidence[0].status,/非逐证券认证/);assert.equal(view.evidence[0].sourceSha256,'a'.repeat(64));assert.match(view.availability.afterHours,/未认证/);
 assert.equal(JSON.stringify(value),before);
 for(const patch of [{canTrade:true},{canNotify:true},{ruleApprovalGranted:true},{originalExecutionGatesUnchanged:false},{version:2},{checkedAt:now+1},{asOf:'2026-12-02'}]){
  assert.equal(authorityRuleReadout({...value,...patch},{now}),null,JSON.stringify(patch));
 }
 const row=value.evidence[0];
 for(const sourceUrl of ['javascript:alert(1)','https://sse.com.cn.evil.example/x','https://user:token@www.sse.com.cn/x','https://www.sse.com.cn/x?token=synthetic']){
  const invalid=authorityRuleReadout({...value,evidence:[{...row,sourceUrl}]},{now});assert.equal(invalid.evidence[0].sourceUrl,null);assert.match(invalid.evidence[0].status,/待核验/);
 }
 const later=authorityRuleReadout({...value,evidence:[{...row,observedAt:'2026-12-03T12:00:00Z'}]},{now});
 assert.match(later.evidence[0].status,/来源时点冲突/);
 const invalid=authorityRuleReadout({...value,evidence:[{...row,effectiveFrom:'2026-02-30',status:'__proto__'}]},{now});
 assert.equal(invalid.evidence[0].effectiveFrom,'未知');assert.equal(invalid.evidence[0].status,'来源状态未知');
});

test('paper control distinguishes the exact book commit from an accepted request, stale display or replica',()=>{
 const before={accountId:'pre',enabled:true,trackingRevision:7,trackingFingerprint:'b'.repeat(64)};
 const receipt={ok:true,enabled:false,revision:8,accountId:'pre',replica:false};
 const current={...before,enabled:false,trackingRevision:8,trackingFingerprint:'c'.repeat(64)};
 const confirm=(a={},b={},c={})=>paperTrackingConfirmed({...before,...a},{...receipt,...b},{ok:true,paper:{pre:{...current,...c}}},'pre');
 assert.equal(confirm(),true);
 for(const patch of [{accountId:'pool'},{trackingRevision:8},{trackingFingerprint:null},{enabled:null}])
  assert.equal(confirm(patch),false);
 for(const patch of [{ok:false},{replica:true},{revision:7},{revision:9},{accountId:'pool'},{enabled:true}])
  assert.equal(confirm({},patch),false);
 for(const patch of [{trackingRevision:7},{trackingRevision:9},{accountId:'pool'},{enabled:true},{trackingFingerprint:before.trackingFingerprint},
   {cashEvidence:{status:'reconciled',revision:7,fingerprint:current.trackingFingerprint,accountId:'pre'}}])
  assert.equal(confirm({},{},patch),false);
 assert.equal(paperTrackingConfirmed(before,receipt,null,'pre'),false);
});

test('declared book projection distinguishes position locks from rejected envelopes and missing marks',async()=>{
 const {declaredBookForReview:project,declarationCardFacts:facts}=await import('../public/nova/account-readout.mjs');
 const {cardReadIssue:issue}=await import('../public/nova/card-read-integrity.mjs');
 const flags={recordKind:'legacy-declared-estimate',brokerVerified:false,canTrade:false,userConfirmed:false,holdingPeriodKnown:false};
 const item={...flags,code:'600519',cost:11,shares:100,locked:true,muted:true};
 const book={...flags,ok:true,summary:{...flags,count:1,market:null,positionPct:null,profit:null,floatPct:null,dayPnl:null},valuationStatus:'incomplete',items:[item]};
 const result=project(book);
 assert.equal(item.locked,true);
 assert.throws(()=>project({...book,summary:{...book.summary,profit:0}}));
 const missing=project({...book,items:[{...item,quoteQuality:{status:'stale'},price:2,profitAmt:4}]});
 assert.equal(missing.summary.profit,null);
 assert.equal('profitAmt' in missing.items[0],false);
 assert.ok(!issue('/api/holdings',result));
 assert.ok(issue('/api/holdings',project({...book,locked:true})));
 assert.ok(issue('/api/holdings',project({...book,items:[{...item,denied:true}]})));
 assert.match(facts('C08',result,item.code)[0],/已锁定/);
 assert.match(facts('C07',result,item.code)[0],/提醒已暂停/);
 assert.match(facts('C09',result,item.code)[0],/总盈亏待核验/);
 assert.doesNotMatch(facts('C07',result,'000001')[0],/600519|暂停/);
 for(const patch of [{canTrade:true},{items:[]},{items:[{...item,locked:1}]},{items:[{...item,cost:0}]},
   {items:[item,item],summary:{...flags,count:2}},{valuationStatus:'empty'}])assert.throws(()=>project({...book,...patch}));
});

test('manual book terms require the original negative authority flags, revision and signed units',async()=>{
 const {declarationTerms}=await import('../public/nova/account-readout.mjs');
 const scope={recordKind:'legacy-declared-estimate',brokerVerified:false,canTrade:false,userConfirmed:false,holdingPeriodKnown:false};
 const book={...scope,ok:true,summary:{...scope,count:0,capital:0},items:[],valuationStatus:'empty',
  declarationRevision:'a'.repeat(64),cfg:{stopPct:-8,reducePct:-4,takePct:15,maxPosPct:90}};
 for(const key of ['brokerVerified','canTrade']){
  for(const value of [true,undefined,'false']){
   for(const bad of [{...book,[key]:value},{...book,summary:{...book.summary,[key]:value}}]){
    assert.match(declarationTerms(bad),/待核验/);
    assert.doesNotMatch(declarationTerms(bad),/不可交易|未经券商核验|90%/);
   }
  }
 }
 for(const patch of [{declarationRevision:''},{hidden:true},{locked:true},{denied:true},{partial:true}]){
  assert.match(declarationTerms({...book,...patch}),/待核验/);
 }
 assert.match(declarationTerms(book),/总资金 0 元（未设） · 总仓位上限 90% · 止损 -8% · 减仓预警 -4% · 止盈 15%/);
 assert.match(declarationTerms({...book,cfg:{maxPosPct:101,stopPct:8,reducePct:'0',takePct:-1}}),
  /总仓位上限 未知 · 止损 未知 · 减仓预警 未知 · 止盈 未知/);
});

test('declared marks distinguish pending, missing, zero and signed P&L without disclosing blocked books',async()=>{
 const {declarationValuation:show}=await import('../public/nova/account-readout.mjs');
 const flags={recordKind:'legacy-declared-estimate',brokerVerified:false,canTrade:false,userConfirmed:false,holdingPeriodKnown:false};
 const item={...flags,code:'600276',cost:45.6,shares:100,locked:true,muted:true,price:45.17};
 const book={...flags,ok:true,summary:{...flags,count:1,capital:10000,market:4517,profit:-43,positionPct:45.2},
  valuationStatus:'valued',items:[item],declarationRevision:'1'.repeat(64)};
 assert.match(show(book).rows[0],/来源待核 时点待核/);
 assert.match(show(book).summary,/仓位 未知/);
 const now=Date.parse('2026-12-22T10:00:00+08:00');
 item.valuationOnly=false;
 item.quoteQuality={quoteAt:now-15000,receivedAt:now-12000,quoteSource:'tencent',canNotify:true,
  quoteStatus:'recent-unverified',missingReason:null};
 assert.match(show(book,now).summary,/市值 4517 元 · 浮盈亏 -43 元 · 仓位 45.2%/);
 assert.equal(show(book,now).expiresAt,now+1);
 assert.match(show(book,now+1).summary,/市值 4517 元 · 浮盈亏 -43 元 · 仓位 未知/);
 for(const patch of [{canNotify:false},{receivedAt:now+1},{quoteStatus:'conflict'},{missingReason:'stale'}]){
  const copy=structuredClone(book);
  Object.assign(copy.items[0].quoteQuality,patch);
  assert.match(show(copy,now).summary,/仓位 未知/);
 }
 for(const key of ['partial','hidden','locked','canTrade','brokerVerified']){
  assert.equal(show({...book,[key]:true}),null);
 }
 const pending=show({...book,valuationStatus:'pending'});
 assert.match(pending.summary,/估值中 1 只 · 市值 未知 · 浮盈亏 未知 · 仓位 未知/);
 assert.match(pending.rows[0],/估价待核/);
 assert.equal(show({...book,valuationStatus:'incomplete'}),null);
 assert.match(show({...book,summary:{...book.summary,profit:0,positionPct:null}}).summary,/浮盈亏 0 元 · 仓位 未知/);
});

test('declared position expires in-place without another read or overwriting a replacement',async t=>{
 const {bindDeclarationSummary}=await import('../public/nova/account-readout.mjs');
 const now=Date.parse('2026-12-22T10:12:00+08:00');
 t.mock.timers.enable({apis:['Date','setTimeout'],now});
 const page=new EventTarget(),first={ownerDocument:page},next={ownerDocument:page};
 const view={summary:'仓位 10.2%',expiresAt:now+15001,expiredSummary:'仓位 未知'};
 bindDeclarationSummary(first,view);
 t.mock.timers.tick(15000);
 assert.equal(first.textContent,view.summary);
 bindDeclarationSummary(next,{...view,summary:'仓位 6%',expiresAt:now+16001});
 t.mock.timers.tick(1);
 assert.equal(first.textContent,view.expiredSummary);
 assert.equal(next.textContent,'仓位 6%');
 t.mock.timers.setTime(now+17000);
 page.dispatchEvent(new Event('visibilitychange'));
 assert.equal(next.textContent,view.expiredSummary);
});

test('C28 and the evidence workbench distinguish not required, missing and covered on the requested stock',async()=>{
 const {riskCoverageReadout}=await import('../public/nova/account-readout.mjs');
 const q={symbol:'600884',tradeDate:'2026-12-22'};
 const optional={kind:'previous-close',required:false,ready:true};
 const sector={kind:'sector',required:false,ready:true};
 const raw={...q,accountRevision:2,policyVersion:'test',checks:[optional,sector],
  evidenceReady:true,observedAt:1797927275000,paperOnly:true,verifiedLive:false};
 const before=JSON.stringify(raw),empty=riskCoverageReadout(raw,q);
 assert.match(empty.summary,/不代表执行风险已通过/);
 assert.equal(empty.rows.filter(r=>r[1].includes('不适用')).length,2);
 assert.equal(JSON.stringify(raw),before);
 const missing={...sector,required:true,ready:false,reasonCodes:['missing'],missingSymbols:[q.symbol]};
 const declined=riskCoverageReadout({...raw,evidenceReady:false,checks:[missing,optional]},q);
 assert.match(declined.summary,/证据不完整/);
 assert.ok(declined.rows.some(r=>r[0].includes('缺失股票')&&r[1]===q.symbol));
 const ready=riskCoverageReadout({...raw,checks:[optional,{...sector,required:true,evidenceRefs:[{id:'receipt'}]}]},q);
 assert.match(ready.summary,/仍需通过执行风控/);
 assert.match(JSON.stringify(ready.rows),/receipt/);
 for(const patch of [{tradeDate:'2026-12-21'},{symbol:'600885'},{verifiedLive:true},{checks:[optional,optional]}])
  assert.throws(()=>riskCoverageReadout({...raw,...patch},q));
});
