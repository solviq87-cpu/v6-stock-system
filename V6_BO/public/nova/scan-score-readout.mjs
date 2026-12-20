import {payloadRejection,simulatedMarker,isStrictDateString} from './muse-wiring-state.mjs';

// Validate the arithmetic and security identities before displaying a historic
// component. A missing rule cannot supply a point, a ranking or a final score.
export function scanScoreLines(report,day,now=Date.now()){
 const count=x=>Number.isSafeInteger(x)&&x>=0;
 if(!report||report.kind!=='local-close-review'||report.day!==day||!isStrictDateString(day)||
    report.fullMarketVerified!==false||report.completeForScope!==false||report.canTrade!==false||
    report.canNotify!==false||report.decisionUsable!==false||payloadRejection(report)||simulatedMarker(report)||
    !count(report.knownAt)||report.knownAt>now||!Array.isArray(report.rows)||!report.rows.length||
    report.reviewed!==report.rows.length||!count(report.requested)||report.requested>20||
    report.requested<report.reviewed||!count(report.observed)||report.observed<report.reviewed||
    !count(report.total)||report.total<report.observed||!Array.isArray(report.ruleCoverage)||
    report.ruleCoverage.length!==6)return [];
 const codes=new Set(),lines=[];
 const close=Date.parse(day+'T15:00:00+08:00');
 for(const row of report.rows){
  if(!row||typeof row.code!=='string'||!/^\d{6}$/.test(row.code)||codes.has(row.code)||
    !Number.isFinite(row.pct)||Math.abs(row.pct)>100||row.historyThrough!==day||
    !count(row.quoteAt)||row.quoteAt<close||row.quoteAt>=close+32400000||
    !count(row.receivedAt)||row.quoteAt>row.receivedAt||row.receivedAt>report.knownAt||
    !count(row.historyAt)||row.historyAt<close||row.historyAt>report.knownAt||
    !Array.isArray(row.rules)||row.rules.length!==6||
    !row.rules.every((r,i)=>r?.id===i+1&&['hit','miss','unknown'].includes(r.state)))return [];
  codes.add(row.code);
  const ids=state=>row.rules.filter(r=>r.state===state).map(r=>r.id);
  const hits=ids('hit'),unknown=ids('unknown'),s=row.scoreEvidence;
  if(!s||s.canTrade!==false||s.canNotify!==false||s.finalScore!==null||s.smoothed!==false||
     ![-6,-4,-2,0,2].includes(s.adjustment)||JSON.stringify(s.hitIds)!==JSON.stringify(hits)||
     JSON.stringify(s.unknownIds)!==JSON.stringify(unknown)||
     s.observedRaw!==(hits.length?hits.length*20+row.pct+s.adjustment:null))return [];
  if(hits.length)lines.push(row.code+' · 命中条件 '+hits.join('、')+' · 已知项原始分 '+s.observedRaw.toFixed(2)+
    '（命中 '+hits.length*20+'，涨幅 '+row.pct+'%，筹码与量能调整 '+s.adjustment+'） · 未判 '+(unknown.join('、')||'无'));
 }
 if(report.matched!==lines.length||!report.ruleCoverage.every((r,i)=>r?.id===i+1&&
   ['hit','miss','unknown'].every((v,k)=>r[['hits','misses','unknown'][k]]===report.rows.filter(x=>x.rules[i].state===v).length)))return [];
 return [day+' 收盘复算 · 日线核对 '+report.reviewed+'/'+report.requested+' 只 · 至少命中一项 '+lines.length+
  ' 只。仅列已知项，未计平滑或综合排名，不可交易。',
  '条件（命中 / 未命中 / 缺证据） · '+report.ruleCoverage.map(r=>r.id+'（'+[r.hits,r.misses,r.unknown].join('/')+'）').join(' '),...lines];
}
