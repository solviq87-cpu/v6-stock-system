import {readExecutionReport,readExecutionReportHistory} from './execution-evidence.mjs';
import {observationSimulated,payloadRejection,receiptOk} from './muse-wiring-state.mjs';

// The API client rejects business failures before the audit sees the payload.
// Only name a known condition for the requested scope. Never print server text.
export function cardReadFailure(path,error,code,date,received){
 const {status,body}=error;
 // A successful response was rejected by a local identity, schema or
 // consistency check. Preserve the diagnostic contract for offline audits.
 if(!status&&received)return {failure:'local-evidence-rejected',reason:'回包未通过 · 已收到响应，未通过本地证据核验'};
 const prefix=status===200?'业务条件未满足':status?'HTTP '+Number(status):
  '请求失败或超时';
 if(receiptOk(body)!==false)return {reason:prefix};
 if(status===200&&path==='/api/auction-review'&&date&&body.status==='archive-unavailable'&&
    body.code===code&&body.date===date.replaceAll('-',''))
  return {reason:prefix+' · '+code+' 在 '+date+' 缺少竞价信号留档，不能判定是否入选'};
 if(status===200&&path==='/api/reference-indexes'&&body.source==='tencent-qt'&&
    body.canTrade===false&&body.verifiedLive===false&&body.items&&typeof body.items==='object'&&!Array.isArray(body.items)&&Object.keys(body.items).length===0)
  return {reason:prefix+' · 指数原始身份、价格或日期无法核实'};
 if(status===503&&path==='/api/close-review-evidence'&&date&&body.error==='公开渠道尚未返回这一天的收盘回执')
  return {reason:prefix+' · '+date+' 缺少收盘回执，暂不能核对两池'};
 return {reason:prefix};
}

// A simulated account, a selectable example book, and a bibliographic URL
// are different from a fabricated response. Match only native identifiers.
// The application still receives the unmodified response, including risks.
export function cardReadIssue(path,raw){
 const failure=payloadRejection(raw);
 if(failure||!observationSimulated(path,raw))return failure;
 const blocked='检测到模拟或测试标记';
 if(raw?.ok!==true)return blocked;
 let evidence=raw;
 if(['/api/paper/execution-report','/api/paper/execution-score'].includes(path)){
  const context={role:'edit',day:raw.day};
  const saved=readExecutionReport(raw.dailyReport,context),r=saved.report,h=readExecutionReportHistory(raw.reportHistory,context);
  if(saved.status!=='observed'||h.status!=='observed')return blocked;
  const receipt=Array.isArray(h?.versions)&&h.versions.find(v=>v?.reportVersion===saved?.reportVersion);
  if(saved?.status!=='observed'||!/^\d{4}-\d{2}-\d{2}$/.test(raw.day)||
     r?.protocol!=='paper-execution-daily-report-v1'||r.ruleVersion!=='original-paper-score-v1'||r.account!=='pool'||
     ![r,saved].every(x=>x.researchOnly===true&&x.canTrade===false&&x.canNotify===false&&x.accountMutated===false&&x.day===raw.day)||
     ![saved.reportHash,saved.inputFingerprint].every(x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x))||
     !Number.isSafeInteger(saved.recordedAt)||saved.recordedAt>Date.now()||h?.day!==raw.day||
     receipt?.reportHash!==saved.reportHash||receipt.inputFingerprint!==r.inputFingerprint||
     receipt.recordedAt!==saved.recordedAt||saved.inputFingerprint!==r.inputFingerprint||
     r.score?.day!==raw.day||r.score.closed!==true||r.dayActivity?.mode!=='original-paper-day-activity-v1'||
     r.planSettlements?.mode!=='original-paper-plan-settlements-v1'||
     r.sources?.conditionalOrders?.source!=='original-paper-conditional-orders'||
     r.sources.ledger?.source!=='original-paper-ledger')return blocked;
  if(path.endsWith('-score')&&![raw.paper?.pool,raw.paper?.pre].every(x=>x?.day===raw.day&&Array.isArray(x.rows)))return blocked;
  // Remove only these four verified producer identifiers for marker detection.
  // The complete response remains visible, including any insufficient evidence.
  const {mode:activity,...dayActivity}=r.dayActivity,{mode:settlement,...planSettlements}=r.planSettlements;
  const {source:orders,...conditionalOrders}=r.sources.conditionalOrders,{source:book,...ledger}=r.sources.ledger;
  evidence={...raw,dailyReport:{...saved,report:{...r,dayActivity,planSettlements,sources:{...r.sources,conditionalOrders,ledger}}}};
 }else if(path==='/api/paper/ledger'&&raw.paper){
  const paper={...raw.paper};
  for(const id of ['pool','pre']){
   const account=paper[id];
   if(account?.accountId!==id||account.mode!=='authoritative-paper-readonly-projection'||
     account.schemaVersion!==1||account.authoritative!==true||account.paperOnly!==true||
     account.brokerConnected!==false||account.canSubmitOrders!==false||account.canCancelOrders!==false||
     account.accounting?.auditStatus!=='passed'||account.accounting.cashEvidence?.status!=='reconciled'||
     account.accounting.cashEvidence.accountId!==id)return blocked;
   const {mode,...records}=account;
   paper[id]=records;
  }
  evidence={...raw,paper};
 }else if(path==='/api/research/news-evidence'){
  const p=raw.result,a=p?.attention;
  if(p?.mode!=='news-evidence-readonly'||p.readonly!==true||a?.mode!=='news-attention-local-journal'||
    a.schemaVersion!==1||a.researchOnly!==true||![p,a].every(x=>x.canTrain===false&&x.canTrade===false&&x.canNotify===false))return blocked;
  const {mode,...attention}=a;
  evidence={...raw,result:{...p,attention}};
 }else if(path==='/api/research/agent-status'&&Array.isArray(raw.catalog)){
  const catalog=raw.catalog.map(x=>{
   if(x?.id!=='amihud_illiq20_rmb'||x.version!=='1.0.0'||x.source!=='https://archive.nyu.edu/handle/2451/26706')return x;
   const {source,...record}=x;
   return record;
  });
  evidence={...raw,catalog};
 }else if(path==='/api/research/shortline'){
  const state=raw.state;
  if(state?.scope!=='live'||state.book?.id!=='main'||state.researchOnly!==true||state.canTrade!==false||
    state.canNotify!==false||!Array.isArray(state.books)||state.books.length!==2)return blocked;
  const books=state.books.filter(x=>!(x?.id==='demo'&&x.name==='演示库'&&Object.keys(x).length===2));
  if(books.length!==1||books[0]?.id!==state.book.id||books[0].name!==state.book.name)return blocked;
  evidence={...raw,state:{...state,books}};
 }
 return observationSimulated(path,evidence)?blocked:null;
}

// For C01/C12 audit only. The request governor counts earlier transport
// failures, even when the current diagnostic read succeeds. Keep every value,
// including failures. The native panels still receive the original JSON.
export function diagnosticAuditReadout(raw){
 const rows=raw?.backoff?.marketRequests;
 if(raw?.ok!==true||!Array.isArray(rows)||!Number.isSafeInteger(raw.at)||
    raw.at<=0||raw.at>8640000000000000||new Date(raw.at).toISOString()!==raw.ts)return raw;
 const rename=(record,names)=>{
  if(!record||typeof record!=='object'||Array.isArray(record))return record;
  const out={...record};
  for(const [key,name] of Object.entries(names)){
   const n=record[key];
   if(!Number.isSafeInteger(n)||n<0||Object.hasOwn(record,name)||
      (key==='lastFailureStatus'&&n>599))continue;
   out[name]=n;
   delete out[key];
  }
  return out;
 };
 const marketRequests=rows.map(row=>{
  const m=row?.measurement;
  if(m?.scope!=='this-governor-instance-since-start'||m.provider!==row.provider||
     !['eastmoney','tencent','sina','ths'].includes(m.provider)||
     m.businessSuccessObserved!==false||m.providerEntitlementVerified!==false)return row;
  const next=rename(m,{rejectedBeforeStart:'beforeStartCount',rejectedAfterStart:'afterStartCount'});
  for(const k of ['circuit','historyCircuit'])if(m[k])next[k]=rename(m[k],{lastFailureStatus:'previousHttp'});
  if(m.transports&&typeof m.transports==='object'&&!Array.isArray(m.transports)){
   next.transports={...m.transports};
   for(const k of ['node-https','curl'])if(m.transports[k])
    next.transports[k]=rename(m.transports[k],{rejectedTasks:'unsuccessfulTasks'});
  }
  return {...row,measurement:next};
 });
 return {...raw,backoff:{...raw.backoff,marketRequests}};
}
