'use strict';
// Strict extraction from already decoded, source-located table rows. No PDF
// execution, HTML rendering, inferred columns, currency conversion or ledger.
const {createHash}=require('node:crypto');
const sha=x=>createHash('sha256').update(x,'utf8').digest('hex');
const time=x=>Number.isSafeInteger(x)&&x>=946684800000&&x<4102444800000;
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const flags=Object.freeze({researchOnly:true,canTrade:false,canNotify:false,canTrain:false,claimVerified:false,actualOperatingFact:false});
const metrics=new Map([['营业收入','revenue'],['净利润','net-profit'],['归属于母公司所有者的净利润','parent-net-profit'],['经营活动产生的现金流量净额','operating-cash-flow'],['资产总计','total-assets'],['负债合计','total-liabilities'],['存货','inventory'],['货币资金','cash-and-bank']]);
const periodKind=m=>['total-assets','total-liabilities','inventory','cash-and-bank'].includes(m)?'point':'interval';
const units=new Map([['元',0],['万元',4],['亿元',8]]);
// Exact decimal in CNY, not binary float: preserves large financial values,
// sign and cents. Dash/not-applicable/blank are missing, never zero.
function decimal(cell,scale){
 if(['','-','--','—','不适用','未披露'].includes(cell))return null;
 if(!/^-?(?:\d{1,15}|\d{1,3}(?:,\d{3}){1,4})(?:\.\d{1,8})?$/.test(cell))throw Error('INVALID_NUMERIC_CELL');
 const clean=cell.replace(/,/g,''),negative=clean.startsWith('-'),[whole,fraction='']=(negative?clean.slice(1):clean).split('.');
 const digits=(whole+fraction).replace(/^0+(?=\d)/,'');
 let places=fraction.length-scale,s=digits;
 if(places<=0)s+='0'.repeat(-places);else{s=s.padStart(places+1,'0');s=s.slice(0,-places)+'.'+s.slice(-places);s=s.replace(/\.?0+$/,'');}
 s=s.replace(/^0+(?=\d)/,'')||'0';return negative&&s!=='0'?'-'+s:s;
}
function exact(page,span){
 if(!span||!Number.isSafeInteger(span.start)||!Number.isSafeInteger(span.end)||span.start<0||span.end<=span.start||span.end>page.length||typeof span.text!=='string'||span.text.length>200||page.slice(span.start,span.end)!==span.text)throw Error('UNBOUND_TABLE_CELL');
 return {scope:'page-text',offsetEncoding:'utf16-code-unit',start:span.start,end:span.end,excerpt:span.text};
}
// Layout recognizer accepts only a narrow, single table with explicit columns
// and a title/period/unit row on the same page. Unknown layouts fail closed.
// For scanned or multi-page tables use a separate reviewed layout adapter.
function extractFinancialTable({pageText,pageNumber,pageTextHash,source,asOf,table}={}){
 if(typeof pageText!=='string'||!pageText.length||pageText.length>100000||sha(pageText)!==pageTextHash||!Number.isSafeInteger(pageNumber)||pageNumber<1||pageNumber>1000||!time(asOf)||!source||!time(source.knownAt)||source.knownAt>asOf||!/^[a-f0-9]{64}$/.test(source.rawSha256||'')||typeof source.sourceUrl!=='string'||!source.sourceUrl.startsWith('https://')||!table||!Array.isArray(table.rows)||table.rows.length>100)throw Error('INVALID_TABLE_RECEIPT');
 let url;try{url=new URL(source.sourceUrl);}catch{throw Error('INVALID_SOURCE_URL');}
 if(url.protocol!=='https:'||url.username||url.password||url.port)throw Error('INVALID_SOURCE_URL');
 const scope=exact(pageText,table.scope),currency=exact(pageText,table.currency),unit=exact(pageText,table.unit);
 if(!['合并财务报表','母公司财务报表','合并资产负债表','母公司资产负债表','合并利润表','母公司利润表','合并现金流量表','母公司现金流量表'].includes(scope.excerpt)||currency.excerpt!=='人民币'||!units.has(unit.excerpt))throw Error('UNKNOWN_SCOPE_OR_CURRENCY');
 const period=table.period;if(!period||!['point','interval'].includes(period.kind)||!day(period.end)||period.end>new Date(source.knownAt+28800000).toISOString().slice(0,10)||period.kind==='point'&&period.start!==null||period.kind==='interval'&&(!day(period.start)||period.start>period.end))throw Error('INVALID_ACCOUNTING_PERIOD');
 const periodLocation=exact(pageText,period.header),dateText=d=>d.replace(/-(\d{2})-(\d{2})$/,(m,a,b)=>'年'+Number(a)+'月'+Number(b)+'日');
 const expected=period.kind==='point'?dateText(period.end):dateText(period.start)+'至'+dateText(period.end);
 if(periodLocation.excerpt!==expected||scope.end>currency.start||currency.end>unit.start||unit.end>periodLocation.start)throw Error('UNBOUND_ACCOUNTING_PERIOD');
 const periodLine=pageText.slice(pageText.lastIndexOf('\n',periodLocation.start-1)+1,pageText.indexOf('\n',periodLocation.end)<0?pageText.length:pageText.indexOf('\n',periodLocation.end));
 if(periodLine.trim()!==expected)throw Error('AMBIGUOUS_PERIOD_COLUMNS');
 const rows=[],seen=new Map(),conflicts=new Set();
 for(const item of table.rows){
  const label=exact(pageText,item.label),cell=exact(pageText,item.value),metric=metrics.get(label.excerpt);
  // A layout worker must bind label and value on one extracted line; a
  // detached matching number elsewhere cannot be used as the cell.
  const lineStart=pageText.lastIndexOf('\n',label.start-1)+1,lineEnd=pageText.indexOf('\n',cell.end);
  if(label.start<periodLocation.end||pageText.slice(lineStart,label.start).trim()||pageText.slice(cell.end,lineEnd<0?pageText.length:lineEnd).trim()||label.end>cell.start||/[\n\r\f]/.test(pageText.slice(label.end,cell.start))||!/^\s{1,40}$/.test(pageText.slice(label.end,cell.start)))throw Error('AMBIGUOUS_TABLE_ALIGNMENT');
  if(!metric||periodKind(metric)!==period.kind)continue;
  if(scope.excerpt.endsWith('利润表')&&!['revenue','net-profit','parent-net-profit'].includes(metric)||scope.excerpt.endsWith('现金流量表')&&metric!=='operating-cash-flow'||scope.excerpt.endsWith('资产负债表')&&periodKind(metric)!=='point')continue;
  const value=decimal(cell.excerpt,units.get(unit.excerpt));
  if(seen.has(metric)){conflicts.add(metric);continue;}
  const row={metric,valueCnyDecimal:value,unit:'CNY',reportedUnit:unit.excerpt,scope:scope.excerpt.startsWith('合并')?'consolidated':'parent-only',period:{kind:period.kind,start:period.start,end:period.end},location:{page:pageNumber,label,cell,scope,currency,unit,period:periodLocation},status:value===null?'not-disclosed':'reported-cell-clue',...flags};
  seen.set(metric,row);rows.push(row);
 }
 return {schemaVersion:1,source:{sourceUrl:source.sourceUrl,rawSha256:source.rawSha256,knownAt:source.knownAt,pageTextHash},asOf,rows:rows.filter(x=>!conflicts.has(x.metric)),conflicts:[...conflicts].sort(),complete:false,...flags};
}
module.exports={extractFinancialTable};
