'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawn}=require('node:child_process');
const M=require('../src/core/manual-decision-loop'),S=require('../src/core/research-workspace-store');
const at=s=>Date.parse(s+'+08:00');
const calendar={schemaVersion:1,exchange:'SSE',source:'synthetic explicit calendar',from:'2026-08-17',to:'2026-08-21',
  sessions:['17','18','19','20','21'].map(d=>({date:'2026-08-'+d,open:d!=='19'}))};
function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-confirmed-position-')),root=path.join(dir,'original-manual-journal');
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  let now=at('2026-08-17T08:00:00'),seq=0;
  const view=()=>M.view(root,{asOf:now});
  const run=(action,body={},extra={})=>M.execute(root,{action,requestId:'ledger_request_'+(++seq),expectedRevision:view().revision,...body},
    {calendar,now,...extra});
  const plan=(name='synthetic-one',code='600000')=>({schema:'fayo-participation-plan/v1',planId:name,planVersion:'v1',signalId:'signal-'+name,
    signalVersion:'v1',code,name:'合成证券',strategyName:'合成回调',strategyVersion:'s1',horizon:{sessions:3},
    dataAt:at('2026-08-17T07:59:00'),createdAt:at('2026-08-17T08:00:00'),expiresAt:at('2026-08-21T15:00:00'),
    state:'waiting-pullback',entry:{low:9.9,high:10.2,trigger:10,noChase:10.3,mode:'pullback'},
    risk:{initialStop:9,warningLine:9.3,invalidation:['支撑失效']},targets:[{low:11,high:11.5}],
    profitProtection:{startPrice:11},costAssumptions:{feeBps:10},riskReward:{status:'research-only'},
    calculationEvidence:['合成结构'],missing:[],signal:{status:'candidate'}});
  const freeze=(name='synthetic-one',code='600000',body={})=>run('freeze-participation',{participationPlan:plan(name,code),...body}).recordId;
  const fill=(planId,reference,side,quantity,price,fee,executedAt)=>run('fill',{planId,fill:{reference,side,quantity,price,fee,executedAt:executedAt+'+08:00'}});
  return {root,run,plan,freeze,fill,view,time:s=>{now=at(s);},now:()=>now};
}

test('freezing an observation retains the complete plan and never creates a confirmed position or invented shares',t=>{
  const x=fixture(t),p=x.plan();p.entry=null;p.risk.initialStop=null;p.state='observe';p.missing=['缺少结构'];
  const r=x.run('freeze-participation',{participationPlan:p}),v=x.view();
  assert.equal(v.plans[0].id,r.recordId);assert.equal(v.plans[0].shares,null);
  assert.deepEqual(v.plans[0].participationPlan,p);assert.equal(v.plans[0].planVersions.length,1);
  assert.deepEqual(v.positions,[]);assert.deepEqual(v.activePositions,[]);assert.equal(v.plans[0].totals.netPnlCents,null);
  assert.equal(v.plans[0].brokerVerified,false);assert.equal(v.canTrade,false);
});
test('different strategies for one stock aggregate actual fills once with exact FIFO cost and partial realized net profit',t=>{
  const x=fixture(t),a=x.freeze('strategy-a'),b=x.freeze('strategy-b');x.time('2026-08-17T10:02:00');
  x.fill(a,'actual-a','buy',60,'10','3','2026-08-17T10:00:00');
  x.fill(b,'actual-b','buy',40,'12','2','2026-08-17T10:01:00');
  let p=x.view().activePositions[0];assert.equal(x.view().activePositions.length,1);assert.equal(p.quantity,100);
  assert.equal(p.costCents,108500);assert.equal(p.costPrice,10.85);assert.equal(p.planRefs.length,2);assert.equal(p.availableToSell,0);
  x.time('2026-08-18T10:01:00');x.fill(b,'actual-partial-sell','sell',70,'11','4','2026-08-18T10:00:00');
  p=x.view().activePositions[0];assert.equal(p.quantity,30);assert.equal(p.costCents,36150);assert.equal(p.costPrice,12.05);
  assert.equal(p.realizedPnlCents,4250);assert.equal(p.fees.totalCents,900);assert.equal(p.availableToSell,30);
  assert.deepEqual(p.fillRefs.at(-1).allocations.map(v=>v.quantity),[60,10]);
  assert.equal(x.view().plans.find(p=>p.id===a).totals.quantity,0);
  assert.equal(x.view().plans.find(p=>p.id===b).totals.quantity,30);
  assert.equal(x.view().plans.reduce((n,p)=>n+p.totals.realizedPnlCents,0),4250);
});
test('T+1 is lot-specific and unknown or closed calendar dates never appear sellable',t=>{
  const x=fixture(t),a=x.freeze();x.time('2026-08-17T10:01:00');x.fill(a,'old-lot','buy',100,'10','5','2026-08-17T10:00:00');
  x.time('2026-08-18T10:01:00');x.fill(a,'new-lot','buy',100,'11','5','2026-08-18T10:00:00');
  let p=x.view().activePositions[0];assert.equal(p.availableToSell,100);assert.deepEqual(p.lots.map(l=>l.availableToSell),[100,0]);
  x.time('2026-08-19T10:01:00');assert.equal(x.view().activePositions[0].availableToSell,0);
  x.time('2026-08-20T10:01:00');assert.equal(x.view().activePositions[0].availableToSell,200);
  x.time('2026-08-24T10:01:00');p=x.view().activePositions[0];assert.equal(p.availableToSell,null);assert.match(p.availabilityReasons.join(''),/日历范围/);
});
test('unknown security types and exchange-calendar conflicts have unknown sellable quantities',t=>{
  const x=fixture(t),a=x.freeze('unknown-fund','510000'),b=x.freeze('other-exchange','000001');
  x.time('2026-08-17T10:01:00');x.fill(a,'fund-buy','buy',100,'10','0','2026-08-17T10:00:00');
  x.fill(b,'szse-buy','buy',100,'10','0','2026-08-17T10:00:00');x.time('2026-08-18T10:01:00');
  assert.equal(x.view().activePositions.length,2);for(const p of x.view().activePositions)assert.equal(p.availableToSell,null);
});
test('the existing explicitly shared SSE/SZSE calendar supports both markets without claiming execution permission',t=>{
  const x=fixture(t),p=x.plan('szse-explicit','000001');
  const id=x.run('freeze-participation',{participationPlan:p},{calendar:{...calendar,supportedExchanges:['SSE','SZSE'],sourceAuthenticated:false,tradeEligible:false}}).recordId;
  x.time('2026-08-18T10:01:00');x.fill(id,'szse-explicit-buy','buy',100,'10','5','2026-08-17T10:00:00');
  const view=x.view();assert.equal(view.activePositions[0].availableToSell,100);assert.equal(view.activePositions[0].canTrade,false);
  assert.deepEqual(view.plans[0].calendar.supportedExchanges,['SSE','SZSE']);assert.equal(view.plans[0].calendar.sourceAuthenticated,false);
  assert.equal(view.plans[0].calendar.tradeEligible,false);assert.equal(view.plans[0].calendar.sessions,undefined);
});
test('the actual plan generator can save complete and evidence-incomplete observations without inventing missing fields',t=>{
  const x=fixture(t),P=require('../src/core/participation-plan'),input=require('./helpers/participation-plan-fixture').fixture();
  for(const [index,patch]of [{},{signal:{...input.signal,signalId:null,dataAt:null,expiresAt:null}}].entries()){
    const generated=P.createParticipationPlan({...input,...patch});
    const validated=M.participationInput(generated,input.now);assert.deepEqual(validated,generated);
    if(index===1){assert.equal(validated.entry,null);assert.equal(validated.risk,null);assert.equal(validated.dataAt,null);assert.equal(validated.expiresAt,null);}
  }
  const generated=P.createParticipationPlan(input);
  assert.throws(()=>M.participationInput({...generated,entry:{...generated.entry,noChase:generated.entry.noChase+.01}},input.now),/完整性/);
  assert.equal(x.view().revision,0);
});
test('a user-declared same-day sale remains a fact with a T+1 deviation, not an invented valid execution',t=>{
  const x=fixture(t),id=x.freeze();x.time('2026-08-17T14:01:00');
  x.fill(id,'t1-buy','buy',100,'10','5','2026-08-17T10:00:00');x.fill(id,'t1-sell','sell',100,'9','5','2026-08-17T14:00:00');
  const p=x.view().positions[0];assert.equal(p.quantity,0);assert.equal(p.realizedPnlCents,-11000);
  assert.ok(p.deviations.includes('卖出未满足 T+1'));assert.equal(p.brokerVerified,false);assert.equal(p.userConfirmed,true);
});
test('same broker reference with identical data is globally idempotent across plans; altered contents are rejected',t=>{
  const x=fixture(t),a=x.freeze('a'),b=x.freeze('b');x.time('2026-08-17T10:01:00');
  const first=x.fill(a,'same-execution','buy',100,'10','5','2026-08-17T10:00:00'),revision=x.view().revision;
  const retry=x.fill(b,'same-execution','buy',100,'10','5','2026-08-17T10:00:00');
  assert.equal(retry.reused,true);assert.equal(retry.recordId,first.recordId);assert.equal(x.view().revision,revision);
  assert.equal(x.view().activePositions[0].quantity,100);
  assert.throws(()=>x.fill(b,'same-execution','buy',200,'10','5','2026-08-17T10:00:00'),/已使用/);
});
test('a flat stock bought again gets a separate period and has no prior-period peak or profit',t=>{
  const x=fixture(t),id=x.freeze();x.time('2026-08-18T10:01:00');
  x.fill(id,'cycle1-buy','buy',100,'10','5','2026-08-17T10:00:00');x.fill(id,'cycle1-sell','sell',100,'15','5','2026-08-18T10:00:00');
  const old=x.view().positions[0];x.time('2026-08-18T10:03:00');x.fill(id,'cycle2-buy','buy',50,'8','2','2026-08-18T10:02:00');
  const p=x.view().activePositions[0];assert.notEqual(p.positionId,old.positionId);assert.equal(p.period,2);
  assert.equal(p.entryPrice,8);assert.equal(p.maxConfirmedPrice,8);assert.equal(p.realizedPnlCents,0);assert.equal(p.fees.totalCents,200);
  assert.equal(p.fillRefs.length,1);assert.equal(x.view().positions.length,2);
});
test('correcting a fill preserves its position identity and immutable original record while changing the evidence revision',t=>{
  const x=fixture(t),id=x.freeze();x.time('2026-08-17T10:01:00');
  const fill=x.fill(id,'correct-me','buy',100,'10','5','2026-08-17T10:00:00');
  const before=x.view().activePositions[0],raw=fs.readFileSync(path.join(x.root,'000002.json'),'utf8');
  x.run('correct-fill',{planId:id,fillId:fill.recordId,reason:'用户核对成交价更正',fill:{reference:'correct-me',side:'buy',quantity:100,price:'9.5',fee:'5',executedAt:'2026-08-17T10:00:00+08:00'}});
  const after=x.view().activePositions[0];assert.equal(after.positionId,before.positionId);assert.notEqual(after.evidenceRevision,before.evidenceRevision);
  assert.equal(after.entryPrice,9.5);assert.equal(after.costCents,95500);assert.equal(after.fillRefs[0].id,fill.recordId);
  assert.ok(after.fillRefs[0].correctionId);assert.equal(fs.readFileSync(path.join(x.root,'000002.json'),'utf8'),raw);
});
test('voiding the first of two open fills preserves the surviving actual position period',t=>{
  const x=fixture(t),id=x.freeze();x.time('2026-08-17T10:02:00');
  const first=x.fill(id,'void-first','buy',100,'10','5','2026-08-17T10:00:00');
  x.fill(id,'keep-second','buy',100,'11','5','2026-08-17T10:01:00');const before=x.view().activePositions[0];
  x.run('void-fill',{planId:id,fillId:first.recordId,reason:'首笔重复录入已核对'});
  const after=x.view().activePositions[0];assert.equal(after.positionId,before.positionId);assert.equal(after.quantity,100);assert.equal(after.openedAt,at('2026-08-17T10:01:00'));
  assert.equal(x.view().plans[0].voids.length,1);
});
test('a correction that would oversell the aggregate position is rejected before any journal write',t=>{
  const x=fixture(t),id=x.freeze();x.time('2026-08-18T10:01:00');
  const first=x.fill(id,'bound-buy','buy',100,'10','5','2026-08-17T10:00:00');x.fill(id,'bound-sell','sell',80,'11','5','2026-08-18T10:00:00');
  const revision=x.view().revision;
  assert.throws(()=>x.run('correct-fill',{planId:id,fillId:first.recordId,reason:'无效数量纠错',fill:{reference:'bound-buy',side:'buy',quantity:50,price:'10',fee:'5',executedAt:'2026-08-17T10:00:00+08:00'}}),/卖出超过/);
  assert.equal(x.view().revision,revision);assert.equal(x.view().activePositions[0].quantity,20);
});
test('corporate actions preserve integer economic cost and explicitly convert period peaks and basis',t=>{
  const x=fixture(t),id=x.freeze();x.time('2026-08-17T10:01:00');x.fill(id,'split-buy','buy',100,'10','5','2026-08-17T10:00:00');
  const before=x.view().activePositions[0];x.time('2026-08-18T09:31:00');
  x.run('corporate-action',{planId:id,adjustment:{reference:'split-1',positionId:before.positionId,effectiveAt:'2026-08-18T09:30:00+08:00',
    priceFactor:'0.5',quantityFactor:'2',cashAmount:'5.00',basisFrom:'original',basisTo:'split-adjusted',evidence:'合成用户确认除权和实际净现金记录'}});
  const p=x.view().activePositions[0];assert.equal(p.quantity,200);assert.equal(p.costCents,100500);assert.equal(p.costPrice,5.025);
  assert.equal(p.entryPrice,5);assert.equal(p.maxConfirmedPrice,5);assert.equal(p.currentPriceFactor,.5);assert.equal(p.priceAdjustmentRevision,1);
  assert.equal(p.corporateCashCents,500);assert.equal(p.realizedPnlCents,500);assert.equal(p.availableToSell,200);
  assert.equal(p.adjustments[0].priceFactor,.5);assert.equal(p.adjustments[0].oldQuantity,100);assert.equal(p.adjustments[0].newQuantity,200);
});
test('fractional-share corporate actions and duplicate corporate references fail without inventing settlement',t=>{
  const x=fixture(t),id=x.freeze();x.time('2026-08-17T10:01:00');x.fill(id,'odd-buy','buy',1,'10','0','2026-08-17T10:00:00');
  x.time('2026-08-18T09:31:00');const p=x.view().activePositions[0],revision=x.view().revision;
  const adjustment={reference:'fractional-split',positionId:p.positionId,effectiveAt:'2026-08-18T09:30:00+08:00',priceFactor:'0.5',quantityFactor:'1.5',cashAmount:'0',basisFrom:'original',basisTo:'adjusted',evidence:'合成换算'};
  assert.throws(()=>x.run('corporate-action',{planId:id,adjustment}),/零碎股/);assert.equal(x.view().revision,revision);
  x.run('corporate-action',{planId:id,adjustment:{...adjustment,quantityFactor:'2'}});
  assert.throws(()=>x.run('corporate-action',{planId:id,adjustment:{...adjustment,quantityFactor:'2'}}),/编号已使用/);
});
test('plan revisions retain parameters and reasons and cannot chase price, loosen stop, or extend an active period',t=>{
  const x=fixture(t),id=x.freeze(),original=x.plan();x.time('2026-08-17T10:01:00');
  x.fill(id,'revision-buy','buy',100,'10','5','2026-08-17T10:00:00');
  const next={...original,planVersion:'v2',createdAt:x.now(),entry:{...original.entry,high:10.1},risk:{...original.risk,initialStop:9.1}};
  x.run('revise-plan',{planId:id,participationPlan:next,reason:'结构确认后收紧风险边界'});
  const p=x.view().plans[0];assert.equal(p.planVersions.length,2);assert.deepEqual(p.planVersions[0].plan,original);assert.equal(p.participationPlan.planVersion,'v2');
  assert.equal(x.view().activePositions[0].planRefs[0].planVersion,'v1');
  assert.throws(()=>x.run('revise-plan',{planId:id,participationPlan:{...next,planVersion:'v3',entry:{...next.entry,high:11,noChase:11}},reason:'追现价'}),/抬高/);
  assert.throws(()=>x.run('revise-plan',{planId:id,participationPlan:{...next,planVersion:'v3',risk:{...next.risk,initialStop:8}},reason:'放宽'}),/放宽/);
  assert.throws(()=>x.run('revise-plan',{planId:id,participationPlan:{...next,planVersion:'v3',expiresAt:at('2026-08-24T15:00:00')},reason:'延长'}),/延长/);
});
test('cross-plan realized allocation can be reconciled without inventing a second physical fill',t=>{
  const x=fixture(t),a=x.freeze('alloc-a'),b=x.freeze('alloc-b');x.time('2026-08-18T10:01:00');
  x.fill(a,'alloc-buy-a','buy',60,'10','3','2026-08-17T10:00:00');x.fill(b,'alloc-buy-b','buy',40,'12','2','2026-08-17T10:01:00');
  x.fill(b,'alloc-sell','sell',70,'11','4','2026-08-18T10:00:00');
  const rows=[{reference:'alloc-buy-a',side:'buy',quantity:60,price:'10',fee:'3',executedAt:'2026-08-17T10:00:00+08:00'},
    {reference:'alloc-sell',side:'sell',quantity:70,price:'11',fee:'4',executedAt:'2026-08-18T10:00:00+08:00'}];
  x.run('reconcile',{planId:a,statement:{sourceLabel:'合成完整原成交核对',rows}});x.run('review',{planId:a,note:'本计划FIFO份额已退出，其他计划份额仍持有'});
  const v=x.view();assert.equal(v.plans.find(p=>p.id===a).status,'reviewed');assert.equal(v.plans.find(p=>p.id===a).totals.netPnlCents,5357);
  assert.equal(v.activePositions[0].fillRefs.length,3);assert.equal(v.activePositions[0].quantity,30);
});
test('correcting a sell under another plan invalidates an affected frozen review without deleting its history',t=>{
  const x=fixture(t),a=x.freeze('review-a'),b=x.freeze('review-b');x.time('2026-08-18T10:01:00');
  x.fill(a,'review-buy-a','buy',60,'10','3','2026-08-17T10:00:00');x.fill(b,'review-buy-b','buy',40,'12','2','2026-08-17T10:01:00');
  const sell=x.fill(b,'review-sell','sell',70,'11','4','2026-08-18T10:00:00');
  const rows=[{reference:'review-buy-a',side:'buy',quantity:60,price:'10',fee:'3',executedAt:'2026-08-17T10:00:00+08:00'},
    {reference:'review-sell',side:'sell',quantity:70,price:'11',fee:'4',executedAt:'2026-08-18T10:00:00+08:00'}];
  x.run('reconcile',{planId:a,statement:{sourceLabel:'合成对账',rows}});x.run('review',{planId:a,note:'历史已确认退出'});
  const original=x.view().plans.find(p=>p.id===a).review;
  x.run('correct-fill',{planId:b,fillId:sell.recordId,reason:'重新核对实际成交数量',fill:{...rows[1],quantity:50}});
  const p=x.view().plans.find(p=>p.id===a);assert.equal(p.status,'review-outdated');assert.equal(p.reviewCurrent,false);
  assert.equal(p.reconciliationCurrent,false);assert.equal(p.totals.quantity,10);assert.deepEqual(p.review,original);
});
test('restart and as-of replay preserve positions while corrupt files fail closed',t=>{
  const x=fixture(t),id=x.freeze();x.time('2026-08-17T10:01:00');x.fill(id,'recovery-buy','buy',100,'10','5','2026-08-17T10:00:00');
  const before=x.view();delete require.cache[require.resolve('../src/core/manual-decision-loop')];
  assert.deepEqual(require('../src/core/manual-decision-loop').view(x.root,{asOf:x.now()}),before);
  assert.deepEqual(M.view(x.root,{asOf:at('2026-08-17T09:00:00')}).positions,[]);
  const file=path.join(x.root,'000002.json'),event=JSON.parse(fs.readFileSync(file));event.data.fill.quantity=999;fs.writeFileSync(file,JSON.stringify(event));
  assert.throws(()=>x.view(),/完整性/);
});
test('two process writers cannot both consume one revision or duplicate an actual fill',async t=>{
  const x=fixture(t),id=x.freeze();x.time('2026-08-17T10:01:00');const revision=x.view().revision;
  const child=(suffix)=>new Promise((resolve,reject)=>{
    const input={action:'fill',requestId:'parallel-fill-'+suffix,expectedRevision:revision,planId:id,
      fill:{reference:'parallel-ref-'+suffix,side:'buy',quantity:100,price:'10',fee:'5',executedAt:'2026-08-17T10:00:00+08:00'}};
    const script="const M=require(process.env.MODULE);try{M.execute(process.env.ROOT,JSON.parse(process.env.INPUT),{now:Number(process.env.NOW)});process.stdout.write('saved');}catch(e){process.stdout.write(e.code||e.message);process.exitCode=2;}";
    const c=spawn(process.execPath,['-e',script],{env:{...process.env,MODULE:require.resolve('../src/core/manual-decision-loop'),ROOT:x.root,INPUT:JSON.stringify(input),NOW:String(x.now())}});
    let output='';c.stdout.on('data',v=>output+=v);c.stderr.on('data',v=>output+=v);c.on('error',reject);c.on('close',code=>resolve({code,output}));
  });
  const results=await Promise.all([child('one'),child('two')]);assert.equal(results.filter(r=>r.code===0).length,1,JSON.stringify(results));
  assert.equal(results.filter(r=>r.output.includes('LOOP_CONFLICT')).length,1,JSON.stringify(results));assert.equal(x.view().revision,revision+1);assert.equal(x.view().activePositions[0].quantity,100);
});

for (const phase of ['publish','cleanup']) test('two real fill writers return one confirmation and one conflict during '+phase,async t=>{
  const x=fixture(t),id=x.freeze();x.time('2026-08-17T10:01:00');
  const revision=x.view().revision;
  function worker(role) {
    const input={action:'fill',requestId:'crossing-fill-'+role,expectedRevision:revision,planId:id,
      fill:{reference:'crossing-ref-'+role,side:'buy',quantity:100,price:'10',fee:'5',executedAt:'2026-08-17T10:00:00+08:00'}};
    const script=`
      const fs=require('node:fs'),path=require('node:path'),a=JSON.parse(process.argv[1]),m=require(a.module);
      const target=path.join(a.root,'000002.json'),guard=path.join(a.root,'workspace.guard'),outer=path.dirname(a.root);
      function mark(name){fs.writeFileSync(path.join(outer,name),'1');}
      function wait(name){
        const end=Date.now()+5000,clock=new Int32Array(new SharedArrayBuffer(4));
        while(!fs.existsSync(path.join(outer,name))&&Date.now()<end)Atomics.wait(clock,0,0,2);
        if(!fs.existsSync(path.join(outer,name)))throw Error('isolated barrier timeout '+name);
      }
      if(a.role==='writer'){
        function pause(){mark('ready');wait('resume');}
        const link=fs.linkSync,unlink=fs.unlinkSync;
        fs.linkSync=(tmp,to)=>{if(a.phase==='publish'&&to===target)pause();return link(tmp,to);};
        fs.unlinkSync=tmp=>{if(a.phase==='cleanup'&&path.basename(tmp).startsWith('.stage-'))pause();return unlink(tmp);};
      }else{
        wait('ready');let resumed=false;
        function resume(waitForWriter){if(resumed)return;resumed=true;mark('resume');if(waitForWriter)wait('done');}
        const open=fs.openSync,list=fs.readdirSync,read=fs.readSync;
        fs.openSync=(file,...args)=>{if(file===guard)resume(false);return open(file,...args);};
        fs.readdirSync=(dir,...args)=>{const v=list(dir,...args);if(dir===a.root&&a.phase==='publish')resume(true);return v;};
        fs.readSync=(fd,...args)=>{const n=read(fd,...args);if(!resumed&&a.phase==='cleanup'&&n&&fs.readlinkSync('/proc/self/fd/'+fd)===target)resume(true);return n;};
      }
      try { const r=m.execute(a.root,a.input,{now:a.now});console.log(JSON.stringify({role:a.role,status:'saved',revision:r.revision,reused:r.reused})); }
      catch(e){console.log(JSON.stringify({role:a.role,status:e.code||'error',message:e.message}));}
      finally {if(a.role==='writer')mark('done');else mark('resume');}`;
    return new Promise((resolve,reject)=>{
      const child=spawn(process.execPath,['-e',script,JSON.stringify({input,module:require.resolve('../src/core/manual-decision-loop'),now:x.now(),root:x.root,phase,role})]);
      let out='',err='';child.stdout.on('data',v=>out+=v);child.stderr.on('data',v=>err+=v);
      child.on('error',reject);child.on('close',code=>{
        if(code!==0)return reject(Error(err||('child exited '+code)));
        try{resolve(JSON.parse(out));}catch(e){reject(e);}
      });
    });
  }
  const outcomes=await Promise.all([worker('writer'),worker('contender')]),restored=x.view();
  const snapshot={outcomes,revision:restored.revision,quantity:restored.activePositions[0]?.quantity};
  t.diagnostic(JSON.stringify(snapshot));
  assert.equal(restored.revision,revision+1);assert.equal(restored.activePositions[0].quantity,100);
  assert.deepEqual(outcomes.map(r=>r.status),['saved','LOOP_CONFLICT']);
});
