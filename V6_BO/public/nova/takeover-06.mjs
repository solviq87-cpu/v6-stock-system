// C类第六批收尾：模块11稳定安全77。隔离纯函数，供主工程复用审查。
// 口径：默认拒绝最小权限；敏感绝不输出原值；冲突不静默覆盖；缺失显missing不填零；纯函数无隐式时钟/网络。
const fin=v=>typeof v==='number'&&Number.isFinite(v);
export const miss=r=>({value:null,kind:'missing',reason:r});
import {isSensitiveKey,redactText,stripSensitive,isSensitiveScalar} from './muse-wiring-sensitive.mjs';
import {normalizeRole} from './muse-wiring-permissions.mjs';
import {payloadRejection,isTruthyFlag,simulatedMarker} from './muse-wiring-state.mjs';
const SENSITIVE={test:k=>isSensitiveKey(k)};

// 权限：角色矩阵默认拒绝，edit>view，未知角色零权限
export function rolePermission(role,action){
  // 架构收敛：角色只认权限真源 normalizeRole（view/edit），自报 owner/admin 不提权；
  // 路由级判定仍以 permissionFor 为准，本函数仅动作级粗粒度。
  const r=normalizeRole(role);
  const matrix={view:['read'],edit:['read','write','confirm']};
  const allowed=matrix[r]||[];
  return {allowed:allowed.includes(action),role:r,action,reason:allowed.includes(action)?'granted':'default-deny'};
}
// 会话过期：绝对过期+空闲超时，时间由调用方传入
export function sessionExpired(sess={},now){
  if(!sess||typeof sess!=='object'||Array.isArray(sess))return {expired:true,reason:'session-invalid'}; // batch89: null 此前抛错
  if(!fin(now)||!fin(sess.issuedAt))return {expired:true,reason:'session-invalid'};
  if(sess.idleTimeoutMs!=null&&(!fin(sess.idleTimeoutMs)||sess.idleTimeoutMs<=0))
    return {expired:true,reason:'session-invalid'};
  if(fin(sess.absoluteExpiry)&&sess.absoluteExpiry<=sess.issuedAt)
    return {expired:true,reason:'session-invalid'};
  if(fin(sess.lastActiveAt)&&(sess.lastActiveAt>now||sess.lastActiveAt<sess.issuedAt))
    return {expired:true,reason:'session-invalid'}; // batch89: 未来活跃时点此前 active
  if(isTruthyFlag(sess.revoked))return {expired:true,reason:'session-revoked'};
  if(fin(sess.absoluteExpiry)&&now>=sess.absoluteExpiry)return {expired:true,reason:'absolute-expired'};
  if(sess.issuedAt>now)return{expired:true,reason:'issued-in-future'};
  if(!fin(sess.absoluteExpiry)&&!fin(sess.idleTimeoutMs))return{expired:true,reason:'expiry-missing'};
  if(fin(sess.idleTimeoutMs)&&!fin(sess.lastActiveAt))return{expired:true,reason:'last-active-missing'};
  if(fin(sess.idleTimeoutMs)&&fin(sess.lastActiveAt)&&now-sess.lastActiveAt>=sess.idleTimeoutMs)
    return {expired:true,reason:'idle-timeout'};
  return {expired:false,reason:'active'};
}
// 敏感脱敏：敏感键绝不输出原值，非敏感保留；空白/NaN显—
export function maskSensitive(obj={}){
  if(!obj||typeof obj!=='object')return miss('input-invalid');
  const walk=(v,depth)=>{
    if(depth>6)return '•••';
    if(Array.isArray(v))return v.map(x=>walk(x,depth+1));
    if(v&&typeof v==='object'){
      const out={};
      for(const[k,val]of Object.entries(v)){
        if(isSensitiveKey(k)&&!(typeof val==='boolean'&&/^(has|is)[A-Z_]/.test(k)))
          out[k]=val==null||val===''?'—':'•••已绑定';
        else out[k]=walk(val,depth+1);
      }
      return out;
    }
    if(typeof v==='string')return v===''? '—':redactText(v);
    if(isSensitiveScalar(v))return '•••';
    return (typeof v==='number'&&!Number.isFinite(v))?'—':v;
  };
  return {value:walk(obj,0),kind:'calculated'};
}
// 审计记录：主体/动作/对象/时间/trace齐全才有效，敏感前后值脱敏
export function auditRecord(ev={}){
  if(!ev||typeof ev!=='object')return{valid:false,missing:['actor','action','target','time','traceId']};
  const need=['actor','action','target','time','traceId'];
  const missing=need.filter(k=>ev[k]==null||ev[k]==='');
  if(missing.length)return {valid:false,missing};
  return {valid:true,record:{actor:redactText(ev.actor),action:redactText(ev.action),target:redactText(ev.target),time:ev.time,traceId:redactText(ev.traceId),
    before:maskSensitive(ev.before??{}).value,after:maskSensitive(ev.after??{}).value}};
}
// 备份清单校验：文件/大小/哈希/版本齐全，缺一不可恢复
export function backupManifest(m={}){
  const files=Array.isArray(m.files)?m.files:[];
  const names=files.map(f=>f?.name); const bad=files.filter(f=>!f?.name||typeof f.name!=='string'||f.name.includes('..')||f.name.startsWith('/')||f.name.includes('\\')||names.filter(n=>n===f.name).length>1||!fin(f?.size)||f.size<=0||!/^[a-f0-9]{64}$/i.test(f?.hash??''));
  const missing=[];
  if(!files.length)missing.push('files-empty');
  if(!m.version)missing.push('version');
  if(!fin(m.createdAt)||m.createdAt>Date.now())missing.push('createdAt');
  return {recoverable:!missing.length&&!bad.length,missing,badFiles:bad.map(f=>f?.name??'unknown'),fileCount:files.length};
}
// 恢复计划：按依赖顺序生成步骤，不直接执行；清单不可恢复则拒绝
export function recoveryPlan(m={},deps=[]){
  const v=backupManifest(m);
  if(!v.recoverable)return {ok:false,reason:'manifest-not-recoverable',missing:v.missing,badFiles:v.badFiles};
  return {ok:true,steps:['verify-manifest',...deps.map(d=>`restore:${d}`),'verify-integrity','smoke-check'],dryRun:true};
}
// 限流：窗口配额判定，超限给重试时间
export function rateLimit({used,limit,windowResetAt,now}={}){
  if(!fin(used)||used<0||!fin(limit)||limit<=0)return miss('quota-missing');
  if(used<limit)return {allowed:true,remaining:limit-used};
  return {allowed:false,remaining:0,retryAt:fin(windowResetAt)?windowResetAt:null,reason:'rate-limited'};
}
// 熔断：失败率+最小样本+冷却，半开只放探针
export function circuitBreaker({failures,total,openedAt,now,threshold=0.5,minSamples=10,cooldownMs=30000}={}){
  if(!fin(failures)||!fin(total)||failures<0||total<=0||failures>total||!fin(threshold)||threshold<=0||threshold>1)return {state:'unknown',reason:'input-invalid'};
  if(total<minSamples)return {state:'closed',reason:'samples-insufficient'};
  if(fin(openedAt)&&fin(now)&&now-openedAt>=cooldownMs)return {state:'half-open',probe:true};
  const rate=failures/total;
  return rate>=threshold?{state:'open',rate}:{state:'closed',rate};
}
// 健康快照：任一关键依赖故障=故障，部分降级=降级，全未知不报健康
export function healthSnapshot(deps=[]){
  if(!Array.isArray(deps)||deps.some(d=>!d||typeof d!=='object'))return{health:'unknown',reason:'input-invalid'};
  if(!deps.length)return {health:'unknown',reason:'no-deps'};
  if(deps.some(d=>d.critical&&d.status==='down'))return {health:'down',down:deps.filter(d=>d.status==='down').map(d=>d.name)};
  if(deps.every(d=>d.status==='unknown'))return {health:'unknown',reason:'all-unknown'};
  const bad=d=>d.status!=='up'||!!payloadRejection(d)||simulatedMarker(d); // batch23 M4 模拟依赖不 healthy
  if(deps.some(bad))return {health:'degraded',degraded:deps.filter(bad).map(d=>d.name)};
  return {health:'healthy'};
}
// 配置版本冲突：期望版本≠当前版本禁止静默覆盖
export function configConflict(expected,current){
  if(expected==null||current==null)return {conflict:true,reason:'version-missing'};
  return expected===current?{conflict:false}:{conflict:true,reason:'version-mismatch',expected:stripSensitive(expected),current:stripSensitive(current)};
}
// 数据完整性：规范化后比对哈希（哈希由调用方按算法计算传入，纯函数只比对与版本追溯）
export function integrityCheck(expectedHash,actualHash,algo='sha256'){
  const lens={sha256:64,sha512:128};
  if(!Object.hasOwn(lens,algo))return{ok:false,reason:'algo-unsupported',algo};
  const re=new RegExp(`^[a-f0-9]{${lens[algo]}}$`);
  if(!re.test(expectedHash??'')||!re.test(actualHash??''))return{ok:false,reason:'hash-format',algo};
  return {ok:expectedHash===actualHash,algo};
}
// 幂等：同键同摘要=重复返回原结果，同键异摘要=冲突
export function idempotency(seen={},key,digest){
  if(!key||!digest)return {decision:'reject',reason:'key-or-digest-missing'};
  if(!seen||typeof seen!=='object'||!Object.hasOwn(seen,key))return {decision:'first'};
  return seen[key]===digest?{decision:'duplicate'}:{decision:'conflict',reason:'same-key-different-payload'};
}
// 并发锁租约：持有者/版本/过期判定，过期才可抢占
export function lockLease(lock={},now,requester){
  if(!fin(now)||!requester)return {granted:false,reason:'time-or-requester-missing'};
  if(!lock||typeof lock!=='object')lock={};
  if(!lock.holder||(fin(lock.expiresAt)&&now>=lock.expiresAt))return {granted:true,holder:requester,fencingToken:(lock.fencingToken??0)+1,reason:'acquired'};
  if(lock.holder===requester)return {granted:true,holder:requester,reason:'renew'};
  return {granted:false,holder:lock.holder,reason:'held-by-other'};
}
// 异常分级：可重试/降级/严重/致命，未知不降级掩盖
export function classifyError(err={}){
  if(!err||typeof err!=='object')return{level:'unknown',alert:true,retry:false};
  const code=String(err.code??'').toUpperCase();
  if(['TIMEOUT','ECONNRESET','RATE_LIMIT'].includes(code))return {level:'retryable',alert:false};
  if(['PARTIAL','SOURCE_DOWN'].includes(code))return {level:'degraded',alert:true};
  if(['AUTH','PERMISSION'].includes(code))return {level:'severe',alert:true,retry:false};
  if(['DATA_CORRUPT','INTEGRITY'].includes(code))return {level:'fatal',alert:true,retry:false};
  return {level:'unknown',alert:true,retry:false};
}
// 日志脱敏：递归敏感键，深度限幅防循环
export function sanitizeLog(payload,depth=0){
  if(depth>5)return '•••';
  if(typeof payload==='string')return redactText(payload);
  if(isSensitiveScalar(payload))return '•••';
  if(Array.isArray(payload))return payload.map(x=>sanitizeLog(x,depth+1));
  if(payload&&typeof payload==='object'){
    const out={};
    for(const[k,v]of Object.entries(payload))
      out[k]=isSensitiveKey(k)&&!(typeof v==='boolean'&&/^(has|is)[A-Z_]/.test(k))?'•••':sanitizeLog(v,depth+1);
    return out;
  }
  return payload;
}
// 输入校验：代码六位/日期格式/数值有限，防注入与脏数据
export function validateInput(arg={}){ const{code,date,amount}=arg&&typeof arg==='object'?arg:{};
  const errors=[];
  if(code!=null&&(typeof code!=='string'||!/^\d{6}$/.test(code)))errors.push('code-format'); // batch89: 数字代码强转此前 ok
  if(date!=null&&(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(Date.parse(date+'T00:00:00Z'))||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date))errors.push('date-format');
  if(amount!=null&&(!fin(amount)||amount<0||amount>1e15))errors.push('amount-invalid');
  return {ok:!errors.length,errors};
}
