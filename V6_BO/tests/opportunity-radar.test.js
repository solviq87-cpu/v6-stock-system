'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createOpportunityRadar}=require('../src/server/opportunity-radar');
const {watchConditionAlert}=require('../src/core/watch-condition-alert');
const {createFastStockWatch}=require('../src/core/fast-stock-watch');
const base=Date.parse('2026-12-02T10:30:00+08:00'),day='2026-12-02';
const quote=now=>({code:'600001',name:'测试股',price:10,quoteAt:now-500,receivedAt:now,quoteSource:'tencent',quoteMode:'public-live-unverified',pct:0,canNotify:true,canTrade:true,volume:100});
const signal=now=>({...quote(now),ts:now,type:'趋势票',publicMarketDiscovery:true,signalId:'a'.repeat(64),evidenceArchiveStatus:'archived',qualityEvidence:{canNotify:true},logic:'原策略条件',invalidWhen:'原条件不成立'});
function fixture(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'radar-journal-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));let now=base;return {root,clock:()=>now,advance:n=>now+=n};}
test('original trigger identity and price survive restart, fresh quotes cannot revive withdrawn evidence',t=>{
 const f=fixture(t),r=createOpportunityRadar({...f,canWrite:()=>true});r.observe({signals:[signal(base)],quotes:[quote(base)]});
 let row=r.view({day,quotes:[quote(base)]}).items[0];assert.equal(row.rootSignalId,'a'.repeat(64));assert.equal(row.firstPrice,10);assert.equal(row.currentValid,true);assert.equal(row.currentDayChangePct,0);assert.equal(row.currentQuoteSource,'tencent');
 f.advance(1000);r.observe({signals:[signal(base)],quotes:[{...quote(f.clock()),price:11}],newsReview:()=>({status:'blocked'})});
 row=r.view({day,quotes:[quote(f.clock())]}).items[0];assert.equal(row.kind,'invalid');assert.equal(row.firstPrice,10);
 const again=createOpportunityRadar({...f,canWrite:()=>true});again.observe({signals:[signal(base)],quotes:[quote(f.clock())]});
 row=again.view({day,quotes:[quote(f.clock())]}).items[0];assert.equal(row.kind,'invalid');assert.equal(row.history.length,2);
 f.advance(16000);row=again.view({day,quotes:[quote(base)]}).items[0];assert.equal(row.currentPrice,null);assert.equal(row.currentValid,false);
});
test('watch prices and conditions stay private in the original journal, and equal state does not append',t=>{
 const f=fixture(t),r=createOpportunityRadar({...f,canWrite:()=>true}),q=quote(base);
 const c={direction:'above',price:10.1,approachDistance:.2,expiresAt:base+60000};
 const event=watchConditionAlert({code:q.code,condition:c},q,{now:base});assert.equal(event.watchCondition.state,'near');
 const s={...signal(base),...event,signalId:'b'.repeat(64)};r.observe({signals:[s],quotes:[q]});
 assert.equal(r.view({day,quotes:[q]}).items.length,0);assert.equal(r.view({day,publicOnly:false,actor:'edit',quotes:[q]}).items.length,1);
 assert.equal(watchConditionAlert({code:q.code,condition:c},q,{now:base,previous:r.watchState(q.code)}),null);
 r.observe({signals:[s],quotes:[q]});assert.equal(r.view({day,publicOnly:false,actor:'edit',quotes:[q]}).items[0].history.length,1);
 const restarted=createOpportunityRadar({...f,canWrite:()=>true});assert.equal(restarted.watchState(q.code).state,'near');
 f.advance(2000);assert.equal(watchConditionAlert({code:q.code,condition:c},{...quote(f.clock()),price:10.2},{now:f.clock(),previous:restarted.watchState(q.code)}).watchCondition.state,'confirmed');
});
test('legacy watch rows survive editing and invalid user thresholds are rejected',t=>{
 const f=fixture(t),store=createFastStockWatch(path.join(f.root,'watch.json'));store.set('600001',true,'测试');assert.deepEqual(store.read(),[{code:'600001',name:'测试'}]);
 const c={direction:'below',price:10,approachDistance:0,expiresAt:base+60000};store.set('600001',true,'测试',c);assert.deepEqual(store.read()[0].condition,c);
 assert.throws(()=>store.set('600001',true,'测试',{...c,price:NaN}));assert.throws(()=>store.set('600001',true,'测试',{...c,expiresAt:8640000000000001}));store.set('600001',true,'测试');assert.deepEqual(store.read()[0].condition,c);
 store.set('600001',true,'测试',null);assert.equal(store.read()[0].condition,undefined);
});
test('the journal records score changes only across confirmed, comparable signals and archives the news veto',t=>{
 const f=fixture(t),r=createOpportunityRadar({...f,canWrite:()=>true});
 function observe(id,score,version,news='available'){
  f.advance(1000);
  const now=f.clock();
  r.observe({signals:[{...signal(now),signalId:id.repeat(64),strategyVersion:version,probKind:'score',prob:score}],
   quotes:[quote(now)],newsReview:()=>({status:news})});
  return r.view({day,quotes:[quote(now)]}).items[0].history.at(-1).eventTypes;
 }
 assert.deepEqual(observe('a',27,'v1'),['confirmed']);
 assert.deepEqual(observe('b',30,'v1'),['strengthened']);
 assert.deepEqual(observe('c',28,'v1'),['weakened']);
 assert.deepEqual(observe('d',20,'v2'),[]);
 assert.deepEqual(observe('e',10,'v2','blocked'),['risk','invalidated']);
 const reopened=createOpportunityRadar({...f,canWrite:()=>true});
 assert.deepEqual(reopened.view({day,quotes:[quote(f.clock())]}).items[0].history.at(-1).eventTypes,['risk','invalidated']);
});

test('same-state quotes update the displayed condition gap without rewriting the frozen event, and expiry invalidates a fresh quote',t=>{
 const f=fixture(t),r=createOpportunityRadar({...f,canWrite:()=>true}),q=quote(base),c={direction:'above',price:10.1,approachDistance:.2,expiresAt:base+1000};
 const event=watchConditionAlert({code:q.code,condition:c},q,{now:base});r.observe({signals:[{...signal(base),...event}],quotes:[q]});
 f.advance(500);let row=r.view({day,publicOnly:false,actor:'edit',quotes:[{...quote(f.clock()),price:10.05}]}).items[0];
 assert.equal(row.conditions[0].value,10.05);assert.equal(row.conditions[0].gap,-.05);assert.equal(row.history.length,1);assert.equal(row.firstPrice,10);
 f.advance(501);row=r.view({day,publicOnly:false,actor:'edit',quotes:[{...quote(f.clock()),price:10.2}]}).items[0];
 assert.equal(row.kind,'invalid');assert.equal(row.stage,'失效');assert.equal(row.currentValid,false);
});

test('future signals and replayed identities cannot reconfirm a withdrawn opportunity after restart',t=>{
 const f=fixture(t),opts={...f,canWrite:()=>true},radar=createOpportunityRadar(opts);
 radar.observe({signals:[signal(base)],quotes:[quote(base)]});
 f.advance(1000);
 radar.observe({signals:[signal(base)],quotes:[quote(f.clock())],newsReview:()=>({status:'blocked'})});
 const restored=createOpportunityRadar(opts);
 f.advance(1000);
 for(const ts of [base,base+3000,Number.MAX_SAFE_INTEGER]){
  restored.observe({signals:[{...signal(ts),signalId:'b'.repeat(64)}],quotes:[quote(f.clock())]});
  assert.equal(restored.view({day}).items[0].kind,'invalid');
 }
 restored.observe({signals:[{...signal(f.clock()),signalId:'c'.repeat(64)}],quotes:[quote(f.clock())]});
 assert.equal(restored.view({day}).items[0].currentValid,true);
});

test('a delayed batch keeps the newer price and a read-only instance reports no committed event',t=>{
 const f=fixture(t),r=createOpportunityRadar({...f,canWrite:()=>true});
 r.observe({signals:[signal(base)],quotes:[quote(base)]});
 f.advance(2000);
 r.observe({signals:[signal(f.clock())],quotes:[{...quote(f.clock()),price:11}]});
 r.observe({signals:[signal(base)],quotes:[quote(base)]});
 const row=r.view({day}).items[0];
 assert.equal(row.currentPrice,11);
 assert.equal(row.currentValid,true);
 const replica=createOpportunityRadar(f);
 assert.equal(replica.observe({signals:[{...signal(f.clock()),retracted:true}],quotes:[quote(f.clock())]}),false);
});

test('unknown operator names stay unknown',()=>{
 const {conditionView}=require('../src/server/opportunity-radar');
 for(const operator of ['constructor','toString','hasOwnProperty','?']){
  assert.equal(conditionView({value:1,threshold:1,source:'test',updatedAt:base,operator},base).satisfied,null);
 }
});

test('late prices cannot preempt a current sector news veto or become its event price',t=>{
 const f=fixture(t),r=createOpportunityRadar({...f,canWrite:()=>true});
 const first={...signal(base),sector:'银行'};
 r.observe({signals:[first],quotes:[quote(base)]});
 f.advance(1000);
 const review=stock=>({status:stock.sector==='银行'?'blocked':'available'});
 r.observe({signals:[first],quotes:[quote(base-1000)],newsReview:review});
 const row=r.view({day}).items[0];
 assert.equal(row.kind,'invalid');
 assert.deepEqual(row.history.at(-1).eventTypes,['risk','invalidated']);
 assert.equal(row.history.at(-1).price,null);
 assert.equal(row.firstPrice,10);
});

test('batch receipt reports only eligible unique original times including zero spread',t=>{
 const f=fixture(t),r=createOpportunityRadar(f);
 const first=quote(base),last={...first,code:'000002',quoteAt:base-200};
 const duplicate={...first,code:'000003'};
 const stale={...first,code:'000004',quoteAt:base-16000};
 r.observe({publicOnly:true,quotes:[first,last,duplicate,duplicate,stale]});
 const receipt=r.view({day}).scanReceipt;
 assert.equal(receipt.qualified,2);
 assert.equal(receipt.firstQuoteAt,first.quoteAt);
 assert.equal(receipt.lastQuoteAt,last.quoteAt);
 assert.equal(receipt.spanMs,300);
 for (const [quotes,span] of [[[first],0],[[stale],null]]){
  r.observe({publicOnly:true,quotes});
  assert.equal(r.view({day}).scanReceipt.spanMs,span);
 }
});

test('a journal failure does not publish confirmation for an uncommitted revision',t=>{
 const f=fixture(t),r=createOpportunityRadar({...f,canWrite:()=>true});
 r.observe({signals:[signal(base)],quotes:[quote(base)]});
 f.advance(1000);
 const folder=path.join(f.root,day,'600001'),backup=folder+'.backup';
 fs.renameSync(folder,backup);fs.writeFileSync(folder,'unavailable');
 const update={...signal(f.clock()),signalId:'c'.repeat(64)};
 assert.equal(r.observe({signals:[update],quotes:[quote(f.clock())]}),false);
 assert.equal(r.view({day}).items[0].currentValid,false);
 assert.equal(r.view({day}).status,'partial');
 fs.unlinkSync(folder);fs.renameSync(backup,folder);
 assert.equal(r.observe({signals:[update],quotes:[quote(f.clock())]}),true);
 assert.equal(r.view({day}).items[0].currentValid,true);
 assert.equal(r.view({day}).error,null);
});

test('journal event references survive retries and are isolated by original visibility',()=>{
 const {signalStreamPayload}=require('../src/core/intraday-discoveries');
 const pub={...signal(base),strategyVersion:'v1',account:'private-fixture'};
 const privateSignal={...pub,publicMarketDiscovery:false,signalId:'b'.repeat(64)};
 const missing={...pub,evidenceArchiveStatus:'unavailable',signalId:'d'.repeat(64)};
 const rows=[pub,privateSignal,pub,missing,{...pub,ts:base+1,signalId:'e'.repeat(64)}];
 const first=signalStreamPayload(rows,'public',base),retry=signalStreamPayload(rows,'public',base+1);
 assert.deepEqual(first.items.map(i=>i.event.id),[pub.signalId]);
 assert.deepEqual(first.items[0].event,retry.items[0].event);
 assert.deepEqual(first.items[0].event.data,{scope:'public',tradeDate:day,quoteAt:pub.quoteAt,receivedAt:base,strategyVersion:'v1'});
 assert.equal(JSON.stringify(first).includes('private-fixture'),false);
 assert.deepEqual(signalStreamPayload(rows,'editor',base).items.map(i=>i.event.id),[privateSignal.signalId]);
 assert.equal(signalStreamPayload(rows,'unknown',base).items.length,0);
});

test('a failed private watch update cannot certify its newer quote or leak the failure to public viewers',t=>{
 const f=fixture(t),r=createOpportunityRadar({...f,canWrite:()=>true});
 const watch={key:'original-private-watch',state:'confirmed',direction:'above',price:9,expiresAt:base+60000};
 const first={...signal(base),watchCondition:watch,publicMarketDiscovery:false};
 r.observe({signals:[first],quotes:[quote(base)]});
 assert.equal(r.view({day,publicOnly:false,actor:'edit'}).items[0].currentValid,true);
 f.advance(1000);
 const dir=path.join(f.root,day,'600001'),backup=dir+'.backup';
 fs.renameSync(dir,backup);fs.writeFileSync(dir,'unavailable');
 const changed={...first,...quote(f.clock()),ts:f.clock(),signalId:'f'.repeat(64)};
 r.observe({signals:[changed],quotes:[quote(f.clock())]});
 assert.equal(r.view({day,publicOnly:false,actor:'edit'}).items[0].currentValid,false);
 assert.equal(r.view({day}).error,null);
 fs.unlinkSync(dir);fs.renameSync(backup,dir);
 r.observe({signals:[changed],quotes:[quote(f.clock())]});
 const restored=r.view({day,publicOnly:false,actor:'edit'});assert.equal(restored.error,null);
 assert.equal(restored.items[0].currentValid,true);
});

test('radar separates observation, an explicit same-quote trading restriction and unknown fills',t=>{
 const f=fixture(t),r=createOpportunityRadar({...f,canWrite:()=>true});
 const q=quote(base);
 r.observe({signals:[signal(base)],quotes:[q]});
 const read=(quotes,now=base)=>r.view({day,now,quotes}).items[0];
 assert.equal(read([q]).currentValid,true);
 assert.equal(read([q]).canTrade,false);
 assert.equal(read([q]).executionRestriction,null);
 for(const [flags,reason] of [[{suspended:true},'suspended'],[{tradable:false},'source-untradable']]){
  const restricted={...q,...flags};
  const row=read([restricted]);
  assert.deepEqual(row.executionRestriction,{reason,at:q.quoteAt,source:q.quoteSource});
  assert.equal(row.currentValid,false);
  assert.equal(row.canTrade,false);
  for(const quotes of [[{...restricted,fixture:true}],[{...restricted,sourceConflict:true}],[restricted,{...restricted}],[{...restricted,code:'600002'}]]){
   assert.equal(read(quotes).executionRestriction,null);
  }
  assert.equal(read([restricted],base+16000).executionRestriction,null);
 }
});

test('merged source conclusions retain their own first quote, scope, strategy and read generation',t=>{
 const f=fixture(t),r=createOpportunityRadar({...f,canWrite:()=>true});
 const read=(edit)=>r.view({day,quotes:[quote(f.clock())],publicOnly:!edit,actor:edit?'edit':'view'}).items[0];
 const pub={...signal(base),strategyVersion:'original-A',matchedStrategies:[{id:'trend-A',label:'趋势A',family:'trend'}]};
 r.observe({signals:[pub],quotes:[quote(base)]});
 const marked=read(true);
 r.updateReceiver('edit',{action:'read',revision:0,items:[{id:marked.rootSignalId,version:marked.readVersion}]});
 f.advance(1500);
 const privateSignal={...signal(f.clock()),publicMarketDiscovery:false,signalId:'b'.repeat(64),type:'私密条件',
  watchCondition:{state:'near',direction:'above',price:11,expiresAt:base+60000},strategyVersion:'private-B'};
 r.observe({signals:[pub,privateSignal],quotes:[quote(f.clock())]});
 const member=read(true),visible=read(false),parts=member.sourceConclusions;
 assert.equal(member.sinceRead.status,'changed');assert.ok(member.sinceRead.kinds.includes('discovery'));
 assert.equal(parts.length,2);
 const p=parts.find(v=>v.scope==='public'),w=parts.find(v=>v.scope==='private');
 assert.equal(p.firstDiscoveredAt,base);assert.equal(p.strategyVersion,'original-A');
 assert.deepEqual(p.strategyEvidence,[{id:'trend-A',label:'趋势A',firstSeenAt:base,quoteAt:pub.quoteAt,source:'tencent',version:'original-A',targetHorizon:null,price:10}]);
 assert.equal(w.firstDiscoveredAt,privateSignal.ts);assert.equal(w.firstQuoteAt,privateSignal.quoteAt);
 assert.equal(w.rootSignalId,privateSignal.signalId);assert.equal(w.strategyVersion,'private-B');
 assert.equal(visible.sourceConclusions.length,1);
 for(const secret of [privateSignal.signalId,'private-B','私密条件'])assert.ok(!JSON.stringify(visible).includes(secret));
 assert.equal(visible.sinceRead,undefined);
 assert.equal(visible.readVersion,undefined);
 assert.equal(visible.unread,null);
 r.updateReceiver('edit',{revision:1,action:'read',items:[{id:member.rootSignalId,version:member.readVersion}]});
 f.advance(1000);
 r.observe({signals:[pub,privateSignal],quotes:[quote(f.clock())],newsReview:()=>({status:'blocked'})});
 const changes=read(true).sinceRead;
 assert.equal(changes.status,'changed');assert.equal(changes.complete,true);assert.ok(changes.kinds.includes('risk'));assert.ok(changes.kinds.includes('invalidated'));
});

test('joined opportunities retain both notification attempts and scope each receipt to the visible security',t=>{
 const f=fixture(t),r=createOpportunityRadar({...f,canWrite:()=>true});
 const pub=signal(base);r.observe({signals:[pub],quotes:[quote(base)]});f.advance(1000);
 const privateSignal={...signal(f.clock()),publicMarketDiscovery:false,signalId:'b'.repeat(64),type:'私密条件',
   watchCondition:{state:'near',direction:'above',price:11,expiresAt:base+60000}};
 r.observe({signals:[pub,privateSignal],quotes:[quote(f.clock())]});
 const refs=([s,code=s.code])=>({code,signalId:s.signalId,ts:s.ts});
 const attempt=(id,...signals)=>({id,ts:f.clock(),status:'queued',signalRefs:signals.map(refs)});
 const pushes=[attempt('public',[pub]),attempt('private',[privateSignal]),attempt('batch',[pub],[privateSignal]),
  attempt('wrong-code',[pub,'000001']),{...attempt('future',[pub]),ts:f.clock()+1}];
 const read=edit=>r.view({day,quotes:[quote(f.clock())],publicOnly:!edit,actor:edit?'edit':'view',pushes}).items[0];
 const joined=read(true);
 assert.deepEqual(joined.notifications.map(x=>x.id),['public','private','batch']);
 assert.equal(joined.notifications.every(x=>x.deliveryStatus==='queued'&&x.receiverConfirmed===false),true);
 assert.equal(joined.sourceConclusions.every(x=>/^[a-f0-9]{64}$/.test(x.stateEvidenceId)),true);
 assert.deepEqual(read(false).notifications,[]);
});

test('radar binds original dual-channel receipts before card merge without claiming device delivery',t=>{
 const f=fixture(t),r=createOpportunityRadar({...f,canWrite:()=>true});
 const pub=signal(base);r.observe({signals:[pub],quotes:[quote(base)]});f.advance(1000);
 const priv={...signal(f.clock()),publicMarketDiscovery:false,signalId:'b'.repeat(64),type:'私密条件',watchCondition:{state:'near',direction:'above',price:11,expiresAt:base+60000}};
 r.observe({signals:[pub,priv],quotes:[quote(f.clock())]});
 const ref=s=>({code:s.code,signalId:s.signalId,ts:s.ts});
 const make=(id,channel,refs)=>({id,channel,ts:f.clock(),status:'✅ 网关已受理',detail:'accepted',title:'sensitive-test-title',extra:{signalRefs:refs},note:'sensitive-test-note'});
 const pushes=[make('public','飞书',[ref(pub)]),make('private','飞书·私密',[ref(priv)]),make('mixed','飞书',[ref(pub),ref(priv)]),
  make('email','邮箱',[ref(pub)]),make('unidentified','other',[ref(pub)]),
  {...make('aliases','飞书',[ref(priv)]),signalRefs:[ref(pub)]},make('wrong-day','飞书',[{...ref(pub),ts:base-86400000}]),
  {...make('unknown','飞书',[ref(pub)]),error:'timeout'}, {...make('bad-channel','https://sensitive.invalid/token',[ref(pub)]),status:'sensitive-test-label'}];
 const read=(actor,publicOnly)=>r.view({day,now:f.clock(),actor,publicOnly,quotes:[quote(f.clock())],pushes}).items[0];
 const rows=read('edit',false).notifications;
 assert.deepEqual(rows.map(x=>x.id),['public','private','mixed','email','unidentified','unknown','bad-channel']);
 assert.deepEqual(rows.slice(0,4).map(x=>x.channel),['feishu-public','feishu-private','feishu-public','email']);
 assert.deepEqual(rows[0].signals,[{id:pub.signalId,scope:'public'}]);assert.deepEqual(rows[1].signals,[{id:priv.signalId,scope:'private'}]);
 assert.equal(rows[2].scopeWarning,'private-signal-nonprivate-channel');assert.equal(rows[0].scopeWarning,'none');
 assert.equal(rows[0].gatewayAccepted,true);assert.ok(rows.every(x=>x.receiverConfirmed===false));
 assert.equal(rows[5].deliveryStatus,'unconfirmed');assert.equal(rows[6].channel,'unknown');
 assert.ok(!JSON.stringify(rows).includes('sensitive'));
 assert.deepEqual(read('view',true).notifications,[]);assert.deepEqual(read('view',false).notifications,[]);
});

test('same-state archive additions persist once, retain exact receipts across restart and never re-confirm',t=>{
 const f=fixture(t),opts={...f,canWrite:()=>true},r=createOpportunityRadar(opts);
 const first={...signal(base),matchedStrategies:[{id:'trend',label:'趋势'}]};
 const added={...first,signalId:'b'.repeat(64)};
 const batch={signals:[first,added,added],quotes:[quote(base)]};
 r.observe({signals:[first],quotes:batch.quotes});
 assert.equal(r.observe(batch),true);
 assert.equal(r.observe(batch),false);
 const push={id:'added',ts:base,channel:'飞书',status:'queued',signalRefs:[{signalId:added.signalId,ts:base,code:added.code}]};
 const view={actor:'edit',publicOnly:false,day,pushes:[push],quotes:batch.quotes};
 const reopened=createOpportunityRadar(opts),row=reopened.view(view).items[0];
 assert.deepEqual(row.signalIds,[first.signalId,added.signalId]);
 assert.equal(row.rootSignalId,first.signalId);
 assert.deepEqual(row.history.map(h=>h.eventTypes),[['confirmed'],[]]);
 assert.deepEqual(row.notifications.map(n=>n.id),['added']);
 assert.equal(row.currentValid,false);
 assert.equal(row.canTrade,false);
 assert.equal(reopened.observe(batch),false);
});

test('older same-day archives retain independent identities without borrowing newer rule matches or receipt times',t=>{
 const f=fixture(t),opts={...f,canWrite:()=>true},r=createOpportunityRadar(opts);
 const early={...signal(base),strategyVersion:'old',type:'资金流入'};
 f.advance(20000);
 const now=f.clock(),latest={...signal(now),strategyVersion:'new',signalId:'e'.repeat(64),mergedSignalIds:['c'.repeat(64)]};
 const invalid={...early,evidenceArchiveStatus:'unavailable',signalId:'d'.repeat(64)};
 const future={...early,ts:now+1,signalId:'f'.repeat(64)};
 const prior={...early,ts:base-86400000,signalId:'1'.repeat(64)};
 const hidden={...early,publicMarketDiscovery:false,signalId:'2'.repeat(64)};
 const batch={signals:[latest,early,invalid,future,prior,hidden],quotes:[quote(now)]};
 r.observe(batch);
 const push=(id,s,ts,refTime=s.ts)=>({id,ts,channel:'飞书',status:'queued',signalRefs:[{signalId:s.signalId,code:s.code,ts:refTime}]});
 const pushes=[push('old',early,base+10),push('latest',latest,now),push('wrong-time',latest,now,base),
  push('premature',latest,base+1,null),push('hidden',hidden,now),push('unverified',invalid,now)];
 const check=radar=>{
  const row=radar.view({day,publicOnly:false,actor:'edit',pushes,quotes:batch.quotes}).items[0];
  assert.deepEqual(row.signalIds,[early.signalId,latest.signalId]);
  assert.deepEqual(row.notifications.map(n=>n.id),['old','latest']);
  assert.deepEqual(row.strategies,[latest.type]);
  assert.equal(row.rootSignalId,latest.signalId);
  assert.equal(row.firstDiscoveredAt,now);
  assert.equal(row.strategyVersion,'new');
  assert.equal(radar.view({day,pushes}).items[0].notifications.length,0);
 };
 check(r);check(createOpportunityRadar(opts));
});

test('a newer public observation can lead the card without suppressing older archived signal identity',t=>{
 const f=fixture(t),r=createOpportunityRadar({...f,canWrite:()=>true});
 const archived=signal(base);f.advance(1000);
 const q=quote(f.clock()),observation={...q,ts:f.clock(),observationSignature:'market-v1',publicMarketDiscovery:true,
   type:'市场观察',matchedStrategies:[{id:'market',label:'市场观察'}]};
 const feed={observations:[observation],quotes:[q]};
 r.observe(feed);
 assert.equal(r.observe({...feed,signals:[archived]}),true);
 const row=r.view({day}).items[0];
 assert.deepEqual(row.signalIds,[archived.signalId]);
 assert.deepEqual(row.strategies,['市场观察']);
 assert.equal(row.strategyEvidence.length,1);
 assert.equal(row.canTrade,false);
 assert.equal(r.observe({...feed,signals:[archived]}),false);
});

test('missing or impossible raw quote identities cannot be merged into rule evidence',()=>{
 const {mergeSameQuote}=require('../src/server/opportunity-radar');
 for(const patch of [{quoteAt:undefined},{quoteAt:0},{quoteAt:base+1},{quoteSource:undefined},{quoteSource:'  '}]) {
  const left={...signal(base),...patch},right={...left,signalId:'b'.repeat(64)};
  assert.equal(mergeSameQuote(left,right,base),right);
 }
});

test('editor reconciles distinct triggers to the original log, with no reason or acceptance inferred from text',async t=>{
 const f=fixture(t),r=createOpportunityRadar({...f,canWrite:()=>true});
 const first=signal(base),next={...signal(base+1100),signalId:'b'.repeat(64)},missing={...signal(base+1200),signalId:'c'.repeat(64)};
 f.advance(2500);
 r.observe({signals:[missing,next,first],quotes:[quote(f.clock())]});
 const log=(s,status,more={})=>({ts:f.clock(),status,channel:'飞书·私密',extra:{signalRefs:[{code:s.code,ts:s.ts,signalId:s.signalId}]},...more});
 const accepted=log(first,'✅ 网关已受理(私密)',{detail:'accepted'});
 const pushes=[accepted,accepted,log(next,'股票订阅未通过·不外发',{note:'private-test-note'}),
  log(missing,'gateway-accepted',{extra:{signalRefs:[{signalId:missing.signalId,ts:base}]}})];
 const view=()=>r.view({day,publicOnly:false,actor:'edit',pushes,quotes:[quote(f.clock())]}).items[0];
 const row=view(),{notificationReceiptLines:lines}=await import('../public/nova/radar-receipt-view.mjs');
 assert.equal(row.signalIds.length,3);
 assert.deepEqual(row.notifications.map(p=>p.triggerTimes),[[base],[base],[next.ts]]);
 const text=lines(row,'edit',f.clock()).join(' ');
 assert.match(text,/流水已关联 2\/3 .*飞书网关受理 1 项/);
 assert.match(text,/未匹配 1 项.*cccccccccccc/);
 assert.match(text,/股票订阅未通过/);assert.match(text,/2500 毫秒/);assert.match(text,/1400 毫秒/);
 assert.doesNotMatch(JSON.stringify(row.notifications),/private-test-note/);
 assert.deepEqual(lines(row,'view',f.clock()),[]);
 assert.deepEqual(r.view({day,pushes}).items[0].notifications,[]);
 const invalid={...row.notifications[0],triggerTimes:[f.clock()+1]};
 assert.doesNotMatch(lines({...row,notifications:[invalid]},'edit',f.clock()).join(' '),/受理|毫秒/);
 pushes.splice(0,pushes.length,log(first,'🚫 条数闸门',{gatewayAccepted:true}),log(next,'夜间静默拦截'));
 const blocked=lines(view(),'edit',f.clock()).join(' ');
 assert.match(blocked,/夜间静默/);assert.doesNotMatch(blocked,/条数限制/);
});
test('conflicting copies of the same reference cannot promote the valid-looking half of a receipt',async t=>{
 const f=fixture(t),r=createOpportunityRadar({...f,canWrite:()=>true});
 const s=signal(base),ref={code:s.code,ts:s.ts,signalId:s.signalId};
 r.observe({signals:[s],quotes:[quote(base)]});
 const view=refs=>r.view({day,publicOnly:false,actor:'edit',quotes:[quote(base)],
  pushes:[{ts:base,channel:'飞书',status:'gateway-accepted',signalRefs:refs}]}).items[0];
 assert.equal(view([ref,ref]).notifications.length,1);
 for(const differing of [{...ref,ts:base+1},{...ref,code:'600999'}]){
  const row=view([ref,differing]);
  assert.deepEqual(row.notifications,[]);
  const lines=(await import('../public/nova/radar-receipt-view.mjs')).notificationReceiptLines(row,'edit',base);
  assert.match(lines.join(' '),/已关联 0\/1 .*未匹配 1 项.*缺失不等于未发送/);
 }
});

test('one corrupt journal code does not abandon other codes, and the failed code cannot mint a new root',t=>{
 const f=fixture(t),r=createOpportunityRadar({...f,canWrite:()=>true});
 const q2=now=>({...quote(now),code:'600002',name:'另一股'});
 const s2=now=>({...signal(now),code:'600002',name:'另一股',signalId:'d'.repeat(64)});
 r.observe({signals:[signal(base),s2(base)],quotes:[quote(base),q2(base)]});
 assert.equal(r.view({day,quotes:[quote(base),q2(base)]}).items.length,2);
 const dir=path.join(f.root,day,'600002');
 for(const name of fs.readdirSync(dir))fs.writeFileSync(path.join(dir,name),'{"corrupt":true}');
 const restarted=createOpportunityRadar({...f,canWrite:()=>true});
 let view=restarted.view({day,quotes:[quote(base),q2(base)]});
 assert.ok(view.error,'partial restore is reported, not hidden');
 assert.deepEqual(view.items.map(row=>row.code),['600001'],'healthy code history survives');
 f.advance(1000);
 restarted.observe({signals:[s2(f.clock())],quotes:[q2(f.clock())]});
 view=restarted.view({day,quotes:[quote(f.clock()),q2(f.clock())]});
 assert.deepEqual(view.items.map(row=>row.code),['600001'],
  'restore-incomplete code fails closed instead of flipping to a new root history');
 restarted.observe({signals:[signal(f.clock())],quotes:[{...quote(f.clock()),price:11}]});
 assert.equal(restarted.view({day,quotes:[quote(f.clock())]}).items[0].code,'600001');
});

test('restart restores the first signal even behind 200 unrelated later observations',t=>{
 const f=fixture(t),r=createOpportunityRadar({...f,canWrite:()=>true});
 const journal=require('../src/core/production-signal-journal');
 const {createProductionSignalEvidence}=require('../src/core/signal-evidence-chain');
 r.observe({signals:[signal(base)],quotes:[quote(base)]});
 for(let i=0;i<200;i++){
  f.advance(1);
  const now=f.clock();
  journal.appendEvidence(f.root,createProductionSignalEvidence({code:'600001',type:'其他观察',recordKind:'observation',
   triggerAt:now,capturedAt:now,strategyVersion:'fixture',quote:quote(now),conditions:[],inputs:{metrics:{i}},
   risk:{invalidWhen:'失效'},supportingReasons:[],opposingReasons:[]}),{clock:f.clock});
 }
 const restored=createOpportunityRadar({...f,canWrite:()=>true});
 f.advance(1000);
 const q={...quote(f.clock()),price:11};
 restored.observe({signals:[{...signal(f.clock()),price:11,signalId:'b'.repeat(64)}],quotes:[q]});
 const item=restored.view({day,quotes:[q]}).items[0];
 assert.equal(item.rootSignalId,'a'.repeat(64));
 assert.equal(item.firstPrice,10);
});

test('SSE rechecks the original quote at delivery without erasing an archived discovery',()=>{
 const {signalStreamPayload,intradayDiscoveries}=require('../src/core/intraday-discoveries');
 const pub=signal(base),privateSignal={...pub,publicMarketDiscovery:false};
 for(const [row,scope] of [[pub,'public'],[privateSignal,'editor']]){
  const send=(at,patch={})=>signalStreamPayload([{...row,...patch}],scope,at).items.length;
  assert.equal(send(row.quoteAt+15000),1);
  assert.equal(send(row.quoteAt+15001),0);
  for(const patch of [{receivedAt:null},{quoteAt:base+1},{qualityEvidence:{canNotify:false}},
   {quoteSource:null},{price:0},{quoteMode:'replay'},{sourceConflict:true}])assert.equal(send(base,patch),0);
 }
 assert.equal(intradayDiscoveries([pub],day,base+60000).items.length,1);
});

test('an archived SSE quote cannot cross lunch, an auction boundary or the close',()=>{
 const {signalStreamPayload}=require('../src/core/intraday-discoveries');
 for(const edge of ['09:30','11:30','14:57','15:00']){
  const now=Date.parse(day+'T'+edge+':00+08:00'),row=signal(now-100);
  assert.equal(signalStreamPayload([row],'public',now-1).items.length,1);
  assert.equal(signalStreamPayload([row],'public',now).items.length,0);
 }
});

test('receiver readback validates the dated archive, nonempty and unknown rows and the complete preference contract',async t=>{
 const {checkedRadarResult,validReceiver,receiverAuditReceipt}=await import('../public/nova/radar-card-check.mjs');
 const f=fixture(t),r=createOpportunityRadar({...f,canWrite:()=>true});
 const read=()=>r.view({day,actor:'edit',quotes:[quote(base)]});
 const check=(result,extra={})=>checkedRadarResult({ok:true,result,...extra},day);
 const empty=read();
 assert.ok(check(empty));
 r.observe({signals:[signal(base)],quotes:[quote(base)]});
 const result=read();
 assert.equal(result.total,1);
 assert.equal(check(result),result);
 for(const field of ['observedAt','firstQuoteAt','firstDiscoveredAt','currentQuoteAt','lastConfirmedAt'])
  assert.equal(check({...result,items:[{...result.items[0],[field]:base-86400000}]}),null);
 assert.ok(check({...empty,revision:'0|'}));
 const frame=base+'|'+result.items.map(x=>x.rootSignalId+'/'+x.revision).join(',');
 assert.ok(check({...result,revision:frame}));
 const input={ok:true,result:{...result,revision:frame}};
 const projected=receiverAuditReceipt(input,day);
 assert.equal(projected.result.marketFrameKey,frame);
 assert.equal(projected.result.receiver,result.receiver);
 assert.ok(!Object.hasOwn(projected.result.items[0],'sourceConclusions'));
 for(const invalid of [{denied:true},{simulated:true},{observedAt:base-86400000}]){
  const bad={...result.items[0],sourceConclusions:[invalid]};
  assert.throws(()=>receiverAuditReceipt({ok:true,result:{...result,items:[bad]}},day));
 }
 assert.equal(input.result.revision,frame);
 assert.ok(!Object.hasOwn(projected.result,'revision'));
 assert.equal(receiverAuditReceipt({ok:true,result:empty},day).result,empty);
 for(const patch of [{revision:'0|'},{marketFrameKey:'other'},{error:'bad'},{receiver:{...result.receiver,revision:'0|'}}])
  assert.throws(()=>receiverAuditReceipt({ok:true,result:{...input.result,...patch}},day));
 assert.throws(()=>receiverAuditReceipt({...input,locked:true},day));
 for(const revision of [base,'0|',frame+'0',frame+'|','0'+frame,frame.replace(String(base),String(base+1))])
   assert.equal(check({...result,revision}),null);
 for(const change of [{day:'2026-12-01'},{asOf:0},{total:2},{canTrade:true},{items:[]},{scope:'other'},
    {items:[{...result.items[0],focused:true}]},{system:{unreadCount:7}}])
   assert.equal(check({...result,...change}),null);
 for(const patch of [{ok:'true'},{locked:true},{simulated:true}])assert.equal(check(result,patch),null);
 for(const change of [{focus:['600001','600001']},{revision:-1},{preferences:{...result.receiver.preferences,popup:1}},
   {preferences:{...result.receiver.preferences,minimumPriority:0}}]){
   const receiver={...result.receiver,...change};
   assert.equal(validReceiver(receiver),false);
   assert.equal(check({...result,receiver}),null);
 }
});

test('duplicate quotes quarantine the newest timestamp across reads and restart until a later unique observation',t=>{
 const f=fixture(t),options={...f,canWrite:()=>true};
 let radar=createOpportunityRadar(options);
 const first=quote(base),second={...quote(base+100),price:11};
 f.advance(100);
 radar.observe({publicOnly:true,signals:[signal(base)],quotes:[first,second]});
 function check(){
   const row=radar.view({day,quotes:[second]}).items[0];
   assert.equal(row.kind,'conflict');
   assert.equal(row.currentValid,false);
   assert.equal(row.currentPrice,null);
   assert.equal(row.history.at(-1).quoteAt,second.quoteAt);
   assert.equal(row.history.at(-1).price,null);
 }
 check();
 radar=createOpportunityRadar(options);
 check();
 radar.observe({publicOnly:true,signals:[signal(base)],quotes:[second]});
 check();
 f.advance(1000);
 const fresh=quote(f.clock());
 radar.observe({publicOnly:true,signals:[signal(f.clock())],quotes:[fresh]});
 assert.equal(radar.view({day}).items[0].currentValid,true);
 radar.observe({publicOnly:true,quotes:[second,first]});
 assert.equal(radar.view({day}).items[0].currentPrice,fresh.price);
 f.advance(15001);
 assert.equal(radar.view({day}).items[0].currentPrice,null);
});

test('public ingestion ignores private signals and a viewing role cannot request private projection or queue',t=>{
 const f=fixture(t),r=createOpportunityRadar({...f,canWrite:()=>true});
 const watch={key:'private-request',state:'confirmed',direction:'above',price:9,expiresAt:base+60000};
 const s={...signal(base),watchCondition:watch,publicMarketDiscovery:false};
 const batch={signals:[s],quotes:[quote(base)]};
 r.observe({...batch,publicOnly:true});
 assert.equal(r.view({day,publicOnly:false,actor:'edit'}).items.length,0);
 r.observe(batch);
 assert.equal(r.view({day,publicOnly:false,actor:'edit'}).items.length,1);
 const viewer=r.view({day,publicOnly:false,actor:'view',queue:{pendingSignals:1}});
 assert.equal(viewer.items.length,0);
 assert.equal(viewer.system.queue,null);
});

test('a blocked original strategy review does not reject the archive or allow a failed envelope',async t=>{
 const {checkedRadarResult}=await import('../public/nova/radar-card-check.mjs');
 const r=createOpportunityRadar({...fixture(t),canWrite:()=>true});
 r.observe({signals:[signal(base)],quotes:[quote(base),quote(base)]});
 const result=r.view({day,actor:'edit'});
 const check=()=>checkedRadarResult({ok:true,result},day);
 assert.equal(result.items[0].publicStrategyReview.confluence.status,'blocked');
 assert.equal(check(),result);
 const c=result.items[0].publicStrategyReview.confluence;
 for(const key of ['simulated','canTrade','failed']){
   c[key]=true;
   assert.equal(check(),null);
   if(key==='canTrade')c[key]=false;else delete c[key];
 }
 result.items[0].status='blocked';
 assert.equal(check(),null);
});

test('R06 previous close on the dashboard never evicts an active confirmation or borrows current work',t=>{
 const f=fixture(t);
 const source=fs.readFileSync(require.resolve('../server.js'),'utf8');
 const functions=source.slice(source.indexOf('let _opportunityRadar ='),source.indexOf('let _opportunityStudy,'));
 const context={require:require('node:module').createRequire(require.resolve('../server.js')),process:{env:{V6_SIGNAL_EVIDENCE_DIR:f.root}},
  productionSignalVersion:()=>'live-signal-v3:complete:'+'b'.repeat(64),isReplica:()=>false,PUSH_LOG:[],S:{loop:{monitor:{checkedAt:base}}},INTRADAY:{buf:new Map(),parts:[]},
  participationQuotes:()=>({stock:quote(base)})};
 require('node:vm').runInNewContext(functions,context);
 const writer=createOpportunityRadar({...f,canWrite:()=>true});
 writer.observe({signals:[signal(base)],quotes:[quote(base)]});
 writer.setWork({pending:3,scope:'coalesced-original-public-input'});
 require('node:vm').runInNewContext('_opportunityRadar=writer',Object.assign(context,{writer}));
 const live=()=>context.dashboardRadar(day,day,true,{day});
 assert.equal(live().items[0].currentValid,true);
 for(const edit of [true,false]){
  const closed=context.dashboardRadar('2026-12-01',day,edit,{day});
  for(const k of ['queue','monitor','publicWork','lastSuccessfulScanAt','listing'])assert.equal(closed.system[k],null,k);
  assert.equal(closed.scanReceipt,null);
 }
 const active=live();
 assert.equal(active.items[0].currentValid,true);
 assert.equal(active.system.publicWork.pending,3);
 assert.equal(active.system.lastSuccessfulScanAt,base);
});
test('version-only change starts its own first-seen time without creating another root',t=>{
 const f=fixture(t),r=createOpportunityRadar({...f,canWrite:()=>true});
 const feed=version=>{
  const q=quote(f.clock());
  return r.observe({observations:[{...q,ts:f.clock(),type:'市场观察',observationSignature:'stable',
   publicMarketDiscovery:true,strategyVersion:version,matchedStrategies:[{id:'market',label:'市场观察'}],
   ...(version==='v1'?{invalidWhen:'old threshold',conditionEvidence:[{id:'one',value:2,threshold:1,operator:'>',updatedAt:base,source:'tencent'}]}:{})}],quotes:[q]});
 };
 feed('v1');
 const first=r.view({day}).items[0];
 f.advance(2000);
 assert.equal(feed('v2'),true);
 const row=r.view({day}).items[0];
 assert.equal(row.rootSignalId,first.rootSignalId);
 assert.equal(row.strategyEvidence[0].firstSeenAt,f.clock());
 assert.equal(row.strategyEvidence[0].version,'v2');
 assert.equal(row.invalidWhen,null);
 assert.deepEqual(row.conditions,[]);
 assert.equal(feed('v2'),false);
});
test('read acknowledgement binds every requested signal version independently of receiver revision',async()=>{
 const {confirmsRadarRead}=await import('../public/nova/radar-card-check.mjs');
 const id='a'.repeat(64),version=id+':3',mark={id,version};
 const row={rootSignalId:id,readVersion:version,unread:false};
 const check=(items,marks=[mark])=>confirmsRadarRead({items,receiver:{revision:1}},marks);
 assert.ok(check([row]));
 for(const items of [[],[row,row],[{...row,unread:true}],[{...row,unread:null}],
  [{...row,readVersion:id+':4'}],[{...row,rootSignalId:'b'.repeat(64)}]])assert.equal(check(items),false);
 assert.equal(check([row],[]),false);
 assert.equal(check([row],[mark,{...mark,id:'b'.repeat(64)}]),false);
});
test('R09 only the loaded complete strategy version can confirm a public rule',t=>{
 const active='live-signal-v3:complete:'+'a'.repeat(64);
 for(const version of [active,active.replace(/a+$/,'b'.repeat(64)),active.replace('complete','partial')]){
  const f=fixture(t),radar=createOpportunityRadar({...f,canWrite:()=>true,activeVersion:active});
  const q=quote(base);
  radar.observe({observations:[{...q,ts:base,type:'市场观察',publicMarketDiscovery:true,
   strategyVersion:version,matchedStrategies:[{id:'radar/market-discovery',label:'市场观察'}]}],quotes:[q]});
  const row=radar.view({day,quotes:[q]}).items[0];
  assert.equal(row.currentValid,version===active);
  assert.equal(row.publicStrategyReview.currentAlignedRuleCount,Number(version===active));
  assert.equal(row.strategyVersion,version);
  assert.equal(row.publicStrategyReview.activeVersion,active);
 }
});

test('R10 user price conditions override an inconsistent public flag in streams, radar and recovery',t=>{
 const f=fixture(t),r=createOpportunityRadar({...f,canWrite:()=>true}),q=quote(base);
 const c={direction:'above',price:10.1,approachDistance:.2,expiresAt:base+60000};
 const event=watchConditionAlert({code:q.code,condition:c},q,{now:base});
 const s={...signal(base),...event,publicMarketDiscovery:true,signalId:'b'.repeat(64)};
 const {publicSignals,signalStreamPayload,intradayDiscoveries}=require('../src/core/intraday-discoveries');
 assert.equal(publicSignals([s]).length,0);
 assert.equal(publicSignals([{...s,watchCondition:null,type:'趋势票'}]).length,0);
 assert.equal(signalStreamPayload([s],'public',base)?.items?.length||0,0);
 assert.equal(intradayDiscoveries([{...s,type:'趋势票'}],day,base).items.length,0);
 r.observe({signals:[s],observations:[s],candidates:[s],quotes:[q]});
 for(const reader of [r,createOpportunityRadar(f)]){
  assert.equal(reader.view({day,actor:'view',publicOnly:false}).items.length,0);
  const rows=reader.view({day,actor:'edit',publicOnly:false}).items;
  assert.equal(rows.length,1);
  assert.equal(rows[0].watchCondition.price,c.price);
  assert.equal(rows[0].publicMarketDiscovery,false);
 }
});

test('18.a links confirmed and invalidated revisions only to the matching quote path',async t=>{
 const {recordedInvalidation}=await import('../public/nova/radar-card-check.mjs');
 const {dispatchIntegrated}=await import('../public/nova/muse-integration-hub.mjs');
 const f=fixture(t),r=createOpportunityRadar({...f,canWrite:()=>true});
 r.observe({signals:[signal(base)],quotes:[quote(base)]});
 f.advance(1000);
 const last={...quote(f.clock()),price:9};
 r.observe({signals:[signal(base)],quotes:[last],newsReview:()=>({status:'blocked'})});
 const restored=createOpportunityRadar({...f,canWrite:()=>false});
 const row=restored.view({day,quotes:[last]}).items[0];
 const check=x=>recordedInvalidation(x,day,f.clock());
 assert.equal(check(row)?.elapsedMs,1000);
 for(const patch of [{revision:4},{quoteAt:base-17000},{signalId:'f'.repeat(64)},{eventTypes:[]}])
  assert.equal(check({...row,history:[row.history[0],{...row.history[1],...patch}]}),null);
 const p={pattern:'limit-reversal',source:'journal',code:row.code,day,firstKnownAt:f.clock(),decisionAt:f.clock(),
  limitUpPrice:11,limitDownPrice:9,claimedType:'sky-to-floor',radarRow:Object.fromEntries(['code','revision','rootSignalId','stateEvidenceId','observedAt','history','canTrade'].map(k=>[k,row[k]])),
  path:[{at:base-3000,price:11},{at:base-500,price:10},{at:base+500,price:9}]};
 const review=patch=>dispatchIntegrated('18.A',{...p,...patch});
 const result=review({});
 assert.equal(result.state,'partial');assert.equal(result.canTrade,false);
 assert.equal(result.evidence.signalFlip,true);
 assert.equal(result.evidence.transition.elapsedMs,1000);
 for(const patch of [{radarRow:null},{radarRow:{...p.radarRow,code:'600002'}},
    {path:p.path.map((x,i)=>i===1?{...x,price:10.01}:x)}])
  assert.equal(review(patch).evidence.signalFlip,null);
});
