#!/usr/bin/env node
/**
 * Private outbound notification static regression gate (2026-11-05).
 *
 * In 2026-10 the old gate required mustDeliver to allow a private->public
 * fallback. That policy was replaced by the safer invariant that NO private
 * message, including an OTP, may be publicly retransmitted on failure.
 * The old test remained in the offline audit and falsely reported nine fails.
 *
 * This audit deliberately checks fail-closed structure and the absence of
 * outbound public transports from the private branch. It is not a live
 * Feishu delivery or network fault-injection test.
 */
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'server.js'),'utf8');
let pass=0,fail=0;
const check=(name,condition)=>{
 const ok=!!condition;
 console.log('  '+(ok?'✅ ':'❌ ')+name);
 if(ok)pass++;else fail++;
};
function between(source,start,end){
 const a=source.indexOf(start);
 if(a<0)return '';
 const b=source.indexOf(end,a+start.length);
 return b>=0?source.slice(a,b):'';
}
// Only source inside pushAll; do not accidentally match a second route.
const push=between(src,'function pushAll(text, force, opts) {','\n}\n');
const priv=between(push,'  if (!privReady()) {',"_pushLast = {ret:true,sent:null,why:'私密通道异步发送中'");
const privateQueue=between(src,'const _fsPrivateQueue =','// 将同一轮触发的信号');
const route=between(src,'function privateOwnerRoute(','function feishuSecId(');
console.log('\n=== A. 仅限本人私密通道 ===');
check('pushAll真实实现存在',push.length>1000);
check('强制私密，旧选项不得另选路由',/opts\s*=\s*\{\.\.\.opts, private:true\}/.test(push));
check('本人绑定和主实例核验',/isReplica\(\)/.test(route)&&/feishuSettings\.ownerRoute\(/.test(route));
check('仅解析已核验的私密通道',/channel==='private' && privateOwnerRoute\(\)\?\.channel/.test(route));
console.log('\n=== B. 私密发送失败不转发，也不释放真实派发占位 ===');
check('定位到私密发送分支',priv.length>1200);
check('私密通道不可用时阻止外发并回滚',/_release\('私密通道未配置'\);\s*return false;/.test(priv));
check('私密分支只向私密机器人发送',/feishuSendPrivate\(text, \{\.\.\.opts, manual:_manual,/.test(priv)&&
 /beforeSend:_newsBeforeSend\|\|undefined\}\)\.then\(r =>/.test(priv)&&
 /id:channel\.id/.test(privateQueue)&&/job\.id !== current\.id/.test(privateQueue)&&
 /feishuProbeSend\(job\.id,\s*job\.secret,\s*job\.text\)/.test(privateQueue)&&
 /if\(live\)pending=feishuProbeSend\(job\.id,job\.secret,job\.text,undefined,beforeRequest\)/.test(privateQueue)&&
 /revision!==job\.channelRevision\|\|!usable\(Date\.now\(\)\)/.test(privateQueue)&&
 !/\b(?:feishuSend|feishuId|sendMail|mailSend)\s*\(/.test(privateQueue));
check('私密队列共享限流始终绑定捕获的私密机器人',
 /scheduleAttempt:\(job,attempt\)=>feishuTransportScheduler\.schedule\(\{key:job\.id,\.\.\.attempt\}\)/.test(privateQueue));
check('私密分支没有公共飞书发送',!/\bfeishuSend\s*\(/.test(src));
check('私密分支没有邮件或旧群直发',!/\b(?:sendMail|sendQQMail|mailSend|pushWecom|sendWecom)\s*\(/.test(push));
const rejected=between(priv,"why:'私密通道拒收'",'}).catch(');
const exception=between(priv,'}).catch(() => {','\n  });');
const uncertain=between(priv,'if (sendResultUnknown(r && r.msg)) {','\n    }');
check('明确拒绝和异常都写脱敏私密失败流水',
 /\[私密消息已隐藏\]/.test(rejected)&&/detail:'rejected'/.test(rejected)&&/\[私密消息已隐藏\]/.test(exception));
check('仅未派发的本地拒绝回滚额度',
 /if \(deliveryAudit\?\.attemptCount===0\)[\s\S]{0,320}_release\(_pushLast\.why,deliveryAudit\);\s*return;/.test(priv)&&
 !/\b_release\s*\(/.test(rejected+exception));
check('明确拒绝和异常时不以mustDeliver作为公开发送例外',
 !/\bif\s*\([^)]*mustDeliver/.test(push)&&!/\bfeishuSend\s*\(/.test(push));
check('送达结果未知保护防重复',
 [uncertain,exception].every(body=>/pushLog\('⚠️ 送达结果未知\(私密\)'/.test(body)&&
 /channel:\s*'飞书·私密'/.test(body)&&/detail:'unknown'/.test(body)&&!/\b_release\s*\(/.test(body))&&/\breturn;\s*$/.test(uncertain));
check('所有者实时提醒不向未授权订阅者广播',/sseSendEdit\('alert'/.test(push)&&!/\bsseSend\(/.test(push));
console.log('\n=== C. 不得恢复旧路由 ===');
check('没有必达标志作为公共重传旁路',!/mustDeliver:\s*true/.test(src));
check('普通和安全消息均使用单一私密通道',/const channel=feishuChannel\('private'\)/.test(privateQueue)&&
 /channel:\(\)=>feishuChannel\('private'\)/.test(src));
check('不存在公共发送队列或公共探测口',!/_fsQueue\b|\/api\/feishu\/probe|feishuSendOnce\(/.test(src));
console.log('\n=== D. 手动通知不能默认穿透夜间静默 ===');
const pn=between(src,"if (p === '/api/push-note'",'// ── 发布看板移动端 API');
check('找到push-note处理',pn.length>350);
check('force只在显式true时启用',/nForce\s*=\s*b\.force\s*===\s*true/.test(pn));
check('推送调用使用nForce，而非固定true',/pushAll\([^)]*nForce,\s*\{\s*manual:\s*true/.test(pn));
check('响应回报实际force设置',/force:\s*nForce/.test(pn));
console.log('\n'+(fail?'❌':'✅')+` 私密不外泄静态审计：${pass}通过 / ${fail}失败`);
process.exitCode=fail?1:0;
