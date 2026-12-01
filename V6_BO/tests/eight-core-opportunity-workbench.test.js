'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {runCompleteWorkbench}=require('../src/core/complete-workbench');
const day='2026-11-27',asOf=Date.parse(day+'T15:20:00+08:00');
function history(source='imported'){return {source,asOf:day,provider:'declared-source',stocks:[{symbol:'600001',market:'main',priceBasis:'unadjusted',
 bars:Array.from({length:70},(_,i)=>{const d=new Date(Date.parse(day+'T00:00:00Z')-(69-i)*86400000).toISOString().slice(0,10),c=i>=65?10.22+(i-65)*.002:10+(i%3)*.03;
 return {date:d,open:c-.01,close:c,high:i>=65?c+.015:10.3,low:i>=65?c-.02:9.9,volume:i>=65?600000:1000000,priceBasis:'unadjusted',closed:true,isST:false,suspended:false,tradable:true,
 knownAt:Date.parse(d+'T15:05:00+08:00'),factorsPublishedAt:d+'T15:10:00+08:00',factors:{trendScore:72,riskScore:20}};})}]};}
test('existing complete workbench exposes optional research and retains baseline outputs',()=>{const h=history(),plain=runCompleteWorkbench({history:h}),r=runCompleteWorkbench({history:h,eightCoreOpportunityResearch:{asOf}});assert.equal(Object.hasOwn(plain,'eightCoreOpportunityReview'),false);assert.equal(r.eightCoreOpportunityReview.status,'research-only');assert.equal(r.eightCoreOpportunityReview.rows.length,1);assert.equal(r.eightCoreOpportunityReview.canTrade,false);for(const k of ['backtest','paper','strategies','reconciliation'])assert.deepEqual(r[k],plain[k]);});
test('fixture history cannot be promoted',()=>{const r=runCompleteWorkbench({history:history('fixture'),eightCoreOpportunityResearch:{asOf}});assert.equal(r.eightCoreOpportunityReview.status,'unavailable');});
test('missing calendar and point-in-time universe retain unavailable comparison',()=>{const r=runCompleteWorkbench({history:history(),eightCoreOpportunityResearch:{asOf,compareDynamic:true,replayEarly:true}}).eightCoreOpportunityReview;assert.equal(r.status,'research-only');assert.equal(r.dynamicComparison.status,'unavailable');assert.equal(r.replay.status,'unavailable');});

test('workbench retains original issuer documents and externally supplied multi-security documents',()=>{
 const {runEightCoreOpportunityReview}=require('../src/core/eight-core-opportunity-review');
 const h=history(),doc=(title,id,identity)=>({...identity,title,source:'cninfo',url:'https://static.cninfo.com.cn/finalpage/'+day+'/'+id+'.pdf',publishedAt:day+'T13:00:00+08:00',knownAt:asOf-1000});
 h.stocks[0].announcements=[doc('立案调查公告',12341,{code:'600001'})];
 const row=runEightCoreOpportunityReview(h,{asOf},{announcements:[doc('行政处罚公告',12342,{codes:['600001','600002']}),doc('重大诉讼公告',12343,{codes:['600002']})]}).rows[0];
 assert.equal(row.rationale.issuerEvidenceStatus,'headline-research-only');
 assert.ok(row.rationale.risks.some(x=>x.includes('立案调查公告')));
 assert.ok(row.rationale.risks.some(x=>x.includes('行政处罚公告')));
 assert.ok(!row.rationale.risks.some(x=>x.includes('重大诉讼公告')));
});
