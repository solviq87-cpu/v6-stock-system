#!/usr/bin/env node
'use strict';
// #168 SYS42. Two private, temporary local servers. Synthetic original
// producers only, no network outside an isolated loopback namespace.
// Compare every returned code, condition, source and reference to the
// untouched publications on the exact trading day, including overlap.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const req=require('node:module').createRequire(path.resolve('server.js'));
const test=path.resolve('tests/strategy-match-history.test.js'),src=fs.readFileSync(test,'utf8'),end=src.indexOf("\ntest('");
assert.ok(end>0);
const {context,experimentInput,day,last,at,S,runUnifiedStrategyProject}=Function('require',src.slice(0,end)+
 '\nreturn {context,experimentInput,day,last,at,S,runUnifiedStrategyProject}')(require('node:module').createRequire(test));
const {createFixture}=req('./tests/helpers/v6-studio-fixture');
const {readExperimentMatches}=req('./src/core/native-experiment-matches');
const digest=v=>crypto.createHash('sha256').update(v).digest('hex');
async function main(){
 const clean=[],x=context({after:f=>clean.push(f)}),days=[day,last];
 let server;
 try{
  const {history,options}=experimentInput(x.roots.workspaceRoot);
  runUnifiedStrategyProject(history,options);
  const original=S.readEvents(x.roots.workspaceRoot);
  const published=new Map();
  for(const d of days)published.set(d,[]);
  function add(d,count,delay){
   const rows=x.publish(d,count,delay);
   const data=S.readEvents(path.join(x.roots.historyRoot,d)).at(-1).data;
   assert.equal(data.asOf,at(d,'10:15:00')+delay);
   published.get(d).push({rows,at:data.asOf,reference:data.checksum});
  }
  add(day,37,0);add(day,23,10);add(last,29,0);
  function install(){
   for(const [from,to]of [[x.roots.historyRoot,'strategy-matches'],[x.roots.workspaceRoot,'research-workspace']])
    fs.cpSync(from,path.join(server.tmp,'data',to),{recursive:true});
  }
  const facts=()=>['strategy-matches','research-workspace'].map(folder=>{
   const target=path.join(server.tmp,'data',folder);
   return fs.readdirSync(target,{recursive:true}).sort().flatMap(k=>{
    const f=path.join(target,k);
    return fs.statSync(f).isFile()?[[k,digest(fs.readFileSync(f))]]:[];
   });
  });
  const url=(d,cursor='')=>'/api/v6/matches?scope=strategies&day='+d+'&limit=11'+(cursor?'&cursor='+encodeURIComponent(cursor):'');
  async function deny(d,cursor,allowed,token=server.token){
   const r=await server.request(url(d,cursor),'GET',null,token);
   assert.ok(allowed.includes(r.status),'denial '+r.status);assert.equal(r.body.items,undefined);
   return r.status;
  }
  async function walk(d){
   const batches=published.get(d),native=readExperimentMatches(original,d,original.at(-1).recordedAt).signals;
   const expected=new Set(),sources=new Set(batches.map(b=>b.reference));
   for(const b of batches)for(const q of b.rows)for(const c of q.hit)
    expected.add([q.code,b.reference,'quant-six/'+c.id,b.at,q.quoteAt,q.quoteSource,c.text].join('|'));
   for(const s of native)expected.add([s.code,s.reference,s.strategyId,s.at,s.quoteAt,s.source,s.conditions[0].text].join('|'));
   const sum=expected.size,seen=new Set(),codes=new Set();
   let cursor,head,snapshot,pages=0;
   do{
    const r=await server.request(url(d,cursor));
    assert.equal(r.status,200,'GET page');
    assert.ok(!r.raw.includes(server.token)&&!r.raw.includes(server.tmp));
    assert.match(r.headers['cache-control'],/no-store/);
    const page=r.body;
    assert.equal(page.tradeDate,d);assert.equal(page.totalSignals,sum,'published signals '+d);
    assert.equal(page.totalStocks,batches[0].rows.length);
    for(const k of ['canTrain','canNotify','canTrade','allStrategyEngines','matchListComplete','fullMarketCertified','completeForScope'])assert.equal(page[k],false,k);
    snapshot??=page.snapshotId;assert.equal(page.snapshotId,snapshot);
    assert.equal(page.offset,codes.size);assert.ok(page.items.length<=11);
    for(const stock of page.items){
     assert.ok(!codes.has(stock.code));codes.add(stock.code);
     for(const s of stock.signals){
      assert.ok(!seen.has(s.id));seen.add(s.id);
      if(s.kind==='quant')assert.ok(sources.has(s.reference));
      assert.ok(expected.delete([stock.code,s.reference,s.strategyId,s.at,s.quoteAt,s.source,s.conditions[0].text].join('|')),'foreign or repeated signal');
     }
    }
    cursor=page.nextCursor;head??=cursor;pages++;
   }while(cursor);
   assert.equal(seen.size,sum);assert.equal(expected.size,0);
   return {head,snapshot,pages,count:sum};
  }
  server=await createFixture({count:0});install();
  const before=facts(),a=await walk(day),b=await walk(last);
  assert.notEqual(a.snapshot,b.snapshot);
  await deny(last,a.head,[409]);await deny(day,b.head,[409]);
  await deny(day,a.head,[401,403],'');
  await deny(day,a.head,[401,403],server.viewerToken||'not-an-owner');
  assert.deepEqual(facts(),before);
  add(last,13,20);install();
  const changed=facts();
  await deny(last,b.head,[409]);
  assert.equal((await server.request(url(day,a.head))).status,200,'other day stays valid');
  const fresh=await walk(last);
  assert.notEqual(fresh.snapshot,b.snapshot);assert.deepEqual(facts(),changed);
  const devices=await server.request('/api/lock/devices');
  const d=devices.body.items.find(v=>v.role==='edit'&&v.fp==='studio-fixture-admin');assert.ok(d);
  assert.equal((await server.request('/api/lock/revoke','POST',{confirm:true,id:d.id})).body.ok,true);
  await deny(last,fresh.head,[403]);await deny(day,a.head,[403]);assert.deepEqual(facts(),changed);
  await server.close();server=null;
  server=await createFixture({count:0});install();
  await deny(last,fresh.head,[409]);
  const restart=await walk(day),second=await walk(last);
  assert.equal(restart.snapshot,a.snapshot);assert.equal(second.snapshot,fresh.snapshot);
  assert.deepEqual(facts(),changed);
  console.log(JSON.stringify({isolated:true,days:2,batches:[2,2],initialSignals:[a.count,b.count],
   refreshed:fresh.count,restart:[restart.count,second.count],pages:a.pages+b.pages+fresh.pages+restart.pages+second.pages,
   originalReferences:true,otherDayCursor:true,revoked:true,anonymousDenied:true,restartCursorRefused:true,unchanged:true}));
 }finally{if(server)await server.close();for(const f of clean.reverse())f();}
}
main().catch(e=>{console.error(e.stack?.split('\n').slice(0,8).join('\n'));process.exitCode=1;});
