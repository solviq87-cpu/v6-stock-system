'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createPublishedMarketFixture}=require('./helpers/published-market-fixture');
const {createOpenFixture}=require('./helpers/v6-studio-fixture');
const version=html=>/<meta\s+name="application-version"\s+content="([^"]+)"/.exec(html)?.[1];
const readonly=r=>r?.protocol==='fayo-system-readiness-v1'&&r.readOnly===true&&r.canTrade===false&&r.canNotify===false&&r.writesAccount===false;
test('desktop and mobile share original server authority, current permission projection and independent readiness receipts',{timeout:90000},async()=>{
 const f=await createOpenFixture({count:0});
 try{
  const [desktop,mobile,status]=await Promise.all([f.request('/'),f.request('/m'),f.request('/api/lock/status')]);
  assert.equal(desktop.status,200);assert.equal(mobile.status,200);assert.ok(version(desktop.raw));
  assert.equal(version(desktop.raw),version(mobile.raw));assert.equal(version(desktop.raw),status.body.appVer);
  for(const p of ['/api/state','/api/mobile-digest']){
   const denied=await f.request(p,'GET',null,f.viewerToken);
   assert.equal(denied.status,403);assert.equal(denied.body.systemReadiness,undefined);
   assert.equal(denied.body.marketClock,undefined);assert.equal(denied.body.sessionRole,undefined);
  }
  for(const token of [f.token,f.deviceToken]){
   const [a,b]=await Promise.all(['/api/state','/api/mobile-digest'].map(p=>f.request(p,'GET',null,token)));
   for(const r of [a,b]){
    assert.equal(r.status,200);assert.equal(r.body.sessionRole,'edit');assert.ok(r.body.marketClock);
    assert.ok(readonly(r.body.systemReadiness));assert.equal(r.body.systemReadiness.version,status.body.appVer);
   }
   assert.equal(a.body.marketClock.day,b.body.marketClock.day);
   assert.equal(a.body.marketClock.trading,b.body.marketClock.trading);
   {
    const ids=r=>r.components.map(c=>c.id).sort();
    assert.deepEqual(ids(a.body.systemReadiness),ids(b.body.systemReadiness));
    const direct=await f.request('/api/system/readiness','GET',null,token);
    assert.equal(direct.status,200);assert.ok(readonly(direct.body.result));assert.deepEqual(ids(direct.body.result),ids(a.body.systemReadiness));
   }
  }
  // Files that become readable after startup must not create a mobile-only
  // market snapshot or attach yesterday's sector data to a different pool day.
  const fs=require('node:fs'),path=require('node:path');
  fs.writeFileSync(path.join(f.tmp,'ztPool_snapshot.json'),JSON.stringify({day:'20261113',pool:[{code:'600000',name:'合成股票',price:10,pct:10,sector:'合成板块',tradeDate:'2026-11-13'}]}));
  fs.writeFileSync(path.join(f.tmp,'sectors.json'),JSON.stringify({day:'20261112',at:Date.parse('2026-11-12T15:10:00+08:00'),rows:[{name:'合成板块',pct:2,mainInflow:1000,tradeDate:'2026-11-12'}]}));
  const [legacyDesktop,legacyMobile]=await Promise.all(['/api/state','/api/mobile-digest'].map(p=>f.request(p,'GET',null,f.token)));
  assert.equal(legacyDesktop.status,200);assert.equal(legacyMobile.status,200);
  assert.equal(legacyDesktop.body.ztDay,'20261113');assert.equal(legacyMobile.body.ztPool.day,'20261113');
  assert.equal(legacyDesktop.body.sectorsDay,'20261112');assert.equal(legacyMobile.body.sectorsDay,'20261112');
  assert.equal(legacyDesktop.body.ztPool.length,legacyMobile.body.ztPool.count);
  assert.equal(legacyDesktop.body.ztPool[0].code,legacyMobile.body.ztPool.top[0].code);
  assert.equal(legacyMobile.body.ztPool.top[0].sectorPct,null);
  assert.equal(legacyMobile.body.ztPool.top[0].sectorInflow,null);
  assert.equal(legacyDesktop.body.snapshotDay,legacyMobile.body.snapshotDay);
  assert.equal(legacyDesktop.body.dashboard.snapshotVersion??null,null);
  assert.equal(legacyMobile.body.dashboard.snapshotVersion??null,null);
  const denied=await f.request('/api/system/readiness','GET',null,f.viewerToken);
  assert.notEqual(denied.body?.ok,true);assert.equal(denied.body?.result,undefined);
  for(const path of ['/api/paper','/api/paper/ledger','/api/paper/execution-report','/api/paper/execution-score','/api/paper/conditional-orders']){
   for(const suffix of ['?token='+f.viewerToken,'?token='+f.token+'&token='+f.token]){
    const r=await f.request(path+suffix,'GET',null,f.token);
    assert.equal(r.body.ok,false);assert.equal(r.status,400);assert.equal(r.body.locked,true);
    for(const key of ['paper','dailyReport','reportHistory','engine'])assert.equal(r.body[key],undefined);
   }
  }
  const paper=async()=> (await f.request('/api/paper')).body.paper;
  const prior=await paper(),ledger=(await f.request('/api/paper/ledger')).body.paper;
  const dashboard=(await f.request('/api/state')).body.paper;
  for(const id of ['pool','pre']){
    const a=prior[id],l=ledger[id].accounting;
    assert.equal(a.accountId,id);assert.equal(a.cashEvidence.accountId,id);
    assert.equal(a.trackingRevision,a.cashEvidence.revision);assert.equal(a.trackingFingerprint,a.cashEvidence.fingerprint);
    for(const key of ['status','accountId','revision','fingerprint','checkedAt'])assert.equal(l[key],l.cashEvidence[key]);
    assert.equal(a.availableCash,a.cash);assert.equal(a.reservedCash,0);
    assert.equal(a.cashEvidence.source,'original-account-reconciliation');
    for(const v of [l,dashboard[id]]){
      assert.equal(v.availableCash,a.availableCash);assert.equal(v.reservedCash,a.reservedCash);
      assert.equal(v.cashEvidence.fingerprint,a.cashEvidence.fingerprint);
    }
  }
  const toggle={action:'toggle',account:'pool',expectedEnabled:prior.pool.enabled};
  for(const [header,token,suffix] of [[f.viewerToken,f.token,''],[f.token,f.viewerToken,''],
    [f.token,f.token,'?token='+f.viewerToken],[f.token,f.token,'?token='+f.token+'&token='+f.token]]){
    const r=await f.request('/api/paper'+suffix,'POST',{...toggle,token},header);
    assert.notEqual(r.body.ok,true);assert.equal(r.body.enabled,undefined);
  }
  const guard=account=>({...toggle,expectedEnabled:account.enabled,expectedRevision:account.trackingRevision,expectedFingerprint:account.trackingFingerprint});
  const intent=guard(prior.pool);
  for(const [patch,query] of [[{expectedRevision:intent.expectedRevision+1},''],[{expectedRevision:null},''],
    [{expectedFingerprint:'0'.repeat(64)},''],[{},'?account=pre'],[{},'?action=reset']]){
    const r=await f.request('/api/paper'+query,'POST',{...intent,...patch});
    assert.equal(r.body.ok,false);assert.equal(r.body.enabled,undefined);
  }
  const same=await paper();
  for(const id of ['pool','pre'])assert.equal(same[id].cashEvidence.fingerprint,prior[id].cashEvidence.fingerprint);
  let selected=prior.pool;
  for(let i=0;i<2;i++){
   const result=(await f.request('/api/paper','POST',guard(selected))).body;
   assert.equal(result.ok,true);assert.equal(result.replica,false);assert.equal(result.accountId,'pool');
   assert.equal(result.enabled,!selected.enabled);assert.equal(result.revision,selected.trackingRevision+1);
   const now=await paper();assert.equal(now.pre.trackingFingerprint,prior.pre.trackingFingerprint);
   assert.equal(now.pool.trackingRevision,result.revision);assert.equal(now.pool.enabled,result.enabled);selected=now.pool;
  }
  // A delayed click from a second device must not toggle it a third time.
  assert.equal(selected.enabled,prior.pool.enabled);
  assert.equal((await f.request('/api/paper','POST',intent)).body.ok,false);
  assert.equal((await paper()).pool.trackingFingerprint,selected.trackingFingerprint);
  for(const path of ['/api/state','/api/mobile-digest']){
   for(const method of ['POST','PUT','DELETE']){
    const denied=await f.request(path,method,null,f.token);
    assert.equal(denied.status,405);assert.equal(denied.body.dashboard,undefined);
    assert.equal(denied.body.sessionRole,undefined);
   }
   for(const credentials of ['?token='+f.token,'?token='+f.viewerToken+'&token='+f.viewerToken]){
    const denied=await f.request(path+credentials,'GET',null,f.viewerToken);
    assert.equal(denied.body.ok,false);assert.equal(denied.body.systemReadiness,undefined);
    assert.equal(denied.body.marketClock,undefined);
   }
   const recovered=await f.request(path,'GET',null,f.viewerToken);
   assert.equal(recovered.status,403);assert.equal(recovered.body.sessionRole,undefined);
   assert.equal(recovered.body.pushLogRevision,undefined);
   const result=await f.request(path,'GET',null,'');
   assert.notEqual(result.body?.sessionRole,'edit');assert.equal(result.body?.systemReadiness,undefined);
  }
 }finally{await f.close();}
});

test('L38 original durable market publication reaches independent HTTP readers without advancing a failed or stale quote',{timeout:90000},async()=>{
 const f=await createPublishedMarketFixture({enrolled:['l38-second-reader']});
 try{
  const second=await f.relogin('l38-second-reader','second-reader');
  assert.equal(second.body?.ok,true);assert.notEqual(second.body.token,f.token);
  const clients=[['/api/state',f.token],['/api/mobile-digest',second.body.token]];
  const read=async()=>Promise.all(clients.map(([endpoint,token])=>f.request(endpoint,'GET',null,token)));
  const first=await read(),commit=f.commit();
  assert.equal(f.receipt().saved,true);
  assert.equal(f.receipt().status.consumerVersion,commit.snapshotVersion);
  for(const response of first){
   assert.equal(response.status,200);assert.equal(response.body.sessionRole,'edit');
   assert.equal(response.body.dashboard.snapshotVersion,commit.snapshotVersion);
   assert.equal(response.body.stocksAt,commit.at);
   const row=response.body.dashboard.rows.find(row=>row.code==='600000');
   assert.equal(row.price,8.25);assert.equal(row.priceBasis,'qfq');assert.equal(row.canTrade,false);
   assert.equal(row.currentQuote.price,14.56);assert.equal(row.currentQuote.priceBasis,'unadjusted');
   assert.equal(row.currentQuote.canTrade,false);assert.equal(row.currentQuote.canNotify,false);
   assert.deepEqual([row.currentQuote.quoteAt,row.currentQuote.receivedAt,row.currentQuote.publishedAt],
    [commit.rows[0].quoteAt,commit.rows[0].receivedAt,commit.at]);
  }
  assert.deepEqual(first[0].body.dashboard.rows,first[1].body.dashboard.rows);
  const failed=await f.publish({price:99,failWrite:true});
  assert.equal(f.receipt().saved,false);assert.equal(f.receipt().status.reasonCode,'MARKET_SNAPSHOT_SAVE_FAILED');
  assert.equal(failed.body.dashboard.snapshotVersion,commit.snapshotVersion);
  assert.equal(failed.body.dashboard.rows[0].currentQuote.price,14.56);
  assert.equal(f.commit().snapshotVersion,commit.snapshotVersion);
  await f.publish({price:15.67});
  const updated=await read(),newCommit=f.commit();
  assert.notEqual(newCommit.snapshotVersion,commit.snapshotVersion);
  assert.deepEqual(updated[0].body.dashboard.rows,updated[1].body.dashboard.rows);
  assert.equal(updated[0].body.dashboard.rows[0].currentQuote.price,15.67);
  assert.equal(updated[1].body.dashboard.snapshotVersion,newCommit.snapshotVersion);
  // Absence of the other reader cannot renew source time or start collection.
  const solo=await f.request('/api/mobile-digest','GET',null,second.body.token);
  assert.deepEqual(solo.body.dashboard.rows,updated[0].body.dashboard.rows);
  for(const mode of ['withdrawn','future','missing']){
   await f.publish({mode});
   for(const response of await read()){
    assert.equal(response.body.dashboard.rows[0].currentQuote,null,mode);
    assert.equal(response.body.dashboard.rows[0].price,8.25);
   }
  }
  await f.publish();f.advance(16000);
  for(const response of await read())assert.equal(response.body.dashboard.rows[0].currentQuote,null);
  const anonymous=await f.request('/api/mobile-digest','GET',null,'');
  assert.equal(anonymous.body?.dashboard,undefined);
 }finally{await f.close();}
});

test('账户回执标明所属账户，数组和数字不能别名读写主账户',async t=>{
 const f=await require('./helpers/v6-studio-fixture').createFixture({count:0});t.after(()=>f.close());
 const path='/api/research/order-account';
 const call=async body=>(await f.request(path,'POST',body)).body;
 const before=await call({accountId:'pool',action:'read'});
 for(const accountId of [['pool'],12,true]){
   const response=await call({accountId,action:'read'});
   assert.equal(response.ok,false);
   assert.match(response.error,/账户ID无效/);
 }
 const after=await call({accountId:'pool',action:'read'});
 assert.equal(after.accountId,'pool');
 assert.equal(after.result.revision,before.result.revision);
 const pre=await f.request(path+'?accountId=pre&view=read');
 assert.equal(pre.body.accountId,'pre');
 assert.equal(pre.body.brokerConnected,false);
});

test('market reads recheck the admitted device after compression before writing either projection',async t=>{
 const fs=require('node:fs'),path=require('node:path');
 const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
 const anchor="zlib.gzip(Buffer.from(s, 'utf8'), (err, buf) => {";
 assert.ok(source.includes(anchor));
 // Invalidate only the authorizing short session between compression and send.
 const serverSource=source.replace(anchor,anchor+`
   if(_r?.headers?.['x-expire-test']==='yes')_tokens.delete(_r.__tok);
 `);
 const f=await createOpenFixture({serverSource,count:0});
 t.after(()=>f.close());
 for(const url of ['/api/state','/api/mobile-digest','/api/diag']){
  const login=await f.relogin('studio-fixture-admin','fixture-admin');
  const session=login.body.token;
  assert.ok(session&&login.body.ok);
  const r=await fetch('http://127.0.0.1:'+f.port+url,{headers:{
   Authorization:'Bearer '+session,'Accept-Encoding':'gzip','X-Expire-Test':'yes'
  }});
  const d=await r.json();
  assert.equal(r.status,401);assert.equal(d.locked,true);
  for(const key of ['dashboard','marketClock','systemReadiness','sessionRole','backoff','dayGuard','financial'])assert.equal(d[key],undefined);
 }
});

test('original evidence reads reject mixed sessions and ambiguous identities without returning a record',async t=>{
 const f=await createOpenFixture({count:0});t.after(()=>f.close());
 const signal='/api/signals/evidence?code=000586&date=2026-12-18',days='/api/close-review-evidence?list=1';
 for(const path of ['/api/diag',signal,days,'/api/investment-assistant/history']){
  const sep=path.includes('?')?'&':'?';
  for(const [target,method,status] of [[path,'POST',405],[path+sep+'token='+f.viewerToken,'GET',400],
   [path+sep+'token='+f.token+'&token='+f.token,'GET',400]]){
   const r=await f.request(target,method,null,f.token);
   assert.equal(r.status,status);assert.equal(r.body.ok,false);assert.match(r.headers['cache-control'],/no-store/);
   for(const key of ['financial','dayGuard','backoff','rows','records','recentDays','result'])assert.equal(r.body[key],undefined);
  }
 }
 for(const target of [signal+'&code=600000',signal+'&date=2026-12-17',signal+'&id=x&id=y',
   signal+'&limit=1&limit=10',days+'&date=2026-12-18',days+'&list=1',days+'&retained=1']){
   const r=await f.request(target);assert.equal(r.status,400);assert.equal(r.body.records,undefined);
 }
 for(const route of ['/api/diag',signal,days]){
  const denied=await f.request(route,'GET',null,f.viewerToken);
  assert.equal(denied.status,403);assert.equal(denied.body.dayGuard,undefined);assert.equal(denied.body.records,undefined);
 }
 const diagnostic=await f.request('/api/diag');
 assert.ok(diagnostic.body.dayGuard);assert.equal(diagnostic.body.notificationArchive.receiverDeliveryCertified,false);
 assert.equal((await f.request(days)).body.ok,true);
 assert.equal((await f.request(signal)).body.ok,true);
});

test('RT024 RT052 recheck the original device before returning even small reports or delayed compression',async t=>{
 const source=require('node:fs').readFileSync(require.resolve('../server.js'),'utf8');
 const anchor="if (_gzipOn && s.length > 1024 &&";
 const gzip="zlib.gzip(Buffer.from(s, 'utf8'), (err, buf) => {";
 const serverSource=source.replace(anchor,`
   if(_r?.headers?.['x-expire-test']==='plain')_tokens.delete(_r.__tok);
   if(_r?.headers?.['x-expire-test']==='gzip')s+=' '.repeat(1200);
   `+anchor).replace(gzip,gzip+`
   if(_r?.headers?.['x-expire-test']==='gzip')_tokens.delete(_r.__tok);
 `);
 const f=await createOpenFixture({serverSource,count:0});
 t.after(()=>f.close());
 for(const url of ['/api/reference-strategy-stats','/api/learn-fused']){
  for(const when of ['plain','gzip']){
   const login=await f.relogin('studio-fixture-admin','fixture-admin');
   assert.ok(login.body.token);
   const response=await fetch('http://127.0.0.1:'+f.port+url,{headers:{
    Authorization:'Bearer '+login.body.token,'Accept-Encoding':when==='plain'?'identity':'gzip','X-Expire-Test':when
   }});
   const result=await response.json();
   assert.equal(response.status,401);
   assert.equal(result.locked,true);
   for(const key of ['items','report','emp','la','closeReview'])assert.equal(result[key],undefined);
  }
  const retry=await f.relogin('studio-fixture-admin','fixture-admin');
  assert.ok(retry.body.token);
  assert.equal((await f.request(url,'GET',null,retry.body.token)).body.ok,true);
 }
});

test('C03 all four manual scans recheck editor and instance authority through response delivery',async t=>{
 const source=require('node:fs').readFileSync(require.resolve('../server.js'),'utf8');
 const anchor="if (_gzipOn && s.length > 1024 &&";
 const gzip="zlib.gzip(Buffer.from(s, 'utf8'), (err, buf) => {";
 const serverSource=source.replace(anchor,`
   if(_r?.headers?.['x-pool-expire']==='plain')_tokens.delete(_r.__tok);
   if(_r?.headers?.['x-pool-expire']==='role')require('./src/research/shortline-notice-scheduler').revokeNoticeAuthority();
   if(_r?.headers?.['x-pool-expire']==='gzip')s+=' '.repeat(1200);
   `+anchor).replace(gzip,gzip+`
   if(_r?.headers?.['x-pool-expire']==='gzip')_tokens.delete(_r.__tok);
 `);
 const f=await createOpenFixture({serverSource,count:0});
 t.after(()=>f.close());
 const login=async()=>{
  const r=await f.relogin('studio-fixture-admin','fixture-admin');
  assert.ok(r.body.token);return r.body.token;
 };
 for(const name of ['quant-picks','auction-resonance','intraday-strong','wash-trend']){
  const url='/api/'+name+'?board=all&max=50';
  assert.equal((await f.request(url,'POST',{},f.viewerToken)).body.locked,true);
  for(const when of ['plain','gzip','role']){
   const key=await login();
   const response=await fetch('http://127.0.0.1:'+f.port+url,{method:'POST',body:'{}',headers:{
    Authorization:'Bearer '+key,'Content-Type':'application/json','Accept-Encoding':when==='gzip'?'gzip':'identity','X-Pool-Expire':when
   }});
   const result=await response.json();
   assert.equal(response.status,401,name+' '+when);
   assert.equal(result.locked,true);
   for(const field of ['items','count','sentinel','auctionObservations','repairSignals','scanCoverage'])assert.equal(result[field],undefined);
  }
  const retry=await f.request(url,'POST',{},await login());
  assert.equal(retry.status,200);
  assert.ok(Array.isArray(retry.body.items),name);
 }
});

test('R10 Radar preference write cannot disclose editor settings after session loss',async t=>{
 const source=require('node:fs').readFileSync(require.resolve('../server.js'),'utf8');
 const anchor='return json(res,{ok:true,result:study.settings()},req);';
 assert.ok(source.includes(anchor));
 const serverSource=source.replace(anchor,"if(req.method==='POST')_tokens.delete(req.__tok);"+anchor);
 const f=await createOpenFixture({serverSource,count:0});
 t.after(()=>f.close());
 const url='http://127.0.0.1:'+f.port;
 const result=await fetch(url+'/api/opportunity-radar',{method:'POST',headers:{Origin:url,Authorization:'Bearer '+f.token,
  'Content-Type':'application/json'},body:JSON.stringify({action:'watch-save',revision:0,watch:{name:'private',scope:'stock',target:'600001',metric:'price',op:'>=',value:15,unit:'元',band:0,seconds:5,end:Date.now()+60000,rearm:false}})});
 const reply=await result.json();
 assert.equal(result.status,401,JSON.stringify(reply));
 assert.equal(reply.locked,true);
 assert.equal(reply.result,undefined);
});
