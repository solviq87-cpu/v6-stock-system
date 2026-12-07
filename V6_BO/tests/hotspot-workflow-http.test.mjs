import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {rotationTrail} from '../public/nova/opportunity-map.mjs';
import {projectHotspotCatalysts} from '../public/nova/event-research.mjs';
const require=createRequire(import.meta.url);
const {createFixture}=require('./helpers/v6-studio-fixture');
const {createOpportunityStudy}=require('../src/server/opportunity-study');
const start=Date.parse('2026-12-02T10:30:00+08:00'),day='2026-12-02';
const quotes=(at,changes=[5,3,1,-1])=>changes.map((pct,i)=>({code:String(600001+i),name:'热点研究样本'+i,
 sector:i<2?'半导体':'医药',price:10,pct,quoteSource:'tencent',quoteMode:'public-live-unverified',
 quoteAt:at-100,receivedAt:at,canNotify:true}));

test('A47 original hotspot samples reach the authenticated HTTP replay and rotation consumer after restart',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hotspot-http-')),clockFile=path.join(dir,'clock');
 fs.writeFileSync(clockFile,String(start+3000));let app;
 t.after(async()=>{try{if(app)await app.close();}finally{fs.rmSync(dir,{recursive:true,force:true});}});
 app=await createFixture({count:1,clockFile});
 const options={root:path.join(app.tmp,'data','signal-evidence'),file:path.join(app.tmp,'data','opportunity-study','index.json'),
  clock:()=>start+3000,canWrite:()=>true};
 fs.mkdirSync(options.root,{recursive:true,mode:0o700});
 const study=createOpportunityStudy(options);
 study.publish({quotes:quotes(start),now:start,full:true});
 study.publish({quotes:quotes(start+1000,[1,1,3,3]),now:start+1000,full:true});
 const original=fs.readFileSync(options.file);
 const url=until=>'/api/opportunity-radar?view=research&day='+day+'&until='+until;
 const early=await app.request(url(start)),latest=await app.request(url(start+1000));
 assert.equal(early.status,200);assert.equal(early.body.result.frames.length,1);
 assert.equal(latest.status,200);assert.equal(latest.body.result.frames.length,2);
 const frames=latest.body.result.frames;
 assert.equal(frames[0].count,4);assert.equal(frames[0].mean,2);assert.equal(frames[1].mean,2);
 const trail=rotationTrail(frames,'半导体');
 assert.equal(trail.length,1);assert.equal(trail[0].relative,-1);assert.equal(trail[0].delta,-3);
 assert.equal(trail[0].up,2);assert.equal(trail[0].flow,null,'missing flow is not inferred from a rising price');
 assert.deepEqual(trail[0].leaders.map(row=>row.code),['600001','600002']);
 const view=await app.request(url(start+1000),'GET',null,app.viewerToken);
 assert.deepEqual(view.body.result.frames,frames);
 const anonymous=await app.request(url(start+1000),'GET',null,'');
 assert.equal(anonymous.body?.result,undefined);
 assert.equal((await app.request(url(start+4000))).status,400);
 assert.deepEqual(fs.readFileSync(options.file),original,'read-only replay never rewrites original samples');
 await app.close();app=null;
 app=await createFixture({count:1,clockFile});
 const restoredFile=path.join(app.tmp,'data','opportunity-study','index.json');
 fs.mkdirSync(path.dirname(restoredFile),{recursive:true,mode:0o700});
 fs.mkdirSync(path.join(app.tmp,'data','signal-evidence'),{recursive:true,mode:0o700});
 fs.writeFileSync(restoredFile,original,{mode:0o600});
 const restarted=await app.request(url(start+1000));
 assert.deepEqual(restarted.body.result.frames,frames);
 assert.deepEqual(rotationTrail(restarted.body.result.frames,'半导体'),trail);
 const restored=createOpportunityStudy({...options,root:path.join(app.tmp,'data','signal-evidence'),file:restoredFile});
 restored.publish({quotes:quotes(start+2000).slice(0,3),now:start+2000,full:true});
 const changed=await app.request(url(start+2000));
 assert.equal(changed.body.result.frames.at(-1).count,3);
 assert.deepEqual(rotationTrail(changed.body.result.frames,'半导体'),[],'a changed market population cannot extend the earlier rotation path');
 assert.deepEqual((await app.request(url(start))).body.result.frames,early.body.result.frames);
});

test('A47 existing editor news archive supplies only point-in-time hotspot clues, with revisions and unknowns separate',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hotspot-catalyst-http-')),clockFile=path.join(dir,'clock');
 fs.writeFileSync(clockFile,String(start+3000));let app;
 t.after(async()=>{try{if(app)await app.close();}finally{fs.rmSync(dir,{recursive:true,force:true});}});
 app=await createFixture({count:1,clockFile});
 const journal=require('../src/core/news-evidence-journal'),root=path.join(app.tmp,'data','news-evidence');
 const original={schemaVersion:1,source:'eastmoney-fast-news',eventId:'fixture-hotspot',sourceRevisionId:'v1',kind:'original',supersedes:null,
  url:'https://example.com/fixture',title:'半导体合成消息',body:'合成公告，非真实行情或新闻。',bodyScope:'provider-summary',
  securities:['600001'],publishedAt:start-2000,receivedAt:start-1000,revisedAt:null};
 const saved=journal.appendBatch(root,[original],{now:start-500}).results[0];
 journal.appendBatch(root,[{...original,sourceRevisionId:'v2',kind:'retracted',supersedes:saved.eventHash,
  title:'半导体合成消息撤回',receivedAt:start+500,revisedAt:start+500}],{now:start+1000});
 const frame=at=>({at,day,groups:[{name:'半导体',relative:2,leaders:[{code:'600001'}]}]});
 const route=at=>'/api/research/news-evidence?asOf='+at+'&offset=0&limit=200';
 const before=await app.request(route(start-1000));assert.equal(before.body.ok,true);
 assert.equal(projectHotspotCatalysts(before.body.result,frame(start-1000),'半导体',start+3000).items.length,0);
 const early=await app.request(route(start)),late=await app.request(route(start+1000));
 assert.equal(early.body.ok,true);assert.equal(late.body.ok,true);
 const a=projectHotspotCatalysts(early.body.result,frame(start),'半导体',start+3000);
 const b=projectHotspotCatalysts(late.body.result,frame(start+1000),'半导体',start+3000);
 assert.equal(a.items[0].status,'timely-clue');assert.equal(a.items[0].sourceDeclaredSupport,false);
 assert.equal(a.items[0].eventHash,saved.eventHash);assert.equal(a.cause,'unknown');assert.equal(a.canTrade,false);
 assert.equal(b.items[0].status,'inactive');assert.equal(b.items[0].sourceDeclaredSupport,false);
 assert.equal(projectHotspotCatalysts(late.body.result,frame(start),'半导体',start+3000).status,'unknown');
 assert.equal(projectHotspotCatalysts(early.body.result,frame(start),'医药',start+3000).status,'unknown');
 const viewer=await app.request(route(start),'GET',null,app.viewerToken);assert.equal(viewer.body.result,undefined);
 assert.deepEqual((await app.request(route(start))).body.result,early.body.result);
});
