import {observationSimulated,payloadRejection} from './muse-wiring-state.mjs';

// A simulated account, a selectable example book, and a bibliographic URL
// are different from a fabricated response. Match only native identifiers.
// The application still receives the unmodified response, including risks.
export function cardReadIssue(path,raw){
 const failure=payloadRejection(raw);
 if(failure||!observationSimulated(path,raw))return failure;
 const blocked='检测到模拟或测试标记';
 if(raw?.ok!==true)return blocked;
 let evidence=raw;
 if(path==='/api/paper/ledger'&&raw.paper){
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
