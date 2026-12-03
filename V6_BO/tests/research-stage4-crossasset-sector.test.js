'use strict';
// Isolated declared arithmetic fixtures, not certified exchange constituents.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const W=require('../src/core/deep-research-workspace');
// Use a real bundled research-calendar session AFTER its actual first receipt.
const A=Date.parse('2026-11-20T10:00:00+08:00'),B=A+300000;
const grant=scope=>({status:'granted',provider:'declared-provider',scope,evidenceId:'declared-license-document',validFrom:A-86400000,validUntil:B+86400000});
const quote=(code,source,price,quoteAt)=>({code,quoteSource:source,price,quoteAt,receivedAt:quoteAt+100,currency:'CNY',priceBasis:'unadjusted',corporateAction:false,suspended:false,sessionOpen:true});
const pair=(code,source,x,y)=>({start:quote(code,source,x,A),end:quote(code,source,y,B)});
test('D03 reuses original evidence producer/journal/deep report and rejects backdated receipt claims',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-sector-consumer-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const profile={id:'index-profile',kind:'index-contribution-profile',source:'declared-provider',revision:1,publishedAt:A-1000,authorization:grant('index-constituents'),validFrom:A-1000,validUntil:B+1000,
  method:'fixed-adjusted-shares-divisor',index:'1.000001',indexSource:'tencent-index',complete:true,corporateActions:'none-in-window',divisor:10,divisorVersion:'declared-v1',weightAt:A-1000,
  members:[{code:'600000',adjustedShares:100,weight:.5,weightPrice:10},{code:'600001',adjustedShares:50,weight:.5,weightPrice:20}]};
 const window={id:'index-window',kind:'index-contribution-window',source:'declared-provider',revision:1,publishedAt:B+1000,authorization:grant('index-contribution'),profileId:profile.id,profileSource:profile.source,
  startAt:A,endAt:B,index:profile.index,startDivisor:10,endDivisor:10,divisorVersion:'declared-v1',indexPrices:pair(profile.index,profile.indexSource,200,205),
  components:[{code:'600000',prices:pair('600000',profile.source,10,11)},{code:'600001',prices:pair('600001',profile.source,20,19)}]};
 const first=W.importDeepEvidence(root,{type:'assetObservations',records:[profile],requestId:'structure_profile_001',revision:0},{now:A-1000,authorize:()=>true});
 const second=W.importDeepEvidence(root,{type:'assetObservations',records:[{...window,recordedAt:A-5000,firstKnownAt:A-5000}],requestId:'structure_window_001',revision:1},{now:B+1000,authorize:()=>true});
 const material=W.readDeepEvidence(root,{asOf:B+2000}).materials.assetObservations;
 assert.equal(material[1].recordedAt,B+1000);assert.equal(material[1].declaredRecordedAt,A-5000);assert.equal(material[1].archiveHash,second.hash);
 const before=fs.readFileSync(path.join(root,'000002.json'));
 const report=await W.runDeepResearch({root,shortlineRoot:path.join(root,'missing-shortline'),newsRoot:path.join(root,'missing-news'),backgroundRoot:path.join(root,'missing-background'),now:B+2000,replica:true});
 const r=report.research.modules[69].assetTransmission.conditionalMarkets.index;
 assert.equal(r.computed,1);assert.equal(r.rows[0].totalContributionPoints,5);assert.deepEqual(r.rows[0].residuals,{startPoints:0,endPoints:0,changePoints:0});
 assert.deepEqual(r.rows[0].evidence.map(x=>x.archiveHash),[first.hash,second.hash]);assert.equal(r.canTrade,false);assert.equal(r.rows[0].originalFeedReceiptVerified,false);
 assert.deepEqual(fs.readFileSync(path.join(root,'000002.json')),before);
 const early=await W.runDeepResearch({root,shortlineRoot:path.join(root,'missing-shortline'),newsRoot:path.join(root,'missing-news'),backgroundRoot:path.join(root,'missing-background'),now:B+999,replica:true});
 assert.equal(early.research.modules[69].assetTransmission.conditionalMarkets.index.computed,0);
});
