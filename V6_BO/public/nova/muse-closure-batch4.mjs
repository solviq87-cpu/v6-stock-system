import { stripSensitive, redactText } from './muse-wiring-sensitive.mjs';
import { isMeaningfulValue, isRejectedOk, payloadRejection, todayShanghai, isNegativeBasisText, isStrictDateString } from './muse-wiring-state.mjs';
export { isRejectedOk };
// 第四批：17卡补契约（仅绑仓库 note 有字段名证据者，无证据如实留0）
// 证据源：muse-wiring-registry 卡片 note（源自 integration/cards.csv）
export const EVIDENCED_BINDINGS = Object.freeze({
  C04: ['code','date','signal','outcome'],
  C10: ['sim','paper.pool','paper.pre'],
  C19: ['symbol','asOf','offset','limit','retrievalCoverage'],
  C22: ['pending','empty','error','recordedAt'],
  C27: ['action'],
  C28: ['action'],
  C29: ['catalog'],
  C30: ['stale'],
  C31: ['codes','limit','skipped','verifiedLive'],
  C32: ['probeModel'],
  C39: ['preferences','deliveryReadiness','runtime','historyCoverage'],
});
for (const v of Object.values(EVIDENCED_BINDINGS)) Object.freeze(v);
export const NO_EVIDENCE_CARDS = Object.freeze(['C20','C21','C26','C34','C35','C36']);
export function batch4Coverage(){
  const bound=Object.keys(EVIDENCED_BINDINGS);
  return {previouslyZero:17, nowBound:bound.length, stillZero:NO_EVIDENCE_CARDS.length,
    boundCards:bound, stillZeroCards:[...NO_EVIDENCE_CARDS],
    fieldCount:Object.values(EVIDENCED_BINDINGS).flat().length,
    note:'仅绑定note有字段名证据者；无证据6卡如实留0待主工程补契约，不虚构'};
}
const get=(o,p)=>p.split('.').reduce((a,k)=>a==null?a:a[k],o);
// 字段语义：否定语字符串（无信号/未判定等）不算 present；
// 日期须严格合法、代码须六位、分页须非负数、codes 须六位代码数组，
// 形态非法标 invalid 不冒充 present。
const FIELD_CHECK={
  code:v=>/^\d{6}$/.test(String(v)), symbol:v=>/^\d{6}$/.test(String(v)),
  date:v=>isStrictDateString(v), asOf:v=>isStrictDateString(v),
  recordedAt:v=>isStrictDateString(v),
  offset:v=>Number.isInteger(v)&&v>=0,
  limit:v=>Number.isInteger(v)&&v>0,
  verifiedLive:v=>typeof v==='boolean',
  codes:v=>Array.isArray(v)&&v.length>0&&v.every(c=>/^\d{6}$/.test(String(c))),
  skipped:v=>Number.isInteger(v)&&v>=0,
};
const ALLOW_FALSE=new Set(['stale','empty','pending','verifiedLive']);
const deepMeaningful=(v,seen=new WeakSet())=>{
  if(typeof v==='string') return isMeaningfulValue(v)&&!isNegativeBasisText(v)&&
    !/^(error|failed|failure|offline|未就绪|获取失败)$/i.test(v.trim());
  if(v&&typeof v==='object'){
    if(seen.has(v)) return false; // 循环引用（preferences 自引用）不爆栈
    seen.add(v);
    const r=Object.values(v).some(x=>deepMeaningful(x,seen));
    seen.delete(v);
    return r;
  }
  if(v===0||Object.is(v, false)) return false;
  return isMeaningfulValue(v);
};
const fieldStatus=(f,v)=>{
  const leaf=f.split('.').pop();
  if(Object.is(v, false)&&!ALLOW_FALSE.has(leaf)) return 'missing';
  if(v===0&&!['offset','skipped'].includes(leaf)) return 'missing';
  // 字段值是业务嵌套（outcome:{result:'pending'}）：弱状态不按信封层误杀，强拒绝仍 invalid
  if(v&&typeof v==='object'&&payloadRejection(v,1,new WeakSet(),false,'field')) return 'invalid';
  if(Object.is(v, false)&&ALLOW_FALSE.has(leaf)) return 'present';
  if(!deepMeaningful(v)) return 'missing';
  // 剥离敏感后为空（如 preferences 只有 password）不算 present
  if(v&&typeof v==='object'&&!deepMeaningful(stripSensitive(v))) return 'missing';
  const chk=FIELD_CHECK[leaf];
  if(chk&&!chk(v)) return 'invalid';
  if(['date','asOf','recordedAt'].includes(leaf)&&
      (String(v).slice(0,10)>todayShanghai() ||
       (String(v).length>10 && Date.parse(String(v).replace(' ','T')) > Date.now()+5*60000)))
    return 'invalid';
  return 'present';
};
export function validateBoundCard(cardId,payload){
 try{
  // batch95: cardId='constructor' 原型链取值此前误入契约分支。
  const fields=typeof cardId==='string' &&
    Object.prototype.hasOwnProperty.call(EVIDENCED_BINDINGS,cardId)
    ? EVIDENCED_BINDINGS[cardId] : undefined;
  if(!fields) return {cardId,status:'no-contract',note:'无字段证据，不判定'};
  if(!payload||typeof payload!=='object'||Array.isArray(payload))
    return {cardId,status:'missing',present:0,total:fields.length,
      fields:fields.map(f=>({field:f,status:'missing',value:null}))};
  const rej=payloadRejection(payload);
  if(rej) return {cardId,status:rej,
    error:redactText(payload.error||rej)};
  const rows=fields.map(f=>{const v=get(payload,f);const st=fieldStatus(f,v);
    return {field:f,status:st,
      value:st==='present'?stripSensitive(v):null};});
  const present=rows.filter(r=>r.status==='present').length;
  const invalid=rows.filter(r=>r.status==='invalid').length;
  if(payload.stale) return {cardId,status:'stale',present,
    total:fields.length,missing:fields.length-present,fields:rows,
    note:'过期回包不显正常'};
  return {cardId,status:invalid?'invalid':present?'partial':'missing',
    present,invalid,total:fields.length,missing:fields.length-present-invalid,fields:rows,
    note:'null/空串/NaN算missing；全present也只到partial，正式验收归主工程'};
 }catch(e){return {cardId,status:'error',error:redactText(e?.message||e),note:'回包校验异常不显正常'};}
}
// 真实接口隔离接线：新浪免费行情，超时/失败如实，字段标native，日期校验防旧冒充
export function parseSinaQuote(text,expectedDate){
  // batch95: 天文文本正则全扫放大;超上限整份不解析。
  if(typeof text==='string'&&text.length>4_000_000)return {};
  // 第七轮清登记中风险：未传期望日期默认按上海当日判时效，
  // 旧日期行情标 stale 不再报 ok（历史解析须显式传 expectedDate）。
  if(expectedDate==null||expectedDate==='') expectedDate=todayShanghai();
  const out={};
  const badExpected=typeof expectedDate!=='string'||expectedDate.length!==10||
    !isStrictDateString(expectedDate);
  const seen=new Set();
  for(const m of String(text||'').matchAll(/hq_str_(\w+)="([^"]*)"/g)){
    if(seen.has(m[1])){out[m[1]]={status:'invalid',note:'同代码重复行'};continue;}
    seen.add(m[1]);
    const p=m[2].split(',');
    if(p.length<32||!p[30]){out[m[1]]={status:'missing'};continue;}
    // batch77: 代码键须 sh/sz/bj+六位;数值字段严格十进制,
    // 十六进制/科学计数/空串强转不冒充真实行情。
    const keyOk=/^(sh|sz|bj)\d{6}$/.test(m[1]);
    // 任务D真实注入缺陷：指数行（沪000/深399/北899号段）量额单位
    // 与个股不同（深指量为股、额/量≈个股均价而非指数点位），
    // 个股均价检查误判 invalid。指数改走点位千倍域量额守卫
    // （同 muse-index-quote 口径），其余检查不放宽。
    const isIndex=/^(sh000|sz399|bj899)\d{3}$/.test(m[1]);
    const strictBad=[1,2,3,4,5,6,7,8,9,...Array.from({length:20},(_,k)=>k+10)]
      .some(i=>p[i]!==''&&p[i]!=null&&!/^-?\d+(?:\.\d+)?$/.test(String(p[i]).trim()));
    const num=i=>{const raw=String(p[i]??'').trim();
      if(!/^-?\d+(?:\.\d+)?$/.test(raw))return null;
      const v=Number(raw);return Number.isFinite(v)?v:null;};
    const inconsistent=!keyOk||strictBad||
      // 均价=额/量须落在当日高低附近,量额与价格区间矛盾=错位拼包
      (!isIndex&&num(3)>0&&num(8)>0&&num(9)>0&&num(4)>0&&num(5)>0&&
        (num(9)/num(8)<num(5)*0.9||num(9)/num(8)>num(4)*1.1))||
      (isIndex&&num(3)>0&&((num(8)>0)!==(num(9)>0)||
        (num(8)>0&&num(9)>0&&(num(9)/num(8)<num(3)/10000||
          num(9)/num(8)>num(3)*10000))))||
      (num(4)!=null&&num(5)!=null&&num(4)<num(5))||
      [1,2,4,5,8,9].some(i=>num(i)!=null&&num(i)<0)||
      (num(3)>0&&(!(num(1)>0)||!(num(2)>0)||!(num(4)>0)||!(num(5)>0)||!(num(8)>0)||!(num(9)>0)||num(3)>num(4)||num(3)<num(5)||num(1)>num(4)||num(1)<num(5)))||
      !/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(p[31]||'')||!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(p[30]||'')||new Date(p[30]+'T00:00:00Z').toISOString().slice(0,10)!==p[30];
    out[m[1]]={status:inconsistent||badExpected?'invalid':!(num(3)>0)?'halted-or-missing':(Date.parse(p[30]+'T'+p[31]+'+08:00')>Date.now()+5*60000)?'invalid':expectedDate&&p[30]!==expectedDate?'stale':'ok',kind:'native',
      code:keyOk?m[1].slice(2):null,
      // 任务D：保留 p[0] 名称（此前丢弃，FD138/roster 只能外部补）；
      // 空/占位 '0' 如实 null，不改既有 status 口径。
      name:p[0]&&p[0].trim()&&p[0].trim()!=='0'?p[0].trim():null,
      isIndex,
      open:num(1),prevClose:num(2),price:num(3),high:num(4),low:num(5),
      volume:num(8),amount:num(9),date:p[30],time:p[31]};
  }
  return out;
}
export async function fetchSinaQuotes(codes,opts={}){
  const {fetchImpl,timeoutMs=8000,expectedDate,maxBodyBytes}=
    opts&&typeof opts==='object'?opts:{};
  if(typeof fetchImpl!=='function') return {status:'missing',note:'未注入fetch，不假执行'};
  // batch95: opts=null 此前抛错;重复/天文代码拼超长 URL 照发。
  if(!Array.isArray(codes)||!codes.length||codes.length>2000||
    new Set(codes).size!==codes.length||
    codes.some(c=>typeof c!=='string'||!/^(sh|sz|bj)\d{6}$/.test(c)))
    return {status:'rejected',note:'代码须sh/sz/bj+六位且不重复超量，拒绝拼接注入'};
  // 第八轮：总时限覆盖响应头+body 全程（旧实现 body 读取在超时竞速
  // 之外，慢滴 body 可无限挂起）；body 大小上限流式截断（旧实现
  // arrayBuffer 全量入内存无上限）。上限按代码数缩放并设硬顶，
  // 调用方可显式收紧 maxBodyBytes（只收紧不放宽硬顶）。
  const safeTimeout=Number.isFinite(Number(timeoutMs))&&Number(timeoutMs)>0
    ?Math.min(Number(timeoutMs),60000):8000;
  const hardCap=Math.min(16*1024*1024,Math.max(256*1024,codes.length*2048));
  const cap=Number.isFinite(Number(maxBodyBytes))&&Number(maxBodyBytes)>0
    ?Math.min(hardCap,Math.floor(Number(maxBodyBytes))):hardCap;
  const ctrl=new AbortController();
  const deadline=Date.now()+safeTimeout;
  let timer=null;
  const timeoutError=()=>Object.assign(new Error('timeout'),{name:'AbortError'});
  const withDeadline=(promise)=>{
    const remain=deadline-Date.now();
    if(remain<=0) return Promise.reject(timeoutError());
    return Promise.race([promise,new Promise((_,rej)=>{
      timer=setTimeout(()=>{ctrl.abort();rej(timeoutError());},remain);
    })]).finally(()=>{if(timer){clearTimeout(timer);timer=null;}});
  };
  try{
    const r=await withDeadline(Promise.resolve().then(()=>
      fetchImpl(`https://hq.sinajs.cn/list=${codes.join(',')}`,
        {signal:ctrl.signal,headers:{Referer:'https://finance.sina.com.cn'}})));
    if(!(r&&r.ok===true&&(typeof r.status!=='number'||(r.status>=200&&r.status<300))))
      return {status:'error',httpStatus:typeof r?.status==='number'?r.status:null};
    const declared=Number(r.headers?.get?.('content-length'));
    if(Number.isFinite(declared)&&declared>cap){
      ctrl.abort();
      return {status:'error',error:'response-too-large',note:`回包声明大小 ${declared} 超上限 ${cap}，拒绝读取`};
    }
    let buf;
    const reader=r.body?.getReader?.();
    if(reader){
      const chunks=[];let total=0;
      for(;;){
        const {done,value}=await withDeadline(reader.read());
        if(done) break;
        const chunk=value instanceof Uint8Array?value:new Uint8Array(value??[]);
        total+=chunk.byteLength;
        if(total>cap){
          ctrl.abort();
          await reader.cancel?.().catch(()=>{});
          return {status:'error',error:'response-too-large',note:`回包大小超上限 ${cap}，已截断拒绝`};
        }
        chunks.push(chunk);
      }
      buf=new Uint8Array(total);let off=0;
      for(const c of chunks){buf.set(c,off);off+=c.byteLength;}
    }else if(typeof r.arrayBuffer==='function'){
      const ab=await withDeadline(Promise.resolve().then(()=>r.arrayBuffer()));
      buf=new Uint8Array(ab);
      if(buf.byteLength>cap){
        ctrl.abort();
        return {status:'error',error:'response-too-large',note:`回包大小 ${buf.byteLength} 超上限 ${cap}，拒绝解析`};
      }
    }else{
      return {status:'error',error:'response-body-unreadable',note:'回包无可读 body，不显正常'};
    }
    const text=new TextDecoder('gbk').decode(buf);
    const all=parseSinaQuote(text,expectedDate);
    const quotes={};const missingCodes=[];
    for(const c of codes){if(all[c])quotes[c]=all[c];else missingCodes.push(c);}
    if(missingCodes.length===codes.length)
      return {status:'missing',source:'sina-free',quotes,missingCodes,
        note:'回包无任一请求代码（空回包/异股回包），不显正常'};
    if(missingCodes.length)
      return {status:'partial',source:'sina-free',quotes,missingCodes,
        note:'部分请求代码无回包，异股回包已剔除'};
    const bad=codes.filter(c=>quotes[c].status!=='ok');
    if(bad.length) return {status:'partial',source:'sina-free',quotes,
      nonOkCodes:bad,note:'单股旧/停牌/非法时顶层不报ok'};
    return {status:'ok',source:'sina-free',quotes};
  }catch(e){return {status:'error',error:e?.name==='AbortError'?'timeout':redactText(e?.message||e)};}
  finally{if(timer)clearTimeout(timer);}
}
