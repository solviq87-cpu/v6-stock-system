// FD142–148. Receipt time describes transport, never an exchange quote.
const dayOK=day=>typeof day==='string'&&/^\d{4}-\d\d-\d\d$/.test(day)&&
 Number.isFinite(Date.parse(day))&&new Date(day).toISOString().slice(0,10)===day;
const amounts=['rzBalance','rqBalance','totalBalance'];
const complete=x=>x?.unit==='CNY'&&!x.error&&!x.stale&&!x.simulated&&!x.mock&&!x.conflict&&
 amounts.every(k=>Number.isSafeInteger(x[k])&&x[k]>=0)&&x.rzBalance+x.rqBalance===x.totalBalance;
export function marginDisclosure(state,day,now=Date.now()){
 const m=state?.external?.items?.margin;
 if(!complete(m)||!dayOK(day)||!dayOK(m.date)||m.date>day||day>new Date(now+28800000).toISOString().slice(0,10)||Date.parse(day)-Date.parse(m.date)>7*86400000||
    !Number.isSafeInteger(m.receivedAt)||m.receivedAt>now||m.receivedAt<Date.parse(m.date+'T00:00:00+08:00')||
    m.sourceQuoteAt!==null||m.quoteAt!=null||m.partial!==false||m.scope!=='sse+szse-summary-ex-bse'||
    !['sse+szse','sse+eastmoney-szse'].includes(m.source)||typeof m.note!=='string'||!m.note.trim()||
    !['canTrade','canNotify','canTrain','verifiedLive','decisionEligible'].every(k=>m[k]===false))return null;
 const {sse,szse}=m.exchanges||{};
 if(![sse,szse].every((x,i)=>complete(x)&&x.date===m.date&&x.exchange===(i?'szse':'sse'))||
    !amounts.every(k=>sse[k]+szse[k]===m[k]))return null;
 if(m.source==='sse+eastmoney-szse'){
  const fmt=v=>(v/1e8).toFixed(2);
  const expected=m.date+' · '+(day===m.date?'':'滞后披露 · ')+'沪深两融余额 '+fmt(m.totalBalance)+
   ' 亿元（不含北交所） · 沪市 '+fmt(sse.totalBalance)+' 亿元（上交所） · 深市 '+fmt(szse.totalBalance)+' 亿元（东财转报）';
  if(m.note!==expected||sse.source!=='sse'||szse.source!=='eastmoney'||m.receivedAt!==Math.max(sse.receivedAt,szse.receivedAt))return null;
 }
 const label=m.date+' · '+(m.date<day?'滞后披露 · ':'')+'沪深两融（不含北交所）';
 return {label,details:[m.note,'融资余额 '+m.rzBalance+' 元 · 融券余额 '+m.rqBalance+' 元 · 合计 '+m.totalBalance+' 元',
  '沪深同日完整披露 · 源报价时间为空 · 日频披露，非实时行情',
  '采集 '+new Date(m.receivedAt+28800000).toISOString().slice(0,19).replace('T',' ')+' 北京时间 · 仅供查看']};
}
