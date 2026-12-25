// Same calendar period and index checks as compareArchivedMonths.
// Only secondary-market turnover can be inferred from these reports.
export function monthlyFacts(report,now=Date.now()){
 if(report?.mode!=='capital-policy-readout-v1'||!['available','partial'].includes(report.archiveStatus)||
    report.canNotify!==false||report.canTrade!==false||report.researchOnly!==true||
    !Number.isSafeInteger(report.asOf)||report.asOf>now||!Array.isArray(report.monthly))return [];
 const months=report.monthly.filter(m=>/^20\d{2}-(0[1-9]|1[0-2])$/.test(m?.month)&&
  /^W\d{21}\.html$/.test(m.documentId)&&/^[0-9a-f]{64}$/.test(m.archiveHash)&&
  Number.isSafeInteger(m.availableAt)&&m.availableAt>0&&m.availableAt<=report.asOf&&Array.isArray(m.records))
  .sort((a,b)=>a.month.localeCompare(b.month));
 if(months.length<2||new Set(months.map(m=>m.month)).size!==months.length)return [];
 const [prev,last]=months.slice(-2);
 const monthNo=m=>Number(m.month.slice(0,4))*12+Number(m.month.slice(5));
 if(monthNo(last)!==monthNo(prev)+1||last.documentId===prev.documentId||last.archiveHash===prev.archiveHash)return [];
 const facts=[];
 for(const r of last.records){
  if(!/^\d{6}$/.test(r?.symbol)||!r.index||!Number.isFinite(r.turnoverWan)||r.turnoverWan<0||
    last.records.filter(x=>x?.symbol===r.symbol).length!==1)continue;
  const rows=prev.records.filter(x=>x?.symbol===r.symbol),old=rows[0];
  if(rows.length!==1||old.index!==r.index||!Number.isFinite(old.turnoverWan)||old.turnoverWan<=0)continue;
  facts.push(r.symbol+' · '+prev.month+' 成交 '+old.turnoverWan+' 万元 · '+last.month+' 成交 '+r.turnoverWan+
    ' 万元 · 环比 '+((r.turnoverWan/old.turnoverWan-1)*100).toFixed(2)+'%');
 }
 return facts;
}
