'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createThemeCloseFixture}=require('./helpers/theme-close-fixture');
test('L20/L21 original HTTP and persisted close reader carry same-scope themes, revisions and risk rejection across restart',{timeout:35000},async t=>{
 const f=await createThemeCloseFixture();t.after(()=>f.close());
 const {cloudReport}=await import('../public/nova/close-review.js');
 const view=response=>{assert.equal(response.status,200);assert.equal(response.body.ok,true);return cloudReport({closeSession:{day:f.day}},response.body.result);};
 const initial=await f.set('valid'),good=view(initial);
 assert.equal(initial.body.result.poolPair.compatible,true);assert.equal(good.themeRisk.status,'descriptive-only');
 assert.deepEqual(good.groups.map(g=>g.name),['电子','汽车']);
 assert.equal(good.rows.find(r=>r.code==='600001').reason,'同日原归因');
 assert.deepEqual(good.themeRisk.groups,[{name:'电子',sealed:1,broken:1,codes:['600002']}]);
 assert.equal(good.themeRisk.unclassifiedBroken,1);assert.equal(good.themeRisk.scope,'沪深专题池');
 assert.equal((await f.request('/api/close-review-evidence?date='+f.day,'GET',null,f.viewerToken)).status,200);
 assert.equal((await f.request('/api/close-review-evidence?date=2026-02-30')).status,404);
 assert.equal((await f.request('/api/close-review-evidence','POST',{})).status,405);
 for(const mode of ['scope-conflict','overlap','mixed','withdrawn','expired']){
  await f.set('valid');const response=await f.set(mode),blocked=view(response);
  assert.equal(response.body.result.sealRate,null,mode);assert.equal(blocked.themeRisk.status,'unknown',mode);
  assert.deepEqual(blocked.themeRisk.groups,[]);assert.equal(blocked.themeRisk.canTrade,false);assert.equal(blocked.themeRisk.canNotify,false);
 }
 const previous=view(await f.set('previous-withdrawn'));assert.equal(previous.promotion,null);assert.equal(previous.failed,null);
 const revision=view(await f.set('revision'));assert.equal(revision.groups.some(g=>g.name==='电子'),false);
 assert.deepEqual(revision.themeRisk.groups,[{name:'通信',sealed:1,broken:1,codes:['600002']}]);
 const reportFile=path.join(f.tmp,'data','close-review-reports',f.day+'.json'),original=JSON.parse(fs.readFileSync(reportFile,'utf8'));
 await f.set('missing');await f.restart();const retained=view(await f.request('/api/close-review-evidence?date='+f.day));
 assert.deepEqual(retained.groups,revision.groups);assert.deepEqual(retained.themeRisk.groups,revision.themeRisk.groups);
 // The report cache refreshes retention metadata; its original evidence and
 // pair receipt must remain unchanged rather than acquiring a new timestamp.
 const stored=JSON.parse(fs.readFileSync(path.join(f.tmp,'data','close-review-reports',f.day+'.json'),'utf8'));
 for(const field of ['sealed','broken','reasons','receivedAt'])assert.deepEqual(stored[field],original[field],field);
 assert.equal(stored.poolPair.originalPairReceivedAt,original.poolPair.originalPairReceivedAt);
 await f.set('withdrawn');assert.ok(f.archive().rejected.includes('broken:'+f.day));
 await f.set('missing');await f.restart();
 const rejected=view(await f.request('/api/close-review-evidence?date='+f.day));
 assert.equal(rejected.themeRisk.status,'unknown');assert.equal(rejected.broken,null);
 assert.equal(view(await f.set('valid')).themeRisk.status,'descriptive-only');
});
