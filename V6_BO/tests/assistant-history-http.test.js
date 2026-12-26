'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {dataset}=require('./helpers/assistant-history-fixture');
const {createFixture}=require('./helpers/v6-studio-fixture');

test('authenticated original history endpoint pages past 100, protects private metadata and refuses changed or unreadable archives',async t=>{
  const {checkedAssistantHistoryPage}=await import('../public/nova/investment-assistant-view.mjs');
  const data=dataset(),directory=fs.mkdtempSync(path.join(os.tmpdir(),'assistant-history-http-'));
  const clockFile=path.join(directory,'clock');fs.writeFileSync(clockFile,String(Date.parse('2026-11-30T08:50:00+08:00')));
  fs.writeFileSync(path.join(directory,'config.json'),JSON.stringify({pushRole:'primary'}));
  const source=fs.readFileSync(path.resolve(__dirname,'../server.js'),'utf8'),anchor='\nloadPushGov();';
  assert.equal(source.split(anchor).length,2);
  const seed={day:data.index.day.replace(/-/g,''),total:0,codes:[],fastin:[],modDay:{day:data.index.day.replace(/-/g,''),n:{}},
    messageQuota:{version:1,day:data.index.day.replace(/-/g,''),total:0,by:{},blocked:0},assistantMessages:data.index,assistantHistory:data.history};
  // Only this disposable fixture receives synthetic archived metadata. The
  // actual endpoint, loader, checksum checks and editor gate remain original.
  const serverSource=source.replace(anchor,'\nfs.writeFileSync(PUSH_GOV_FILE,'+JSON.stringify(JSON.stringify(seed))+');'+anchor);
  const app=await createFixture({count:0,serverSource,privateSettingsDir:directory,clockFile});
  t.after(async()=>{await app.close();fs.rmSync(directory,{recursive:true,force:true});});
  const govFile=path.join(app.tmp,'pushgov.json'),before=fs.readFileSync(govFile,'utf8');
  for(const token of ['',app.viewerToken]){
    const denied=await app.request('/api/investment-assistant/history','GET',null,token);
    assert.notEqual(denied.body?.ok,true);assert.equal(denied.body?.rows,undefined);
  }
  const first=await app.request('/api/investment-assistant/history');
  assert.equal(first.status,200);assert.equal(first.body.ok,true);assert.equal(first.body.rows.length,100);
  assert.equal(first.body.matchedTransitions,120);assert.equal(first.headers['cache-control'],'no-store');
  assert.equal(first.body.wholeHistoryComplete,false);assert.equal(first.body.receiverConfirmed,false);
  assert.doesNotMatch(JSON.stringify(first.body),/PRIVATE_OWNER_SENTINEL|PRIVATE_ACCOUNT_SENTINEL|sourceRefs/);
  const cursor=first.body.nextCursor;
  const filter={q:'',status:''};
  const inspectedFirst=checkedAssistantHistoryPage(first.body,filter);
  assert.equal(inspectedFirst.rows.length,100);
  const second=await app.request('/api/investment-assistant/history?cursor='+encodeURIComponent(cursor));
  assert.equal(second.body.rows.length,20);assert.equal(second.body.nextCursor,null);
  const nextPage={...filter,cursor,previous:inspectedFirst};
  assert.equal(checkedAssistantHistoryPage(second.body,nextPage).offset,100);
  assert.throws(()=>checkedAssistantHistoryPage({...second.body,archiveRevision:second.body.archiveRevision+1},nextPage),
    {status:409});
  assert.throws(()=>checkedAssistantHistoryPage({...second.body,receiverConfirmed:true},nextPage));
  assert.throws(()=>checkedAssistantHistoryPage({...second.body,rows:[...second.body.rows.slice(1),second.body.rows[1]]},nextPage));
  assert.equal(new Set([...first.body.rows,...second.body.rows].map(row=>row.eventId+':'+row.sequence)).size,120);
  const found=await app.request('/api/investment-assistant/history?q='+data.all[2].messageId+'&status=unknown');
  assert.equal(found.body.rows.length,1);assert.equal(found.body.rows[0].at,data.all[2].at);
  const changed=await app.request('/api/investment-assistant/history?q=a&cursor='+encodeURIComponent(cursor));
  assert.equal(changed.status,409);assert.equal(changed.body.code,'ASSISTANT_HISTORY_QUERY_CHANGED');
  for(const suffix of ['limit=101','limit=1&limit=2','q=%3Cbad%3E','__proto__=bad','unexpected=bad']){
    const invalid=await app.request('/api/investment-assistant/history?'+suffix);
    assert.equal(invalid.status,400,suffix);assert.equal(invalid.body.rows,undefined);
  }
  assert.equal(fs.readFileSync(govFile,'utf8'),before,'query never writes, trims or reseals the original archive');
  fs.writeFileSync(govFile,'{}');
  const unavailable=await app.request('/api/investment-assistant/history');
  assert.equal(unavailable.status,503);assert.equal(unavailable.body.code,'ASSISTANT_HISTORY_QUERY_UNAVAILABLE');
  assert.equal(unavailable.body.rows,undefined);assert.equal(fs.readFileSync(govFile,'utf8'),'{}');
});

test('a new primary persists its first checkpoint before history reads, without fabricating prior deliveries',async t=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'assistant-first-http-'));
  fs.writeFileSync(path.join(directory,'config.json'),JSON.stringify({pushRole:'primary'}));
  const app=await createFixture({count:0,privateSettingsDir:directory});
  t.after(async()=>{await app.close();fs.rmSync(directory,{recursive:true,force:true});});
  const file=path.join(app.tmp,'pushgov.json'),before=fs.readFileSync(file,'utf8');
  const history=JSON.parse(before).assistantHistory;
  assert.equal(history.coverage.priorHistory,'unknown');
  assert.equal(history.coverage.fromAt,history.coverage.throughAt);
  const r=await app.request('/api/investment-assistant/history');
  assert.equal(r.status,200);
  assert.equal(r.body.ok,true);
  assert.equal(r.body.wholeHistoryComplete,false);
  assert.deepEqual(r.body.rows,[]);
  assert.equal(fs.readFileSync(file,'utf8'),before);
  fs.unlinkSync(file);
  const unavailable=await app.request('/api/investment-assistant/history');
  assert.equal(unavailable.status,503);
  assert.equal(unavailable.body.rows,undefined);
  assert.equal(fs.existsSync(file),false);
});

test('a replica cannot create assistant coverage from a missing primary archive',async t=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'assistant-replica-http-'));
  fs.writeFileSync(path.join(directory,'config.json'),JSON.stringify({pushRole:'replica'}));
  const app=await createFixture({count:0,privateSettingsDir:directory});
  t.after(async()=>{await app.close();fs.rmSync(directory,{recursive:true,force:true});});
  const file=path.join(app.tmp,'pushgov.json');
  assert.equal(fs.existsSync(file),false);
  const r=await app.request('/api/investment-assistant/history');
  assert.equal(r.status,503);
  assert.equal(r.body.rows,undefined);
  assert.equal(fs.existsSync(file),false);
});
