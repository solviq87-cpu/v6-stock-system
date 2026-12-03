'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const moduleReady=import('../public/nova/dividend-evidence-view.mjs');
const now=Date.parse('2026-12-03T10:00:00+08:00'),known=now-86400000;
function input(value=0){
 const record={symbol:'600000',sourceRecordId:'c'.repeat(64),knownAt:known,planText:'公开计划字样',progress:'预案',reportDate:'2026-06-30',planNoticeDate:'2026-12-01',noticeDate:'2026-12-01',publishDate:'2026-12-01',equityRecordDate:'2026-12-09',exDividendDate:'2026-12-10',pretaxBonusRmb:value};
 const stockStatus={source:'public-stock-status-evidence',symbol:'600000',researchOnly:true,verifiedLive:false,canTrade:false,canNotify:false,startedAt:known-1,observedAt:known,
  dividendEvents:{status:'observed-unverified',records:[record],coverage:{complete:true,declaredCount:1,fetchedCount:1}}};
 return {ok:true,result:{status:'stored',asOf:now,stock:{symbol:'600000',provider:'eastmoney'},evidenceBundle:{mode:'research-evidence-bundle',symbol:'600000',provider:'eastmoney',researchOnly:true,verifiedLive:false,canTrade:false,canNotify:false,hash:'a'.repeat(64),decisionAt:known+1,recordedAt:known+2,stockStatus,
  sourceRefs:[{source:'eastmoney:dividendEvents',sha256:'b'.repeat(64),receivedAt:known,url:'https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_SHAREBONUS_DET&filter='+encodeURIComponent('(SECURITY_CODE="600000")')}]}}};
}
async function project(reply,options={}){const {projectArchivedDividends}=await moduleReady;return projectArchivedDividends(reply,{symbol:'600000',provider:'eastmoney',now,...options});}
test('an older sealed source can disclose a future plan date without claiming receipt or real-time validity',async()=>{
 const reply=input(),before=JSON.stringify(reply),view=await project(reply);
 assert.equal(view.status,'archived-unverified');assert.equal(view.rows[0].exDividendDate,'2026-12-10');assert.equal(view.observedAt,known);
 assert.match(view.reason,/当前适用.*实际到账均未认证/);assert.equal(view.canTrade,false);assert.equal(view.canNotify,false);assert.equal(JSON.stringify(reply),before);
});
test('the original supplier number preserves observed zero and small decimals, while missing stays null',async()=>{
 for(const [value,expected]of [[0,0],[0.0001,0.0001],[null,null],[undefined,null],['0.0001',null]]){const reply=input();reply.result.evidenceBundle.stockStatus.dividendEvents.records[0].pretaxBonusRmb=value;assert.equal((await project(reply)).rows[0].pretaxBonusRmb,expected);}
});
test('future knowledge and mismatched stock/provider or sealed identity do not become usable dividend rows',async()=>{
 for(const mutate of [r=>r.result.stock.symbol='600001',r=>r.result.evidenceBundle.provider='tencent',r=>r.result.evidenceBundle.stockStatus.dividendEvents.records[0].symbol='600001',r=>r.result.evidenceBundle.stockStatus.dividendEvents.records[0].knownAt=now+1,r=>r.result.evidenceBundle.recordedAt=now+1,r=>r.result.evidenceBundle.canTrade=true]){
  const reply=input();mutate(reply);const view=await project(reply);assert.equal(view.status,'unknown');assert.deepEqual(view.rows,[]);
 }
});
test('missing and partial archive coverage is explicit and is not a zero-dividend claim',async()=>{
 assert.equal((await project({ok:true,result:{status:'empty',stock:null,asOf:now}})).status,'empty');
 const reply=input();reply.result.evidenceBundle.stockStatus.dividendEvents={status:'unknown',coverage:{complete:false,declaredCount:null,fetchedCount:null}};
 const view=await project(reply);assert.equal(view.status,'unknown');assert.equal(view.rowCount,null);assert.equal(view.fetchedCount,null);assert.equal(view.declaredCount,null);
 reply.result.evidenceBundle.stockStatus.dividendEvents={status:'partial',records:[],coverage:{complete:false,declaredCount:10,fetchedCount:0}};
 const partial=await project(reply);assert.equal(partial.status,'partial');assert.equal(partial.rowCount,0);assert.equal(partial.declaredCount,10);assert.equal(partial.complete,false);
});
test('only public report URLs reach a source link; source references never expose credentials or another security',async()=>{
 for(const suffix of ['&token=private','&sharecode=private']){const reply=input();reply.result.evidenceBundle.sourceRefs[0].url+=suffix;assert.equal((await project(reply)).refs[0].url,null);}
 const reply=input();reply.result.evidenceBundle.sourceRefs[0].url='https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_SHAREBONUS_DET&filter='+encodeURIComponent('(SECURITY_CODE="600001")');assert.equal((await project(reply)).refs[0].url,null);
 assert.match((await project(input())).refs[0].url,/^https:\/\/datacenter-web\.eastmoney\.com\//);
});
test('bounded rendering retains the true archive count rather than relabeling a truncated list complete',async()=>{
 const reply=input(),group=reply.result.evidenceBundle.stockStatus.dividendEvents;group.records=Array.from({length:51},(_,i)=>({...group.records[0],sourceRecordId:i.toString(16).padStart(64,'0')}));group.coverage={complete:true,declaredCount:51,fetchedCount:51};
 const view=await project(reply);assert.equal(view.rows.length,50);assert.equal(view.rowCount,51);assert.equal(view.declaredCount,51);
});
