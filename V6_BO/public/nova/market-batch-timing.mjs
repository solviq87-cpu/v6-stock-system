// One market generation only. Snapshot capture precedes publication and
// neither timestamp is a security's source clock.
const count=n=>Number.isSafeInteger(n)&&n>=0;
const number=n=>count(n)?String(n):'未核';
const clock=t=>new Date(t+28800000).toISOString().slice(0,23).replace('T',' ');
const elapsed=(a,b)=>count(a)&&count(b)&&a>0&&b>=a?number(b-a)+' 毫秒':'未核';
export function batchPanel(state,now=Date.now()){
 const a=state?.marketAcquisition,d=state?.dashboard??state?.acquisitionBinding;
 if(!a||!d||a.canTrade!==false||a.canNotify!==false||a.fullMarketCertified!==false||
    a.stale||a.locked||a.error||a.conflict||a.ok===false||!Array.isArray(a.batchTimings)||!a.batchTimings.length||
    !/^[a-f0-9]{64}$/.test(a.snapshotVersion)||a.snapshotVersion!==d.snapshotVersion||
    ![a.startedAt,a.stockSnapshotAt,a.publishedAt].every(count)||a.startedAt<=0||
    a.startedAt>a.stockSnapshotAt||a.stockSnapshotAt!==d.observedAt||
    a.stockSnapshotAt>a.publishedAt||a.publishedAt>now||a.publishedAt>8e15||
    clock(a.publishedAt).slice(0,10)!==state.marketClock?.day)return null;
 const box=document.createElement('details');
 box.dataset.batchTiming=a.snapshotVersion;
 box.className='small muted';
 box.style.overflowWrap='anywhere';
 const line=(tag,text)=>{const node=document.createElement(tag);node.textContent=text;box.append(node);};
 line('summary','全市场分批回执 · '+number(a.batchTimings.length)+' 批');
 line('p','快照 '+clock(d.observedAt)+' · 发布 '+clock(a.publishedAt)+' 北京时间 · 整轮 '+elapsed(a.startedAt,a.publishedAt)+'。仅记录采集过程，个股时效按原报价核对。');
 for(const [i,t] of a.batchTimings.entries()){
  if(!t)continue;
  const source=({eastmoney:'东财',tencent:'腾讯'})[t.provider]||'来源待核';
  line('p','第 '+(i+1)+' 批 · '+source+(t.page?' 第 '+number(t.page)+' 页':'')+' · 提交 '+number(t.returned)+' 条 · 计算排队耗时 '+elapsed(t.enqueuedAt,t.workStartedAt)+' · 处理 '+elapsed(t.workStartedAt,t.completedAt)+' · 入队至策略首读 '+elapsed(t.enqueuedAt,t.strategyReadAt));
  if(t.repairRound)line('p','补页轮次 '+number(t.repairRound)+' · 补页新增证券 '+number(t.newSymbols)+' · 同名册发布时初筛有效 '+number(t.recoveredAtPublication));
  const p=t.pressure;
  if(p)line('p','入队时研究档案待读 '+number(p.waitingReads)+' · 运行中研究任务 '+number(p.activeResearch)+' · 后台占用 / 新任务上限 '+number(p.backgroundActive)+' / '+number(p.backgroundLimit)+' · 风控占用 / 专用名额 '+number(p.riskActive)+' / '+number(p.riskLimit));
 }
 return box;
}
