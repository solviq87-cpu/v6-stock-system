// 接管C类第二批隔离模块（02/03/04/05/08/10，共55编号）
// 纯函数、无副作用、不发通知不写池；缺失三态 unknown，不显零不造数。
// batch28a：导出常量深冻结，外部 push 不得污染编号台账（状态污染）。
export const BATCH2_IDS = Object.freeze({
  m02:["15.a","15.b","18.a","RT016"],
  m03:["RT003","RT019","RT049","RT105","MD29","MD30","SYS08","SYS37","SYS42","EV04","FLOW01","FLOW03"],
  m04:["17.a","27.a","28.a","31.a","31.b","32.j","FN090","FN115","RT088","SYS05","SYS06","STR01","STR05","EV01","FLOW02"],
  m05:["RT072","RT077","MD19","MD20","MD21","MD23","MD24","MD33","FLOW04","FLOW05"],
  m08:["C07","C25","RT094","RT103","SYS14","SYS23","SYS24","FLOW07","FLOW08"],
  m10:["UI06","UI12","UI13","ACT14","ACT15"],
});
for (const v of Object.values(BATCH2_IDS)) Object.freeze(v);
import {payloadRejection,simulatedMarker,isNegativeBasisText,rowRejection,todayShanghai,unboxPolicyPrimitive} from './muse-wiring-state.mjs';
const fin=v=>typeof v==="number"&&Number.isFinite(v);
const code6=c=>typeof c==="string"&&/^\d{6}$/.test(c); // batch25a 数字代码不判规范形
// 02 异动去重+时效
export function dedupeMoves(rows=[],now=Date.now()){
  if(!Array.isArray(rows)||!Number.isFinite(now)||now<=0)return[]; // batch89: now 非法时未来异动此前保留
  const seen=new Map();
  for(const r of rows){ if(!code6(r?.code)||typeof r?.type!=="string"||!r.type.trim()||simulatedMarker(r)||rowRejection(r)) continue;
    // batch28a：ruleVersion/window 对象形不得 String() 碰撞合并不同
    // 版本（[object Object]），非标量版本行不可靠去重直接剔除；
    // at 只认 number/可解析字符串，BigInt/布尔/对象不保留。
    const verOk=v=>v==null||typeof v==="string"||(typeof v==="number"&&Number.isFinite(v));
    if(!verOk(r.ruleVersion)||!verOk(r.window))continue;
    if(typeof r.at!=="number"&&typeof r.at!=="string")continue;
    const k=`${r.code}|${r.type}|${r.ruleVersion??""}|${r.window??""}`;
    const prev=seen.get(k);
    const ts=typeof r.at==="number"?r.at:Date.parse(r.at);
    // batch24a M3：未来异动不胜出/不保留（与 radarEvents 未来降级同口径）
    if(!Number.isFinite(ts)||ts<=0||ts>now)continue; // batch89: at=0/负时点不保留
    if(!prev||ts>prev._ts)seen.set(k,{...r,_ts:ts});
  }
  return [...seen.values()].map(({_ts,...r})=>r);
}
export function moveFreshness(at,now,limitMs=60000){
  if(!Number.isFinite(limitMs)||limitMs<0) return "unknown";
  // batch89: 2026-02-30 被 Date.parse 滚动到 3 月此前判 fresh,严格日历校验
  const strict=v=>{if(typeof v!=="string")return NaN;
    const m=v.match(/^(\d{4})-(\d{2})-(\d{2})/);if(!m)return Date.parse(v);
    const d=new Date(Date.UTC(+m[1],+m[2]-1,+m[3]));
    return d.toISOString().slice(0,10)===`${m[1]}-${m[2]}-${m[3]}`?Date.parse(v):NaN;};
  const a=strict(at),n=strict(now);
  if(!Number.isFinite(a)||!Number.isFinite(n)) return "unknown";
  if(a>n) return "future";
  return n-a<=limitMs?"fresh":"stale";
}
// 03 池状态
export function poolState(p){
  if(!p||typeof p!=="object") return {state:"unknown",count:null};
  if(simulatedMarker(p)) return {state:"simulated",count:null};
  const rej=payloadRejection(p);
  if(rej) return {state:rej,count:null};
  if(p.freezeUnavailable||p.unavailable||Object.is(p.ready, false)) return {state:"unavailable",count:null};
  if(p.notRun) return {state:"notRun",count:null};
  if(!Array.isArray(p.rows)) return {state:"unknown",count:null};
  // batch24a M3：带 code 但非六位规范形（sh600000 等）行不计 hit，
  // 防 hit/count 与 codes[] 自相矛盾；无 code 业务行口径不变。
  const good=p.rows.filter(r=>r&&typeof r==='object'&&!simulatedMarker(r)&&!rowRejection(r)&&
    (r.code==null||code6(r.code)));
  if(p.rows.length&&!good.length) return {state:"rejected",count:null};
  // batch89: 同 code 重复行此前 count=3 而 codes 仅 1,计数与代码集矛盾
  const codes=[...new Set(good.map(r=>r?.code).filter(code6))];
  const count=codes.length+good.filter(r=>r.code==null).length;
  return {state:count?"hit":"zeroHit",count,codes};
}
// 04 三态证据判定
export function judgeEvidence(items=[]){
  if(!Array.isArray(items))return[];
  return items.map(it=>{
    if(it&&typeof it==='object'&&(payloadRejection(it)||simulatedMarker(it))) return {id:it?.id??null,status:"unknown",value:null,reason:"payload-rejected-or-simulated"};
    // batch26a：basis/evidence/source 对象形否定依据（{note:'无证据'}）
    // 与字符串形同口径 unknown，不因包装形态判 hit
    const negBasis=(v,d=0)=>d>4?true:typeof v==='string'?isNegativeBasisText(v)
      :Array.isArray(v)?v.some(x=>negBasis(x,d+1))
      :v instanceof Map?[...v.values()].some(x=>negBasis(x,d+1))
      :v instanceof Set?[...v].some(x=>negBasis(x,d+1))
      :v&&typeof v==='object'?['note','reason','text','description','verdict','detail']
        .some(k=>negBasis(v[k],d+1)):false;
    if(it&&typeof it==='object'&&[it.basis,it.evidence,it.source].some(v=>negBasis(v)))
      return {id:it?.id??null,status:"unknown",value:null,reason:"basis-negative"};
    if(!fin(it?.value)||!fin(it?.threshold)) return {id:it?.id??null,status:"unknown",value:null};
    const OPS={">=":(a,b)=>a>=b,">":(a,b)=>a>b,"<=":(a,b)=>a<=b,"<":(a,b)=>a<b,"==":(a,b)=>a===b}; if(typeof it.op!=='string'||!Object.hasOwn(OPS,it.op))return{id:it.id??null,status:"unknown",value:null,reason:"op-unknown"}; const ok=OPS[it.op](it.value,it.threshold);
    return {id:it.id,status:ok?"hit":"miss",value:it.value,threshold:it.threshold};
  });
}
export function combineEvidence(results=[]){
  if(!Array.isArray(results)||!results.length) return "unknown";
  if(results.some(r=>!r||typeof r!=='object'||payloadRejection(r)||simulatedMarker(r))) return "unknown";
  // batch23 M4：status 非 hit/miss/unknown（bogus 等）判 unknown 不判 miss
  if(results.some(r=>!["hit","miss","unknown"].includes(r.status))) return "unknown";
  if(results.some(r=>r.status==="unknown")) return "unknown";
  return results.every(r=>r.status==="hit")?"hit":"miss";
}
// 05 K线校验+量价
export function validateBars(bars=[],code){
  if(!code6(code)||!Array.isArray(bars)) return {ok:false,reason:"invalid-input",bars:[]};
  const out=[];const dates=new Set();
  for(const b of bars){
    if(b?.code!==code||simulatedMarker(b)||rowRejection(b)||payloadRejection(b)) continue; // 防串股/无code/拒绝行
    // batch24a M3：未来日期 K 线不作真实行情（上海今日为界）
    if(!b?.date||dates.has(b.date)||!/^\d{4}-\d{2}-\d{2}$/.test(b.date)||b.date>todayShanghai()||Number.isNaN(Date.parse(b.date+'T00:00:00Z'))||new Date(b.date+'T00:00:00Z').toISOString().slice(0,10)!==b.date) continue;
    if(![b.open,b.high,b.low,b.close].every(v=>fin(v)&&v>0)) continue; if(b.volume!=null&&(!fin(b.volume)||b.volume<0)) continue;
    if(b.high<Math.max(b.open,b.close)||b.low>Math.min(b.open,b.close)) continue;
    dates.add(b.date);
    out.push({...b,volume:fin(b.volume)?b.volume:null}); // 缺量 null 不填0
  }
  return {ok:out.length>0,bars:out.sort((a,b)=>String(a.date).localeCompare(String(b.date)))};
}
// 08 通知回执状态机
const TRANS={pending:["sent","failed","expired"],sent:["delivered","failed","expired","unknown"],
  delivered:["read"],read:[],failed:["pending"],expired:[],unknown:["delivered","failed"]};
export function receiptTransition(cur,next){
  if(!Object.hasOwn(TRANS,cur)) return {ok:false,state:"unknown"};
  if(cur===next) return ["pending","sent","delivered","read"].includes(cur)
    ? {ok:true,state:cur,idempotent:true}
    : {ok:false,state:cur,reason:"terminal-failure-not-success"};
  return TRANS[cur].includes(next)?{ok:true,state:next}:{ok:false,state:cur,reason:"illegal-transition"};
}
// 10 UI状态
export function uiState({loading,error,rows,permission}={}){
  // batch26a/27a：permission 明确否定值域同口径——装箱 false/负数/
  // 'not-allowed' 等字符串/{allowed:false} 对象/含 denied 的数组
  // 不得绕过无权限视图报 ready。
  const permDenied=(v,d=0)=>{
    v=unboxPolicyPrimitive(v);
    if(Object.is(v, false)||(typeof v==='number'&&(!Number.isFinite(v)||v<=0)))return true;
    // batch28a：BigInt/Symbol/Map/Set 权限否定同口径（0n/-1n/
    // Symbol('denied')/{allowed:0n}/Set['denied']/Map allowed:false
    // 此前 ready）。
    if(typeof v==='bigint')return v<=0n;
    if(typeof v==='symbol')return permDenied(String(v.description??''),d+1);
    if(v instanceof Set)return d<3&&[...v].some(x=>permDenied(x,d+1));
    if(v instanceof Map)return d<3&&[...v.entries()].some(([k,x])=>
      (typeof k==='string'&&['allowed','granted','canread','hasaccess','permission']
        .includes(k.toLowerCase())&&permDenied(x,d+1))||permDenied(k,d+1));
    if(typeof v==='string')return ['false','0','no','denied','not-allowed','notallowed',
      'unauthorized','unauthorised','forbidden','revoked','no-permission','nopermission',
      '无权限','未授权'].includes(v.trim().toLowerCase());
    if(Array.isArray(v))return d<3&&v.some(x=>permDenied(x,d+1));
    if(v&&typeof v==='object'&&d<3)
      return ['allowed','granted','canRead','canread','hasAccess','hasaccess','permission']
        .some(k=>k in v&&permDenied(v[k],d+1));
    return false;
  };
  if(permDenied(permission)) return "noPermission";
  if(error&&typeof error==='object'&&payloadRejection(error)) return "error";
  if(loading) return "loading";
  if(error) return "error";
  if(!Array.isArray(rows)) return "missing";
  // batch25a：null/标量/稀疏行不是业务行，不判 ready
  for(let i=0;i<rows.length;i++){
    const r=rows[i];
    // batch26a：Map/Set/Date 等非普通对象行不是业务行，不判 ready
    if(!r||typeof r!=="object"||Array.isArray(r)||r instanceof Map||
       r instanceof Set||r instanceof Date) return "error";
    const proto=Object.getPrototypeOf(r);
    if(proto!==Object.prototype&&proto!==null) return "error";
  }
  if(rows.some(r=>simulatedMarker(r))) return "simulated";
  const good=rows.filter(r=>!rowRejection(r));
  if(rows.length&&!good.length) return "error";
  return good.length?"ready":"empty";
}
export function acceptResponse(req,resp){
  // 防串股/旧请求覆盖：requestId+code 必须一致且 id 双方均须存在
  // （batch23 M4：双方 id 缺失 undefined===undefined 不放行）
  const idOk=v=>(typeof v==='string'&&v.trim()!=='')||
    (typeof v==='number'&&Number.isFinite(v));
  return !!req&&!!resp&&idOk(req.id)&&idOk(resp.id)&&
    String(req.id)===String(resp.id)&&req.code===resp.code&&code6(req.code)&&
    !payloadRejection(resp)&&!simulatedMarker(resp);
}
