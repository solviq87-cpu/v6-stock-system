import {activeBook,bookHeaders} from './book-session.mjs';

const endpoint='/api/research/shortline';
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const active=ctx=>ctx.canEdit===true&&!ctx.signal?.aborted;
const today=()=>new Date(Date.now()+28800000).toISOString().slice(0,10);
const receiptTime=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
function attemptsView(attempts){
  if(!Array.isArray(attempts)||!attempts.length)return '';
  const states={accepted:'网关已受理',rejected:'网关拒绝','not-submitted':'未提交至网关',unknown:'网关结果未知'};
  const rows=attempts.map(r=>{
    const channel=r.channel==='bark'?'Bark':r.channel==='web-push'?'浏览器推送':'渠道未留存';
    const result=states[r.gatewayStatus]||states.unknown;
    return '<li>'+channel+' · '+(Number.isSafeInteger(r.recordedAt)?receiptTime.format(r.recordedAt)+' 北京时间':'回执时间未知')+
      ' · '+result+(Number.isInteger(r.gatewayStatusCode)?'（HTTP '+r.gatewayStatusCode+'）':'')+'</li>';
  });
  return '<details><summary>投递尝试（'+rows.length+'）</summary><ol>'+rows.join('')+'</ol><p>设备送达及已读均未确认。</p></details>';
}
export function noticeList(notices=[]){
  return notices.length?'<ul>'+notices.slice(0,15).map(n=>'<li><strong>'+escape(n.title)+'</strong><p style="white-space:pre-wrap">'+escape(n.text)+'</p>'+attemptsView(n.deliveryAttempts)+'</li>').join('')+'</ul>':'<p>当前账户暂无收盘通知。</p>';
}
export async function readNotices(ui,ctx,book=activeBook()){
  if(!active(ctx))throw Error('需要研究编辑权限');
  const list=await ui.readView('notices');
  if(!active(ctx)||activeBook()!==book)return;
  ui.modal('站内收盘通知',noticeList(list.notices),null);
}
export function startNoticePolling(ctx){
  if(!active(ctx))return ()=>{};
  const since=Date.now(),seen=new Map();let stopped=false,timer=null,running=false;
  const stop=()=>{stopped=true;clearTimeout(timer);document.removeEventListener('visibilitychange',visible);};
  async function poll(){
    if(stopped||running||!active(ctx))return;
    clearTimeout(timer);running=true;
    try{
      const book=activeBook();if(book==='demo'||document.hidden)return;
      const x=await ctx.api(endpoint,{headers:{...bookHeaders(book),'X-V6-Research-View':'notices'},signal:ctx.signal});
      if(stopped||!active(ctx)||activeBook()!==book)return;
      const entries=(x?.result?.notices||[]).filter(n=>n.day===today()&&n.createdAt>=since&&!n.muted);
      let collected=seen.get(book);if(!collected){collected=new Set();seen.set(book,collected);}
      const fresh=entries.filter(n=>!collected.has(n.id));
      if(!fresh.length)return;
      for(const n of fresh)collected.add(n.id);
      if(collected.size>256)seen.set(book,new Set(entries.map(n=>n.id)));
      ctx.notify?.('研究账户有 '+fresh.length+' 条新提醒，可在站内收盘通知中查看');
    }catch(error){if(error.status===401||error.status===403)stop();}
    finally{running=false;if(!stopped&&active(ctx))timer=setTimeout(poll,60000);}
  }
  function visible(){if(!document.hidden)void poll();}
  ctx.signal?.addEventListener('abort',stop,{once:true});
  document.addEventListener('visibilitychange',visible);void poll();return stop;
}
