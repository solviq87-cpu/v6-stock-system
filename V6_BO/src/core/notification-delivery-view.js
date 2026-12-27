'use strict';

// Strip credentials only from new entries and copies. An old receipt must
// never be rewritten, even when it predates today's transport controls.
const credentialKey=/^(?:(?:v6_)?feishu[_-]?(?:public|private|sec)?[_-]?)?(?:webhook|(?:signing[_-]?)?secret|sign(?:ature)?|access[_-]?token|token|password|pwd|endpoint)$/i;
function safeNotificationRecord(row,redactText){
  function copy(value,depth){
    if(typeof value==='string'){
      const text=value.replace(/https?:\/\/open\.feishu\.cn\/open-apis\/bot\/v2\/hook\/[^\s"'<>\\]+/ig,'[私密地址已隐藏]')
        .replace(/((?:feishu(?:sec)?secret|v6_feishu_(?:private|public)_secret|signing[_ -]?secret|签名密钥|secret)\s*["']?\s*[:：=]\s*["']?)[^\s"',;}]+/gi,'$1[签名已隐藏]');
      return typeof redactText==='function'?redactText(text):text;
    }
    if(value===null||typeof value!=='object')return value;
    if(depth>=24)return null;
    if(Array.isArray(value))return value.map(child=>copy(child,depth+1));
    return Object.fromEntries(Object.entries(value).filter(([key])=>!credentialKey.test(key))
      .map(([key,child])=>[copy(key,depth+1),copy(child,depth+1)]));
  }
  return copy(row,0);
}

// A read-only projection for the legacy push log. Preserve its historical
// status verbatim because deduplication, quotas and outcome review consume it.
// None of those legacy labels contains a verified receiving-device receipt.
function projectPushLogDelivery(row,redactText) {
  const value=row&&typeof row==='object'?safeNotificationRecord(row,redactText):{};
  const original=typeof value.status==='string'?value.status:'';
  const texts=[value.error,value.detail].filter(v=>v!=null);
  const malformed=texts.some(v=>typeof v!=='string')||['gatewayAccepted','ok','notSent','blocked'].some(k=>Object.hasOwn(value,k)&&typeof value[k]!=='boolean');
  const uncertainty=/送达结果未知|送达未知|结果未知|未确认|\bunknown\b|unconfirmed|receiver-confirmed|超时|timeout|timed?\s*out|ETIMEDOUT|ECONN|socket|断连|回执.*矛盾|HTTP\s+(?:408|5\d\d)\b/i;
  const rejection=/未发送|未送达|不外发|拒绝|拒收|失败|未配置|拦截|rejected|failed|HTTP\s+4\d\d\b/i;
  // Security records use separate labels so they never count as stock dispatches.
  const security=value.channel==='飞书·私密' && ['验证码(私密飞书)','口令变更通知(私密飞书)'].includes(original);
  const gatewayReceipt=['网关已受理(私密)','✅ 网关已受理(私密)','✅ 网关已受理'].includes(original);
  const accepted=/^✅ 已送达(?:\(私密\))?$/.test(original)||original==='gateway-accepted'||original==='验证码(安全通道)'||
    (gatewayReceipt||security)&&value.detail==='accepted';
  // Check both aliases independently. A benign error must not mask a later
  // contradictory detail; a legacy success label is not stronger evidence.
  const contradictory=accepted&&(value.gatewayAccepted===false||value.ok===false||value.notSent===true||value.blocked===true||
    typeof value.error==='string'&&!!value.error.trim()&&!/^(?:ok|success)$/i.test(value.error.trim())||
    texts.some(v=>typeof v==='string'&&rejection.test(v)));
  // The opposite contradiction is just as uncertain: a claimed gateway
  // acceptance cannot coexist with an explicit local rejection/no-send.
  const contradictoryRejection=value.gatewayAccepted===true&&(
    value.notSent===true||value.blocked===true||value.ok===false||security&&value.detail!=='accepted'||
    texts.some(v=>typeof v==='string'&&rejection.test(v))||original==='gateway-rejected'||
    /未发送|未送达|不外发|拦截|未配置|条数闸门|拒绝|拒收|失败/.test(original));
  let status='unknown',label=original||'投递状态未知',gatewayAccepted=null;
  let basis='原流水未提供可核验的接收端回执', attemptFailed=false;
  if(malformed||contradictory||contradictoryRejection||gatewayReceipt&&value.detail!=='accepted'||uncertainty.test(original)||texts.some(v=>typeof v==='string'&&uncertainty.test(v))) {
    status='unconfirmed';label='投递未确认';basis='结果不确定，原去重记录保留；不据此重发';
  } else if(accepted) {
    status='gateway-accepted';label='网关受理 · 接收端未确认';gatewayAccepted=true;
    basis='原通道网关受理记录，不代表设备收到或用户查看';
  } else if(security&&['blocked','rejected'].includes(value.detail)) {
    status='not-sent';gatewayAccepted=false;label=value.detail==='rejected'?'私密网关拒绝 · 未发送':'本地拦截 · 未发送';
    basis='身份验证和安全提醒的原始通道回执';
  } else if(/排队|queued/.test(original)) {
    status='queued';label='已排队 · 接收端未确认';basis='仅有本地排队记录，尚未取得通道或接收端确认';
  } else if(original==='gateway-rejected'||/未发送|不外发|拦截|未配置|条数闸门/.test(original)) {
    status='not-sent';label=original||'本次未外发';gatewayAccepted=false;
    basis='原通道或本地门禁记录本次未外发；风险与原限制继续生效';
  } else if(/失败|未送达|拒绝|拒收/.test(original)) {
    attemptFailed=true;status='unconfirmed';label='通道失败记录 · 接收端未确认';
    basis='失败标签本身不能证明接收端状态，须核对原通道回执';
  } else if(/已送达|送达成功|已接收|接收端确认/.test(original)) {
    label='投递依据待核对 · 接收端未确认';
    basis='历史文字标签没有关联可核验的接收证据';
  }
  return {...value,deliveryStatus:status,deliveryLabel:label,deliveryBasis:basis,
    gatewayAccepted,attemptFailed,receiverConfirmed:false};
}

module.exports={projectPushLogDelivery,safeNotificationRecord};
