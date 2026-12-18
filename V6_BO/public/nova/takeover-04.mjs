// C类第四批：模块07模拟盘风险49 + 模块12验收27。隔离纯函数，供主工程复用审查。
// 口径：缺失null不填零；未核验不显可交易；签收防重复；证据缺失禁签收。
const fin=v=>typeof v==='number'&&Number.isFinite(v);
export const miss=r=>({value:null,kind:'missing',reason:r});

// 双账对账：同账户/同日/revision/fingerprint一致才对账，冲突停显金额
export function reconcileLedgers(a,b){
  if(!a||!b)return {ok:false,reason:'ledger-missing'};
  for(const k of ['account','date','revision','fingerprint'])
    if(a[k]==null||b[k]==null||a[k]!==b[k])return {ok:false,reason:`mismatch-${k}`};
  if(!fin(a.cash)||!fin(b.cash))return {ok:false,reason:'cash-missing'};
  const diff=a.cash-b.cash;
  return {ok:Math.abs(diff)<0.01,cash:a.cash,diff,reason:Math.abs(diff)<0.01?'balanced':'cash-diff'};
}
// 持仓市值盈亏：缺价不显零
export function positionPnL(pos={}){
  if(!fin(pos.qty)||pos.qty<0)return miss('qty-missing');
  if(pos.qty===0)return {value:0,kind:'calculated',pnl:0};
  if(!fin(pos.price)||pos.price<=0)return miss('price-missing');
  const mv=pos.qty*pos.price;
  const pnl=fin(pos.cost)&&pos.cost>0?mv-pos.qty*pos.cost:null;
  return {value:mv,kind:'calculated',pnl,pnlPct:pnl!=null?mv/(pos.qty*pos.cost)*100-100:null};
}
// 仓位集中度：有效净资产为分母
export function concentration(positions=[],netAssets){
  if(!fin(netAssets)||netAssets<=0)return miss('net-assets-missing');
  const rows=positions.map(p=>({code:p?.code,mv:positionPnL(p).value})).filter(r=>r.code&&fin(r.mv));
  if(!rows.length)return miss('no-valid-positions');
  const total=rows.reduce((s,r)=>s+r.mv,0);
  const max=rows.reduce((m,r)=>r.mv>m.mv?r:m,rows[0]);
  return {value:total/netAssets*100,kind:'calculated',maxSingle:{code:max.code,pct:max.mv/netAssets*100},count:rows.length};
}
// 风险提醒状态机：正常→预警→触发→解除，幂等
export function riskAlert(state='normal',level){
  const order={normal:0,warning:1,triggered:2,resolved:3};
  if(!(level in order))return {state,changed:false,reason:'level-unknown'};
  if(state==='triggered'&&level==='normal')return {state:'resolved',changed:true};
  if(order[level]>order[state]&&state!=='resolved')return {state:level,changed:true};
  return {state,changed:false};
}
// 回撤止损
export function drawdown(peak,current,thresholdPct){
  if(!fin(peak)||peak<=0||!fin(current)||!fin(thresholdPct))return miss('input-missing');
  const dd=(current/peak-1)*100;
  return {value:dd,kind:'calculated',stop:dd<=-Math.abs(thresholdPct)};
}
// T+1可卖
export const sellableQty=(pos={},today)=>fin(pos.qty)&&fin(pos.todayBuy)&&pos.date===today&&today?Math.max(0,pos.qty-pos.todayBuy):null;
// 涨跌停不可成交：触限且无量拒单
export function limitFill(side,price,limitUp,limitDown,volume){
  if(!fin(price)||price<=0)return {fillable:false,reason:'price-missing'};
  if(side==='buy'&&fin(limitUp)&&price>=limitUp&&!(fin(volume)&&volume>0))return {fillable:false,reason:'limit-up-no-volume'};
  if(side==='sell'&&fin(limitDown)&&price<=limitDown&&!(fin(volume)&&volume>0))return {fillable:false,reason:'limit-down-no-volume'};
  return {fillable:true};
}
// 交易费用滑点分项
export function tradeCost(amount,side,rates={}){
  if(!fin(amount)||amount<=0)return miss('amount-missing');
  const commission=Math.max(amount*(rates.commission??0.00025),rates.minCommission??5);
  const stamp=side==='sell'?amount*(rates.stamp??0.0005):0;
  const transfer=amount*(rates.transfer??0.00001);
  const slippage=amount*(rates.slippage??0);
  return {value:commission+stamp+transfer+slippage,kind:'calculated',commission,stamp,transfer,slippage};
}
// 未核验不显可交易
export const canTradeView=a=>({canTrade:a?.verified===true&&a?.locked!==true,reason:a?.verified!==true?'unverified':a?.locked?'locked':'ok'});
// 验收四态互斥统计
export function acceptanceStats(items=[]){
  const s={passed:0,failed:0,blocked:0,untested:0,total:items.length,unknown:0};
  for(const i of items){if(i?.status in s&&i.status!=='total'&&i.status!=='unknown')s[i.status]++;else s.unknown++;}
  return {...s,passRate:s.total?s.passed/s.total*100:null};
}
// 证据完整性：用例/日志/版本指纹齐全
export function evidenceComplete(ev={}){
  const need=['caseId','log','revision','fingerprint'];
  const missing=need.filter(k=>ev[k]==null||ev[k]==='');
  return {complete:!missing.length,missing};
}
// 签收门禁：失败/阻塞/证据缺失禁签收
export function signoffGate(stats,ev){
  if(!stats||!(stats.total>0)||stats.passed!==stats.total)return {allowed:false,reason:'not-all-passed'};
  if(stats.untested>0)return {allowed:false,reason:'has-untested'};
  if(stats.failed>0)return {allowed:false,reason:'has-failed'};
  if(stats.blocked>0)return {allowed:false,reason:'has-blocked'};
  if(stats.unknown>0)return {allowed:false,reason:'has-unknown'};
  if(!evidenceComplete(ev).complete)return {allowed:false,reason:'evidence-incomplete'};
  return {allowed:true};
}
// 防重复签收幂等
export function signOnce(record,id,revision){
  if(!id||!revision)return {signed:false,reason:'id-or-revision-missing'};
  if(record&&record.id===id&&record.revision===revision)return {signed:false,reason:'duplicate',record};
  return {signed:true,record:{id,revision}};
}
// 回归判定：全过且无新增失败
export function regressionVerdict(cur={},base={}){
  if(!fin(cur.passed)||!fin(cur.failed)||cur.passed<=0)return {pass:false,reason:'result-missing-or-empty'};
  if(cur.failed>0)return {pass:false,reason:'has-failed',failed:cur.failed};
  if(fin(base.failed)&&cur.failed>base.failed)return {pass:false,reason:'new-failures'};
  return {pass:true};
}
