'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {extractFinancialTable}=require('../src/core/fayo-e3-financial-table');
const sha=x=>createHash('sha256').update(x).digest('hex'),asOf=Date.parse('2026-11-30T18:00:00+08:00');
function specimen({scope='合并财务报表',currency='人民币',unit='万元',kind='interval',start='2026-01-01',end='2026-09-30',heading='2026年1月1日至2026年9月30日',rows=[['营业收入','1,234.56'],['净利润','-2.50'],['经营活动产生的现金流量净额','—']]}={}){
 const pageText=scope+'\n'+currency+' '+unit+'\n'+heading+'\n'+rows.map(([label,value])=>label+'   '+value).join('\n');
 const span=(text,offset=0)=>{const i=pageText.indexOf(text,offset);return {start:i,end:i+text.length,text};};
 let offset=pageText.indexOf(heading)+heading.length;
 const mapped=rows.map(([label,value])=>{const l=span(label,offset),v=span(value,l.end);offset=v.end;return {label:l,value:v};});
 return {pageText,pageNumber:1,pageTextHash:sha(pageText),source:{rawSha256:'a'.repeat(64),sourceUrl:'https://example.org/doc.pdf',knownAt:asOf-100},asOf,table:{scope:span(scope),currency:span(currency),unit:span(unit),period:{kind,start,end,header:span(heading)},rows:mapped}};
}
test('exact reported decimals including negative values and missing markers',()=>{const r=extractFinancialTable(specimen());assert.deepEqual(r.rows.map(x=>x.valueCnyDecimal),['12345600','-25000',null]);assert.equal(r.rows[0].scope,'consolidated');assert.equal(r.rows[2].status,'not-disclosed');assert.equal(r.rows[0].claimVerified,false);});
test('point in time balance sheet, no flow metric mixed in',()=>{const r=extractFinancialTable(specimen({scope:'母公司资产负债表',unit:'元',kind:'point',start:null,heading:'2026年9月30日',rows:[['资产总计','999,999,999,999,999.99'],['营业收入','100']]}));assert.equal(r.rows.length,1);assert.equal(r.rows[0].valueCnyDecimal,'999999999999999.99');assert.equal(r.rows[0].scope,'parent-only');});
test('no currency substitution or ambiguous period columns',()=>{assert.throws(()=>extractFinancialTable(specimen({currency:'美元'})));assert.throws(()=>extractFinancialTable(specimen({heading:'2026年1月1日至2026年9月30日 2025年同期'})));});
test('date supplied separately cannot contradict the source heading',()=>{assert.throws(()=>extractFinancialTable(specimen({end:'2026-09-29'})));});
test('future period and unbound raw hash rejected',()=>{assert.throws(()=>extractFinancialTable(specimen({end:'2027-09-30',heading:'2026年1月1日至2027年9月30日'})));const x=specimen();x.pageTextHash='b'.repeat(64);assert.throws(()=>extractFinancialTable(x));});
test('duplicate metric quarantines all versions rather than choosing first',()=>{const r=extractFinancialTable(specimen({rows:[['营业收入','10'],['营业收入','11'],['净利润','2']]}));assert.deepEqual(r.conflicts,['revenue']);assert.deepEqual(r.rows.map(x=>x.metric),['net-profit']);});
test('broken grouping and extra columns rejected',()=>{assert.throws(()=>extractFinancialTable(specimen({rows:[['营业收入','1,23']]})));const x=specimen({rows:[['营业收入','1']]});x.pageText+='   2';x.pageTextHash=sha(x.pageText);assert.throws(()=>extractFinancialTable(x));});
test('layout position must match exact text, not detached number',()=>{const x=specimen();x.table.rows[0].value=x.table.rows[1].value;assert.throws(()=>extractFinancialTable(x));});
test('explicit zero remains zero, decimal sub-cent values retain precision',()=>{const r=extractFinancialTable(specimen({unit:'元',rows:[['营业收入','0.00000001'],['净利润','-0.00']]}));assert.deepEqual(r.rows.map(x=>x.valueCnyDecimal),['0.00000001','0']);});
test('financial statement type is not interchangeable and credential URL rejected',()=>{const r=extractFinancialTable(specimen({scope:'合并利润表'}));assert.equal(r.rows.length,2);const x=specimen();x.source.sourceUrl='https://a:b@example.org/doc.pdf';assert.throws(()=>extractFinancialTable(x));});
test('H03 accounting parentheses retain a negative exact amount and missing remains distinct from zero',()=>{
 const r=extractFinancialTable(specimen({rows:[['营业收入','(1,234.50)'],['净利润','（0.00）'],['经营活动产生的现金流量净额','未披露']]}));
 assert.deepEqual(r.rows.map(x=>x.valueCnyDecimal),['-12345000','0',null]);
 for(const value of ['(1.00）','（-1.00）','(1,23)'])assert.throws(()=>extractFinancialTable(specimen({rows:[['净利润',value]]})),/INVALID_NUMERIC_CELL/);
});
