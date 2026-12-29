'use strict';
// Strict extraction from already decoded, source-located table rows. No PDF
// execution, HTML rendering, inferred columns, currency conversion or ledger.
const {createHash}=require('node:crypto');
const sha=x=>createHash('sha256').update(x,'utf8').digest('hex');
const time=x=>Number.isSafeInteger(x)&&x>=946684800000&&x<4102444800000;
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const flags=Object.freeze({researchOnly:true,canTrade:false,canNotify:false,canTrain:false,claimVerified:false,actualOperatingFact:false});
const metrics=new Map([['营业收入','revenue'],['净利润','net-profit'],['归属于母公司所有者的净利润','parent-net-profit'],['经营活动产生的现金流量净额','operating-cash-flow'],['资产总计','total-assets'],['负债合计','total-liabilities'],['存货','inventory'],['货币资金','cash-and-bank']]);
metrics.set('购建固定资产、无形资产和其他长期资产支付的现金','long-lived-asset-cash-purchases');
const cashFlowMetrics=new Set(['operating-cash-flow','long-lived-asset-cash-purchases']);
const periodKind=m=>['total-assets','total-liabilities','inventory','cash-and-bank'].includes(m)?'point':'interval';
const units=new Map([['元',0],['万元',4],['亿元',8]]);
// Exact decimal in CNY, not binary float: preserves large financial values,
// sign and cents. Dash/not-applicable/blank are missing, never zero.
function decimal(cell,scale){
 if(['','-','--','—','不适用','未披露'].includes(cell))return null;
 // Accounting parentheses denote a negative amount, with the exact original
 // cell still retained in its source location. Mixed signs/brackets fail closed.
 if(/^\([\d,.]+\)$/.test(cell)||/^（[\d,.]+）$/.test(cell))cell='-'+cell.slice(1,-1);
 cell=cell.replace(/^[−－]/,'-');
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
  if(scope.excerpt.endsWith('利润表')&&!['revenue','net-profit','parent-net-profit'].includes(metric)||scope.excerpt.endsWith('现金流量表')&&!cashFlowMetrics.has(metric)||scope.excerpt.endsWith('资产负债表')&&periodKind(metric)!=='point')continue;
  const value=decimal(cell.excerpt,units.get(unit.excerpt));
  if(seen.has(metric)){conflicts.add(metric);continue;}
  const row={metric,valueCnyDecimal:value,unit:'CNY',reportedUnit:unit.excerpt,scope:scope.excerpt.startsWith('合并')?'consolidated':'parent-only',period:{kind:period.kind,start:period.start,end:period.end},location:{page:pageNumber,label,cell,scope,currency,unit,period:periodLocation},status:value===null?'not-disclosed':'reported-cell-clue',...flags};
  seen.set(metric,row);rows.push(row);
 }
 return {schemaVersion:1,source:{sourceUrl:source.sourceUrl,rawSha256:source.rawSha256,knownAt:source.knownAt,pageTextHash},asOf,rows:rows.filter(x=>!conflicts.has(x.metric)),conflicts:[...conflicts].sort(),complete:false,...flags};
}
module.exports={extractFinancialTable};

// Narrow continuation-page recognizer for two-column Chinese statements.
// Every inherited header retains its original page and exact text location.
// Unknown/missing columns never shift a comparison value into the current one.
function reportLocation(page,start,end){
 return {page:page.pageNumber,pageTextHash:page.textHash,start,end,
  offsetEncoding:'utf16-code-unit',excerpt:page.text.slice(start,end)};
}
const compactText=text=>text.replace(/\s/g,'');
function reportMetric(label){
 const name=compactText(label).replace(/[“”"]/g,'').replace(/[−－]/g,'-')
  .replace(/^(?:[一二三四五六七八九十]+、|\d+[.、])/,'').replace(/^其中[:：]/,'');
 if(/^净利润(?:（净亏损以-号填列）)?$/.test(name))return 'net-profit';
 if(/^归属于母公司(?:所有者|股东)的净利润(?:（净亏损以-号填列）)?$/.test(name))return 'parent-net-profit';
 return metrics.get(name);
}
// Preserve line boundaries for local issuer declarations; a following
// year on another line is not part of a security identifier.
function localSecurityCodes(text){
 return text.slice(0,2400).split(/\r?\n/).flatMap(line=>[...compactText(line).matchAll(/(?:证券代码|股票代码)[:：](\d{6})(?!\d)/g)].map(m=>m[1]));
}
function extractReport({pages,source,symbol,asOf}={},local=false){
 if(!Array.isArray(pages)||!pages.length||pages.length>100||!/^\d{6}$/.test(symbol||'')||
  !time(asOf)||!source||!time(source.knownAt)||source.knownAt>asOf||
  !/^[a-f0-9]{64}$/.test(source.rawSha256||'')||
  (local?source.sourceKind!=='operator-local-file'||source.permissionScope!=='inspect-once'||source.sourceUrl!=null||
   source.permissionIndependentlyVerified!==false||source.receivedAt!==source.knownAt||source.asOf!==asOf||source.knownAt!==asOf:
   !/^https:\/\/static\.cninfo\.com\.cn\/finalpage\/\d{4}-\d{2}-\d{2}\/\d+\.pdf$/i.test(source.sourceUrl||''))||
  Array.from(pages,(p,i)=>!p||p.pageNumber!==i+1||typeof p.text!=='string'||p.text.length>100000||sha(p.text)!==p.textHash).some(Boolean))
  throw Error('INVALID_REPORT_RECEIPT');
 const first=compactText(pages[0].text.slice(0,2400));
 const symbols=local?localSecurityCodes(pages[0].text):[...first.matchAll(/(?:证券代码|股票代码)[:：](\d{6})(?!\d)/g)].map(m=>m[1]);
 if(!symbols.length||symbols.some(code=>code!==symbol))
  throw Error('UNBOUND_REPORT_SECURITY');
 const records=[],rejected=[];let active=null;
 const seen=new Map(),conflicts=new Set();
 function admit(row){
  const key=JSON.stringify([row.scope,row.metric,row.period]);
  const previous=seen.get(key);
  if(previous&&previous.valueCnyDecimal!==row.valueCnyDecimal)conflicts.add(key);
  if(!previous){seen.set(key,row);records.push(row);}
 }
 for(const page of pages){
  let offset=0;
  const lines=page.text.split('\n').map(text=>{const row={text,start:offset,end:offset+text.length};offset+=text.length+1;return row;});
  for(let i=0;i<lines.length;i++){
   const line=lines[i],title=compactText(line.text)
    .replace(/^(?:[（(][一二三四五六七八九十百\d]+[）)]|[一二三四五六七八九十百\d]+[、.．])/,'');
   if(/^(?:合并|母公司)(?:资产负债表|利润表|现金流量表)$/.test(title)){
    active=null;
    const next=lines.slice(i+1,i+10),unit=next.find(x=>/^\s*单位\s*[:：]/.test(x.text));
    const period=next[0],unitMatch=unit?.text.match(/^\s*单位\s*[:：]\s*(亿元|万元|元)\s+币种\s*[:：]\s*人民币\s*$/);
    if(!unitMatch||!period){rejected.push({page:page.pageNumber,reason:'unbound-header'});continue;}
    let periods,columns;
    if(title.endsWith('资产负债表')){
     columns=next.find(x=>compactText(x.text).startsWith('项目')&&[...x.text.matchAll(/(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/g)].length===2);
     if(columns)periods=[...columns.text.matchAll(/(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/g)]
      .map(m=>({kind:'point',start:null,end:m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0')}));
    }else{
     const range=compactText(period.text).match(/^(\d{4})年(\d{1,2})[—–－-](\d{1,2})月$/);
     columns=next.find(x=>[...x.text.matchAll(/\d{4}\s*年(?:前三季度|第三季度|上半年|年度)/g)].length===2);
     const years=columns?[...columns.text.matchAll(/(\d{4})\s*年/g)].map(m=>m[1]):[];
     const months=range&&columns?next.find(x=>[...compactText(x.text).matchAll(/（(\d{1,2})-(\d{1,2})月）/g)].length===2):null;
     const pairs=months?[...compactText(months.text).matchAll(/（(\d{1,2})-(\d{1,2})月）/g)]:[];
     if(range&&years.length===2&&years[0]===range[1]&&Number(years[1])===Number(years[0])-1&&
       pairs.length===2&&pairs.every(m=>m[1]===range[2]&&m[2]===range[3])&&
       +range[2]>=1&&+range[3]>=+range[2]&&+range[3]<=12){
      periods=years.map(year=>({kind:'interval',start:year+'-'+range[2].padStart(2,'0')+'-01',
       end:new Date(Date.UTC(+year,+range[3],0)).toISOString().slice(0,10)}));
     }
    }
    if(!periods||periods.some(p=>!day(p.end)||p.start!==null&&!day(p.start))||periods[1].end>=periods[0].end||
      title.endsWith('资产负债表')&&compactText(period.text)!==periods[0].end.replace(/-(\d{2})-(\d{2})$/,(m,a,b)=>'年'+Number(a)+'月'+Number(b)+'日')||
      periods[0].end>new Date(source.knownAt+28800000).toISOString().slice(0,10)){
     rejected.push({page:page.pageNumber,reason:'unbound-period-columns'});continue;
    }
    active={scope:title.startsWith('合并')?'consolidated':'parent-only',kind:title,unit:unitMatch[1],
     headerPage:page.pageNumber,periods,
     locations:[line,period,unit,columns].map(x=>reportLocation(page,x.start,x.end)),after:unit.end};
    continue;
   }
   // A different statement, even one this narrow adapter cannot parse, ends
   // the preceding table's unit/period scope. A report page title does not.
   if(/^(?:合并|母公司).{1,24}表(?:[（(]续[）)])?$/.test(title)||/公司负责人[:：]/.test(line.text)){active=null;continue;}
   if(!active)continue;
   if(page.pageNumber===active.headerPage&&line.start<=active.after)continue;
   if(/单位\s*[:：]|币种\s*[:：]/.test(line.text)){active=null;continue;}
   const tokens=[...line.text.matchAll(/(?:^|\s{2,})([−－-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\([\d,.]+\)|（[\d,.]+）|—|--|-|不适用|未披露)(?=\s{2,}|$)/g)]
    .map(m=>({text:m[1],start:line.start+m.index+m[0].length-m[1].length,end:line.start+m.index+m[0].length}));
   if(!tokens.length)continue;
   const prefix=page.text.slice(line.start,tokens[0].start).trim(),parts=[];
   if(prefix)parts.push({text:prefix,start:line.start+line.text.indexOf(prefix),end:tokens[0].start});
   else if(i&&lines[i-1].text.trim())parts.push({...lines[i-1]});
   let label=parts.map(x=>x.text).join('');
   if(!reportMetric(label)&&i+1<lines.length&&lines[i+1].text.trim()&&
      !/\d/.test(lines[i+1].text)&&lines[i+1].text.trim().length<40){
    label+=lines[i+1].text;parts.push(lines[i+1]);
   }
   const metric=reportMetric(label);
   if(!metric||periodKind(metric)!==active.periods[0].kind)continue;
   if(active.kind.endsWith('利润表')&&!['revenue','net-profit','parent-net-profit'].includes(metric)||
    active.kind.endsWith('现金流量表')&&!cashFlowMetrics.has(metric))continue;
   if(tokens.length!==2||page.text.slice(tokens[0].end,tokens[1]?.start).trim()||page.text.slice(tokens.at(-1).end,line.end).trim()){
    rejected.push({page:page.pageNumber,metric,reason:'unbound-value-columns'});continue;
   }
   for(let column=0;column<2;column++){
    let value;try{value=decimal(tokens[column].text,units.get(active.unit));}
    catch{rejected.push({page:page.pageNumber,metric,reason:'invalid-value'});continue;}
    admit({metric,valueCnyDecimal:value,unit:'CNY',reportedUnit:active.unit,scope:active.scope,
     period:active.periods[column],column,locations:{header:active.locations,
      label:parts.map(p=>reportLocation(page,p.start,p.end)),cell:reportLocation(page,tokens[column].start,tokens[column].end)},
     status:value===null?'not-disclosed':'reported-cell-clue',...flags});
   }
  }
 }
 return {schemaVersion:1,source:{...source},symbol,rows:records.filter(r=>!conflicts.has(JSON.stringify([r.scope,r.metric,r.period]))),
  conflicts:[...conflicts],rejected,complete:false,...flags};
}
// The original official-source API does not accept local receipts.
function extractFinancialReport(options){return extractReport(options);}
// Source cells are exact CNY decimals with at most eight fractional digits.
function cnyDifference(left,right){
 function scaled(value){
  const [whole,frac='']=value.replace(/^-/,'').split('.');
  const units=BigInt(whole+frac.padEnd(8,'0'));
  return value.startsWith('-')?-units:units;
 }
 const amount=scaled(left)-scaled(right);
 const digits=(amount<0n?-amount:amount).toString().padStart(9,'0');
 const fraction=digits.slice(-8).replace(/0+$/,'');
 return (amount<0n?'-':'')+digits.slice(0,-8)+(fraction?'.'+fraction:'');
}
// C08 consumes the original comparability contract. A prior column in this
// PDF is source-visible, but does not establish entity/perimeter/restatement
// continuity or the original availability of the prior-period filing.
function reviewStatementComparability(parsed,options){
 const helper=require('./research-statement-comparability');
 const disclosedAt=day(options.source.publicationDate)?options.source.publicationDate:null;
 function input(row){
  const p=row.period,quarterEnd=/-(?:03-31|06-30|09-30|12-31)$/.test(p.end),start=p.start?.slice(5);
  const periodType=p.kind!=='interval'||!quarterEnd?null:start==='01-01'?(p.end.endsWith('-12-31')?'annual':'quarter-cumulative'):
   ['04-01','07-01','10-01'].includes(start)?'quarter-single':null;
  const n=row.valueCnyDecimal===null?null:Number(row.valueCnyDecimal);
  return {scope:row.scope==='parent-only'?'parent':row.scope,periodType,periodStart:p.start,periodEnd:p.end,fiscalYear:p.end.slice(0,4),
   disclosedAt,currency:'CNY',unit:'CNY',value:n!==null&&Number.isFinite(n)&&String(n)===row.valueCnyDecimal?n:null,
   entityId:null,consolidationScopeId:null,basisVersion:null,restated:null,restatementVersion:null,
   valueCnyDecimal:row.valueCnyDecimal,reportedUnit:row.reportedUnit,knownAt:options.source.knownAt,
   cellLocation:row.locations.cell,headerLocations:row.locations.header};
 }
 const pairs=[],asOf=new Date(options.asOf+28800000).toISOString().slice(0,10);
 for(const current of parsed.rows.filter(r=>r.column===0&&r.period.kind==='interval')){
  const prior=parsed.rows.filter(r=>r.column===1&&r.metric===current.metric&&r.scope===current.scope&&
   JSON.stringify(r.locations.header)===JSON.stringify(current.locations.header));
  if(prior.length!==1)continue;
  const left=input(prior[0]),right=input(current),gate=helper.comparablePair(left,right,{asOf});
  const missing=['entityId','consolidationScopeId','basisVersion','restated'];
  if(!disclosedAt)missing.push('declaredPublicationDay');
  if(left.value===null||right.value===null)missing.push('exactNumericValue');
  pairs.push({metric:current.metric,scope:current.scope,left,right,missing,gate,
   helper:'research-statement-comparability.comparablePair',deltaCnyDecimal:null,...flags});
 }
 // A prior-year comparative column is never an adjacent same-year cumulative
 // quarter. Missing proof stays local and must not erase a valid current FCF.
 const current=parsed.rows.filter(r=>r.column===0&&r.period.kind==='interval'&&r.period.start.endsWith('-01-01'))
  .sort((a,b)=>b.period.end.localeCompare(a.period.end))[0];
 const previous=current&&parsed.rows.filter(r=>r.column===0&&r.metric===current.metric&&r.scope===current.scope&&
  r.period.start===current.period.start&&r.period.end<current.period.end).sort((a,b)=>b.period.end.localeCompare(a.period.end))[0];
 const singleQuarter={status:'unknown',valueCnyDecimal:null,helper:'research-statement-comparability.deriveSingleQuarter',
  gate:current&&previous?helper.deriveSingleQuarter(input(current),input(previous),{asOf}):
   {status:'unknown',reason:'no-certified-adjacent-same-year-cumulative-pair'},...flags};
 return {status:parsed.rows.length?'unknown':'no-supported-comparison',pairs,singleQuarter,knownAt:options.source.knownAt,
  note:'原表两列可见不等于原始两期已同口径披露；不推定主体、合并范围或重述版本，不以接收时间充当披露时间。',...flags};
}
function reviewFinancialReport(options){
 const parsed=extractFinancialReport(options);
 const candidates=parsed.rows.filter(r=>r.scope==='consolidated'&&r.period.kind==='interval'&&r.column===0&&r.valueCnyDecimal!==null);
 // Do not choose the first of several current reporting periods, or
 // overlook a malformed competing row, when constructing a single feature.
 const uniqueCurrent=metric=>{const rows=candidates.filter(r=>r.metric===metric);return rows.length===1&&!parsed.rejected.some(r=>r.metric===metric)&&!parsed.conflicts.some(k=>{try{const [scope,m]=JSON.parse(k);return scope==='consolidated'&&m===metric;}catch{return true;}})?rows[0]:null;};
 const cash=uniqueCurrent('operating-cash-flow'),profit=uniqueCurrent('net-profit');
 const matched=cash&&profit&&JSON.stringify(cash.period)===JSON.stringify(profit.period);
 const ratio=matched&&Number(profit.valueCnyDecimal)>0?Number(cash.valueCnyDecimal)/Number(profit.valueCnyDecimal):null;
 const usable=Number.isFinite(ratio);
 const engine=require('../strategy/research36-evaluation');
 const age=engine.getCatalog().strategies.find(s=>s.id==='cashflow').rules.find(r=>r.field==='operatingCashToProfit').maxAgeMs;
 // Receiving an old report today must not renew its accounting period. The
 // expiry lower bound is a conservative date-derived policy, not a source clock.
 const expiresAt=matched?Date.parse(cash.period.end+'T00:00:00+08:00')+age:null;
 const feature=usable?{code:options.symbol,source:'cninfo-operator-pdf',value:ratio,unit:'ratio',
  evidenceId:options.source.rawSha256+':'+sha(JSON.stringify([cash,profit])),
  observedAt:options.source.knownAt,availableAt:options.source.knownAt,recordedAt:options.source.knownAt,
  accountingPeriod:cash.period,dataTimeBasis:'accounting-period-date',expiresAt}:null;
 // A cash purchase line is a narrower definition than aggregate investing cash flow.
 // Never substitute a net disposal, an acquisition or a prior-year column.
 const purchase=uniqueCurrent('long-lived-asset-cash-purchases');
 const capex=cash&&purchase&&purchase.period.start===cash.period.start&&purchase.period.end===cash.period.end&&
  !purchase.valueCnyDecimal.startsWith('-')?purchase:null;
 let freeCashflow=null;
 if(capex){
  const operatingCash=cash,amount=cnyDifference(operatingCash.valueCnyDecimal,capex.valueCnyDecimal);
  freeCashflow={code:options.symbol,source:'cninfo-operator-pdf',value:Number(amount),valueCnyDecimal:amount,unit:'CNY',
   operatingCashCny:operatingCash.valueCnyDecimal,capexCashCny:capex.valueCnyDecimal,
   evidenceId:options.source.rawSha256+':'+sha(JSON.stringify([operatingCash,capex])),
   cellLocations:[operatingCash.locations.cell,capex.locations.cell],accountingPeriod:capex.period,
   observedAt:options.source.knownAt,availableAt:options.source.knownAt,recordedAt:options.source.knownAt,
   expiresAt:Date.parse(capex.period.end+'T00:00:00+08:00')+age,dataTimeBasis:'accounting-period-date'};
 }
 const fields={};
 if(feature)fields.operatingCashToProfit=feature;
 if(freeCashflow)fields.freeCashflow=freeCashflow;
 const research=engine.evaluateResearch36({stock:{code:options.symbol,bars:[],features:fields},asOf:options.asOf});
 return {...parsed,statementComparability:reviewStatementComparability(parsed,options),freeCashflow,operatingCashToProfit:feature,originalCashflowResearch:research.evaluations.find(r=>r.id==='cashflow')??null,
  parserVersion:'cninfo-two-column-continuation-v2',interpretation:'source-located-table-clues',...flags};
}
module.exports.extractFinancialReport=extractFinancialReport;
module.exports.reviewFinancialReport=reviewFinancialReport;

// Cross-document references are useful only with the literal issuer, period
// and announcement number. A shared title/day is never enough to join reports.
function disclosedProfitValues(evidence,accountingPeriod,stage,pages,knownAt,asOf){
 const empty={forecastValue:null,flashValue:null,realizedProfit:null};
 if(!accountingPeriod||evidence.attachment?.pages!==pages.length||pages.some(p=>!p.text.trim()))return empty;
 const envelope={metric:'parent-net-profit',accountingPeriod,unit:'CNY',knownAt,midpointCnyDecimal:null,
  expectationSurprise:null,comparisonCertified:false,...flags};
 if(stage==='financial-report'){
  // Reuse the existing two-column statement recognizer, never read a forecast
  // as realized profit or borrow the prior/parent-only statement column.
  try{
   const parsed=extractFinancialReport({pages,symbol:evidence.securities[0],asOf,
    source:{sourceUrl:evidence.url,rawSha256:evidence.sourceRevisionId,knownAt}});
   const matches=parsed.rows.filter(r=>r.metric==='parent-net-profit'&&r.scope==='consolidated'&&r.column===0&&
    r.valueCnyDecimal!==null&&r.period.start===accountingPeriod.start&&r.period.end===accountingPeriod.end);
   if(matches.length!==1||parsed.rejected.some(r=>r.metric==='parent-net-profit'))return empty;
   const row=matches[0],headers=row.locations.header,first=headers[0],last=headers.at(-1),page=pages[first.page-1];
   // A cover's issuer code alone cannot bind a subsidiary's enclosed table.
   // Require this table's compiler line to declare the same security itself;
   // missing legal-name/issuer mappings are not guessed from a similar title.
   if(headers.some(h=>h.page!==first.page))return empty;
   const compiler=[...page.text.slice(first.end,last.end).matchAll(/^[ \t]*编制单位[：:][^\n\r\f]{1,160}$/gm)];
   if(compiler.length!==1)return empty;
   const codes=[...compiler[0][0].matchAll(/(?:证券代码|股票代码)[：:][ \t]*(\d{6})(?!\d)/g)].map(m=>m[1]);
   if(!codes.length||codes.some(code=>code!==evidence.securities[0]))return empty;
   const issuerLocation=reportLocation(page,first.end+compiler[0].index,first.end+compiler[0].index+compiler[0][0].length);
   return {...empty,realizedProfit:{...envelope,status:'formal-statement-cell-unverified',valueKind:'exact',
    exactValueCnyDecimal:row.valueCnyDecimal,lowerCnyDecimal:null,upperCnyDecimal:null,reportedUnit:row.reportedUnit,
    locations:[row.locations.cell,issuerLocation],headerLocations:row.locations.header,auditedStatus:'unverified'}};
  }catch{return empty;}
 }
 const candidates=[];let active=false;
 const number='(?:[−－-]?(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?|\\([\\d,.]+\\)|（[\\d,.]+）)';
 const prefix=stage==='flash'?'本报告期':'本次预计';
 const pattern=new RegExp('^'+prefix+'归属于(?:上市公司股东|母公司所有者|母公司股东)的净利润[：:](盈利|亏损)?(?:人民币)?('+number+')(亿元|万元|元)(?:(?:至|—|～)(?:人民币)?('+number+')(亿元|万元|元))?[。；]?$');
 for(const page of pages)for(const line of page.text.matchAll(/[^\r\n]+/g)){
  const text=compactText(line[0]),heading=text.replace(/^(?:[（(]?[一二三四五六七八九十百\d]+[）).、．])/,'').replace(/[：:]$/,'');
  const found=disclosureHeadings.find(([, ,re])=>re.test(heading));
  if(found){active=found[0]==='C02';continue;}
  if(/^(?:子公司情况|关联方情况|附注|其他重要事项|合并.{0,24}表|母公司.{0,24}表)/.test(heading)){active=false;continue;}
  if(!active||!text.includes('人民币')||line[0].length>400)continue;
  const m=pattern.exec(text);if(!m)continue;
  try{
   let left=decimal(m[2],units.get(m[3])),right=m[4]===undefined?null:decimal(m[4],units.get(m[5]));
   if(m[1]==='盈利'&&[left,right].some(v=>v?.startsWith('-')))return empty;
   if(m[1]==='亏损'){
    const values=[left,...(right===null?[]:[right])],negative=values.some(v=>v.startsWith('-')),positive=values.some(v=>!v.startsWith('-')&&v!=='0');
    if(negative&&positive)return empty;
    if(!negative){const negate=v=>v==='0'?'0':'-'+v;left=negate(left);if(right!==null){right=negate(right);[left,right]=[right,left];}}
   }
   if(right!==null&&cnyDifference(right,left).startsWith('-'))return empty;
   if(stage==='flash'&&right!==null)return empty;
   candidates.push({...envelope,status:stage==='flash'?'unaudited-flash-statement-unverified':'forecast-range-unverified',valueKind:right===null?'exact':'range',
    exactValueCnyDecimal:right===null?left:null,lowerCnyDecimal:right===null?null:left,upperCnyDecimal:right,
    reportedUnits:[m[3],...(right===null?[]:[m[5]])],locations:[reportLocation(page,line.index,line.index+line[0].length)]});
   if(candidates.length>8)return empty;
  }catch{return empty;}
 }
 if(!candidates.length)return empty;
 const key=v=>JSON.stringify([v.valueKind,v.exactValueCnyDecimal,v.lowerCnyDecimal,v.upperCnyDecimal]);
 if(new Set(candidates.map(key)).size!==1)return empty;
 const value={...candidates[0],locations:candidates.flatMap(v=>v.locations)};
 return {...empty,[stage==='flash'?'flashValue':'forecastValue']:value};
}
function forecastDocument(evidence,knownAt,asOf){
 if(!time(knownAt)||!time(asOf)||knownAt>asOf||evidence?.source!=='cninfo-operator-pdf'||evidence.kind!=='original'||
  evidence.bodyScope!=='pdf-text-layer'||evidence.securities?.length!==1||!/^\d{6}$/.test(evidence.securities[0])||
  typeof evidence.body!=='string'||evidence.body.length>50000||!/^https:\/\/static\.cninfo\.com\.cn\/finalpage\/\d{4}-\d{2}-\d{2}\/\d+\.pdf$/i.test(evidence.url||'')||
  !/^[a-f0-9]{64}$/.test(evidence.sourceRevisionId||'')||typeof evidence.title!=='string')return null;
 const title=compactText(evidence.title),m=title.match(/(20\d{2})年?(年度|半年度|第一季度|第二季度|第三季度|第四季度)(?:业绩预告|业绩快报|报告)/);
 if(!m)return null;
 const header=evidence.body.slice(0,2400),codes=[...compactText(header).matchAll(/(?:证券代码|股票代码)[:：](\d{6})(?!\d)/g)].map(x=>x[1]);
 const own=[...header.matchAll(/^[ \t]*公告编号[：:][ \t]*(20\d{2})[ \t]*[-－—][ \t]*(\d{1,4})(?!\d)/gm)];
 if(!codes.length||codes.some(c=>c!==evidence.securities[0])||own.length!==1)return null;
 if(evidence.publishedAt!=null&&(!time(evidence.publishedAt)||evidence.publishedAt>knownAt)||
  !time(evidence.receivedAt)||evidence.receivedAt>knownAt)return null;
 // A 'third-quarter report' can contain cumulative Jan-Sep figures. Only an
 // explicit source range establishes comparable forecast accounting periods.
 const bodyRef=(index,length)=>{const prefix=evidence.body.slice(0,index),pageNumber=prefix.split('\f').length,start=prefix.lastIndexOf('\f')+1,text=evidence.body.split('\f')[pageNumber-1];return reportLocation({pageNumber,text,textHash:sha(text)},index-start,index-start+length);};
 const ranges=[...evidence.body.matchAll(/(?:业绩预告期间|报告期间|本报告期|报告期)[：:][ \t]*(20\d{2})年(\d{1,2})月(\d{1,2})日[ \t]*(?:至|—|～)[ \t]*(20\d{2})年(\d{1,2})月(\d{1,2})日/g)].map(r=>({
  start:r[1]+'-'+r[2].padStart(2,'0')+'-'+r[3].padStart(2,'0'),end:r[4]+'-'+r[5].padStart(2,'0')+'-'+r[6].padStart(2,'0'),location:bodyRef(r.index,r[0].length)}));
 const validRange=ranges.length&&ranges.every(r=>day(r.start)&&day(r.end)&&r.start<=r.end&&r.start.slice(0,4)===m[1]&&r.end.slice(0,4)===m[1])&&new Set(ranges.map(r=>r.start+'/'+r.end)).size===1;
 const accountingPeriod=validRange?{kind:'source-declared-range',start:ranges[0].start,end:ranges[0].end}:null;
 const stage=/业绩预告(?:修正|修订)/.test(title)?'revised-forecast':/业绩预告/.test(title)?'forecast':/业绩快报/.test(title)?'flash':'financial-report';
 const textPages=evidence.body.split('\f');if(!textPages.at(-1)?.trim())textPages.pop();
 const pages=textPages.map((text,i)=>({text,pageNumber:i+1,textHash:sha(text)})),references=[];
 for(const page of pages){
  for(const match of page.text.matchAll(/(?:原|前次)业绩(?:预告|快报)(?:修正|修订)?公告编号[：:][ \t]*(20\d{2})[ \t]*[-－—][ \t]*(\d{1,4})(?!\d)/g)){
   references.push({number:match[1]+'-'+match[2],location:reportLocation(page,match.index,match.index+match[0].length)});
   if(references.length>8)return null;
  }
 }
 return {symbol:evidence.securities[0],announcementNumber:own[0][1]+'-'+own[0][2],announcementLocation:bodyRef(own[0].index,own[0][0].length),stage,
  accountingPeriod,periodLocations:validRange?ranges.map(r=>r.location):[],
  publishedAt:evidence.publishedAt??null,knownAt,sourceUrl:evidence.url,sourceRevisionId:evidence.sourceRevisionId,references,
  disclosedProfit:disclosedProfitValues(evidence,accountingPeriod,stage,pages,knownAt,asOf)};
}
function linkForecastDisclosures(rows,{asOf}={}){
 if(!Array.isArray(rows)||rows.length>10000||!time(asOf))throw Error('INVALID_FORECAST_CHAIN_SCOPE');
 const candidates=rows.filter(r=>r?.current&&r.associated&&r.recordedAt<=asOf&&r.evidence?.source==='cninfo-operator-pdf'&&r.evidence.kind==='original'&&r.evidence.bodyScope==='pdf-text-layer'&&/业绩预告|业绩快报|年度报告|半年度报告|季度报告/.test(r.evidence.title||''));
 const result={status:'bounded-source-references',byEventHash:{},completeSourceCoverage:false,absenceClaim:null,...flags};
 if(candidates.length>100)return {...result,status:'budget-exceeded'};
 const documents=candidates.flatMap(row=>{
  if(!/^[a-f0-9]{64}$/.test(row.eventHash||''))return [];
  const doc=forecastDocument(row.evidence,row.recordedAt,asOf);return doc?[{...doc,eventHash:row.eventHash}]:[];
 });
 const period=doc=>JSON.stringify(doc.accountingPeriod),byNumber=new Map();
 for(const doc of documents){const key=JSON.stringify([doc.symbol,doc.announcementNumber]),group=byNumber.get(key)||[];group.push(doc);byNumber.set(key,group);}
 // Reuse H08's original field quarantine. This ephemeral read index is
 // rebuilt from immutable visible evidence, never a second authority store.
 const registry=require('./research-announcement-chain').createConflictRegistry(),conflictIds=new Map();
 const fieldKey=doc=>'forecast:'+doc.symbol+':'+doc.announcementNumber;
 for(const group of byNumber.values())if(group.length>1){
  const key=fieldKey(group[0]),registered=registry.register(key,
   group.map(d=>({eventHash:d.eventHash,sourceRevisionId:d.sourceRevisionId,sourceUrl:d.sourceUrl})),
   group.map(d=>d.eventHash),{at:Math.max(...group.map(d=>d.knownAt))});
  conflictIds.set(key,registered.status==='ok'?registered.conflictId:null);
 }
 const gateFor=doc=>{const key=fieldKey(doc),gate=registry.conclusionGate([key]);
  return {registry:'research-announcement-chain.createConflictRegistry',fieldKey:key,
   allowed:gate.status==='ok'&&gate.allowed&&(!conflictIds.has(key)||conflictIds.get(key)!==null),
   conflictId:conflictIds.get(key)??null,knownAt:Math.max(...(byNumber.get(JSON.stringify([doc.symbol,doc.announcementNumber]))||[doc]).map(d=>d.knownAt))};};
 const rank={'forecast':0,'revised-forecast':1,flash:2,'financial-report':3},memo=new Map();let steps=0;
 function resolve(doc,path=new Set()){
  if(++steps>2000)throw Error('FORECAST_LINK_BUDGET');
  if(memo.has(doc.eventHash))return memo.get(doc.eventHash);
  const base={announcementNumber:doc.announcementNumber,announcementLocation:doc.announcementLocation,documentStage:doc.stage,accountingPeriod:doc.accountingPeriod,periodLocations:doc.periodLocations,
   knownAt:doc.knownAt,publishedAt:doc.publishedAt,fieldGate:gateFor(doc),references:[],forecastValue:null,flashValue:null,realizedProfit:null,sourceTimeCertified:false,...flags};
  base.knownAt=Math.max(base.knownAt,base.fieldGate.knownAt);
  if(!base.fieldGate.allowed||path.has(doc.eventHash)||path.size>=16)return {...base,status:'conflicting-source-chain'};
  Object.assign(base,doc.disclosedProfit);
  const nextPath=new Set(path);nextPath.add(doc.eventHash);let status=!doc.accountingPeriod?'incomplete-source-chain':doc.references.length?'source-reference-linked':doc.stage==='forecast'?'root-source':'incomplete-source-chain';
  for(const ref of doc.references){
   const peers=byNumber.get(JSON.stringify([doc.symbol,ref.number]))||[],matched=peers.filter(p=>p.accountingPeriod&&doc.accountingPeriod&&period(p)===period(doc));
   let target=null,linkStatus=peers.length>1?'conflicting-identity':!peers.length?'missing':!matched.length?'incomparable-period':'source-linked';
   if(linkStatus==='source-linked'){
    const candidate=matched[0];
    if(candidate.eventHash===doc.eventHash||rank[candidate.stage]>rank[doc.stage]||
      candidate.publishedAt!==null&&doc.publishedAt!==null&&candidate.publishedAt>doc.publishedAt)linkStatus='conflicting-chronology';
    else{const parent=resolve(candidate,nextPath);base.knownAt=Math.max(base.knownAt,parent.knownAt);
     if(parent.status==='conflicting-source-chain')linkStatus='conflicting-parent';
     else{target=candidate;if(parent.status==='incomplete-source-chain'&&status!=='conflicting-source-chain')status='incomplete-source-chain';}}
   }
   if(linkStatus.startsWith('conflicting'))status='conflicting-source-chain';else if(linkStatus!=='source-linked'&&status!=='conflicting-source-chain')status='incomplete-source-chain';
   base.references.push({...ref,status:linkStatus,eventHash:target?.eventHash??null,sourceUrl:target?.sourceUrl??null,knownAt:target?.knownAt??null});
  }
  if(status==='conflicting-source-chain')Object.assign(base,{forecastValue:null,flashValue:null,realizedProfit:null});
  if(doc.stage==='revised-forecast'&&status!=='source-reference-linked')base.forecastValue=null;
  const resolved={...base,status};memo.set(doc.eventHash,resolved);return resolved;
 }
 try{for(const doc of documents)result.byEventHash[doc.eventHash]=resolve(doc);}
 catch(error){if(error.message!=='FORECAST_LINK_BUDGET')throw error;return {...result,status:'budget-exceeded',byEventHash:{}};}
 return result;
}
module.exports.linkForecastDisclosures=linkForecastDisclosures;

// Source-located reading aids for the original PDF archive. These deliberately
// retain text, not inferred accounting values or verified corporate events.
const disclosureHeadings=[
 ['C01','审计与持续经营',/^(?:审计意见|审计报告|持续经营|持续经营能力|非标准审计意见说明)$/],
 ['C02','业绩预告与修订',/^(?:业绩预告(?:修正|修订)?|业绩预告修正说明|业绩快报|业绩预告及修正情况)$/],
 ['C03','分部经营',/^(?:分行业、分产品、分地区情况|分部信息|主营业务分行业、分产品、分地区情况|分部收入|分业务经营情况)$/],
 ['C04','客户与供应商',/^(?:主要客户及供应商情况|主要销售客户和主要供应商情况|前五名客户情况|前五名供应商情况|客户及供应商集中度)$/],
 ['C05','资本配置与回报',/^(?:利润分配方案|利润分配及资本公积金转增股本预案|股份回购情况|回购股份情况|回购公司股份的实施情况|现金分红情况|资本开支情况)$/],
 ['C06','商誉、减值与承诺',/^(?:商誉及减值|商誉减值|资产减值|信用减值|商誉减值测试|业绩承诺完成情况|重大会计估计变更|会计估计变更)$/],
 ['C07','订单与合同兑现',/^(?:重大合同|重大合同履行情况|重大订单|订单及产能情况|产能情况)$/]
];
function auditStatement(quote,knownAt){
 const out={stage:'context-only',auditOpinionType:null,auditPeriod:null,emphasisMatter:null,goingConcernUncertainty:null,
  auditConclusion:null,auditorFirmChange:null,statementCertification:'source-text-only'};
 const text=compactText(quote),years=[...new Set([...text.matchAll(/20\d{2}(?=年度)/g)].map(m=>m[0]))],year=years.length===1?years[0]:null;
 // A source-literal opinion is not a certified opinion or a regulatory finding.
 // Do not transfer a subsidiary's, planned, quoted or period-less declaration.
 if(!time(knownAt)||!year||Date.parse(year+'-12-31T23:59:59.999+08:00')>knownAt||
  /子公司|关联方|控股股东|实际控制人|例如|假设|如果|可能|预计|计划|尚未|暂未|未(?:对|出具|能|曾)|没有|拟|将(?:会)?出具|并非|不属于|不适用/.test(text)||
  !/(?:本公司|公司)(?:的)?20\d{2}年度/.test(text)||
  !/^(?:会计师|本公司|公司)/.test(text))return out;
 out.auditPeriod={kind:'declared-fiscal-year',year};
 const types={'标准无保留意见':'unqualified','无保留意见':'unqualified','保留意见':'qualified','否定意见':'adverse','无法表示意见':'disclaimer'};
 const opinions=[...text.matchAll(/出具(?:了)?(?:(?:包含|带有|带)(?:强调事项段|持续经营重大不确定性段)的)?(标准无保留意见|无保留意见|保留意见|否定意见|无法表示意见)(?:的)?审计报告/g)].map(m=>types[m[1]]);
 const unique=[...new Set(opinions)];out.auditOpinionType=unique.length===1?unique[0]:null;
 const noConcern=/不存在与持续经营相关的重大不确定性/.test(text);
 const concern=/存在与持续经营相关的重大不确定性/.test(text.replace(/不存在与持续经营相关的重大不确定性/g,''));
 const noEmphasis=/审计报告(?:中)?(?:不包含|不含|未包含|未含)强调事项段/.test(text);
 const emphasis=/审计报告(?:中)?(?:包含|带有|带)强调事项段|出具(?:了)?(?:带有|带|包含)强调事项段的/.test(text);
 const tri=(yes,no)=>yes&&no?null:yes?true:no?false:null;
 out.goingConcernUncertainty=tri(concern,noConcern);out.emphasisMatter=tri(emphasis,noEmphasis);
 out.stage=unique.length>1||concern&&noConcern||emphasis&&noEmphasis?'conflicting-source-words':
  out.auditOpinionType?'reported-audit-opinion':out.goingConcernUncertainty!==null?'reported-going-concern-statement':
  out.emphasisMatter!==null?'reported-emphasis-statement':'context-only';
 return out;
}
function concentrationStatement(quote,knownAt){
 // This is the percentage explicitly declared on this source line, not a
 // reconstructed customer list, related-party check or verified risk factor.
 const text=compactText(quote),m=text.match(/^(?:本公司|公司)(20\d{2})年度前五名(客户|供应商)合计(销售|采购)金额占年度(销售|采购)总额(?:的)?比例为(\d{1,3}(?:\.\d{1,8})?)[%％][。；]?$/);
 if(!m||!time(knownAt)||m[2]==='客户'&&(m[3]!=='销售'||m[4]!=='销售')||
  m[2]==='供应商'&&(m[3]!=='采购'||m[4]!=='采购')||Date.parse(m[1]+'-12-31T23:59:59.999+08:00')>knownAt)return null;
 const ratio=decimal(m[5],0);if(cnyDifference('100',ratio).startsWith('-'))return null;
 return {kind:m[2]==='客户'?'top-five-customer-sales':'top-five-supplier-procurement',period:{kind:'declared-fiscal-year',year:m[1]},
  numerator:'前五名'+m[2]+'合计'+m[3]+'金额',denominator:'年度'+m[4]+'总额',ratioPctDecimal:ratio,unit:'percent',
  amountCnyDecimal:null,accountingScope:null,relatedPartyRatioPctDecimal:null,identitiesVerified:false,statementCertification:'source-text-only'};
}
function impairmentStatement(quote,knownAt){
 const out={stage:'context-only',impairmentStatement:null,commitmentStatement:null,estimateChangeStatement:null},
  text=compactText(quote).replace(/[。；]$/,''),prefix=text.match(/^(?:本公司|公司)(20\d{2})年度(.+)$/);
 if(!prefix||!time(knownAt)||Date.parse(prefix[1]+'-12-31T23:59:59.999+08:00')>knownAt||
  /子公司|关联方|控股股东|实际控制人|传闻|报道|预计|计划|假设|拟|尚未|暂未|并非|否认|更正|撤回/.test(text))return out;
 const period={kind:'declared-fiscal-year',year:prefix[1]},tail=prefix[2],metrics={商誉:'goodwill-impairment',资产:'asset-impairment',信用:'credit-impairment'},
  amount=tail.match(/^(计提|冲回|转回)(商誉|资产|信用)减值损失人民币(.{1,48}?)(亿元|万元|元)$/),no=tail.match(/^未计提(商誉|资产|信用)减值损失$/);
 if(amount||no){
  if(amount&&amount[1]!=='计提'&&amount[2]!=='资产')return out;
  let value=null;if(amount)try{value=decimal(amount[3],units.get(amount[4]));}catch{return out;}
  out.impairmentStatement={metric:metrics[amount?amount[2]:no[1]],period,
   operation:no?'nonrecognition-declared':amount[1]==='计提'?'recognition-declared':'reversal-declared',
   amountCnyDecimal:value,unit:amount?'CNY':null,reportedUnit:amount?.[4]??null,
   signInterpretation:'source-signed-not-mapped-to-pnl',pnlImpactCnyDecimal:null,netImpairmentCnyDecimal:null,accountingValidity:'not-assessed',statementCertification:'source-text-only'};
  out.stage='reported-impairment-statement';
 }else if(/^业绩承诺(?:已完成|未完成)$/.test(tail)){
  out.commitmentStatement={period,status:tail==='业绩承诺已完成'?'completed-declared':'not-completed-declared',contractId:null,obligorIdentity:null,targetProfitCnyDecimal:null,
   actualProfitCnyDecimal:null,auditedConclusion:null,statementCertification:'source-text-only'};out.stage='reported-commitment-statement';
 }else if(/^(?:发生|未发生)重大会计估计变更$/.test(tail)){
  out.estimateChangeStatement={period,occurred:tail==='发生重大会计估计变更',effectiveAt:null,pnlImpactCnyDecimal:null,auditedConclusion:null,statementCertification:'source-text-only'};
  out.stage='reported-estimate-statement';
 }
 return out;
}
function segmentTable(section,symbol,knownAt){
 const unknown=reason=>({status:'unknown',reason,rows:[],completeSourceCoverage:false,sumOfSegments:null,growth:null,...flags});
 const refs=section.excerpts;
 // Reuse the original bounded excerpts and exact decimal arithmetic. This
 // finite layout has its own issuer/period/scope/unit/columns, never headers
 // borrowed from the cover or another statement. Unbound continuations stay raw.
 if(section.headings.length!==1||section.excerptsTruncated||refs.length<5||
  refs.some(r=>r.page!==section.heading.page)||!time(knownAt))return unknown('incomplete-same-page-table');
 if(refs.some(r=>/更正|重述|撤回|不属实|有误/.test(r.excerpt)))return unknown('source-requires-review');
 const text=refs.map(r=>r.excerpt.trim()),compiler=compactText(text[0]),code=compiler.match(/^编制单位[:：].{1,80}[（(](?:证券代码|股票代码)[:：](\d{6})[）)]$/),
  period=compactText(text[1]).match(/^(20\d{2})年度(合并|母公司)口径$/),unit=text[2].match(/^单位\s*[:：]\s*(亿元|万元|元)\s+币种\s*[:：]\s*人民币$/);
 if(!code||code[1]!==symbol||/子公司|参股公司|控股股东|关联方/.test(compiler)||
  [...compiler.matchAll(/(?:证券代码|股票代码)[:：](\d{6})/g)].length!==1)return unknown('unbound-table-issuer');
 if(!period||Date.parse(period[1]+'-12-31T23:59:59.999+08:00')>knownAt||!unit||
  text[3].split(/\s{2,}|\t+/).join('|')!=='业务|营业收入|营业成本')return unknown('unbound-period-unit-or-columns');
 const rows=[],labels=new Set();
 for(let i=4;i<refs.length;i++){
  const ref=refs[i],cells=text[i].split(/\s{2,}|\t+/),label=cells[0];
  if(cells.length!==3||!label||label.length>60||labels.has(label)||/[\r\n\f]/.test(label))return unknown('unbound-or-duplicate-row');
  labels.add(label);let revenue,cost;
  try{revenue=decimal(cells[1],units.get(unit[1]));cost=decimal(cells[2],units.get(unit[1]));}catch{return unknown('invalid-numeric-cell');}
  let offset=0;const locations={};
  for(const [key,cell]of [['label',label],['revenue',cells[1]],['cost',cells[2]]]){
   const index=ref.excerpt.indexOf(cell,offset);if(index<0)return unknown('unbound-cell-offset');
   locations[key]={...ref,start:ref.start+index,end:ref.start+index+cell.length,excerpt:cell};offset=index+cell.length;
  }
  rows.push({label,role:/^(?:内部|分部间)抵销$/.test(label)?'elimination':/^(?:合计|总计)$/.test(label)?'reported-total':/合计|总计|抵销|抵消/.test(label)?'unclassified-source-row':'segment',
   revenueCnyDecimal:revenue,costCnyDecimal:cost,locations,netProfitCnyDecimal:null,marginPct:null,
   computedGrossProfit:revenue===null||cost===null?null:{kind:'program-computed-difference',formula:'revenue-minus-cost',
    valueCnyDecimal:cnyDifference(revenue,cost),unit:'CNY',inputLocations:[locations.revenue,locations.cost]}});
 }
 return {status:'reported-table-clues',period:{kind:'declared-fiscal-year',year:period[1]},scope:period[2]==='合并'?'consolidated':'parent-only',
  reportedUnit:unit[1],unit:'CNY',headerLocations:refs.slice(0,4),rows,completeSourceCoverage:false,sumOfSegments:null,growth:null,...flags};
}
function statementStage(taskId,quote,{knownAt}={}){
 const subjectRole=/^(?:(?:本公司|公司)(?:的)?)?(?:(?:控股|全资)(?:的)?)?(?:子公司|参股公司)|^(?:(?:本公司|公司)(?:的)?)?(?:控股股东|实际控制人|关联方|供应商|客户公司)/.test(quote)?'related-party':/^(?:本公司|公司)/.test(quote)?'issuer-declared':'unknown';
 const result={quote,subjectRole,stage:'context-only',amountCny:null,verified:false};
 if(taskId==='C01')return {...result,...auditStatement(quote,knownAt)};
 if(taskId==='C06')return {...result,...impairmentStatement(quote,knownAt)};
 if(taskId==='C04'){
  const declared=concentrationStatement(quote,knownAt);
  return {...result,stage:declared?'reported-concentration-ratio':'context-only',concentrationStatement:declared};
 }
 if(taskId!=='C05'&&taskId!=='C07')return result;
 const negativeCash=/(?:尚未|暂未|未)(?:收到|收回|回收|回款|收款)/.test(quote),negativeRevenue=/(?:尚未|暂未|未)(?:确认|实现)(?:销售)?收入/.test(quote);
 const positiveCash=/已(?:经)?(?:收到|收回|回收).{0,12}(?:款|现金)|已(?:经)?回款/.test(quote);
 const positiveRevenue=/已(?:经)?(?:确认|实现)(?:销售)?收入/.test(quote);
 const tri=(positive,negative)=>positive&&negative?null:positive?true:negative?false:null;
 const cash=tri(positiveCash,negativeCash),revenue=tri(positiveRevenue,negativeRevenue);
 const planned=/拟|意向|计划|预计|将于/.test(quote),prospective=/拟|意向|预计|将于|计划(?:于|在|实施|进行|终止)/.test(quote);
 const cancelled=/(?:取消|撤销|终止).{0,12}(?:合同|订单|回购|分红|方案|计划)|(?:合同|订单|回购|方案|计划).{0,12}(?:取消|撤销|终止)/.test(quote)&&!prospective&&!/(?:尚未|暂未|未|不|不会|不再)(?:取消|撤销|终止)/.test(quote);
 if(taskId==='C07'){
  const negativeContract=/(?:尚未|暂未|未|没有)(?:与.{0,20})?签(?:署|订)/.test(quote);
  const positiveContract=/(?:签订|签署).{0,12}合同/.test(quote)&&!prospective&&(!negativeContract||/已(?:经)?(?:与.{0,20})?签(?:署|订)/.test(quote));
  const signed=tri(positiveContract,negativeContract),conflict=positiveCash&&negativeCash||positiveRevenue&&negativeRevenue||positiveContract&&negativeContract;
  return {...result,stage:conflict?'conflicting-source-words':cancelled?'cancelled':cash===true?'cash-received':revenue===true?'revenue-recognized':signed===true?'contract-signed':planned?'intention':'context-only',
   revenueConfirmed:revenue,cashReceived:cash,contractSigned:signed};
 }
 const inProgress=/(?:尚未|暂未|未)(?:实施|执行)(?:完毕|完成)/.test(quote);
 const negative=/(?:尚未|暂未|未)(?:实施|执行|回购|派发|分红)(?!完毕|完成)/.test(quote);
 const positive=/已(?:经|累计)?(?:实施|执行|回购|派发)/.test(quote)||/实施完毕/.test(quote)&&!inProgress;
 const executed=tri(positive,negative);
 return {...result,stage:positive&&negative?'conflicting-source-words':cancelled?'cancelled':inProgress?'in-progress':executed===true&&!prospective?'reported-execution':planned?'plan':negative?'not-executed':'context-only',executionReported:executed};
}
function reviewDisclosureSections(evidence,{knownAt,asOf},pages,local=false){
 const unknown=()=>({status:'unbound-document',sections:[],...flags});
 if(!time(knownAt)||!time(asOf)||knownAt>asOf||evidence.receivedAt!=null&&(!time(evidence.receivedAt)||evidence.receivedAt>knownAt)||
  !/^[a-f0-9]{64}$/.test(evidence.sourceRevisionId||'')||
  (local?evidence.url!=null:!/^https:\/\/static\.cninfo\.com\.cn\/finalpage\/\d{4}-\d{2}-\d{2}\/\d+\.pdf$/i.test(evidence.url||''))||
  !/^\d{6}$/.test(evidence.securities[0])||!pages.length||pages.some(p=>!p.text.trim())||evidence.attachment?.pages!==pages.length)return unknown();
 const header=compactText(pages[0].text.slice(0,2400));
 const codes=local?localSecurityCodes(pages[0].text):[...header.matchAll(/(?:证券代码|股票代码)[:：](\d{6})(?!\d)/g)].map(m=>m[1]);
 if(!codes.length||codes.some(c=>c!==evidence.securities[0]))return unknown();
 const sections=[],byTask=new Map(),attachmentReferences=[];let active=null,truncated=false;
 for(const page of pages){
  for(const match of page.text.matchAll(/[^\n\r]+/g)){
   const raw=match[0],trim=raw.trim();if(!trim)continue;
   const ref=reportLocation(page,match.index,match.index+raw.length);
   const title=trim.replace(/^(?:[（(]?[一二三四五六七八九十百\d]+[）).、．]|[一二三四五六七八九十百]+、)\s*/,'').replace(/[：:]$/,'').trim();
   const found=disclosureHeadings.find(([, ,re])=>re.test(title));
   if(found){
    const [taskId,label]=found;
    if(!byTask.has(taskId)){active={taskId,label,status:'source-excerpt-unverified',heading:ref,headings:[],excerpts:[],statements:[],value:null,...flags};byTask.set(taskId,active);sections.push(active);}
    active=byTask.get(taskId);active.headings.push(ref);continue;
   }
   if(/(?:另见|详见|参见|见)\s*附件|^附件[：:]/.test(trim)){
    if(attachmentReferences.length<12)attachmentReferences.push(ref);else truncated=true;
   }
   // Explicit unsupported headings end section scope. In particular a
   // subsidiary or another table never inherits the issuer's previous context.
   if(/^(?:其他重要事项|子公司情况|关联方情况|附注|合并(?:资产负债|利润|现金流量)表|母公司(?:资产负债|利润|现金流量)表)$/.test(title)){active=null;continue;}
   if(!active||/^(?:证券代码|股票代码)[：:]|年度报告$|季度报告$/.test(trim))continue;
   if(active.excerpts.length>=8||raw.length>1200){truncated=true;active.excerptsTruncated=true;continue;}
   active.excerpts.push(ref);active.statements.push(statementStage(active.taskId,trim,{knownAt}));
  }
 }
 // Audit statements can disagree on different lines of the same original
 // section. Preserve each raw excerpt, but quarantine disputed typed fields
 // instead of relying on arbitrary page order. A truncated section or explicit
 // correction is not complete evidence for any opinion in that section.
 for(const section of sections.filter(s=>s.taskId==='C01')){
  const fields=['auditOpinionType','emphasisMatter','goingConcernUncertainty'];
  const groups=new Map();
  const corrected=section.statements.some(s=>/更正|重述|撤回|撤销|不属实|有误|转载|澄清|传闻/.test(s.quote));
  for(const row of section.statements){
   if(!row.auditPeriod?.year)continue;
   for(const field of fields){
    if(row[field]==null)continue;
    const key=row.auditPeriod.year+':'+field;
    if(!groups.has(key))groups.set(key,new Set());
    groups.get(key).add(row[field]);
   }
  }
  for(const row of section.statements){
   let quarantined=false;
   for(const field of fields){
    if(row[field]==null)continue;
    if(section.excerptsTruncated||corrected||groups.get(row.auditPeriod?.year+':'+field)?.size>1){
     row[field]=null;quarantined=true;
    }
   }
   if(quarantined)row.stage=section.excerptsTruncated?'context-only':'conflicting-source-words';
  }
 }
 // The original bounded section is the evidence scope. Mutually inconsistent
 // ratios for the same declared annual denominator, or a correction elsewhere
 // in that scope, retain raw excerpts but cannot supply a definite typed value.
 for(const section of sections.filter(s=>s.taskId==='C04')){
  const claims=section.statements.filter(s=>s.concentrationStatement),groups=new Map();
  for(const row of claims){const c=row.concentrationStatement,key=c.kind+':'+c.period.year,values=groups.get(key)||new Set();values.add(c.ratioPctDecimal);groups.set(key,values);}
  const corrected=section.statements.some(s=>/更正|撤回|撤销|不属实|有误|转载|澄清|传闻/.test(s.quote));
  for(const row of claims){const c=row.concentrationStatement;if(section.excerptsTruncated||corrected||groups.get(c.kind+':'+c.period.year).size>1){row.concentrationStatement=null;row.stage=section.excerptsTruncated?'context-only':'conflicting-source-words';}}
 }
 for(const section of sections.filter(s=>s.taskId==='C03'))section.segmentTable=segmentTable(section,evidence.securities[0],knownAt);
 for(const section of sections.filter(s=>s.taskId==='C06')){
  const groups=new Map(),review=section.statements.some(s=>/更正|重述|撤回|不属实|有误|转载|澄清|传闻/.test(s.quote));
  for(const row of section.statements)for(const field of ['impairmentStatement','commitmentStatement','estimateChangeStatement']){
   const claim=row[field];if(!claim)continue;const key=field+':'+(claim.metric||'')+':'+claim.period.year,group=groups.get(key)||[];group.push({row,field,claim});groups.set(key,group);
  }
  for(const group of groups.values()){
   const byOperation=new Map();for(const {claim}of group){const op=claim.operation||'source-enum',values=byOperation.get(op)||new Set();values.add(JSON.stringify([claim.amountCnyDecimal??null,claim.status??null,claim.occurred??null]));byOperation.set(op,values);}
   const conflict=[...byOperation.values()].some(values=>values.size>1)||byOperation.has('nonrecognition-declared')&&byOperation.has('recognition-declared');
   if(section.excerptsTruncated||review||conflict)for(const {row,field}of group){row[field]=null;row.stage=section.excerptsTruncated?'context-only':'conflicting-source-words';}
  }
 }
 return {schemaVersion:1,status:sections.length?'source-excerpts':'no-supported-section',symbol:evidence.securities[0],knownAt,
  publishedAt:evidence.publishedAt??null,sourceUrl:evidence.url,sourceRevisionId:evidence.sourceRevisionId,
  sections,attachmentReferences,coverage:{importedPdfPages:pages.length,bodyScope:'pdf-text-layer',visualCompleteness:'unknown',
   attachments:attachmentReferences.length?'referenced-not-resolved':'unknown',ocrPerformed:false,excerptsTruncated:truncated,
   completeSourceCoverage:false,absenceClaim:null},
  limitations:['仅列原文段落，未认证审计意见、会计期间、金额和比例','附件、扫描区域及跨文档修订链未核验','关联方字样不自动归属发行人；无对应段落不代表无披露或无风险'],...flags};
}

// Called only after the existing importer/journal has authenticated its local
// receipts. These are source-located research clues, never verified statements.
function reviewArchivedFinancialReport(evidence,{knownAt,asOf}={}){
 if(evidence?.source!=='cninfo-operator-pdf'||evidence.bodyScope!=='pdf-text-layer'||
  evidence.kind!=='original'||evidence.securities?.length!==1||typeof evidence.body!=='string'||evidence.body.length>50000)
  return {status:'not-applicable',...flags};
 const texts=evidence.body.split('\f');if(!texts.at(-1)?.trim())texts.pop();
 const options={pages:texts.map((text,i)=>({pageNumber:i+1,text,textHash:sha(text)})),
  symbol:evidence.securities[0],asOf,source:{sourceUrl:evidence.url,rawSha256:evidence.sourceRevisionId,knownAt,publicationDate:evidence.attachment?.publicationDate??null}};
 const disclosureReview=reviewDisclosureSections(evidence,{knownAt,asOf},options.pages);
 try{const result=reviewFinancialReport(options);return {status:result.rows.length?'parsed-research-clues':'no-supported-table',...result,disclosureReview};}
 catch{return {status:'unsupported-or-unbound-layout',parserVersion:'cninfo-two-column-continuation-v2',...flags,disclosureReview};}
}
module.exports.reviewArchivedFinancialReport=reviewArchivedFinancialReport;


// Read-only local document inspection. Never create a publisher URL,
// publication date, strategy feature, score, or certified operating fact.
function reviewLocalFinancialReport(parsed){
 const unknown=reason=>({status:'local-layout-review-required',reason,rows:[],disclosureReview:null,
  sourceAuthenticated:false,publicationDate:null,complete:false,...flags});
 const source=parsed?.source,pages=parsed?.pages;
 if(parsed?.status!=='text-extracted-review'||parsed.limited!==false||parsed.parserWarnings!==false||
  parsed.sourceAuthenticated!==false||parsed.canTrain!==false||parsed.canTrade!==false||parsed.canNotify!==false||
  source?.sourceKind!=='operator-local-file'||source.permissionScope!=='inspect-once'||
  source.permissionIndependentlyVerified!==false||source.sourceUrl!=null||!time(source.knownAt)||
  source.receivedAt!==source.knownAt||source.asOf!==source.knownAt||
  !['financial-report','research-report','announcement'].includes(source.documentKind)||
  !/^[a-f0-9]{64}$/.test(source.rawSha256||'')||!Array.isArray(pages)||!pages.length||pages.length>100||
  Array.from(pages,(p,i)=>!p||p.pageNumber!==i+1||typeof p.text!=='string'||p.text.length>100000||
   sha(p.text)!==p.textHash||p.status!=='extracted-text-unverified'||!p.text.trim()).some(Boolean))return unknown('incomplete-or-unbound-receipt');
 const symbols=[...new Set(localSecurityCodes(pages[0].text))];
 if(symbols.length!==1)return unknown('unbound-document-security');
 const symbol=symbols[0],asOf=source.knownAt;
 try{
  const report=extractReport({pages,source,symbol,asOf},true);
  const evidence={sourceRevisionId:source.rawSha256,url:null,securities:[symbol],receivedAt:asOf,
   publishedAt:null,attachment:{pages:pages.length}};
  return {...report,status:report.rows.length?'local-structured-clues':'local-no-supported-table',
   sourceAuthenticated:false,publicationDate:null,publishedAt:null,sourceUrl:null,
   declarationIdentityVerified:false,disclosureReview:reviewDisclosureSections(evidence,{knownAt:asOf,asOf},pages,true),
   complete:false,...flags};
 }catch{return unknown('unsupported-or-unbound-layout');}
}
module.exports.reviewLocalFinancialReport=reviewLocalFinancialReport;
