'use strict';
// The original local HTTP server creates all accounts, files, and journal rows in a disposable temp directory.
const fs = require('node:fs');
const cp = require('node:child_process');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(process.argv[2] || process.cwd());
const {createFixture} = require(path.join(root,'V6_BO/tests/helpers/v6-studio-fixture'));
const cases = {};
(async()=>{
  const f=await createFixture({count:2});
  const check=async(id,run)=>{
    try{cases[id]={passed:true,...await run()};}
    catch(error){cases[id]={passed:false,error:String(error.message).split('\n')[0].slice(0,180)};}
  };
  const post=async(url,body)=>{const result=(await f.request(url,'POST',body)).body;assert.equal(result.ok,true,result.error);return result;};
  const hd=(action,body={})=>post('/api/holdings',{action,...body,_noSync:true});
  const stored=()=>JSON.parse(fs.readFileSync(path.join(f.tmp,'holdings.json'),'utf8'));
  const code='600000',item={code,shares:100,cost:10,name:'隔离审计样本'};
  const row=()=>stored().items.find(r=>r.code===code);
  const hold=async(action,body,verify,expected)=>{
    await check('holdings.'+action,async()=>{const response=await hd(action,body);assert.ok(verify(response));return {action,asserted:expected};});
  };
  const paperRead=async()=>(await f.request('/api/paper')).body.paper.pool;
  const paper=async(action,body,verify,expected)=>{
    await check('paper.'+action,async()=>{const response=await post('/api/paper',{account:'pool',action,...body});
      const state=await paperRead();assert.ok(verify(state,response));return {action,asserted:expected};});
  };
  const order=async(action,body={})=> (await post('/api/research/order-account',{accountId:'audit-private',action,...body})).result;
  try{
    await check('holdings.read',async()=>{const b=(await f.request('/api/holdings')).body;assert.deepEqual(b.items,[]);assert.equal(b.canTrade,false);assert.equal(b.userConfirmed,false);return {count:0,canTrade:false};});
    await hold('add',{item},()=>row().shares===100,'temporary archive has 100 shares');
    await hold('update',{code,data:{shares:200,cost:11}},()=>row().shares===200&&row().cost===11,'archive contains revised quantity and cost');
    await hold('mute',{code,muted:true},()=>row().mute===true,'mute persisted');
    await hold('setlocked',{code,locked:true},()=>row().locked===true,'lock persisted');
    await hold('lock',{item:{code,shares:300}},()=>row().shares===300&&row().locked===true,'locked lot and revised quantity persisted');
    await hold('capital',{capital:53111},()=>stored().capital===53111,'declared capital persisted');
    await hold('cfg',{cfg:{stopPct:-9}},()=>stored().stopPct===-9,'declared stop threshold persisted');
    await hold('remove',{code},()=>stored().items.length===0,'single declared lot removed');
    await hd('add',{item});await hd('add',{item:{...item,code:'600001'}});
    await hold('removeMany',{codes:[code]},()=>stored().items.length===1&&stored().items[0].code==='600001','only selected synthetic lot removed');
    await hold('clear',{},()=>stored().items.length===0&&stored().capital===53111,'empty book retains declared capital');
    await hold('check',{},b=>b.fired===0,'empty synthetic portfolio triggered zero alerts');
    await check('paper.read',async()=>{const s=await paperRead();assert.deepEqual(s.positions,[]);assert.equal(s.cash,s.initial);return {positions:0,startingCashReconciles:true};});
    await paper('setInitial',{amount:123400},s=>s.cash===123400&&s.initial===123400,'new capital equals cash');
    await paper('toggle',{},s=>s.enabled===false,'disabled state read back');
    await paper('setInitialKeep',{amount:134500},s=>s.cash===123400&&s.initial===134500,'old cash with revised initial capital');
    await paper('repairPositions',{},(s,b)=>s.cash===123400&&b.changed===0,'empty book valid no-op; positive damaged-position repair not exercised');
    await paper('archivePhantomTrades',{},(s,b)=>s.trades.length===0&&b.changed===0,'empty book valid no-op; positive phantom archive not exercised');
    await paper('reset',{},s=>s.cash===134500&&s.initial===134500&&s.positions.length===0,'empty book reset to revised capital');
    await order('initialize',{initialCash:100000});
    await check('authority.read',async()=>{const r=await order('read');assert.equal(r.account.cash,100000);return {asserted:'private account cash read'};});
    await check('authority.audit',async()=>{const r=await order('audit');assert.ok(Array.isArray(r.events));return {asserted:'structured audit journal',events:r.events.length};});
    await check('authority.configure',async()=>{const before=await order('read');const r=await order('configure',{configuration:{expectedRevision:before.revision,riskPolicy:{version:'audit-sector',maxSectorPct:50}}});assert.ok(r.revision>before.revision);assert.equal((await order('read')).revision,r.revision);return {asserted:'revision advanced and read from account'};});
    const date='2026-11-05',query={tradeDate:date,symbol:code};
    const before=await order('read');
    const knownAt='2026-11-04T10:00:00.000Z';
    const sector={schemaVersion:1,source:'imported',kind:'sector',version:'audit-v1',provider:'fixture',sourceRecordId:'private-1',tradeDate:date,publishedAt:knownAt,knownAt,classificationAsOf:date,sectors:{[code]:'fixture-sector'}};
    const batch={expectedRevision:before.revision,evidenceList:[sector]};
    await check('authority.risk-evidence-status',async()=>{const r=await order('risk-evidence-status',{query});assert.equal(r.evidenceReady,false);assert.ok(r.checks[0].reasonCodes.includes('MISSING_IMPORTED_SECTOR'));return {asserted:'missing sector remains unready'};});
    await check('authority.preview-risk-evidence-import',async()=>{const r=await order('preview-risk-evidence-import',batch);assert.equal(r.previewOnly,true);assert.equal((await order('read')).revision,before.revision);return {asserted:'preview leaves revision unchanged'};});
    await check('authority.import-risk-evidence-batch',async()=>{const r=await order('import-risk-evidence-batch',batch);assert.ok(r.revision>before.revision);const status=await order('risk-evidence-status',{query});assert.equal(status.evidenceReady,true);return {asserted:'persisted import switches actual risk status from missing to ready'};});
  }finally{await f.close();}
  console.log(JSON.stringify({head:cp.execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),at:new Date().toISOString(),environment:'synthetic original service; local archive checked only for holdings; paper and risk read back through original API',cases},null,2));
  process.exitCode=Object.values(cases).every(x=>x.passed)?0:1;
})().catch(e=>{console.error(e.message);process.exitCode=1;});
