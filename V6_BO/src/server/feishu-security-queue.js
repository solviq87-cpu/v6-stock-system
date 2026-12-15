'use strict';

const {createQueue}=require('../../feishuq');
const UNCERTAIN=/结果未知|未确认|超时|timeout|timed?\s*out|socket|ECONN|EPIPE|ENOTFOUND|EAI_AGAIN|EHOST|ENET|网络异常|请求失败|aborted|断连|回执.*矛盾|HTTP\s+(?:408|5\d\d)\b/i;

// Reuse the original transport queue with an independent bounded security lane.
// No investment-rule provider, ordinary-message quota or message history enters
// this lane. Credentials and OTP text stay only in its short-lived job closure.
function createFeishuSecurityQueue({channel,authority,send,now=Date.now,queueOptions={},transportScheduler}){
  if([channel,authority,send,now].some(value=>typeof value!=='function'))throw TypeError('security queue dependencies');
  if(transportScheduler!==undefined&&typeof transportScheduler?.schedule!=='function')throw TypeError('security transport scheduler');
  const stamp=value=>Number.isSafeInteger(value)&&value>0;
  function lease(){
    const a=authority(),c=channel();
    if(a?.primary!==true||!Number.isSafeInteger(a.epoch)||a.epoch<0||
      a.revision!==undefined&&(!Number.isSafeInteger(a.revision)||a.revision<0)||
      typeof c?.id!=='string'||!c.id||typeof c.secret!=='string'||
      !Number.isSafeInteger(c.revision)||c.revision<0)return null;
    return {id:c.id,secret:c.secret,revision:c.revision,epoch:a.epoch,
      authorityRevision:a.revision===undefined?null:a.revision};
  }
  const queue=createQueue((job,done)=>{
    job.started=true;
    let pending;
    try{pending=send(job.lease.id,job.lease.secret,job.text);}catch{done(false,'结果未知：私密安全请求异常');return;}
    Promise.resolve(pending).then(receipt=>{
      if(job.finished)return;
      job.receipt=receipt;
      done(receipt?.ok===true,receipt?.msg||'');
    },()=>done(false,'结果未知：私密安全请求异常'));
  },{minGap:1200,maxQ:20,guardMs:10000,...queueOptions,
    // Security codes are never auto-retried: a caller-supplied queueOptions
    // retry must not resurrect a second dispatch of the same code.
    retry:0,now,
    ...(transportScheduler?{scheduleAttempt:(job,attempt)=>transportScheduler.schedule({key:job.lease.id,...attempt})}:{})});

  function enqueue({text,expiresAt,isCurrent},callback){
    let captured,createdAt;
    try{captured=lease();createdAt=now();}catch{}
    const notify=state=>{try{if(typeof callback==='function')callback(state);}catch{}};
    if(!captured||!stamp(createdAt)||!stamp(expiresAt)||expiresAt<=createdAt||
      expiresAt>createdAt+300000||typeof isCurrent!=='function'||typeof text!=='string'||
      !text||Buffer.byteLength(text,'utf8')>18000){notify('blocked');return false;}
    const job={text,lease:captured,createdAt,expiresAt,started:false,finished:false,blocked:false,receipt:null};
    let lastCheckedAt=createdAt;
    function beforeSend(){
      try{
        const at=now(),current=lease();
        if(!stamp(at)||at<lastCheckedAt||at>=expiresAt||!current||
          Object.keys(captured).some(key=>captured[key]!==current[key]))throw Error('security lease revoked');
        lastCheckedAt=at;
        const active=isCurrent();
        if(active&&typeof active.then==='function')Promise.resolve(active).catch(()=>{});
        if(active!==true)throw Error('security challenge unavailable');
        // A challenge check may do synchronous work. Re-read the authoritative
        // lease and clock afterwards so its earlier snapshot cannot outlive
        // expiry, role revocation or a changed persisted configuration.
        const finalLease=lease(),completedAt=now();
        if(!finalLease||Object.keys(captured).some(key=>captured[key]!==finalLease[key])||
          !stamp(completedAt)||completedAt<lastCheckedAt||completedAt>=expiresAt)
          throw Error('security lease revoked');
        lastCheckedAt=completedAt;
        return {ok:true};
      }catch{job.blocked=true;return {ok:false,why:'验证码请求、时效或私密通道已失效，未发送'};}
    }
    if(!beforeSend().ok){notify('blocked');return false;}
    queue.send(job,(ok,info)=>{
      job.finished=true;
      const receipt=job.receipt;
      const unambiguous=receipt?.msg===undefined||typeof receipt.msg==='string'&&/^(ok|success)?$/i.test(receipt.msg.trim());
      const unknown=receipt?.msg!==undefined&&(typeof receipt.msg!=='string'||UNCERTAIN.test(receipt.msg));
      const status=job.blocked?'blocked':!job.started?'failed':
        ok===true&&receipt?.ok===true&&receipt.status==='accepted'&&unambiguous?'accepted':
        ok===false&&receipt?.ok===false&&receipt.status==='rejected'&&!unknown?'failed':'unknown';
      notify(status);
      // Explicitly release references after settlement; no plaintext OTP journal.
      job.text='';job.lease=null;job.receipt=null;
    },{priority:'P0',beforeSend});
    return true;
  }
  return {send:enqueue,stats:()=>queue.stats()};
}

module.exports={createFeishuSecurityQueue};
