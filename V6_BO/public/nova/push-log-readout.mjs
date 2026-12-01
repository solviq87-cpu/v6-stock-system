// Presentation only: never mutate history or authorize a send.
export function pushLogTimestamp(value) {
 if (typeof value==='number') return Number.isSafeInteger(value)&&value>0&&value<8e15?value:null;
 if (typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value))return null;
 const at=Date.parse(value);return Number.isSafeInteger(at)&&at>0?at:null;
}

export function pushLogDay(at) {
 return Number.isSafeInteger(at)&&at>0&&at<8e15?new Date(at+28800000).toISOString().slice(0,10):'';
}

export function projectPushLogReadout(row={}) {
 const raw=typeof row.status==='string'?row.status:'';
 const proof=row.deliveryStatus;
 let category='unknown',label='投递状态未知 · 设备未确认';
 // Backend has no receiving-device attestation. Do not trust raw historical success text.
 if(proof==='gateway-accepted'&&row.gatewayAccepted===true&&row.attemptFailed!==true){
  category='accepted';label='服务商已接收 · 设备未确认';
 }else if(proof==='queued'&&row.gatewayAccepted!==true){
  category='queued';label='已排队 · 尚未取得网关回执';
 }else if(proof==='not-sent'&&row.gatewayAccepted!==true){
  category=/拦截|闸门|静默|不外发/.test(raw)?'blocked':'not-sent';label=category==='blocked'?'已拦截 · 未外发':'本次未发送';
 }else if(proof==='unconfirmed'&&row.attemptFailed===true&&row.gatewayAccepted!==true){
  category='failed';label='发送失败记录 · 设备未确认';
 }else if(proof==='unknown'&&row.gatewayAccepted!==true&&row.attemptFailed!==true){
  if(raw==='↩️ 占位已退回'){category='released';label='占位已退回 · 不代表设备回执';}
  else if(raw==='🧠 学习完成'){category='internal';label='仅内部学习记录';}
 }
 const recordedAt=pushLogTimestamp(row.ts)??pushLogTimestamp(row.time);
 return {category,label,recordedAt,day:pushLogDay(recordedAt),
  generatedAt:pushLogTimestamp(row.generatedAt),eventAt:pushLogTimestamp(row.eventAt),
  sentAt:pushLogTimestamp(row.sentAt),receiptAt:pushLogTimestamp(row.receiptAt),
  deviceConfirmed:false};
}

export function projectPrivateChannel(settings,replica) {
 const channel=settings?.private;
 if(settings?.ok!==true||!Number.isSafeInteger(settings.revision)||typeof channel?.configured!=='boolean'){
  return {status:'unknown',label:'当前私密通道配置待核验',writable:false};
 }
 const status=channel.status==='invalid'?'invalid':channel.configured?'configured':'missing';
 const label=status==='configured'?'当前私密通道已配置':status==='invalid'?'当前私密通道配置待核对':'当前实例私密通道未配置';
 return {status,label:label+(replica===true?' · 副本不外发':''),writable:replica===false&&settings.writable===true};
}
