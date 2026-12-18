// C类第四批：模块07模拟盘风险49 + 模块12验收27。隔离纯函数，供主工程复用审查。
// 口径：缺失null不填零；未核验不显可交易；签收防重复；证据缺失禁签收。
const fin=v=>typeof v==='number'&&Number.isFinite(v);
export const miss=r=>({value:null,kind:'missing',reason:r});

// 双账对账：同账户/同日/revision/fingerprint一致才对账，冲突停显金额
export function reconcileLedgers(a,b){
  if(!a||!b||typeof a!=='object'||typeof b!=='object')
    return {ok:false,reason:'ledger-missing',missing:['ledger'],conflicts:[]};
  const pick=(o,...keys)=>{for(const k of keys)if(o[k]!=null)return o[k];return null;};
  const norm=o=>({
    account:pick(o,'account','accountId'),
    date:pick(o,'date','day','tradeDate'),
    revision:o.revision??null,
    fingerprint:o.fingerprint??null,
    status:o.status??null,
    cash:pick(o,'cash'),
    availableCash:pick(o,'availableCash'),
    reservedCash:pick(o,'reservedCash'),
    equity:pick(o,'equity'),
    marketValue:pick(o,'marketValue'),
    positions:Array.isArray(o.positions)?o.positions:null,
  });
  const x=norm(a),y=norm(b);
  const missing=[],conflicts=[];
  for(const k of ['account','date','revision','fingerprint','cash','availableCash','reservedCash','positions']){
    if(x[k]==null||y[k]==null)missing.push(k);
  }
  if(x.date!=null&&!/^\d{4}-\d{2}-\d{2}$/.test(String(x.date)))conflicts.push('date');
  if(y.date!=null&&!/^\d{4}-\d{2}-\d{2}$/.test(String(y.date)))conflicts.push('date');
  if(x.revision!=null&&!(Number.isSafeInteger(x.revision)&&x.revision>=1))conflicts.push('revision');
  if(y.revision!=null&&!(Number.isSafeInteger(y.revision)&&y.revision>=1))conflicts.push('revision');
  if(x.fingerprint!=null&&!/^[a-f0-9]{64}$/i.test(String(x.fingerprint)))conflicts.push('fingerprint');
  if(y.fingerprint!=null&&!/^[a-f0-9]{64}$/i.test(String(y.fingerprint)))conflicts.push('fingerprint');
  for(const k of ['account','date','revision','fingerprint']){
    if(x[k]!=null&&y[k]!=null&&String(x[k])!==String(y[k]))conflicts.push(k);
  }
  if((x.status!=null&&x.status!=='reconciled')||(y.status!=null&&y.status!=='reconciled'))
    conflicts.push('status');
  const diffs={};
  for(const k of ['cash','availableCash','reservedCash','equity','marketValue']){
    if(x[k]==null||y[k]==null){
      if(k==='equity'||k==='marketValue')missing.push(k);
      continue;
    }
    if(!fin(x[k])||!fin(y[k])){conflicts.push(k);continue;}
    diffs[k]=x[k]-y[k];
    if(Math.abs(diffs[k])>=0.01)conflicts.push(k);
  }
  if(fin(x.cash)&&fin(x.availableCash)&&fin(x.reservedCash)&&
     Math.abs(x.availableCash+x.reservedCash-x.cash)>=0.01)conflicts.push('cashSum');
  if(fin(y.cash)&&fin(y.availableCash)&&fin(y.reservedCash)&&
     Math.abs(y.availableCash+y.reservedCash-y.cash)>=0.01)conflicts.push('cashSum');
  if(x.positions&&y.positions){
    const normP=rows=>rows.map(r=>`${r?.code??r?.symbol??''}:${r?.shares??r?.quantity??''}:${r?.cost??''}`).sort().join('|');
    const badQty=rows=>rows.some(r=>!(Number.isSafeInteger(r?.shares??r?.quantity)&&(r?.shares??r?.quantity)>=0));
    if(badQty(x.positions)||badQty(y.positions))conflicts.push('positionsQty');
    else if(normP(x.positions)!==normP(y.positions))conflicts.push('positions');
  }
  const uniq=v=>[...new Set(v)];
  if(missing.length||conflicts.length){
    return {ok:false,reason:conflicts.length?'conflict':'missing-fields',
      missing:uniq(missing),conflicts:uniq(conflicts),diffs};
  }
  return {ok:true,cash:x.cash,availableCash:x.availableCash,reservedCash:x.reservedCash,
    equity:x.equity,marketValue:x.marketValue,diff:diffs.cash??0,diffs,
    positionsCount:x.positions.length,reason:'balanced'};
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
// T+1可卖：当日买入当日不可卖，昨日及更早买入今日可卖；负数/未来日期/无效输入返回 null 不猜。
export function sellableQty(pos={},today){
  const qty=pos.qty??pos.quantity;
  const buyDate=pos.date??pos.buyDate??pos.todayBuyDate;
  const validDay=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&
    !Number.isNaN(Date.parse(d+'T00:00:00Z'));
  if(!Number.isSafeInteger(qty)||qty<0||!validDay(today)||!validDay(buyDate))return null;
  if(buyDate>today)return null;
  let sellable;
  if(buyDate<today){
    sellable=qty; // 昨日买入今日可卖（todayBuy 指买入日数量，不再扣减）
  }else{
    const todayBuy=pos.todayBuy??0;
    if(!Number.isSafeInteger(todayBuy)||todayBuy<0)return null;
    sellable=Math.max(0,qty-todayBuy);
  }
  const explicit=pos.sellable??pos.availableQty??pos.available;
  if(explicit!=null){
    if(!Number.isSafeInteger(explicit)||explicit<0)return null;
    sellable=Math.min(sellable,explicit);
  }
  return Math.max(0,Math.min(qty,sellable));
}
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
// 签收门禁：统计字段齐全且互斥合计=total、全通过、证据齐全才允许
export function signoffGate(stats,ev){
  const fields=['total','passed','failed','blocked','untested','unknown'];
  if(!stats||fields.some(k=>!Number.isSafeInteger(stats[k])||stats[k]<0))
    return {allowed:false,reason:'stats-incomplete'};
  if(stats.total<=0)return {allowed:false,reason:'not-all-passed'};
  const sum=stats.passed+stats.failed+stats.blocked+stats.untested+stats.unknown;
  if(sum!==stats.total)return {allowed:false,reason:'stats-mismatch',sum,total:stats.total};
  if(stats.failed>0)return {allowed:false,reason:'has-failed'};
  if(stats.blocked>0)return {allowed:false,reason:'has-blocked'};
  if(stats.untested>0)return {allowed:false,reason:'has-untested'};
  if(stats.unknown>0)return {allowed:false,reason:'has-unknown'};
  if(stats.passed!==stats.total)return {allowed:false,reason:'not-all-passed'};
  const ec=evidenceComplete(ev);
  if(!ec.complete)return {allowed:false,reason:'evidence-incomplete',missing:ec.missing};
  if(ev.total!=null&&ev.total!==stats.total)return {allowed:false,reason:'evidence-total-mismatch'};
  if(ev.passed!=null&&ev.passed!==stats.passed)return {allowed:false,reason:'evidence-passed-mismatch'};
  return {allowed:true};
}
// 防重复签收幂等
export function signOnce(record,id,revision){
  if(!id||!revision)return {signed:false,reason:'id-or-revision-missing'};
  if(record&&record.id===id&&record.revision===revision)return {signed:false,reason:'duplicate',record};
  return {signed:true,record:{id,revision}};
}
// 回归判定：字段齐全、全过、无取消、覆盖不低于基线且无新增失败
export function regressionVerdict(cur={},base={}){
  const intOk=v=>Number.isSafeInteger(v)&&v>=0;
  if(!intOk(cur.passed)||!intOk(cur.failed)||cur.passed<=0)
    return {pass:false,reason:'result-missing-or-empty'};
  for(const k of ['total','skipped','cancelled','unknown']){
    if(cur[k]!=null&&!intOk(cur[k]))return {pass:false,reason:'result-invalid'};
  }
  if(cur.total!=null){
    const sum=cur.passed+cur.failed+(cur.skipped??0)+(cur.cancelled??0)+(cur.unknown??0);
    if(sum!==cur.total)return {pass:false,reason:'stats-mismatch',sum,total:cur.total};
  }
  if((cur.cancelled??0)>0)return {pass:false,reason:'has-cancelled',cancelled:cur.cancelled};
  if((cur.unknown??0)>0)return {pass:false,reason:'has-unknown',unknown:cur.unknown};
  if(cur.failed>0)return {pass:false,reason:'has-failed',failed:cur.failed};
  if(intOk(base.failed)&&cur.failed>base.failed)return {pass:false,reason:'new-failures'};
  if(intOk(base.passed)&&cur.passed<base.passed)
    return {pass:false,reason:'coverage-drop',passed:cur.passed,basePassed:base.passed};
  return {pass:true};
}
