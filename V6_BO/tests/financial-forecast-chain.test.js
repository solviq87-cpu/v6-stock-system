'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const F=require('../src/core/fayo-e3-financial-table'),J=require('../src/core/news-evidence-journal');
const {runDocumentCommand}=require('../src/core/cninfo-document-import');
const sha=x=>crypto.createHash('sha256').update(x).digest('hex'),at=Date.parse('2026-11-10T12:00:00+08:00');
function input(id,number,title,reference='',symbol='600001',time=at){
 const period=title.includes('半年度')?'2026年1月1日至2026年6月30日':'2026年7月1日至2026年9月30日';
 const body='证券代码：'+symbol+'\n公告编号：'+number+'\n示例公司'+title+'\n业绩预告期间：'+period+'\n业绩预告修正\n'+reference+'\n本报告中的预计区间未独立核验，不等于已经实现的利润。\f';
 return {source:'cninfo-operator-pdf',eventId:id,sourceRevisionId:sha(id+body),schemaVersion:1,kind:'original',supersedes:null,
 url:'https://static.cninfo.com.cn/finalpage/2026-11-10/'+id+'.PDF',title:'示例公司'+title,body,bodyScope:'pdf-text-layer',securities:[symbol],publishedAt:time-100,receivedAt:time,revisedAt:null,
 attachment:{catalogueSha256:sha('catalogue'+id),permissionRef:'fixture-only',pages:1,publicationDate:'2026-11-10'}};
}
function row(e,at=e.receivedAt){return {evidence:e,eventHash:sha('event'+e.eventId),recordedAt:at,current:true,associated:true};}
const first=()=>input('1234','2026-001','2026年第三季度业绩预告'),revised=()=>input('1235','2026-002','2026年第三季度业绩预告修正公告','原业绩预告公告编号：2026-001');
test('C02 explicit same-issuer same-period source reference links original and corrected forecasts without numerical forecasts',()=>{
 const rows=[row(first()),row(revised(),at+1)],result=F.linkForecastDisclosures(rows,{asOf:at+1});
 const chain=result.byEventHash[rows[1].eventHash];assert.equal(chain.status,'source-reference-linked');
 assert.equal(chain.references[0].eventHash,rows[0].eventHash);assert.equal(chain.references[0].number,'2026-001');
 assert.deepEqual(chain.accountingPeriod,{kind:'source-declared-range',start:'2026-07-01',end:'2026-09-30'});
 for(const ref of [chain.announcementLocation,...chain.periodLocations])assert.equal(revised().body.split('\f')[ref.page-1].slice(ref.start,ref.end),ref.excerpt);
 assert.equal(chain.knownAt,at+1);assert.equal(chain.forecastValue,null);assert.equal(chain.realizedProfit,null);assert.equal(chain.canTrade,false);
 const loc=chain.references[0].location;assert.equal(revised().body.split('\f')[loc.page-1].slice(loc.start,loc.end),loc.excerpt);
});
test('C02 publication, local knowledge and missing originals cannot be backfilled from a later read',()=>{
 const a=row(first(),at+10),b=row(revised(),at+1);
 const early=F.linkForecastDisclosures([a,b],{asOf:at+1}).byEventHash[b.eventHash];assert.equal(early.status,'incomplete-source-chain');assert.equal(early.references[0].eventHash,null);
 const later=F.linkForecastDisclosures([a,b],{asOf:at+10}).byEventHash[b.eventHash];assert.equal(later.status,'source-reference-linked');assert.equal(later.knownAt,at+10);
 const e=revised();e.publishedAt=at-101;
 const bad=F.linkForecastDisclosures([row(first()),row(e)],{asOf:at}).byEventHash[sha('event1235')];assert.equal(bad.status,'conflicting-source-chain');
});
test('C02 wrong subject, incomparable periods, conflicting announcement numbers and missing explicit refs stay unknown',()=>{
 const b=row(revised(),at+1);
 for(const a of [row(input('1234','2026-001','2026年第三季度业绩预告','','600002')),
  row(input('1234','2026-001','2026年半年度业绩预告'))]){
  const r=F.linkForecastDisclosures([a,b],{asOf:at+1}).byEventHash[b.eventHash];assert.notEqual(r.status,'source-reference-linked');assert.equal(r.references[0].eventHash,null);
 }
 const ambiguous=F.linkForecastDisclosures([row(first()),row(input('9999','2026-001','2026年第三季度业绩预告')),b],{asOf:at+1});
 assert.equal(ambiguous.byEventHash[b.eventHash].status,'conflicting-source-chain');
 const noRef=row(input('1235','2026-002','2026年第三季度业绩预告修正公告','正文只提及前次预告，没有明确公告编号。'));
 assert.equal(F.linkForecastDisclosures([row(first()),noRef],{asOf:at}).byEventHash[noRef.eventHash].status,'incomplete-source-chain');
});
test('C02 withdrawn, revised local PDF, removed associations and over-budget sets cannot establish a source chain',()=>{
 const b=row(revised());
 for(const change of [a=>a.current=false,a=>a.associated=false,a=>a.evidence.kind='retracted',a=>a.evidence.kind='revised',a=>a.evidence.bodyScope='provider-summary']){
  const a=row(first());change(a);assert.equal(F.linkForecastDisclosures([a,b],{asOf:at}).byEventHash[b.eventHash].references[0].eventHash,null);
 }
 const many=Array.from({length:101},(_,i)=>row(input(String(2000+i),'2026-'+String(i).padStart(3,'0'),'2026年第三季度业绩预告')));
 assert.equal(F.linkForecastDisclosures(many,{asOf:at}).status,'budget-exceeded');
});
test('C02 importer -> immutable journal cutoff attaches the same source-only reference chain',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-forecast-chain-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const root=path.join(dir,'archive');
 function save(e){const pdf='%PDF-'+e.eventId,catalogue=JSON.stringify({announcements:[{announcementId:e.eventId,secCode:'600001',secName:'示例公司',announcementTime:e.publishedAt,announcementTitle:e.title,adjunctUrl:e.url.slice('https://static.cninfo.com.cn/'.length),adjunctType:'PDF'}]});
  const receipt={permissionRef:'forecast-private-fixture',permissionScope:'private-research-archive',code:'600001',announcementId:e.eventId,url:e.url,catalogueSha256:sha(catalogue),pdfSha256:sha(pdf)};
  const files=['receipt.json','catalogue.json','source.pdf'].map(n=>path.join(dir,n));[JSON.stringify(receipt),catalogue,pdf].forEach((s,i)=>fs.writeFileSync(files[i],s));
  return runDocumentCommand('import-cninfo',files,{root,clock:()=>e.receivedAt,extractText:()=>e.body});}
 save(first());const next=revised();next.receivedAt=at+1;save(next);
 const read=J.queryAt(root,{symbol:'600001',asOf:at+1,now:at+1}),chain=read.rows[0].financialReview.disclosureReview.forecastChain;
 assert.equal(chain.status,'source-reference-linked');assert.equal(chain.references[0].eventHash,read.rows[1].eventHash);
 assert.equal(J.queryAt(root,{symbol:'600001',asOf:at,now:at+1}).rows.length,1);
 const duplicate=input('9999','2026-001','2026年第三季度业绩预告');duplicate.receivedAt=at+2;save(duplicate);
 const quarantined=J.queryAt(root,{symbol:'600001',asOf:at+2,now:at+2});
 assert.equal(quarantined.rows.find(r=>r.evidence.eventId==='1235').financialReview.disclosureReview.forecastChain.status,'conflicting-source-chain');
 assert.equal(quarantined.rows[0].financialReview.disclosureReview.forecastChain.fieldGate.allowed,false);
 assert.equal(J.queryAt(root,{symbol:'600001',asOf:at+1,now:at+2}).rows[0].financialReview.disclosureReview.forecastChain.status,'source-reference-linked');

});

test('C02 report titles never infer single-quarter vs cumulative ranges; absent and contradictory ranges cannot link',()=>{
 for(const replace of [body=>body.replace(/业绩预告期间[^\n]+\n/,''),body=>body+'\n报告期：2026年1月1日至2026年9月30日']){
  const original=first();original.body=replace(original.body);
  const rows=[row(original),row(revised())],result=F.linkForecastDisclosures(rows,{asOf:at});
  assert.notEqual(result.byEventHash[rows[1].eventHash].status,'source-reference-linked');
 }
});
test('C02 cyclic source references are quarantined with no recursive unbounded work',()=>{
 const a=first();a.title=a.title.replace('业绩预告','业绩预告修正公告');a.body+='\n原业绩预告公告编号：2026-002';
 const rows=[row(a),row(revised())],result=F.linkForecastDisclosures(rows,{asOf:at});
 assert.equal(result.byEventHash[rows[0].eventHash].status,'conflicting-source-chain');
 assert.equal(result.byEventHash[rows[1].eventHash].status,'conflicting-source-chain');
});

test('H08 original field registry gates conflicting announcement identities without stopping unrelated issuer fields',()=>{
 const duplicate=row(input('9999','2026-001','2026年第三季度业绩预告'));
 const a=row(first()),b=row(revised());
 const other=row(input('2234','2026-001','2026年第三季度业绩预告','','600002'));
 const otherRevision=row(input('2235','2026-002','2026年第三季度业绩预告修正公告','原业绩预告公告编号：2026-001','600002'));
 const r=F.linkForecastDisclosures([a,b,duplicate,other,otherRevision],{asOf:at});
 assert.equal(r.byEventHash[a.eventHash].status,'conflicting-source-chain');
 assert.equal(r.byEventHash[a.eventHash].fieldGate.allowed,false);
 assert.equal(r.byEventHash[a.eventHash].fieldGate.registry,'research-announcement-chain.createConflictRegistry');
 assert.match(r.byEventHash[a.eventHash].fieldGate.conflictId,/^cf-/);
 assert.equal(r.byEventHash[other.eventHash].fieldGate.allowed,true);
 assert.equal(r.byEventHash[otherRevision.eventHash].status,'source-reference-linked');
});

test('H08 a late conflicting identity raises conflict known-time and cannot backdate quarantine',()=>{
 const a=row(first()),duplicate=row(input('9999','2026-001','2026年第三季度业绩预告'),at+100);
 const early=F.linkForecastDisclosures([a,duplicate],{asOf:at}).byEventHash[a.eventHash];assert.equal(early.status,'root-source');
 const late=F.linkForecastDisclosures([a,duplicate],{asOf:at+100}).byEventHash[a.eventHash];
 assert.equal(late.status,'conflicting-source-chain');assert.equal(late.knownAt,at+100);assert.equal(late.fieldGate.knownAt,at+100);
});
