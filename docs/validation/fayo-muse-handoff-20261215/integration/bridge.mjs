// Pass the existing Nova client and its official projection functions.
// This module does no work on import. Call saveAssistant only after user confirmation.
const pools=Object.freeze({quant:'quant-picks',auction:'auction-resonance',intraday:'intraday-strong',
  wash:'wash-trend',preseal:'preseal',shortline:'shortline',matches:'v6/matches'});
const object=x=>x!==null && typeof x==='object' && !Array.isArray(x);
function requireShape(ok){if(!ok)throw Object.assign(Error('返回结构与接口契约不符'),{code:'INVALID_SHAPE'});}
const numeric=n=>Number.isFinite(n)?n:null;
const time=t=>Number.isSafeInteger(t)&&t>0&&t<8e15?t:null;
function envelope(data,sourceAt=null,status='ok',note=null){
  return {data,sourceAt:time(sourceAt),receivedAt:Date.now(),status,note};
}
export function windowsByDay(row){
  requireShape(Array.isArray(row?.windows));
  const byDay=new Map();
  for(const w of row.windows){
    const n=w?.days??w?.horizonDays;
    requireShape(Number.isSafeInteger(n)&&n>0&&!byDay.has(n)&&typeof w.status==='string');
    const changePct=w.status==='observed'?numeric(w.changePct):null;
    if(w.status==='observed')requireShape(changePct!==null);
    byDay.set(n,{...w,changePct});
  }
  return Object.fromEntries(byDay);
}
export function createBridge({api,assertAuthoritySnapshot,projectPushLogReadout}){
  const read=(path,signal)=>api(path,{signal});
  return Object.freeze({
    async market(signal){
      const s=assertAuthoritySnapshot(await read('/api/state',signal));
      requireShape(s.snapshotSchemaVersion===1 && object(s.dashboard));
      return envelope(s,s.dashboard.observedAt,s.snapshotRetained||s.isSnapshot?'snapshot':'ok');
    },
    async pool(key,{cursor,signal}={}){
      requireShape(Object.hasOwn(pools,key)&&(!cursor||key==='matches'));
      const page=await read('/api/'+pools[key]+(cursor?'?cursor='+encodeURIComponent(cursor):''),signal);
      if(page.status==='computing')return envelope(null,page.asOf,'computing',page.note);
      if(page.freezeUnavailable||page.error||/^计算失败/.test(page.note??'')||
          (key==='preseal'&&page.sealedN==null&&page.items?.length===0))return envelope(null,null,'unavailable',page.note);
      const rows=key==='shortline'?page.candidates:page.items;
      requireShape(Array.isArray(rows));
      return envelope({page,rows},page.asOf,page.stale?'stale':page.snapshotRetained||page.isSnapshot?'snapshot':rows.length?'ok':'empty',page.note);
    },
    async risk(signal){
      const r=await read('/api/holdings?view=declared',signal);
      requireShape(Array.isArray(r.items)&&object(r.summary)&&object(r.cfg));
      return envelope({items:r.items,valuationStatus:r.valuationStatus??null,capital:numeric(r.summary.capital),positionPct:numeric(r.summary.positionPct),
        maxPosPct:numeric(r.cfg.maxPosPct),recordKind:r.recordKind,brokerVerified:r.brokerVerified===true},r.time);
    },
    async review(day,signal){
      if(day!=null){
        requireShape(typeof day==='string');
        day=day.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');
        requireShape(/^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day))&&new Date(day).toISOString().slice(0,10)===day);
      }
      const {result}=await read('/api/decision-center/pick-review'+(day?'?day='+encodeURIComponent(day):''),signal);
      requireShape(Array.isArray(result?.rows));
      return envelope({...result,rows:result.rows.map(row=>({...row,byDay:windowsByDay(row)}))},result.asOf,result.rows.length?'ok':'empty');
    },
    async pushLog(signal){
      const v=await read('/api/push-log',signal);
      requireShape(Array.isArray(v.log));
      return envelope({logs:v.log.map(row=>({row,receipt:projectPushLogReadout(row)})),count:v.count,shown:v.shown},
        null,v.log.length?'ok':'empty');
    },
    async templates(signal){
      const r=await read('/api/research/evidence-workbench?mode=templates',signal);
      requireShape(r?.ok===true&&r.result!=null);
      return envelope(r.result);
    },
    async assistant(signal){
      const v=await read('/api/config',signal);
      requireShape(object(v.investmentAssistant)&&Number.isSafeInteger(v.revision));
      return envelope({prefs:v.investmentAssistant,writable:v.writable===true,revision:v.revision});
    },
    async saveAssistant(draft,expectedRevision,signal){
      const fields=['enabled','minimumPriority','categories','quietHours','maxOrdinaryPerDay','cooldownMinutes','mode'];
      requireShape(object(draft)&&Object.keys(draft).length>0&&Object.keys(draft).every(k=>fields.includes(k))&&
        Number.isSafeInteger(expectedRevision)&&expectedRevision>=0);
      const r=await api('/api/config',{method:'POST',body:{investmentAssistant:draft,expectedRevision},signal});
      requireShape(r?.ok===true&&Number.isSafeInteger(r.revision)&&r.revision>expectedRevision&&object(r.investmentAssistant));
      return envelope({revision:r.revision,prefs:r.investmentAssistant});
    }
  });
}
