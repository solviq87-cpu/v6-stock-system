// Read-only presentation of existing account responses. No writes, no derived
// trading authority, and no replacement of missing accounting data with zero.
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
export function accountRows(value,{keyed=false}={}){
 const rows=Array.isArray(value)?value:keyed&&record(value)?Object.values(value):null;
 return rows&&rows.every(record)?rows:null;
}
export function accountAudit(account,totals){
 // Modern authoritative accounting must win even when its status is unknown.
 if(Object.hasOwn(account,'accounting')||Object.hasOwn(totals,'auditStatus')){
  return totals.auditStatus==='passed'?'已核对':totals.auditStatus==='replica'?'副本 · 主实例为准':totals.auditStatus==='incomplete'?'对账证据不完整':'待核验';
 }
 return account.reconciliation?.ok===true||account.audit?.ok===true?'已核对':'待核验';
}
export function ledgerReadout(value){
 const account=record(value)?value:{};
 const modern=Object.hasOwn(account,'accounting');
 const totals=modern?(record(account.accounting)?account.accounting:{}):
  [account.summary,account.balance,account].find(record);
 const positions=accountRows(modern?totals.positions:Object.hasOwn(totals,'positions')?totals.positions:account.positions,{keyed:!modern});
 const events=accountRows(modern||Object.hasOwn(account,'events')?account.events:Object.hasOwn(account,'ledger')?account.ledger:account.trades);
 return {totals,positions,events,audit:accountAudit(account,totals)};
}
export function accountOverview(paper){
 if(paper?.hidden===true)return {pool:null,pre:null,hidden:true};
 return {pool:record(paper?.pool)?paper.pool:null,pre:record(paper?.pre)?paper.pre:null,hidden:false};
}
