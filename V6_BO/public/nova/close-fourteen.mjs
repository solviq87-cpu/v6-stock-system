import {button,dateTime,h,format} from './ui.js';
import {fourteenAvailableAt,validTurnoverCheck} from './muse-wiring-state.mjs';
import {nativeComparison} from './muse-wiring-batch10.mjs';
import {matchedCloseMarket} from './close-scan-panel.mjs';

export function validateFourteenPage(p,scan,offset,now=Date.now(),proofs=null){
 const fail=()=>{throw Error('十四条件回执与当前收盘批次不一致');};
 if(p?.boardVersion!=null&&!/^[a-f0-9]{64}$/.test(p.boardVersion))fail();
 if(!scan||p?.ok!==true||p.scope!=='close-score-fourteen'||p.snapshotId!==scan.snapshotId||p.day!==scan.day||
    p.offset!==offset||p.total!==scan.counts.scored||p.historicalOnly!==true||p.decisionUsable!==false||
    p.completeForScope!==false||p.canTrade!==false||p.canNotify!==false||p.canTrain!==false||
    !Number.isSafeInteger(p.evaluatedAt)||p.evaluatedAt>now||p.evaluatedAt<scan.knownAt||
    !Array.isArray(p.items)||p.items.length!==Math.min(25,p.total-offset))fail();
 const codes=new Set();
 for(const [i,r] of p.items.entries()){
  if(!/^\d{6}$/.test(r.code)||codes.has(r.code)||r.rank!==offset+i+1||!Number.isFinite(r.score)||
     !Number.isFinite(r.price)||r.price<=0||!/^[0-9a-f]{64}$/.test(r.quoteRecordId))fail();
  codes.add(r.code);
  if(r.status==='unavailable'){
   if(!r.reason||r.rules||r.verdict)fail();
   continue;
  }
  if(r.status!=='available'||r.inputSource!=='tencent'||!r.historySource||!Array.isArray(r.rules)||r.rules.length!==14||
     ![r.historyReceivedAt,r.receivedAt,r.quoteAt].every(t=>Number.isSafeInteger(t)&&t<=scan.knownAt&&t>=Date.parse(scan.day+'T15:00:00+08:00'))||
     r.quoteAt>r.receivedAt||!Number.isSafeInteger(r.minHits)||r.minHits<1||r.minHits>14)fail();
  const w=r.turnoverCheck;
  if(w!=null&&!validTurnoverCheck(w,r.code,scan.day,scan.knownAt))fail();
  let hits=0,unknown=0;
  const receipt={...r,tradeDate:p.day,evaluatedAt:p.evaluatedAt};
  for(const [index,rule] of r.rules.entries()){
   if(rule.i!==index+1||!rule.name||!['hit','miss','unknown'].includes(rule.state))fail();
   if(rule.state==='unknown')unknown++;
   else if(!rule.source||!Number.isSafeInteger(rule.at)||rule.at>p.evaluatedAt)fail();
   if(p.comparisonVersion===1){
    if(!Array.isArray(rule.branches)||typeof rule.invalidation!=='string'||!rule.invalidation.trim())fail();
    if(rule.state==='unknown'){
     if(rule.branches.length||rule.at!=null||rule.source!=null)fail();
    }else{
     const proof=nativeComparison(rule,receipt);
     if(!proof||proof.pass!==(rule.state==='hit'))fail();
     proofs?.set(rule,proof.reason);
    }
   }
   if(rule.state==='hit')hits++;
  }
  const gate=r.rules[10].state;
  if(p.comparisonVersion===1&&(!Array.isArray(r.excluded)||r.excluded.length!==(gate==='miss'?1:0)||
    gate==='miss'&&r.excluded[0]!==r.rules[10].note))fail();
  if(r.board){
   const b=r.board,clock=fourteenAvailableAt({...r,tradeDate:scan.day,evaluatedAt:p.evaluatedAt});
   if(!p.boardVersion||b.boardVersion!==p.boardVersion||b.scope!=='paired-close-sealed'||!Number.isSafeInteger(clock)||
      gate==='unknown'||r.rules[10].source!=='eastmoney'||r.rules[10].at!==clock||
      r.rules[8].state!=='unknown'&&(r.rules[8].source!=='eastmoney'||r.rules[8].at!==clock))fail();
  }else if(gate!=='unknown'||r.rules[8].state!=='unknown')fail();
  const verdict=gate==='miss'?'fail':gate==='unknown'?'unknown':hits>=r.minHits?'pass':hits+unknown<r.minHits?'fail':'unknown';
  if(r.hits!==hits||r.known+unknown!==14||r.unknown!==unknown||r.exclusionPending!==(gate==='unknown')||r.verdict!==verdict)fail();
 }
 return p;
}

function card(row,scan,proofs,select){
 const ok=row.status==='available',text=!ok?'缺证':({pass:'符合',fail:'未通过',unknown:'待判定'})[row.verdict];
 const summary=h('summary',{},row.rank+' · '+row.code+' '+row.name+' · 独立评分 '+format(row.score)+' · '+text);
 const detail=h('details',{class:'fy-details','data-fourteen-code':row.code},summary);
 if(!ok){detail.append(h('p',{},row.reason));return detail;}
 detail.append(h('p',{},'命中 '+row.hits+' 项，已判定 '+row.known+' 项，缺证 '+row.unknown+' 项 · 门槛 '+row.minHits+' 项'+
  (row.exclusionPending?' · 第 11 条排除项缺证，不能确认通过':row.excluded?.length?' · 触发排除项':'')),
  h('p',{class:'fy-muted'},'腾讯收盘 '+format(row.price)+' 元 · 报价 '+dateTime(row.quoteAt)+' · 接收 '+dateTime(row.receivedAt)+
    ' · '+row.historySource+' 前复权日线接收 '+dateTime(row.historyReceivedAt)+' · '+row.evaluatorVersion),
  h('p',{style:'overflow-wrap:anywhere'},'报价凭证 '+row.quoteRecordId));
 const gate=row.rules[10];
 detail.append(h('p',{'data-fourteen-risk':row.code},'连板排除风险 · '+gate.note+' · '+
  (row.exclusionPending?'缺证，不能确认通过':row.excluded.length?'触发排除':'未触发该项排除')+'。'+gate.invalidation));
 const b=row.board;
 if(b)detail.append(h('p',{'data-close-board':row.code},
  '东方财富封板档案 · '+b.tradeDate+' · '+b.limitUpCount+' 连板 · 开板 '+(b.breakCount??'未知')+
  ' 次 · 封单 '+(b.sealAmount??'未知')+' 元 · 成交 '+(b.amount??'未知')+' 元 · 接收 '+dateTime(b.receivedAt)+
  '。已核对腾讯收盘价，仅作事后复算。'));
 const w=row.turnoverCheck;
 if(w)detail.append(h('p',{style:'overflow-wrap:anywhere'},'换手率核对 · 腾讯 '+w.quoteTurnover+'% · 同花顺 '+w.historyTurnover+
   '% · 新浪 '+w.sinaTurnover+'% · 扫描取'+(w.selectedSource==='ths'?'同花顺':'腾讯')+' '+w.turnover+'% · 新浪接收 '+dateTime(w.receivedAt)+' · '+w.rawHash));
 for(const r of row.rules){
  const proof=proofs.get(r);
  detail.append(h('p',{'data-fourteen-rule':r.i},
   r.i+' '+r.name+' · '+({hit:'命中',miss:'未命中',unknown:'缺证'})[r.state]+' · '+(r.note||'原判据未附说明')+
   (proof?' · '+proof+' · '+r.source+' '+dateTime(r.at):'')));
 }
 if(select)detail.append(button('核对同批个股与日线',()=>select(row.code,{snapshot:scan.snapshotId})));
 else detail.append(h('a',{href:'muse-live.html#'+new URLSearchParams({code:row.code,scan:scan.snapshotId})},'核对同批个股与日线'));
 return detail;
}

export function mountFourteen(root,ctx){
 const host=h('div');root.append(host);
 let generation;
 function sync(){
  const scan=ctx.role==='edit'&&matchedCloseMarket(ctx.state);
  if(generation===scan?.snapshotId)return;
  generation=scan?.snapshotId;host.replaceChildren();
  if(!scan||ctx.signal.aborted)return;
  const output=h('div',{class:'fy-stack'}),status=h('p',{role:'status'});
  const seen=new Set();
  let boardVersion=null;
  const more=button('核对十四条件',async()=>{
   const offset=seen.size;
   const current=()=>!ctx.signal.aborted&&ctx.role==='edit'&&generation===scan.snapshotId&&
     matchedCloseMarket(ctx.state)?.snapshotId===scan.snapshotId&&host.contains(output);
   if(!current()||more.disabled)return;
   more.disabled=true;status.textContent='核对本批原始报价与日线…';
   try{
    const params=new URLSearchParams({scope:'close',day:scan.day,snapshot:scan.snapshotId,offset});
    const data=await ctx.api('/api/myrules?'+params,{signal:ctx.signal,timeoutMs:30000});
    if(!current())return;
    if(data?.comparisonVersion!==1)throw Error('原始比较依据缺失');
    const proofs=new Map();
    const page=validateFourteenPage(data,scan,offset,Date.now(),proofs);
    if(offset&&boardVersion!==(page.boardVersion??null)){
     output.replaceChildren();seen.clear();more.textContent='重新核对十四条件';
     status.textContent='封板档案已变化，请从首页重新核对。';
     return;
    }
    boardVersion=page.boardVersion??null;
    if(page.items.some(r=>seen.has(r.code)))throw Error('重复证券');
    const rows=page.items.map(r=>card(r,scan,proofs,ctx.select));
    output.append(...rows);page.items.forEach(r=>seen.add(r.code));
    status.textContent='已核对 '+seen.size+'/'+page.total+' 只（含缺证）';
    more.hidden=seen.size>=page.total;more.textContent='继续核对';
   }catch{
    if(current()){status.textContent='本页未核实，未计入已读数量。请重试或刷新批次。';more.textContent='重试本页';}
   }finally{more.disabled=false;}
  });
  host.append(h('section',{class:'fy-panel fy-stack','data-close-fourteen':scan.snapshotId},
    h('h3',{},scan.day+' 收盘候选逐条核对'),
    h('p',{style:'overflow-wrap:anywhere'},'收盘批次 '+scan.snapshotId+' · 扫描数据齐备时点 '+dateTime(scan.knownAt)),
    h('p',{},'按独立评分顺序核对 '+scan.counts.scored+' 只候选。行情和日线在收盘后取得。缺少同批竞价、板块或席位的条件保留未知。仅供回看，不计入原盘中选股或学习。'),
    output,status,more));
 }
 sync();ctx.onState?.(sync);
}
