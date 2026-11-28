// UI01/ UI04 display-only candidate. Input must be an already selected row from selectResearchPicks.
// Does not rank, recommend, derive probability, validate an order, or fetch data.
const text=v=>typeof v==='string'&&v.trim()?v.trim():null;
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const time=v=>Number.isSafeInteger(v)&&v>0&&v<8e15;
const chinaDay=v=>new Date(v+28800000).toISOString().slice(0,10);
const day=v=>{if(typeof v!=='string')return null;const s=v.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3'),t=Date.parse(s+'T00:00:00Z');return /^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===s?s:null;};
const artificial=r=>['synthetic','simulated','fixture','mock','imported','testSample','sourceConflict','quoteSourceConflict'].some(k=>r[k]===true)||/simulat|fixture|mock|synthetic|imported|(?:^|[-_:\s])test(?:$|[-_:\s])/i.test([r.quoteSource,r.quoteMode,r.mode].filter(Boolean).join(' '));
export function projectHomePick(row,{dataDay,now=Date.now()}={}){
 if(!row||typeof row.code!=='string'||!/^\d{6}$/.test(row.code)||!time(now)||artificial(row))return null;
 const target=day(dataDay),own=day(row.poolDay);
 if(!target||!own||target!==own||own>chinaDay(now))return null;
 // Only exact original vendor time, not a receipt timestamp or a reconstructed daily bar.
 const source=text(row.quoteSource),at=row.vendorQuoteAt,received=row.receivedAt;
 const provenance=Boolean(source&&time(at)&&time(received)&&at<=received&&received<=now&&
  chinaDay(at)===own&&row.quoteAt===at&&(row.quoteTimestamp==null||row.quoteTimestamp===at)&&[row.sourceTradeDate,row.tradeDate].every(v=>v==null||v===''||day(v)===own));
 const price=provenance&&finite(row.price)&&row.price>0?row.price:null;
 const pct=provenance&&price!==null&&finite(row.pct)?row.pct:null;
 const historical=own!==chinaDay(now)||provenance&&now-at>15000||row.canTrade===false||row.readOnlyBackup===true||row.historicalClose===true||row.quoteStatus==='stale'||/histor|readonly|carried|research/i.test([row.quoteMode,row.mode].filter(Boolean).join(' '))||!provenance;
 return {code:row.code,name:text(row.name)||row.code,dataDay:own,
  price,pct,sector:text(row.sector)||text(row.industry),score:finite(row.score)&&row.score>=0&&row.score<=100?row.score:null,
  scoreLabel:'研究评分（非上涨概率）',why:text(row.selectionWhy),risk:text(row.selectionRisk),selectionSource:text(row.pickSource),
  quoteSource:source,quoteAt:provenance?at:null,receivedAt:provenance?received:null,
  quoteLabel:!provenance?'报价来源或原始时点待核验':price===null?'原报价价格待核验':historical?'历史 / 只读报价，不能据此执行':'原始报价记录（未认证可执行性）',
  // These fields have no confirmed equivalent in the preflight-selected-row contract.
  selectedAt:null,horizon:null,validUntil:null,opportunityLabel:'仅供研究 · 参与条件由原决策与风控中心核验',
  riskLabel:text(row.selectionRisk)||'风险信息待核验，不代表没有风险'};
}
