import {paperDayEvidence} from './execution-evidence.mjs';
import {paperView} from './muse-wiring-batch10.mjs';
import {isStrictDateString,payloadRejection} from './muse-wiring-state.mjs';

const accounts = [['pool','模拟账户一（跟单盘）'],['pre','模拟账户二（预选盘）']];
const count = n => Number.isSafeInteger(n) && n>=0;
const money = n => Number.isFinite(n) && n>=0 && Number.isSafeInteger(Math.round(n*100))
  && Math.abs(n*100-Math.round(n*100))<1e-6;
const hash = value => typeof value==='string' && /^[a-f0-9]{64}$/.test(value);
const dayOf = t => new Date(t+8*3600000).toISOString().slice(0,10);
const date = value => typeof value==='string' && /^\d{4}-\d\d-\d\d$/.test(value)
  && isStrictDateString(value) && value<=dayOf(Date.now());
const valid = data => data?.ok===true && !data.replica && !payloadRejection(data);

export function balances(paper,ledger) {
  const views=paperView(paper,ledger);
  return accounts.map(([key,label],index)=>{
    const row=views[index], a=paper?.paper?.[key], b=ledger?.paper?.[key];
    const withheld=label+' · 金额未展示，';
    if (row.state==='conflict') return withheld+'双账金额、持仓或版本冲突';
    if (row.state!=='ready' || paper.ok!==true || ledger.ok!==true)
      return withheld+'未取得完整双账证据';
    if (b.authoritative!==true || b.paperOnly!==true || b.brokerConnected!==false ||
        b.accounting?.auditStatus!=='passed' || a.audit?.ok!==true ||
        ![a,b].every(item=>item.accountId===key && item.accounting?.cashEvidence?.accountId===key &&
          item.accounting.cashEvidence.canTrade===false && item.accounting.cashEvidence.status==='reconciled' &&
          ['cash','availableCash','reservedCash'].every(k=>money(item.accounting[k]) && item.accounting[k]===row[k])) ||
        ![row.equity,row.marketValue,row.cash].every(money) || row.cash!==a.cash ||
        !hash(row.fingerprint) || row.checkedAt>Date.now() || dayOf(row.checkedAt)!==row.day ||
        !count(row.positionsCount) || row.positionsCount!==a.positions?.length ||
        Math.round(row.cash*100)+Math.round(row.marketValue*100)!==Math.round(row.equity*100))
      return withheld+'账户身份、余额证据或核验时点未通过';
    return label+' · '+row.day+' · 双账一致，版本 '+row.revision+' · 持仓 '+row.positionsCount+
      ' 只 · 现金 '+row.cash.toFixed(2)+' 元，可用 '+row.availableCash.toFixed(2)+
      ' 元，冻结 '+row.reservedCash.toFixed(2)+' 元 · 账面参考权益 '+row.equity.toFixed(2)+' 元'+
      (Number.isFinite(a.totalPct)?' · '+a.totalPct.toFixed(2)+'%':'');
  });
}

// 'rejected' is the per-account rejection journal, not a response flag.
// Only project it after binding both accounts to their original revisions.
// Keep every record (including rejected orders) under an unambiguous key.
export function executionScoreReceipt(raw,accountsRead,day){
 if(!valid(accountsRead)||!date(day))throw Error('模拟账户版本未核实');
 const evidence={...raw?.evidence};
 for(const [key] of accounts){
  const e=paperDayEvidence(raw,accountsRead.paper?.[key],key,day);
  if(!e||e.rejectionError!==null||!e.rejected||Object.hasOwn(e,'rejectionJournal')||
     Object.keys(e.rejected).sort().join(',')!=='count,head,rows,total,undated')
    throw Error('拒单明细与账户版本未核平');
  const {rejected,...rest}=e;
  evidence[key]={...rest,rejectionJournal:rejected};
 }
 return {...raw,evidence};
}

function scores(data) {
  if (!valid(data) || !date(data.day)) return ['执行评分 · 未取得通过核验的回包'];
  return accounts.map(([key,label])=>{
    const item=data.paper?.[key], title='执行评分 · '+label+' · '+data.day+' · ';
    if (item?.day!==data.day) return title+'缺少同日评分证据';
    if (item.score===null) return title+(['待收盘','无冻结计划','证据待补齐'].includes(item.status)
      ? item.status : '暂无可评项目');
    const {assessed,passed,score}=item;
    if (item.closed!==true || item.status!=='已核验' || item.unknown!==0 || !count(assessed) || !assessed ||
        !count(passed) || passed>assessed || Math.round(passed/assessed*100)!==score)
      return title+'分数与计数证据未核平';
    return title+score+' 分，符合 '+passed+' 项，共核验 '+assessed+' 项';
  });
}

function report(data) {
  const prefix='执行日报 · ';
  const d=data?.dailyReport, r=d?.report;
  if (d?.status==='missing' && d.day===data.day && r===null && date(data.day)
      && valid({...data,dailyReport:{...d,status:undefined}})) return prefix+data.day+' 尚无归档';
  if (!valid(data) || !date(data.day)) return prefix+'未取得通过核验的回包';
  if (d?.status!=='observed' || d.day!==data.day || r?.day!==data.day || r.account!=='pool' ||
      r.protocol!=='paper-execution-daily-report-v1' || r.schemaVersion!==1 ||
      r.score?.day!==data.day || r.score.closed!==true || !hash(d.reportHash) ||
      !hash(d.inputFingerprint) || r.inputFingerprint!==d.inputFingerprint ||
      !count(d.reportVersion) || !d.reportVersion || !count(d.recordedAt) ||
      d.recordedAt!==r.calculatedAt || d.recordedAt>Date.now() ||
      d.recordedAt<Date.parse(data.day+'T15:00:00+08:00')) return prefix+'归档证据未核实';
  return prefix+data.day+' · 跟单盘已归档，版本 '+d.reportVersion;
}

// Never echo account aliases, server diagnostics, raw orders, hashes or identifiers.
export function paperCardCheck(table) {
  const get=route=>table instanceof Map ? table.get(route) : table?.[route];
  const lines=[];
  try { lines.push(...balances(get('/api/paper'),get('/api/paper/ledger'))); }
  catch { lines.push('双账核验 · 证据无效，金额未展示'); }
  try { lines.push(...scores(get('/api/paper/execution-score'))); }
  catch { lines.push('执行评分 · 证据无效'); }
  try { lines.push(report(get('/api/paper/execution-report'))); }
  catch { lines.push('执行日报 · 证据无效'); }
  return lines;
}
