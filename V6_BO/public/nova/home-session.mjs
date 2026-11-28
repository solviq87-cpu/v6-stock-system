// FAYO 配套02 预研候选。仅选择现有首页展示顺序，不产生行情、交易权限或交易指令。
// Use the existing closeSessionDay(state) result as closedDay at the integration site.
const OFFSET=28800000;
const time=x=>Number.isSafeInteger(x)&&x>0&&x<8e15;
function dayOf(value){
 if(typeof value!=='string')return null;
 const d=value.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');
 const t=Date.parse(d+'T00:00:00Z');
 return /^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===d?d:null;
}
const local=t=>new Date(t+OFFSET);
const localDay=t=>local(t).toISOString().slice(0,10);
const minute=t=>local(t).getUTCHours()*60+local(t).getUTCMinutes();
// Compatibility: mode stays in auction/market/pause/close, so the existing opportunity tab order still works.
export function projectHomeSession(state={}, {now=Date.now(),closedDay=null}={}){
 const clock=state?.marketClock;
 const inputDay=dayOf(clock?.day), archived=dayOf(closedDay);
 const invalid={day:null,sessionDay:null,dataDay:null,phase:'unknown',mode:'close',label:'交易时段待核验',observedAt:null,historical:true};
 if(!time(now))return invalid;
 const today=localDay(now),m=minute(now),weekend=[0,6].includes(local(now).getUTCDay());
 // Keep the original snapshot scope separate from the current calendar label.
 const dataDay=archived&&archived<=today?archived:inputDay&&inputDay<=today?inputDay:null;
 const observedAt=time(state?.now)&&state.now<=now?state.now:null;
 const result=(phase,mode,label,sessionDay=null)=>({day:dataDay,sessionDay,dataDay,phase,mode,label,observedAt,
  historical:Boolean(archived||state?.isSnapshot||state?.dashboard?.isSnapshot||dataDay!==today||!['auction','morning','afternoon'].includes(phase))});
 const unknown=()=>result('unknown','close','交易时段待核验');
 if(!clock||typeof clock.trading!=='boolean'||inputDay===null||inputDay>today||closedDay!=null&&(!archived||archived>today)||
    state?.now!=null&&!observedAt||typeof state?.trading==='boolean'&&clock.trading!==state.trading)return unknown();
 const next=time(clock.nextOpenAt)&&clock.nextOpenAt>now?clock.nextOpenAt:null;
 const nextDay=next?localDay(next):null;
 if(clock.trading){
  if(weekend||inputDay!==today||archived||state?.isSnapshot===true||state?.dashboard?.isSnapshot===true||!observedAt||localDay(observedAt)!==today)return unknown();
  // A stale observation from another phase cannot become evidence for this phase.
  const same=(start,end)=>m>=start&&m<end&&minute(observedAt)>=start&&minute(observedAt)<end;
  if(same(555,570))return result('auction','auction','集合竞价',today);
  if(same(570,690))return result('morning','market','上午盘中',today);
  // The original server treats the entire 11:30 minute as trading. This is
  // a presentation boundary only; do not give a client execution permission.
  if(m===690&&minute(observedAt)>=570&&minute(observedAt)<=690)return result('morning-close','pause','上午收盘 · 等待午休确认',today);
  if(same(780,900))return result('afternoon','market','下午盘中',today);
  return unknown();
 }
 if(weekend&&nextDay&&nextDay>today)return result('weekend','close','周末休市');
 // No exchange calendar is inferred from weekday alone. Use the server's next open evidence.
 if(!weekend&&nextDay===today&&m<555&&minute(next)>=555&&minute(next)<=570)return result('premarket','close','盘前研究',today);
 // A server can report the pre-open waiting window as closed until 09:30.
 if(!weekend&&nextDay===today&&m>=555&&m<570&&minute(next)>=555&&minute(next)<=570)return result('auction-wait','close','开盘前等待确认',today);
 if(!weekend&&inputDay===today&&nextDay===today&&m>=690&&m<780&&minute(next)===780)return result('lunch','pause','午间休市',today);
 if(!weekend&&inputDay===today&&m>=900&&archived===today)return result('after-close','close','收盘后复盘',today);
 if(!weekend&&nextDay&&nextDay>today&&(inputDay<today||archived&&archived<today))return result('closed','close','非交易日 · 休市研究');
 if(archived)return result('snapshot','close','历史收盘快照');
 return unknown();
}
