'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {parseFinancials}=require('../src/core/public-stock-financials');
const {createDecisionFinancialReader,fundamentalEvidence}=require('../src/core/decision-evidence');
const code='600000',day='2026-11-25',now=Date.parse(day+'T10:00:00+08:00'),at=now-10000;
function fixture(){
 const row=(date,roe)=>({SECURITY_CODE:code,SECUCODE:code+'.SH',CURRENCY:'CNY',REPORT_DATE:date,
  NOTICE_DATE:date==='2025-09-30'?'2025-10-30':'2026-10-30',UPDATE_DATE:'2026-10-30',ROEJQ:roe,
  ZCFZL:40,PARENTNETPROFITTZ:20,TOTALOPERATEREVETZ:10,XSMLL:15});
 const rows=[row('2025-09-30',10),row('2026-09-30',12)],raw=rs=>Buffer.from(JSON.stringify({success:true,result:{data:rs}}));
 const p=raw(rows),q=raw([rows[1]]),period=parseFinancials(p,{symbol:code,kind:'period',receivedAt:at}),
  quarter=parseFinancials(q,{symbol:code,kind:'quarter',receivedAt:at+1,period});
 const originals=[{set:period,raw:p},{set:quarter,raw:q}],sourceRefs=originals.map(({set,raw})=>({source:set.source,sha256:set.rawHash,byteLength:raw.length,receivedAt:set.receivedAt,url:null}));
 const data={symbol:code,source:'eastmoney-financials',datasets:{period,quarter}};
 const bundle={symbol:code,decisionAt:now-1000,marketContext:{financials:data},sourceRefs};
 return {bundle,originals,data};
}
function read(f,{readRaw,readBundle}={}){
 return createDecisionFinancialReader({evidenceRoot:'/private/research',clock:()=>now,ttlMs:0,
  readBundle:readBundle||((_root,{provider})=>provider==='eastmoney'?f.bundle:null),
  readRaw:readRaw||((_root,ref)=>f.originals.find(x=>x.set.rawHash===ref.sha256)?.raw)}).read([code]);
}
test('raw hash alone cannot authenticate altered archived financial values or report identity',()=>{
 for(const mutate of [d=>d.datasets.period.records[1].values.ROEJQ=99,d=>d.datasets.quarter.records[0].values.PARENTNETPROFITTZ=88,
  d=>d.datasets.period.records[1].publicationDate='2026-10-29',d=>d.datasets.period.records[1].values.FABRICATED_FIELD=9,
  d=>d.datasets.quarter.periodRawHash='c'.repeat(64),d=>d.datasets.period.records.pop()]){
  const f=fixture();mutate(f.data);const result=read(f);
  assert.equal(result.byCode[code],undefined);assert.match(result.missingByCode[code],/校验未通过/);
 }
});
test('booleans and mismatched raw bytes cannot replace original bytes',()=>{
 const f=fixture();
 for(const verifier of [()=>true,()=>Buffer.from('fake'),(_root,ref)=>{const b=f.originals.find(x=>x.set.rawHash===ref.sha256).raw.toString();return Buffer.from('['+b.slice(1));}]){
  const r=read(f,{readRaw:verifier});assert.equal(r.byCode[code],undefined);assert.match(r.missingByCode[code],/未通过完整性校验/);
 }
});
test('same report-period anchor is required and old editions never gain new optional values',()=>{
 const f=fixture();delete f.data.datasets.period.records[1].values.XSMLL;
 const r=read(f);assert.ok(r.byCode[code]);assert.equal(r.byCode[code].datasets.period.records[1].values.XSMLL,undefined);
 assert.equal(fundamentalEvidence(r.byCode[code],{code,day,now}).score,100);
 delete f.data.datasets.period;assert.equal(read(f).byCode[code],undefined);
});
test('private original files are read and normalized numbers are verified without rewriting them',t=>{
 const f=fixture(),root=fs.mkdtempSync(path.join(os.tmpdir(),'e1-fin-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const dir=path.join(root,'source-responses');fs.mkdirSync(dir,{mode:0o700});
 for(const x of f.originals)fs.writeFileSync(path.join(dir,x.set.rawHash+'.json'),x.raw,{mode:0o600});
 const reader=createDecisionFinancialReader({observationRoot:root,evidenceRoot:'/private/research',ttlMs:0,clock:()=>now,
  readBundle:(_root,{provider})=>provider==='eastmoney'?f.bundle:null});
 assert.ok(reader.read([code]).byCode[code]);
 f.data.datasets.period.records[1].values.ROEJQ=77;
 assert.equal(reader.read([code]).byCode[code],undefined);
 for(const x of f.originals)assert.deepEqual(fs.readFileSync(path.join(dir,x.set.rawHash+'.json')),x.raw);
});
test('matching SHA cannot legitimize malformed UTF-8 source bytes',t=>{
 const f=fixture(),j=JSON.parse(f.originals[0].raw.toString());j.note='\ufffd';
 const good=Buffer.from(JSON.stringify(j)),offset=good.indexOf(Buffer.from('\ufffd'));
 const bad=Buffer.concat([good.subarray(0,offset),Buffer.from([0xff]),good.subarray(offset+3)]);
 assert.throws(()=>parseFinancials(bad,{symbol:code,kind:'period',receivedAt:at}),/有效UTF-8/);
 const period=parseFinancials(good,{symbol:code,kind:'period',receivedAt:at});
 period.rawHash=require('node:crypto').createHash('sha256').update(bad).digest('hex');
 const quarter=f.data.datasets.quarter,quarterRaw=f.originals[1].raw;
 quarter.periodRawHash=period.rawHash;
 f.data.datasets={period,quarter};f.originals=[{set:period,raw:bad},{set:quarter,raw:quarterRaw}];
 f.bundle.sourceRefs=f.originals.map(({set,raw})=>({source:set.source,sha256:set.rawHash,byteLength:raw.length,receivedAt:set.receivedAt,url:null}));
 assert.equal(read(f).byCode[code],undefined);
});
