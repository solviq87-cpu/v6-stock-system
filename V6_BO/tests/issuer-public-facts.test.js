'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fetchIssuerFacts,validIssuerUrl}=require('../src/research/issuer-public-facts');
const code='600884',now=()=>Date.parse('2026-12-21T14:30:00+08:00');
const entry={SECURITY_CODE:code,TITLE:'未签订重大合同',SSEDATE:'2026-12-18',
 ADDDATE:'2026-12-17 18:15:57',URL:'/disclosure/listedinfo/announcement/c/new/2026-12-18/600884_20261218_ABCD.pdf'};
function request(rows,override={}){
 return async target=>{
  const url=new URL(target);
  assert.equal(url.hostname,'query.sse.com.cn');
  const doc={productId:code,beginDate:'2026-09-22',endDate:'2026-12-21',pageHelp:{total:rows.length,pageSize:15,pageNo:1,data:rows},...override};
  return {status:200,raw:Buffer.from(JSON.stringify(doc))};
 };
}
test('exchange headings carry only disclosure dates, receipt and exact issuer PDF',async()=>{
 const r=await fetchIssuerFacts(code,{now,requestJson:request([entry,entry])});
 assert.equal(r.status,'available');
 assert.equal(r.items.length,1);
 const [i]=r.items;
 assert.equal(i.publicationDate,entry.SSEDATE);
 assert.equal(i.publicationPrecision,'date-only');
 assert.equal(i.publishedAt,null);
 assert.equal(i.queriedAt,now());
 assert.match(i.rawHash,/^[0-9a-f]{64}$/);
 assert.equal(i.bodyVerified,false);
 assert.equal(i.classification,'conflicting');
 assert.equal(r.canTrade||r.canNotify||r.canTrain||r.completeSourceCoverage,false);
 assert.ok(validIssuerUrl(i.url,code,i.source));
 for(const url of [i.url+'?x=1',i.url.replace('www.sse.com.cn','example.org'),i.url.replace('20261218','20261212')])
  assert.equal(validIssuerUrl(url,code,i.source),false);
 assert.equal(validIssuerUrl(i.url,'600885',i.source),false);
});
test('reject cross-stock, retracted, malformed, future, conflicting or incomplete publication evidence',async()=>{
 for(const requestJson of [
  request([entry],{productId:'600885'}),request([entry],{mock:true}),request([entry],{endDate:'2026-12-18'}),
  request([entry,{...entry,TITLE:'版本冲突'}]),request([entry],{pageHelp:{total:4,pageSize:15,pageNo:1,data:[entry]}}),
  ...[{retracted:true},{SECURITY_CODE:'600885'},{TITLE:'<b>假的</b>'},{URL:entry.URL.replace(code,'600885')},
   {SSEDATE:'2026-12-22',URL:entry.URL.replaceAll('18','22')}].map(change=>request([{...entry,...change}]))
 ]){
  const r=await fetchIssuerFacts(code,{now,requestJson});
  assert.equal(r.status,'unavailable');
  assert.equal(r.items.length,0);
 }
 const r=await fetchIssuerFacts(code,{now,requestJson:request([])});
 assert.equal(r.status,'empty');
 assert.equal(r.completeSourceCoverage,false);
});
test('secondary public listings retain provenance without pretending to be the exchange',async()=>{
 const link='/corp/view/vCB_AllBulletinDetail.php?stockid=002077&id=101';
 const raw=Buffer.concat([Buffer.from('<title>Issuer(002077)'),Buffer.from('b9abcbbe b9abb8e6'.replace(' ',''),'hex'),
  Buffer.from("</title>2026-12-12&nbsp;<a target='_blank' href='"+link+"'>Issuer update</a>")]);
 const r=await fetchIssuerFacts('002077',{now,requestJson:async()=>({raw,status:200})});
 assert.equal(r.status,'available');
 assert.equal(r.items[0].url,'https://money.finance.sina.com.cn'+link);
 assert.equal(r.items[0].source,'新浪财经公告目录');
 assert.equal(validIssuerUrl(r.items[0].url,code,r.items[0].source),false);
});
test('invalid code or aborted jobs make no request and cancellation cannot start a fallback',async()=>{
 let calls=0;
 const c=new AbortController();
 const requestJson=async()=>{calls++;c.abort();return {status:200,raw:Buffer.from('{}')};};
 await assert.rejects(fetchIssuerFacts(code+'&id=123',{now,requestJson}));
 await assert.rejects(fetchIssuerFacts(code,{now,requestJson,signal:AbortSignal.abort()}));
 assert.equal(calls,0);
 await assert.rejects(fetchIssuerFacts(code,{now,requestJson,signal:c.signal}));
 assert.equal(calls,1);
});
