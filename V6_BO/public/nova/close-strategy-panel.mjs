import {sameSessionArchive,closeVolumeReceipt} from './stock-close-binding.mjs';
import {strategy36View} from './muse-wiring-batch10.mjs';
import {validTurnoverCheck,payloadRejection,isStrictDateString} from './muse-wiring-state.mjs';
import {h,button} from './ui.js';

function display(v){
 if(Array.isArray(v))return v.map(display).join('、');
 if(typeof v==='string'||typeof v==='number'&&Number.isFinite(v))return String(v);
 if(typeof v==='boolean')return v?'是':'否';
 return '待核';
}
function time(v){
 return Number.isSafeInteger(v)&&v>0&&v<=Date.now()
  ?new Date(v).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}):'待核';
}
export function historyReview(history){
 if(!history)return [];
 const w=history.reviewWindow;
 return ['未复权日线 · '+history.provider+' · '+history.bars+' 根 · 接收 '+time(history.receivedAt)+
   (w?' · '+w.lastMissing+' 缺档，排除此前 '+w.excluded+' 根，仅用 '+w.start+' 至 '+w.end+' 连续日线':'')+' · '+history.hash,
   ...(history.volumeProof?['收盘成交量 · '+({sina:'新浪',eastmoney:'东方财富',tencent:'腾讯'})[history.provider]+
    ' '+history.volumeProof.shares+' 股 · 同花顺 '+history.volumeProof.historyShares+' 股 · 腾讯 '+
    (history.volumeProof.lots!=null?history.volumeProof.lots+' 手（整手精度）':history.volumeProof.quoteShares+' 股')]:[])];
}
export function turnoverReview(m){
 const w=m?.turnoverCheck;
 return w?['换手率核对 · 腾讯 '+w.quoteTurnover+'% · 同花顺 '+w.historyTurnover+'% · 新浪 '+w.sinaTurnover+
  '% · 扫描取'+(w.selectedSource==='ths'?'同花顺':'腾讯')+' '+w.turnover+'% · 策略换手率未判定 · 新浪接收 '+time(w.receivedAt)+' · '+w.rawHash]:[];
}
export function verifiedCloseRules(data,code,date){
 if(!/^\d{6}$/.test(code)||!isStrictDateString(date)||payloadRejection(data))return null;
 const view=strategy36View(data,{code,date});
 if(view.state!=='ready'||view.evaluations.length!==36||view.catalogCount!==36)return null;
 const m=data.result?.evidence,w=m?.turnoverCheck;
 if(m?.receiptBasis==='same-day-close-archive'&&(!sameSessionArchive(m,date)||
    m.code!==code||m.tradeDate!==date||m.source!=='tencent'||m.scope!=='market-close'||
    m.retrospective!==true||m.canNotify!==false||m.canTrade!==false||m.canTrain!==false||
    !/^[a-f0-9]{24}$/.test(data.closeSnapshotId)||m.closeSnapshotId!==data.closeSnapshotId||
    m.quoteRecordId!==data.result.quoteRecordId||m.checkedAt>data.result.asOf))return null;
 if(w!=null&&(!validTurnoverCheck(w,code,date,m.availableAt)||m.code!==code||m.tradeDate!==date||
    m.delayedReceipt!==true||m.availableAt!==Math.max(m.receivedAt,m.historyReceivedAt,w.receivedAt)||m.availableAt>data.result.asOf||
    m.turnover!==w.quoteTurnover||m.turnoverStatus!=='different'||m.turnoverPct!==null||
    view.evaluations.some(e=>e.checks.some(c=>c.field==='turnoverPct'&&c.value!=null))))return null;
 const history=data.result?.originalHistory,windowInfo=history?.reviewWindow;
 if(history!=null&&(!['tencent','sina','eastmoney'].includes(history.provider)||history.priceBasis!=='unadjusted'||
    !/^[a-f0-9]{64}$/.test(history.hash)||!Number.isSafeInteger(history.bars)||history.bars<1||history.bars>500||
    time(history.receivedAt)==='待核'||history.receivedAt>data.result.asOf))return null;
 const proof=history?.volumeProof;
 if(history&&['rounded-lots','within-three-lots'].includes(m?.volumeComparison)&&!proof)return null;
 if(proof!=null&&(!m||proof.source!==history.provider||proof.confirmation!=='ths'||
    proof.quoteSource!=='tencent'||m.source!=='tencent'||m.historySource!=='ths'||!closeVolumeReceipt(m)||
    !/^[a-f0-9]{24}$/.test(data.closeSnapshotId)||data.closeSnapshotId!==m.closeSnapshotId||
    !Number.isSafeInteger(proof.shares)||proof.shares<=0||proof.historyShares!==m.historyVolumeShares||
    proof.decisionStable!==true||proof.historyDifferenceShares!==Math.abs(proof.shares-proof.historyShares)||
    proof.quoteDifferenceShares!==Math.abs(proof.shares-m.volumeShares)||
    (proof.lots==null?proof.quoteShares!==m.volumeShares:
      !Number.isSafeInteger(proof.lots)||proof.lots<=0||proof.lots*100!==m.volumeShares)||
    !Number.isFinite(m.historyAmountYuan)||m.historyAmountYuan<=0||m.amountUnit!=='CNY'||
    Math.round(m.historyAmountYuan/10000)*10000!==m.amountYuan))return null;
 if(windowInfo!=null&&(!isStrictDateString(windowInfo.start)||!isStrictDateString(windowInfo.lastMissing)||
    windowInfo.end!==date||windowInfo.start>date||windowInfo.lastMissing>=windowInfo.start||
    !Number.isSafeInteger(windowInfo.excluded)||windowInfo.excluded<1||windowInfo.excluded+history.bars>500))return null;
 const ids=new Set(view.catalog.map(s=>s.id));
 if(ids.size!==36||view.evaluations.some(e=>!e.id||!ids.delete(e.id)))return null;
 for(const e of view.evaluations){
  for(const c of e.checks){
   const ev=c.evidence;
   if(ev?.code!=null&&ev.code!==code)return null;
   if(c.value!=null&&(!ev?.source||!ev.evidenceId||ev.unit!==c.unit||
    time(ev.observedAt)==='待核'||time(ev.availableAt)==='待核'||ev.observedAt>ev.availableAt))return null;
  }
 }
 return view;
}
export function appendCloseStrategies(host,{code,date,read,current,snapshot,quoteRecordId}){
 const output=h('div',{'aria-live':'polite'});
 const load=button('复核 '+date+' 的 36 条规则',async()=>{
  if(!current()||load.disabled)return;
  load.disabled=true;
  output.textContent='正在核对收盘档案…';
  try{
   const data=await read('/api/research/strategy36?'+new URLSearchParams({symbol:code,date,...(snapshot?{snapshot}:{})}));
   if(!current())return;
   if(snapshot&&(data.closeSnapshotId!==snapshot||!quoteRecordId||data.result?.quoteRecordId!==quoteRecordId)){
    output.textContent='行情批次或原始报价记录不一致，请从候选池重新选择。';return;
   }
   const view=verifiedCloseRules(data,code,date);
   if(!view){output.textContent='证券、日期、规则或证据不一致，未采用本次结果。';return;}
   const n=view.counts,d=data.result.disclosure,cash=data.result.cashCents;
   const free=view.evaluations.find(e=>e.id==='cashflow')?.checks.find(c=>c.field==='freeCashflow');
   if(cash&&(!Array.isArray(cash)||cash.length!==2||!cash.every(Number.isSafeInteger)||cash[1]<0||
      free?.unit!=='CNY'||free.value!==(cash[0]-cash[1])/100)){
    output.textContent='现金流与原始分项不一致，未采用本次结果。';return;
   }
   output.replaceChildren(h('p',{},code+' · '+date+' 收盘复核 · 证据不足 '+n.insufficient+' · 未命中 '+n.notMatched+
    ' · 研究候选 '+n.researchCandidate+' · 仅供复盘，不用于交易'),
    ...[...historyReview(data.result.originalHistory),...turnoverReview(data.result.evidence)].map(line=>h('p',{style:'overflow-wrap:anywhere'},line)),
    ...(d?[h('p',{},'东方财富财报 · 报告期 '+d.reportDate+' · 公告 '+d.publicationDate+' · 更新 '+d.updatedDate+' · 接收 '+time(d.availableAt))]:[]),
    ...(cash?[h('p',{},'经营现金净额 '+(cash[0]/100).toFixed(2)+' 元 − 长期资产购建支出 '+(cash[1]/100).toFixed(2)+' 元 = 自由现金流 '+free.value.toFixed(2)+' 元')]:[]),
    ...view.evaluations.map(e=>h('details',{'data-rule':e.id},
     h('summary',{},e.name+' · '+e.label),
     e.checks.map(c=>h('p',{},c.field+' · 观察 '+display(c.value)+' '+display(c.unit)+' · 阈值 '+display(c.op)+' '+display(c.threshold)+
       ' · '+(c.pass===true?'符合':c.pass===false?'不符合':'未判定')+' · '+(c.reason||'')+
       ' · 来源 '+display(c.evidence?.source)+' · 观察时点 '+time(c.evidence?.observedAt)+' · 可知 '+time(c.evidence?.availableAt)+
       ' · 证据 '+display(c.evidence?.evidenceId)+' · 失效条件 '+display(c.invalidation))),
     !e.checks.length?h('p',{},'缺少逐项证据'):null)));
  }catch(error){
   if(current())output.textContent=error.status===422?'缺少同日定稿日线或量价凭据。':'读取失败，请重新核对登录和数据状态。';
  }finally{load.disabled=false;}
 });
 host.append(load,output);
}
