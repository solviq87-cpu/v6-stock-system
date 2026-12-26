'use strict';
// Original core, nonempty disposable paper account, two historical news references.
// Prices, position, classification and limits are deterministic test inputs.
const fs=require('fs'),path=require('path'),crypto=require('crypto'),assert=require('assert/strict');
const src=path.resolve('tests/risk-workbench.test.js');
const original=fs.readFileSync(src,'utf8'),prefix=original.slice(0,original.indexOf("test('missing inputs"));
assert.ok(prefix.length&&prefix.length<12000);
const source=path.resolve('../docs/validation/fayo-1149-risk-links.json');
const archive=JSON.parse(fs.readFileSync(source,'utf8'));
const day='2026-12-22',code='603228';
assert.equal(archive.symbol,code);assert.equal(archive.notifications,0);
const {linked,buildRiskWorkbench}=new Function('require',
 prefix.replace("day='2026-11-24'","day='"+day+"'").replace("entryDay='2026-11-23'","entryDay='2026-12-21'").replace("code='600000'","code='"+code+"'")+
 '\nreturn {linked,buildRiskWorkbench};')(require('module').createRequire(src));
const clean=[],hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const report={sha:process.env.AUDIT_SHA,node:process.version,scope:'603228. Real archive metadata. Fixture holding, CNY 9.30 mark, 200 shares, fixture-only concentration cap and simulated known-at checks. Source current/original flags supplied as a control. Not an announcement certification, signed defensive policy or private account.',archive:path.basename(source),archiveSHA256:hash(fs.readFileSync(source)),helperSHA256:hash(original),cases:[]};
const evidence=archive.screens[0].rows;
assert.equal(evidence.length,2);assert.deepEqual(evidence,archive.screens[1].rows);
const rows=evidence.map(r=>({eventHash:r.eventHash,source:r.publisher,eventId:r.sourceId,sourceRevisionId:r.revision,
 current:true,kind:'original',securities:[code],recordedAt:r.knownAt,publishedAt:r.publishedAt,receivedAt:r.receivedAt,
 supportStatus:'unknown',title:'历史时点关联对照，不推断方向'}));
const known=rows[0].recordedAt;
assert.ok(rows.every(row=>row.recordedAt===known&&row.receivedAt<=row.recordedAt&&row.publishedAt<=row.receivedAt));
try{
 const f=linked({after(fn){clean.push(fn)}});
 const policy={version:'fixture-limit-only',maxPositionPct:1};
 f.service.configure({expectedRevision:f.service.read().revision,riskPolicy:policy});
 const before=fs.readFileSync(f.file);const digest=hash(before);
 for(const [test,offset,input,count] of [['before',-1,rows,0],['on',0,rows,2],['after',1,rows,2],
   ['other-symbol',1,rows.map(r=>({...r,securities:['600884']})),0],['non-current',1,rows.map(r=>({...r,current:false})),0],
   ['same-source-conflict',1,[...rows,{...rows[0],title:'冲突对照'}],1],['absent',1,[],0]]){
  const now=known+offset; f.setNow(now);
  const research={mode:'research-risk-center-readonly',generatedAt:now,researchOnly:true,canTrade:false,canNotify:false,writesAccount:false,news:{status:'observed-unverified',rows:input}};
  const data=f.inputs({research}),r=buildRiskWorkbench(data);
  const linked=r.risks.filter(v=>v.rootCauseId.startsWith('news/holding/'));
  const concentration=r.risks.find(v=>v.rootCauseId==='rule/maxPositionPct');
  assert.equal(concentration.status,'active');
  assert.equal(linked.length,count);
  assert.ok(linked.every(row=>row.status==='unknown'&&row.canNotify===false&&row.references.holdingSymbols[0]===code&&row.references.accountEpoch===r.equity.accountEpoch&&evidence.some(z=>z.root===row.rootCauseId&&z.eventHash===row.references.eventHash)));
  assert.equal(r.equity.positions[0].quantity,200);assert.equal(r.canTrade,false);assert.equal(r.writesAccount,false);
  assert.equal(hash(fs.readFileSync(f.file)),digest);
  const p=r.equity.positions[0],total=r.equity.equity;
  report.cases.push({test,now,known,linked:linked.length,linkedUnknown:linked.filter(x=>x.status==='unknown').length,concentration:concentration.status,qty:p.quantity,value:p.marketValue,equity:total,canTrade:r.canTrade,writesAccount:r.writesAccount,unchanged:true});
 }
 console.log(JSON.stringify(report,null,2));
}finally{for(const fn of clean)fn()}
