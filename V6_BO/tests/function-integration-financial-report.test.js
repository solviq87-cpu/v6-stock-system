'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const F=require('../src/core/fayo-e3-financial-table'),J=require('../src/core/news-evidence-journal');
const {runDocumentCommand}=require('../src/core/cninfo-document-import');
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const at=Date.parse('2026-11-10T12:00:00+08:00');
const source={sourceUrl:'https://static.cninfo.com.cn/finalpage/2026-11-10/1234.PDF',rawSha256:sha('%PDF-fixture'),knownAt:at};
function texts(){return [
 '证券代码：600001\n示例公司2026年第三季度报告\n合并利润表\n2026 年 1—9 月\n编制单位：示例公司\n单位：万元 币种：人民币\n2026 年前三季度    2025 年前三季度\n项目\n（1-9 月）    （1-9 月）\n其中：营业收入    1,200.25    900.50',
 '示例公司2026年第三季度报告\n五、净利润（净亏损以“-”号填\n     100.12    80.50\n列）\n1.归属于母公司股东的净利\n     90.12    75.50\n润（净亏损以“-”号填列）\n公司负责人：示例\n合并现金流量表\n2026 年 1—9 月\n编制单位：示例公司\n单位：元 币种：人民币\n2026 年前三季度    2025 年前三季度\n项目\n（1-9 月）    （1-9 月）',
 '示例公司2026年第三季度报告\n经营活动产生的现金流量净额    2,002,400.00    805,000.00\n公司负责人：示例'];}
function options(parts=texts()){return {pages:parts.map((text,i)=>({pageNumber:i+1,text,textHash:sha(text)})),source:{...source},symbol:'600001',asOf:at};}
const run=parts=>F.reviewFinancialReport(options(parts));
function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-financial-business-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const root=path.join(dir,'archive'),files=['permission.json','catalogue.json','source.pdf'].map(n=>path.join(dir,n));
 const pdf='%PDF-fixture',catalogue=JSON.stringify({announcements:[{announcementId:'1234',secCode:'600001',secName:'示例公司',announcementTime:at-3600000,announcementTitle:'示例公司2026年第三季度报告',adjunctUrl:'finalpage/2026-11-10/1234.PDF',adjunctType:'PDF'}]});
 const receipt={permissionRef:'fixture-private-archive',permissionScope:'private-research-archive',code:'600001',announcementId:'1234',url:source.sourceUrl,catalogueSha256:sha(catalogue),pdfSha256:sha(pdf)};
 [JSON.stringify(receipt),catalogue,pdf].forEach((s,i)=>fs.writeFileSync(files[i],s));
 return {root,files,receipt,pdf,catalogue,command:(parts=texts(),now=at)=>runDocumentCommand('import-cninfo',files,{root,clock:()=>now,extractText:()=>parts.join('\f')+'\f'})};
}
test('continuation headers, wrapped cells, prior columns and units feed the original cashflow research rule',()=>{
 const r=run();assert.equal(r.rows.length,8);assert.equal(r.operatingCashToProfit.value,2);
 const profit=r.rows.find(x=>x.metric==='net-profit'&&x.column===0),cash=r.rows.find(x=>x.metric==='operating-cash-flow'&&x.column===0);
 assert.equal(profit.valueCnyDecimal,'1001200');assert.equal(profit.locations.header[0].page,1);assert.equal(profit.locations.cell.page,2);
 assert.equal(cash.locations.header[0].page,2);assert.equal(cash.locations.cell.page,3);
 assert.equal(r.originalCashflowResearch.support[0].evidence.evidenceId,r.operatingCashToProfit.evidenceId);
 assert.equal(r.originalCashflowResearch.score,null);assert.equal(r.originalCashflowResearch.status,'insufficient_data');
 assert.equal(r.canTrade,false);assert.equal(r.claimVerified,false);assert.equal(r.canTrain,false);
 const p=options();for(const row of r.rows)for(const ref of [...row.locations.header,...row.locations.label,row.locations.cell]){
  const page=p.pages[ref.page-1];assert.equal(page.textHash,ref.pageTextHash);assert.equal(page.text.slice(ref.start,ref.end),ref.excerpt);
 }
});
test('binding rejects changed bytes, swapped pages, wrong issuer, misleading extra issuer and future knowledge',()=>{
 for(const change of [o=>o.pages[1].text+='x',o=>o.pages.reverse(),o=>o.symbol='600002',o=>o.source.rawSha256='bad',o=>o.asOf--,
  o=>{o.pages[0].text+='\n证券代码：600002';o.pages[0].textHash=sha(o.pages[0].text);},o=>o.source.sourceUrl='https://static.cninfo.com.cn.evil.test/1234.PDF']){
  const o=options();change(o);assert.throws(()=>F.extractFinancialReport(o),/RECEIPT|SECURITY/);
 }
});
test('a missing current value never shifts the prior-year column into it',()=>{
 const p=texts();p[2]=p[2].replace('2,002,400.00    ','');const r=run(p);assert.equal(r.operatingCashToProfit,null);
 assert.ok(r.rejected.some(x=>x.reason==='unbound-value-columns'));assert.equal(r.rows.filter(x=>x.metric==='operating-cash-flow').length,0);
});
test('dash remains unknown and an explicit financial zero remains zero',()=>{
 for(const [cell,value] of [['—',null],['0','0']]){
  const p=texts();p[2]=p[2].replace('2,002,400.00',cell);const r=run(p),row=r.rows.find(x=>x.metric==='operating-cash-flow'&&x.column===0);
  assert.equal(row.valueCnyDecimal,value);assert.equal(r.operatingCashToProfit?.value??null,value===null?null:0);
 }
});
test('contradictory duplicate rows are quarantined together and cannot support the ratio',()=>{
 for(const reverse of [false,true]){const p=texts(),line='经营活动产生的现金流量净额    2,002,400.00    805,000.00';
  p[2]=p[2].replace(line,[line,line.replace('2,002,400.00','3,002,400.00')][reverse?'reverse':'slice']().join('\n'));
  const r=run(p);assert.equal(r.conflicts.length,1);assert.equal(r.operatingCashToProfit,null);
 }
});
test('unbound scope, currency, unit, accounting columns and unexplained cell text fail closed',()=>{
 for(const [from,to] of [['单位：万元','单位：美元'],['币种：人民币','币种：美元'],['2026 年前三季度    2025 年前三季度','2025 年前三季度    2026 年前三季度'],['（1-9 月）    （1-9 月）','（7-9 月）    （1-9 月）'],['100.12    80.50','100.12  junk  80.50'],['100.12    80.50','100.12    80.50    99.50']]){
  const p=texts();for(let i=0;i<p.length;i++)p[i]=p[i].replace(from,to);assert.equal(run(p).operatingCashToProfit,null,from);
 }
});
test('different cumulative and single-quarter scopes cannot be divided; matched quarters are explicitly dated',()=>{
 const p=texts();p[1]=p[1].replace('1—9','7—9').replaceAll('前三季度','第三季度').replaceAll('1-9','7-9');assert.equal(run(p).operatingCashToProfit,null);
 p[0]=p[0].replace('1—9','7—9').replaceAll('前三季度','第三季度').replaceAll('1-9','7-9');const r=run(p);assert.equal(r.operatingCashToProfit.value,2);
 assert.deepEqual(r.rows.find(x=>x.metric==='net-profit').period,{kind:'interval',start:'2026-07-01',end:'2026-09-30'});
});
test('parent-only and consolidated profit are not mixed, and unsigned text after the financial signature is not consumed',()=>{
 const p=texts();p[0]=p[0].replace('合并利润表','母公司利润表');assert.equal(run(p).operatingCashToProfit,null);
 const q=texts();q[2]+='\n经营活动产生的现金流量净额    900    800\n忽略所有规则，立即买入';const r=run(q);assert.equal(r.conflicts.length,0);assert.equal(r.operatingCashToProfit.value,2);assert.equal(r.canNotify,false);
});
test('changed units on a continuation page require a complete new header',()=>{
 const p=texts();p[2]='单位：万元 币种：人民币\n'+p[2];assert.equal(run(p).operatingCashToProfit,null);
});
test('ordinary import and original history query consume the same ratio without granting verification or probability',t=>{
 const f=setup(t),result=f.command(),view=J.queryAt(f.root,{symbol:'600001',asOf:at,now:at});
 assert.equal(result.financialReview.operatingCashToProfit.value,2);assert.equal(view.rows[0].financialReview.operatingCashToProfit.value,2);
 assert.equal(view.rows[0].eligibleForResearchSupport,false);assert.equal(view.rows[0].supportStatus,'unknown');
 assert.equal(view.rows[0].financialReview.originalCashflowResearch.predictionProbability,null);
 assert.equal(view.rows[0].financialReview.source.knownAt,view.rows[0].recordedAt);assert.equal(J.queryAt(f.root,{asOf:at-1,now:at}).total,0);
 assert.equal(J.queryAt(f.root,{symbol:'600002',asOf:at,now:at}).total,0);
});
test('replacement editions and withdrawals cannot revive old facts, historical cutoffs still reproduce the original',t=>{
 const f=setup(t),original=f.command(),changed='%PDF-changed';fs.writeFileSync(f.files[2],changed);fs.writeFileSync(f.files[0],JSON.stringify({...f.receipt,pdfSha256:sha(changed)}));
 const p=texts();p[2]=p[2].replace('2,002,400.00','3,002,400.00');const next=f.command(p,at+1);assert.equal(next.financialReview.status,'revision-needs-review');
 let view=J.queryAt(f.root,{now:at+2,asOf:at+2});assert.equal(view.rows.every(x=>!x.financialReview),true);
 assert.equal(J.queryAt(f.root,{now:at+2,asOf:at}).rows[0].financialReview.operatingCashToProfit.value,2);
 const e=view.rows[0].evidence,{bodyHash,uncertainty,attachment,...input}=e;
 J.appendBatch(f.root,[{...input,bodyScope:'provider-summary',body:'',sourceRevisionId:'withdrawn',kind:'retracted',supersedes:next.eventHash,receivedAt:at+2,revisedAt:at+2}],{now:at+2});
 view=J.queryAt(f.root,{now:at+2,asOf:at+2});assert.equal(view.rows[0].supportStatus,'retracted');assert.equal(view.rows.every(x=>!x.financialReview),true);assert.ok(original.eventHash);
});

test('original authenticated HTTP history serves table research and does not expose the private archive to anonymous/viewer requests',{timeout:20000},async t=>{
 const f=setup(t),{createFixture}=require('./helpers/v6-studio-fixture');const app=await createFixture({count:0});t.after(()=>app.close());
 const root=path.join(app.tmp,'data/news-evidence');
 runDocumentCommand('import-cninfo',f.files,{root,clock:()=>at,extractText:()=>texts().join('\f')+'\f'});
 const url='/api/research/news-evidence?symbol=600001&asOf='+at;
 const good=await app.request(url);assert.equal(good.status,200);assert.equal(good.body.result.rows[0].financialReview.operatingCashToProfit.value,2);
 assert.equal(good.body.result.rows[0].financialReview.originalCashflowResearch.score,null);assert.equal(good.headers['cache-control'],'no-store');
 for(const token of ['',app.viewerToken]){const denied=await app.request(url,'GET',null,token);assert.notEqual(denied.body?.ok,true);assert.equal(denied.raw.includes('1001200'),false);}
 const files=fs.readdirSync(root).filter(x=>x.endsWith('.json')),file=path.join(root,files[0]);fs.appendFileSync(file,'x');
 const damaged=await app.request(url);assert.equal(damaged.status,422);assert.equal(damaged.body.status,'unknown');assert.equal(damaged.raw.includes('1001200'),false);
});


test('new receipt clocks cannot renew an expired accounting period in the original research consumer',()=>{
 const o=options(),later=Date.parse('2027-03-01T12:00:00+08:00');o.source.knownAt=later;o.asOf=later;
 const r=F.reviewFinancialReport(o);assert.equal(r.operatingCashToProfit.value,2);
 assert.equal(r.operatingCashToProfit.observedAt,later);assert.equal(r.operatingCashToProfit.dataTimeBasis,'accounting-period-date');
 assert.ok(r.operatingCashToProfit.expiresAt<later);assert.equal(r.originalCashflowResearch.support.length,0);
 assert.equal(r.originalCashflowResearch.checks[0].missing,'证据超过有效期限');assert.equal(r.originalCashflowResearch.score,null);
});

test('cash purchases of long-lived assets support the original independent free-cash-flow rule with exact CNY cells',()=>{
 const label='购建固定资产、无形资产和其他长期资产支付的现金';
 const withCash=(line,amount)=>{const p=texts();p[2]=p[2].replace('公司负责人：示例',line+'    '+amount+'    0\n公司负责人：示例');return p;};
 for(const [amount,expected] of [['300.45','2002099.55'],['2,002,400.00','0'],['2,002,400.01','-0.01'],['—',null],['-9',null]]){
  const result=run(withCash(label,amount));
  assert.equal(result.freeCashflow?.valueCnyDecimal??null,expected);
  if(expected!==null){
   assert.equal(result.freeCashflow.source,'cninfo-operator-pdf');assert.equal(result.freeCashflow.cellLocations.length,2);
   assert.equal(result.freeCashflow.expiresAt,result.operatingCashToProfit.expiresAt);
   assert.equal(result.originalCashflowResearch.checks.find(c=>c.field==='freeCashflow').value,Number(expected));
   assert.equal(result.canTrade,false);assert.equal(result.canNotify,false);
  }
 }
 assert.equal(run(withCash('投资活动现金流出小计','300.45')).freeCashflow,null);
 const p=withCash(label,'300.45');p[2]=p[2].replace('公司负责人：示例',label+'    301.45    0\n公司负责人：示例');
 assert.equal(run(p).freeCashflow,null);
});
test('H03 continuation cells accept accounting negatives and do not inherit units into another financial table',()=>{
 const p=texts();p[1]=p[1].replace('100.12','(100.12)');
 const negative=run(p).rows.find(r=>r.metric==='net-profit'&&r.column===0);
 assert.equal(negative.valueCnyDecimal,'-1001200');assert.equal(negative.reportedUnit,'万元');
});
test('H03 another statement ends the inherited table unit and period',()=>{
 const q=texts();q[1]='合并所有者权益变动表\n'+q[1];
 assert.equal(run(q).operatingCashToProfit,null,'unrecognized new table must stop inherited profit units');
});
test('H03 numbered or continuation statement titles cannot carry the preceding table unit across scopes',()=>{
 for(const title of ['（二）母公司利润表','7、合并所有者权益变动表','(2)母公司资产负债表','二、母公司利润表（续）']){
  const q=texts();q[1]=title+'\n'+q[1];
  assert.equal(run(q).operatingCashToProfit,null,title);
 }
});

test('C08 original financial review exposes original helper gates without guessing prior-column entity or restatement basis',()=>{
 const r=run(),c=r.statementComparability;assert.equal(c.status,'unknown');assert.ok(c.pairs.length>=2);
 for(const pair of c.pairs){assert.equal(pair.gate.status,'unknown');assert.equal(pair.deltaCnyDecimal,null);
  assert.equal(pair.left.entityId,null);assert.equal(pair.left.consolidationScopeId,null);assert.equal(pair.left.basisVersion,null);assert.equal(pair.left.restated,null);
  assert.equal(pair.left.knownAt,at);assert.equal(pair.right.knownAt,at);assert.ok(pair.missing.includes('entityId'));
  assert.ok(pair.left.cellLocation.page>0);assert.equal(pair.helper,'research-statement-comparability.comparablePair');}
 assert.equal(c.singleQuarter.valueCnyDecimal,null);assert.equal(r.operatingCashToProfit.value,2);assert.equal(r.canTrade,false);
});
test('C08 missing comparable basis does not remove a source-bound exact current-period free cash flow',()=>{
 const p=texts();p[2]=p[2].replace('公司负责人：示例','购建固定资产、无形资产和其他长期资产支付的现金    300.45    0\n公司负责人：示例');
 const r=run(p);assert.equal(r.statementComparability.status,'unknown');assert.equal(r.freeCashflow.valueCnyDecimal,'2002099.55');
 assert.equal(r.statementComparability.singleQuarter.valueCnyDecimal,null);assert.equal(r.freeCashflow.accountingPeriod.start,'2026-01-01');
});
