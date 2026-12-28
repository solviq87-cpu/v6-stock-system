// C类第四批：模块07模拟盘风险49 + 模块12验收27。隔离纯函数，供主工程复用审查。
// 口径：缺失null不填零；未核验不显可交易；签收防重复；证据缺失禁签收。
import {payloadRejection,simulatedMarker,isExplicitFalseFlag} from './muse-wiring-state.mjs';
const fin=v=>typeof v==='number'&&Number.isFinite(v);
export const miss=r=>({value:null,kind:'missing',reason:r});

// 双账对账：同账户/同日/revision/fingerprint一致才对账，冲突停显金额
export function reconcileLedgers(a,b){
  if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)||Array.isArray(b))
    return {ok:false,reason:'ledger-missing',missing:['ledger'],conflicts:[]};
  // 合法冻结量是账本业务字段，不是信封锁定拒绝；仅在拒绝判定副本中剔除，
  // 其余拒绝/模拟信号照常。frozen 布尔 true 仍保留判定（锁定态不冒充数量）。
  const stripFrozen=o=>{const c={...o};delete c.frozenCash;
    if(Array.isArray(c.positions))c.positions=c.positions.map(r=>{
      if(!r||typeof r!=='object')return r;const x={...r};
      if(typeof x.frozen==='number')delete x.frozen;delete x.frozenQty;return x;});
    return c;};
  if(payloadRejection(stripFrozen(a))||payloadRejection(stripFrozen(b)))
    return {ok:false,reason:'ledger-rejected',missing:[],conflicts:['payload-rejected']};
  if(simulatedMarker(a)||simulatedMarker(b))
    return {ok:false,reason:'ledger-simulated',missing:[],conflicts:['simulated']};
  const missing=[],conflicts=[];
  const alias=(o,keys,label)=>{
    const vals=keys.filter(k=>o[k]!=null).map(k=>o[k]);
    if(vals.length>1&&vals.some(v=>String(v)!==String(vals[0])))conflicts.push(label+'Alias');
    return vals.length?vals[0]:null;};
  const norm=o=>({
    account:alias(o,['account','accountId'],'account'),
    date:alias(o,['date','day','tradeDate'],'date'),
    revision:o.revision??null,
    fingerprint:o.fingerprint??null,
    status:o.status??null,
    cash:o.cash??null,availableCash:o.availableCash??null,
    reservedCash:o.reservedCash??null,equity:o.equity??null,
    marketValue:o.marketValue??null,
    frozenCash:o.frozenCash??null,
    currency:o.currency??null,unit:o.unit??null,kind:o.kind??null,
    positions:Array.isArray(o.positions)?o.positions:null});
  const x=norm(a),y=norm(b);
  for(const k of ['account','date','revision','fingerprint','status','cash','availableCash','reservedCash','equity','marketValue','positions'])
    if(x[k]==null||y[k]==null)missing.push(k);
  const validDay=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&
    !Number.isNaN(Date.parse(d+'T00:00:00Z'))&&
    new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
  for(const z of [x,y]){
    if(z.account!=null&&(typeof z.account!=='string'||!z.account.trim()))conflicts.push('account');
    if(z.date!=null&&!validDay(z.date))conflicts.push('date');
    if(z.revision!=null&&!(Number.isSafeInteger(z.revision)&&z.revision>=1))conflicts.push('revision');
    if(z.fingerprint!=null&&!/^[a-f0-9]{64}$/i.test(String(z.fingerprint)))conflicts.push('fingerprint');
    if(z.status!=null&&z.status!=='reconciled')conflicts.push('status');
  }
  for(const k of ['account','date','revision','currency','unit','kind']){
    if(x[k]!=null&&y[k]!=null&&String(x[k])!==String(y[k]))conflicts.push(k);
  }
  if(x.fingerprint!=null&&y.fingerprint!=null&&
     String(x.fingerprint).toLowerCase()!==String(y.fingerprint).toLowerCase())
    conflicts.push('fingerprint');
  // 金额按分量化比较：恰差一分必冲突，亚分金额不冒充账本金额。
  const cents=v=>fin(v)?Math.round(v*100):null;
  const moneyOk=v=>fin(v)&&Number.isSafeInteger(cents(v))&&Math.abs(v*100-Math.round(v*100))<1e-6;
  const diffs={};
  for(const k of ['cash','availableCash','reservedCash','equity','marketValue','frozenCash']){
    if(x[k]==null&&y[k]==null)continue;
    if(x[k]==null||y[k]==null){if(k==='frozenCash')missing.push(k);continue;}
    if(!moneyOk(x[k])||!moneyOk(y[k])){conflicts.push(k);continue;}
    diffs[k]=(cents(x[k])-cents(y[k]))/100;
    if(cents(x[k])!==cents(y[k]))conflicts.push(k);
    if(x[k]<0||y[k]<0)conflicts.push(k+'Negative');
  }
  for(const z of [x,y]){
    if(moneyOk(z.cash)&&moneyOk(z.availableCash)&&moneyOk(z.reservedCash)&&
       cents(z.availableCash)+cents(z.reservedCash)!==cents(z.cash))conflicts.push('cashSum');
    if(moneyOk(z.equity)&&moneyOk(z.cash)&&moneyOk(z.marketValue)&&
       cents(z.cash)+cents(z.marketValue)!==cents(z.equity))conflicts.push('equitySum');
  }
  let positionsCount=0;
  if(x.positions&&y.positions){
    const agg=rows=>{
      const m=new Map();
      for(const r of rows){
        if(!r||typeof r!=='object'){conflicts.push('positionsRow');continue;}
        const code=r.code??r.symbol;
        if(typeof code!=='string'||!/^\d{6}$/.test(code)){conflicts.push('positionsCode');continue;}
        if(r.code!=null&&r.symbol!=null&&String(r.code)!==String(r.symbol))conflicts.push('positionsCodeAlias');
        if(r.accountId!=null&&r.accountId!==x.account)conflicts.push('positionsAccount');
        const qty=r.shares??r.quantity;
        if(r.shares!=null&&r.quantity!=null&&r.shares!==r.quantity)conflicts.push('positionsQtyAlias');
        if(!Number.isSafeInteger(qty)||qty<0){conflicts.push('positionsQty');continue;}
        const avail=r.available??r.availableQty??r.sellable??null;
        if([r.available,r.availableQty,r.sellable].some(v=>v!=null&&v!==avail))conflicts.push('positionsAvailAlias');
        const frozen=typeof r.frozen==='number'?r.frozen:(r.frozenQty??null);
        if(typeof r.frozen==='number'&&r.frozenQty!=null&&r.frozen!==r.frozenQty)conflicts.push('positionsFrozenAlias');
        if(avail!=null&&(!Number.isSafeInteger(avail)||avail<0||avail>qty))conflicts.push('positionsAvailable');
        if(frozen!=null&&(!Number.isSafeInteger(frozen)||frozen<0||frozen>qty))conflicts.push('positionsFrozen');
        if(r.cost==null)missing.push('positionsCost');
        else if(!fin(r.cost)||r.cost<0)conflicts.push('positionsCost');
        const price=r.price??null,mv=r.marketValue??null;
        if(price!=null&&(!fin(price)||price<0))conflicts.push('positionsPrice');
        if(mv!=null&&!moneyOk(mv))conflicts.push('positionsMarketValue');
        const cur=m.get(code)||{qty:0,costAmount:0,avail:0,availKnown:true,
          frozen:0,frozenKnown:true,mv:0,mvKnown:true};
        cur.qty+=qty;
        if(fin(r.cost))cur.costAmount+=qty*r.cost;
        if(avail==null)cur.availKnown=false;else cur.avail+=avail;
        if(frozen==null)cur.frozenKnown=false;else cur.frozen+=frozen;
        const rowMv=mv!=null?mv:(price!=null?qty*price:null);
        if(rowMv==null)cur.mvKnown=false;else cur.mv+=rowMv;
        m.set(code,cur);
      }
      // 零持仓行与无行等价
      for(const [c,v] of m)if(v.qty===0&&v.costAmount===0)m.delete(c);
      return m;};
    const mx=agg(x.positions),my=agg(y.positions);
    positionsCount=mx.size;
    const codes=new Set([...mx.keys(),...my.keys()]);
    for(const c of codes){
      const u=mx.get(c),v=my.get(c);
      if(!u||!v){conflicts.push('positions');continue;}
      if(u.qty!==v.qty||Math.abs(u.costAmount-v.costAmount)>=0.005||
         u.availKnown!==v.availKnown||(u.availKnown&&u.avail!==v.avail)||
         u.frozenKnown!==v.frozenKnown||(u.frozenKnown&&u.frozen!==v.frozen)||
         u.mvKnown!==v.mvKnown||(u.mvKnown&&Math.abs(u.mv-v.mv)>=0.005))
        conflicts.push('positions');
    }
    // 持仓市值合计与账本 marketValue 交叉核对（有逐行市值证据时）
    for(const [m,z] of [[mx,x],[my,y]]){
      const rows=[...m.values()];
      if(rows.length&&rows.every(r=>r.mvKnown)&&moneyOk(z.marketValue)&&
         Math.abs(rows.reduce((s,r)=>s+r.mv,0)-z.marketValue)>=0.005)
        conflicts.push('positionsMarketValueSum');
      if(!rows.length&&moneyOk(z.marketValue)&&cents(z.marketValue)!==0)
        conflicts.push('positionsMarketValueSum');
    }
  }
  const uniq=v=>[...new Set(v)];
  if(missing.length||conflicts.length)
    return {ok:false,reason:conflicts.length?'conflict':'missing-fields',
      missing:uniq(missing),conflicts:uniq(conflicts),diffs};
  return {ok:true,cash:x.cash,availableCash:x.availableCash,reservedCash:x.reservedCash,
    equity:x.equity,marketValue:x.marketValue,diff:diffs.cash??0,diffs,
    positionsCount,reason:'balanced'};
}
// 持仓市值盈亏：缺价不显零
export function positionPnL(pos={}){
  if(!Number.isSafeInteger(pos.qty)||pos.qty<0)return miss('qty-missing');
  if(pos.qty===0)return {value:0,kind:'calculated',pnl:0};
  if(!fin(pos.price)||pos.price<=0)return miss('price-missing');
  const mv=pos.qty*pos.price;
  const pnl=fin(pos.cost)&&pos.cost>0?mv-pos.qty*pos.cost:null;
  return {value:mv,kind:'calculated',pnl,pnlPct:pnl!=null?mv/(pos.qty*pos.cost)*100-100:null};
}
// 仓位集中度：有效净资产为分母
export function concentration(positions=[],netAssets){
  if(!Array.isArray(positions)||!fin(netAssets)||netAssets<=0)return miss('input-invalid');
  const byCode=new Map();let missingPrice=0;
  for(const p of positions){
    if(!p||!/^\d{6}$/.test(String(p.code??''))||simulatedMarker(p))
      return miss('position-invalid');
    const mv=positionPnL(p).value;if(!fin(mv)){missingPrice++;continue;}
    byCode.set(p.code,(byCode.get(p.code)||0)+mv);}
  if(missingPrice)return {...miss('price-missing'),missingPrice};
  const rows=[...byCode].map(([code,mv])=>({code,mv}));
  if(!rows.length)return miss('no-valid-positions');
  const total=rows.reduce((s,r)=>s+r.mv,0);
  const max=rows.reduce((m,r)=>r.mv>m.mv?r:m,rows[0]);
  return {value:total/netAssets*100,kind:'calculated',maxSingle:{code:max.code,pct:max.mv/netAssets*100},count:rows.length};
}
// 风险提醒状态机：正常→预警→触发→解除，幂等
export function riskAlert(state='normal',level){
  const order={normal:0,warning:1,triggered:2,resolved:3};
  if(!Object.hasOwn(order,state)||!Object.hasOwn(order,level))return {state:'unknown',changed:false,reason:'state-or-level-unknown'};
  if(state==='triggered'&&level==='normal')return {state:'resolved',changed:true};
  if(state==='resolved'&&(level==='warning'||level==='triggered'))
    return {state:level,changed:true};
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
  if(!pos||typeof pos!=='object'||Array.isArray(pos))return null; // batch89: null 此前抛错
  // batch89: qty/quantity、date/buyDate 别名冲突此前静默取一
  if(pos.qty!=null&&pos.quantity!=null&&pos.qty!==pos.quantity)return null;
  const dateVals=[pos.date,pos.buyDate,pos.todayBuyDate].filter(v=>v!=null);
  if(new Set(dateVals).size>1)return null;
  const qty=pos.qty??pos.quantity;
  const buyDate=pos.date??pos.buyDate??pos.todayBuyDate;
  const validDay=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&!Number.isNaN(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
  if(!Number.isSafeInteger(qty)||qty<0||!validDay(today)||!validDay(buyDate))return null;
  if(buyDate>today)return null;
  let sellable;
  if(buyDate<today){
    sellable=qty; // 昨日买入今日可卖（todayBuy 指买入日数量，不再扣减）
  }else{
    if(pos.todayBuy==null&&pos.sellable==null&&pos.availableQty==null&&pos.available==null)return null;
    const todayBuy=pos.todayBuy??0;
    if(!Number.isSafeInteger(todayBuy)||todayBuy<0)return null;
    sellable=Math.max(0,qty-todayBuy);
  }
  // batch21 A-H7：frozen/locked 扣可卖（布尔锁定=0）
  if(pos.locked===true||pos.isLocked===true||pos.frozen===true)return 0;
  const frozenQty=pos.frozenQty??pos.lockedQty??
    (typeof pos.frozen==='number'?pos.frozen:null)??
    (typeof pos.locked==='number'?pos.locked:null);
  if(frozenQty!=null){
    if(!Number.isSafeInteger(frozenQty)||frozenQty<0)return null;
    sellable=Math.max(0,sellable-frozenQty);
  }
  const explicit=pos.sellable??pos.availableQty??pos.available;
  if([pos.sellable,pos.availableQty,pos.available].some(v=>v!=null&&v!==explicit))return null;
  if(explicit!=null){
    if(!Number.isSafeInteger(explicit)||explicit<0)return null;
    sellable=Math.min(sellable,explicit);
  }
  return Math.max(0,Math.min(qty,sellable));
}
// 触限时，当日成交量不能证明本单能排到。未知状态不放行，也不作为已失败的成交样本。
export function limitFill(side,price,limitUp,limitDown,volume){
  if(!['buy','sell'].includes(side))return {fillable:false,reason:'input-invalid'};
  if(price==null||limitUp==null||limitDown==null)return {fillable:null,reason:'limit-price-missing'};
  if(!fin(price)||price<=0||!fin(limitUp)||!fin(limitDown)||limitDown<0||limitUp<=limitDown)
    return {fillable:false,reason:'input-invalid'};
  if(price>limitUp)return {fillable:false,reason:'above-limit-up'};
  if(price<limitDown)return {fillable:false,reason:'below-limit-down'};
  if(volume==null)return {fillable:null,reason:'volume-missing'};
  if(!fin(volume)||volume<0)return {fillable:false,reason:'input-invalid'};
  if(volume===0)return {fillable:false,reason:price===limitUp?'limit-up-no-volume':
    price===limitDown?'limit-down-no-volume':'no-volume'};
  if(price===limitUp)return {fillable:null,reason:side==='buy'
    ?'limit-up-queue-unconfirmed':'limit-up-counterparty-unconfirmed'};
  if(price===limitDown)return {fillable:null,reason:side==='sell'
    ?'limit-down-queue-unconfirmed':'limit-down-counterparty-unconfirmed'};
  return {fillable:true};
}
// 交易费用滑点分项
export function tradeCost(amount,side,rates={}){
  if(!fin(amount)||amount<=0)return miss('amount-missing');
  if(!rates||typeof rates!=='object'||Array.isArray(rates))return miss('rate-invalid'); // batch89: null 此前抛错
  // batch89: 费率>10%(500%佣金)此前照算,费率域校验
  for(const k of ['commission','stamp','transfer','slippage'])if(rates[k]!=null&&(!fin(rates[k])||rates[k]<0||rates[k]>0.1))return miss('rate-invalid');
  if(rates.minCommission!=null&&(!fin(rates.minCommission)||rates.minCommission<0||rates.minCommission>10000))return miss('rate-invalid');
  if(!['buy','sell'].includes(side))return miss('side-invalid');
  const commission=Math.max(amount*(rates.commission??0.00025),rates.minCommission??5);
  const stamp=side==='sell'?amount*(rates.stamp??0.0005):0;
  const transfer=amount*(rates.transfer??0.00001);
  const slippage=amount*(rates.slippage??0);
  return {value:commission+stamp+transfer+slippage,kind:'calculated',commission,stamp,transfer,slippage};
}
// 未核验不显可交易
export const canTradeView=a=>{
  const rej=a&&typeof a==='object'
    ?(simulatedMarker(a)?'simulated':payloadRejection(a)):'rejected';
  const notReady=a&&typeof a==='object'&&['ready','available','authorized',
    'authenticated','online','healthy','enabled','active','valid']
    .some(k=>isExplicitFalseFlag(a[k]));
  return {canTrade:a?.verified===true&&!rej&&!notReady,
    reason:a?.verified!==true?'unverified':rej||(notReady?'not-ready':'ok')};
};
// 验收四态互斥统计（batch70）：按编号去重——同编号重复只计 duplicates、
// 不重复计状态（1229 份同一编号不得注水成 1229 通过）；缺/空/非字符串
// id 计 missingId 且该项计 unknown、不计 passed；未知状态计 unknown。
// total=去重后唯一编号数+missingId（恒等于四态+unknown 合计，供签收门
// 合计核对），rawTotal 为原始条数，passRate 按去重后 total 计算。
// 向后兼容字段 passed/failed/blocked/untested/total/unknown/passRate 不变。
export function acceptanceStats(items=[]){
  if(!Array.isArray(items))items=[];
  const s={passed:0,failed:0,blocked:0,untested:0,total:0,unknown:0,
    duplicates:0,duplicateIds:[],missingId:0,rawTotal:items.length,uniqueIdCount:0};
  const seen=new Set();
  for(const i of items){
    const id=i&&typeof i==='object'&&typeof i.id==='string'?i.id.trim():'';
    if(!id){s.missingId++;s.unknown++;continue;}
    if(seen.has(id)){
      s.duplicates++;
      if(!s.duplicateIds.includes(id))s.duplicateIds.push(id);
      continue;
    }
    seen.add(id);
    if(['passed','failed','blocked','untested'].includes(i.status))s[i.status]++;
    else s.unknown++;
  }
  s.uniqueIdCount=seen.size;
  s.total=s.passed+s.failed+s.blocked+s.untested+s.unknown;
  return {...s,passRate:s.total?s.passed/s.total*100:null};
}
// 证据完整性：用例/日志/版本指纹齐全
export function evidenceComplete(ev={}){
  if(!ev||typeof ev!=='object')return{complete:false,missing:['caseId','log','revision','fingerprint']};
  const missing=[];
  if(typeof ev.caseId!=='string'||ev.caseId.length<3)missing.push('caseId');
  if(typeof ev.log!=='string'||ev.log.length<10)missing.push('log');
  if(typeof ev.revision!=='string'||!/^[a-f0-9]{7,64}$/i.test(ev.revision))missing.push('revision');
  if(typeof ev.fingerprint!=='string'||!/^[a-f0-9]{64}$/i.test(ev.fingerprint))missing.push('fingerprint');
  return {complete:!missing.length,missing};
}
// 签收门禁（batch70 防自选 baseline 冒充）：baselineTotal 必须与
// stats.total 严格相等（自选 21 冒充 1229、或 1229 冒充 21 均拒）；
// 统计含 duplicates/missingId>0 拒；evidence.total/passed 必填且与
// stats 一致（省略不再绕过）；fingerprint 须声明绑定字段
// evidence.fingerprintOf 恰覆盖 caseId/revision/total/passed（本层为
// 同步纯函数无法复算 sha256 摘要，声明格式校验是最低绑定要求，
// 权威复算/签名仍归主工程独立验收器，不得据此冒充正式签收）。
export function signoffGate(stats,ev,baselineTotal){
  if(!Number.isSafeInteger(baselineTotal)||baselineTotal<=0)return{allowed:false,reason:'baseline-required'};
  const fields=['total','passed','failed','blocked','untested','unknown'];
  if(!stats||typeof stats!=='object'||fields.some(k=>!Number.isSafeInteger(stats[k])||stats[k]<0))
    return {allowed:false,reason:'stats-incomplete'};
  for(const k of ['duplicates','missingId'])
    if(stats[k]!=null&&(!Number.isSafeInteger(stats[k])||stats[k]<0))
      return {allowed:false,reason:'stats-incomplete'};
  if(stats.total!==baselineTotal)
    return {allowed:false,reason:'baseline-mismatch',total:stats.total,baselineTotal};
  if(stats.total<=0)return {allowed:false,reason:'not-all-passed'};
  const sum=stats.passed+stats.failed+stats.blocked+stats.untested+stats.unknown;
  if(sum!==stats.total)return {allowed:false,reason:'stats-mismatch',sum,total:stats.total};
  if((stats.duplicates??0)>0)return {allowed:false,reason:'has-duplicates',duplicates:stats.duplicates};
  if((stats.missingId??0)>0)return {allowed:false,reason:'has-missing-id',missingId:stats.missingId};
  if(stats.failed>0)return {allowed:false,reason:'has-failed'};
  if(stats.blocked>0)return {allowed:false,reason:'has-blocked'};
  if(stats.untested>0)return {allowed:false,reason:'has-untested'};
  if(stats.unknown>0)return {allowed:false,reason:'has-unknown'};
  if(stats.passed!==stats.total)return {allowed:false,reason:'not-all-passed'};
  if(stats.passRate!=null&&(!fin(stats.passRate)||Math.abs(stats.passRate-stats.passed/stats.total*100)>0.11))
    return {allowed:false,reason:'pass-rate-mismatch',passRate:stats.passRate};
  const ec=evidenceComplete(ev);
  if(!ec.complete)return {allowed:false,reason:'evidence-incomplete',missing:ec.missing};
  if(!Number.isSafeInteger(ev.total))return {allowed:false,reason:'evidence-total-required'};
  if(ev.total!==stats.total)return {allowed:false,reason:'evidence-total-mismatch'};
  if(!Number.isSafeInteger(ev.passed))return {allowed:false,reason:'evidence-passed-required'};
  if(ev.passed!==stats.passed)return {allowed:false,reason:'evidence-passed-mismatch'};
  const bound=Array.isArray(ev.fingerprintOf)?ev.fingerprintOf.map(String)
    :typeof ev.fingerprintOf==='string'?ev.fingerprintOf.split(/[+,]/).map(x=>x.trim()).filter(Boolean)
    :[];
  const need=['caseId','revision','total','passed'];
  if(bound.length!==need.length||!need.every(k=>bound.includes(k)))
    return {allowed:false,reason:'evidence-fingerprint-unbound',
      fingerprintOf:ev.fingerprintOf??null,requiredFingerprintOf:need};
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
  if(!base||!Number.isSafeInteger(base.passed)||base.passed<=0)return{pass:false,reason:'baseline-required'};
  if(Number.isSafeInteger(cur?.skipped)&&cur.skipped>Math.max(10,base.passed*0.01))return{pass:false,reason:'skipped-excessive'};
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
  // batch22 中风险：基线 total 已知时当前 total 必填且不得缩水，
  // 基线自身合计矛盾亦不作通过依据
  if(base.total!=null){
    if(!intOk(base.total))return {pass:false,reason:'baseline-invalid'};
    const baseSum=(base.passed??0)+(intOk(base.failed)?base.failed:0)+
      (intOk(base.skipped)?base.skipped:0)+(intOk(base.cancelled)?base.cancelled:0)+
      (intOk(base.unknown)?base.unknown:0);
    if(baseSum!==base.total)return {pass:false,reason:'baseline-mismatch',sum:baseSum,total:base.total};
    if(cur.total==null)return {pass:false,reason:'total-missing'};
    if(cur.total<base.total)return {pass:false,reason:'coverage-shrink',total:cur.total,baseTotal:base.total};
  }
  if((cur.cancelled??0)>0)return {pass:false,reason:'has-cancelled',cancelled:cur.cancelled};
  if((cur.unknown??0)>0)return {pass:false,reason:'has-unknown',unknown:cur.unknown};
  if(cur.failed>0)return {pass:false,reason:'has-failed',failed:cur.failed};
  if(intOk(base.failed)&&cur.failed>base.failed)return {pass:false,reason:'new-failures'};
  if(intOk(base.passed)&&cur.passed<base.passed)
    return {pass:false,reason:'coverage-drop',passed:cur.passed,basePassed:base.passed};
  return {pass:true};
}
