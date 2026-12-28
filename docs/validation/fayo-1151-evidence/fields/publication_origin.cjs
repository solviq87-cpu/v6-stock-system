#!/usr/bin/env node
'use strict';
// #168 SYS06 STATE01 C37 SYS42. Candidate and dated research observations
// must not turn explicit revocations or future information into selections.
// Real source projections, original disk freeze, daily review and match read.
// Temporary synthetic rows only, no price query or delivery.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createRequire}=require('node:module'),req=createRequire(path.resolve('server.js'));
const suite=path.resolve('tests/pick-producer-freeze.test.js'),contents=fs.readFileSync(suite,'utf8');
const end=contents.indexOf("\ntest('");assert.ok(end>0);
const {setup,day,publication,write,dailyReview,store}=Function('require',contents.slice(0,end)+
 '\nreturn {setup,day,publication,write,dailyReview,store}')(createRequire(suite));
const {reviewQuoteSnapshotFields}=req('./src/core/recommendation-evidence-review');
const {readStrategyMatches}=req('./src/core/strategy-match-history');
const now=Date.parse(day+'T10:05:00+08:00'),limits=['','quality','feed','feed.quality','sourceReceipt','sourceReceipt.quality'];
function decorate(target,layer,key,value){
 for(const k of layer?layer.split('.'):[])target=target[k]={};
 target[key]=value;
}
function trial(type){
 const after=[],cfg=setup({after:f=>after.push(f)});
 try{
  const rows=[],ids=new Map();
  function add(label,layer,key,value){
   const code=String(600000+rows.length);
   const raw={code,name:'独立样本',price:10,pct:1,tradeDate:day,quoteAt:now-1000,receivedAt:now-500,quoteSource:'tencent',
    quoteMode:'public-live-unverified',canNotify:true,canTrade:true,volume:10000,amount:1e7};
   const research={source:'em',tradeDate:day,receivedAt:now-100};
   decorate(type==='research'?research:raw,layer,key,value);
   const row=type==='research'?{code,name:raw.name,price:raw.price,canTrade:false,canNotify:false,researchEvidence:research}:
    type==='projected'?{...reviewQuoteSnapshotFields(raw,now),code,name:raw.name,tradeDate:day,price:raw.price}:raw;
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
  const producer=type==='research'?'yier':'candidate-pool';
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
  for(const [scope,set] of Object.entries({selected,registered,visible,included})){
   const falsePositives=active(set).filter(label=>!label.startsWith('+'));
   const falseNegatives=active(new Set([...positives].filter(code=>!set.has(code))));
   failure[scope]={missed:falseNegatives,hits:falsePositives};
  }
  const before=store.readEvents(path.join(cfg.root,day)).at(-1);
  assert.equal(before.hash,frozen.hash);
  return {type,positive:positives.size,negative:rows.length-positives.size,failure};
 }finally{for(const release of after)release();}
}
const results=['direct','projected','research'].map(trial);
console.log(JSON.stringify({controlled:true,dispatch:false,results}));
assert.ok(results.every(r=>Object.values(r.failure).every(s=>s.hits.length===0&&s.missed.length===0)),
 'unavailable original became a selection, review task or historical hit');
