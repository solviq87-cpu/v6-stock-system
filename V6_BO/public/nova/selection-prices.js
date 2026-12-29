import {h} from './ui.js';
import {fmt,sign,pct} from './market.js';
const valid=n=>Number.isFinite(n)&&n>0;
const date=t=>new Date(t+28800000).toISOString().slice(0,10);
const instant=(t,now)=>Number.isSafeInteger(t)&&t>0&&t<=now;
const signed=n=>(n>0?'+':'')+fmt(n);
const status={base:'最新价',lunch:'午间收盘',close:'最后有效收盘',expired:'报价过期',conflict:'报价冲突',unknown:'报价未知'};

// One owner publication serves every list, search and watch item. Recheck
// the clock on display even while a browser has an old generation open.
export function priceIndex(book,day,now=Date.now()){
 const index=new Map();
 for(const q of Array.isArray(book)?book:[]){
  if(!/^\d{6}$/.test(q?.code)||!q.name||!instant(q.quoteAt,now)||q.day!==date(q.quoteAt)||
     q.day>day||q.status!=='close'&&q.day!==day||!Object.hasOwn(status,q.status))continue;
  if(index.has(q.code)){
   index.set(q.code,{code:q.code,name:q.name,day:q.day,quoteAt:q.quoteAt,status:'conflict'});
   continue;
  }
  index.set(q.code,q);
 }
 return index;
}
export function priceReadout(row,index,now=Date.now()){
 const q=index.get(row.code);
 const first=row.firstEntry;
 const origin=valid(first?.price)&&instant(first.at,now)&&date(first.at)===row.day&&first.at<row.selectedAt;
 const entry=origin?first:valid(row.entry?.price)?row.entry:null;
 const result={state:'unknown',entry,after:null};
 if(!q||q.name!==row.name)return result;
 result.at=q.quoteAt;
 if(['expired','unknown','conflict'].includes(q.status))return {...result,state:q.status};
 if(q.status!=='close'&&(!Number.isSafeInteger(q.expiresAt)||q.expiresAt<=now||q.day!==date(now)))
  return {...result,state:'expired'};
 if(q.status==='close'&&q.quoteAt<Date.parse(q.day+'T15:00:00+08:00'))return result;
 if(!valid(q.price))return result;
 const {price,preClose,change,changePct}=q;
 if(change!=null||changePct!=null){
  if(!valid(preClose)||!Number.isFinite(change)||!Number.isFinite(changePct)||
    Math.abs(price-preClose-change)>1e-6||Math.abs(change/preClose*100-changePct)>.005001)
   return {...result,state:'conflict'};
 }
 const comparable=entry&&row.day<=q.day&&instant(row.selectedAt,now)&&q.quoteAt>=(origin?first.at:row.selectedAt);
 return {...result,state:q.status,price,change,changePct,after:comparable?(price/entry.price-1)*100:null};
}
export function pricePanel(row,index,stamp,historical=false){
 const {state,entry,price,at,change,changePct,after}=priceReadout(row,index);
 const direction=Number.isFinite(change)?change>0?'涨':change<0?'跌':'平':'';
 const unit=price!=null?fmt(price)+' 元':'';
 const delta=direction?direction+' '+pct(changePct)+' · '+signed(change)+' 元':'涨幅、涨跌额未知';
 const history=historical&&row.day?'历史 '+row.day+' 收盘 '+(valid(row.price)?fmt(row.price)+' 元':'未知')+
   (Number.isFinite(row.changePct)?' · 较前收 '+pct(row.changePct):''):'';
 return h('div',{class:'stock-prices',dataset:{priceState:state}},
  h('div',{class:'price-line '+sign(change)},h('strong',{},status[state]+' '+unit),h('span',{},delta)),
  h('div',{class:'small muted'},'行情时间 '+(at?stamp(at):'未知')+(state==='base'?' · 基础行情':'')),
  history&&h('div',{class:'small'},history),
  h('div',{class:'entry-line small'},h('span',{},historical?'历史观察 · 无正式入选':
   (entry?.at?'首次入选价 ':'入选价 ')+(entry?fmt(entry.price)+' 元'+(Number.isFinite(entry.changePct)?'（'+pct(entry.changePct)+'）':''):'未知')),
   !historical&&h('span',{class:sign(after)},'入选后 '+(after==null?'待核实':pct(after)))),
  entry?.at&&h('div',{class:'small muted'},'首次入池 '+stamp(entry.at)));
}
