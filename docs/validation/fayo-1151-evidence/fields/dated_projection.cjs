#!/usr/bin/env node
'use strict';
// #168 SYS06 STATE01 C37 SYS42. Dated quote, K-line snapshot and final bar projections
// must not turn explicit revocations or future information into selections.
// Real source projections, original disk freeze, daily review and match read.
// Temporary synthetic rows only, no price query or delivery.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createRequire}=require('node:module'),req=createRequire(path.resolve('server.js'));
const suite=path.resolve('tests/pick-producer-freeze.test.js'),contents=fs.readFileSync(suite,'utf8');
const end=contents.indexOf("\ntest('");assert.ok(end>0);
const {setup,day,publication,write,dailyReview,store}=Function('require',contents.slice(0,end)+
 '\nreturn {setup,day,publication,write,dailyReview,store}')(createRequire(suite));
const server=fs.readFileSync('server.js','utf8');
const extract=(name)=>{
 const a=server.indexOf('function '+name+'('),b=server.indexOf('\n}\n',a);
 assert.ok(a>=0&&b>a,name);return server.slice(a,b+2);
};
const {readStrategyMatches}=req('./src/core/strategy-match-history');
const now=Date.parse(day+'T18:45:00+08:00'),limits=['','quality','feed','feed.quality','sourceReceipt','sourceReceipt.quality'];
function decorate(target,layer,key,value){
 for(const k of layer?layer.split('.'):[])target=target[k]={};
 target[key]=value;
}
class Clock extends Date{static now(){return now;}}
const functions=['reviewRecommendation','researchQuoteFields','researchSnapshotFields'];
const {reviewRecommendation,researchQuoteFields,researchSnapshotFields}=Function('require','Date',
 functions.map(extract).join('\n')+'\nreturn {'+functions.join(',')+'}')(req,Clock);
function trial(type){
 const after=[],cfg=setup({after:f=>after.push(f)});
 try{
  const rows=[],ids=new Map(),reviewed=new Set();
  function add(label,layer,key,value){
   const code=String(600000+rows.length);
   const raw={code,name:'独立样本',price:10,pct:1,tradeDate:day,quoteAt:now-1000,receivedAt:now-500,quoteSource:'tencent',
    quoteMode:'public-live-unverified',canNotify:false,canTrade:false,volume:10000,amount:1e7};
   const bar={code,date:day.replaceAll('-',''),open:9.8,high:10.1,low:9.6,close:raw.price,volume:raw.volume,amount:raw.amount};
   const snapshot={code,src:'em',receivedAt:now-100,rows:[bar]};
   decorate({quote:raw,bar,snapshot}[type],layer,key,value);
   const shape=type==='quote'?researchQuoteFields(raw):researchSnapshotFields(snapshot,bar);
   const original=type==='quote'?raw:{code,name:raw.name,price:bar.close};
   const row={...original,canTrade:false,canNotify:false,...shape};
   if(reviewRecommendation({...original,...shape},'dated-observation',now).canObserve)reviewed.add(code);
   rows.push({...row,priceBasis:'unadjusted',risk:'独立回放',score:90,paths:['温和连阳']});
   ids.set(code,label);
  }
  for(const layer of limits){
   const label=layer||'root';
   add('+valid-'+label,layer,'firstKnownAt',now-900);
   for(const [k,v]of Object.entries({withdrawn:true,revoked:true,conflict:true,firstKnownAt:now+1,
    publishedAt:now+1,receivedAt:now+1,quoteAvailableAt:now+1,evidenceStatus:'invalidated',symbol:'688888'}))
    add(k+'/'+label,layer,k,v);
  }
  add('+limited', '', 'canTrade',false);add('+notify', '', 'canNotify',false);
  const producer='yier';
  const p=publication(producer,rows,now);
  const frozen=write(cfg.root,p,now+1);
  const root=path.dirname(cfg.root);
  const opts={dailyRoot:cfg.root,workspaceRoot:cfg.workspaceRoot,historyRoot:path.join(root,'quant'),
   displayFile:path.join(root,'display'),signalRoot:path.join(root,'signals'),now:now+2,tradeDate:day,limit:100};
  const matches=readStrategyMatches(opts);
  const review=dailyReview({...cfg,day,now:now+3,save:false}).producerReview;
  assert.equal(frozen.data.rows.length,rows.length);
  const positives=new Set([...ids].filter(([,name])=>name.startsWith('+')).map(([code])=>code));
  const active=stage=>[...ids].filter(([code])=>stage.has(code)).map(([,label])=>label);
  const selected=new Set(frozen.data.rows.filter(r=>r.canObserve&&r.status==='selected').map(r=>r.code));
  const registered=new Set(frozen.data.rows.filter(r=>r.tasks.some(t=>t.status==='registered')).map(r=>r.code));
  const visible=new Set(matches.items.map(row=>row.code));
  const included=new Set(review.rows.filter(r=>r.status==='selected').map(r=>r.code));
  const failure={};
  for(const [scope,set] of Object.entries({reviewed,selected,registered,visible,included})){
   const falsePositives=active(set).filter(label=>!label.startsWith('+'));
   const falseNegatives=active(new Set([...positives].filter(code=>!set.has(code))));
   failure[scope]={missed:falseNegatives,hits:falsePositives};
  }
  const before=store.readEvents(path.join(cfg.root,day)).at(-1);
  assert.equal(before.hash,frozen.hash);
  return {type,positive:positives.size,negative:rows.length-positives.size,failure};
 }finally{for(const release of after)release();}
}
const results=['snapshot','bar','quote'].map(trial);
console.log(JSON.stringify({controlled:true,dispatch:false,results:results.map(({type,positive,negative,failure})=>
 ({type,positive,negative,counts:Object.fromEntries(Object.entries(failure)
   .map(([name,d])=>[name,{missed:d.missed.length,leaked:d.hits.length}]))}))}));
assert.ok(results.every(r=>Object.values(r.failure).every(s=>s.hits.length===0&&s.missed.length===0)),
 'unavailable dated source became an observation, selection, review task or historical hit');
