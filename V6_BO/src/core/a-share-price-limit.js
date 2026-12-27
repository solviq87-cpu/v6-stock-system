'use strict';
// B02 限价金额与最小变动单位：A股涨跌停价的精确十进制计算。
// 全部用整数分运算，禁止 Math.round(preClose*(1±rate)*100)/100 的浮点
// 近似——扫描证实其在 1.15/2.65/10.45 等价格上给出与十进制四舍五入
// 相反的一分钱（如 2.65×0.9=2.385 → 浮点得 2.38，正确 2.39）。
// 制度版本按生效日期区分（创业板 2020-08-24 起 20%、北交所 2021-11-15
// 起 30%）；2026 年修订版（R01–R03）的逐项核对属 B01，完成前
// regime 证据状态保持 'baseline-table-pending-2026-audit'，不得冒充已认证。
// 与仓库既有风格一致的严格日期：正则+回读校验，2026-13-01 之类必拒绝
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
// rateBp: 涨跌幅的万分之一整数（10% → 1000）。限幅价=前收×(1±rate)，
// 四舍五入到分：floor((cents×(10000±rateBp)+5000)/10000)。
function roundToTickCents(cents,rateBp,direction,{minimumChange=false}={}){
 if(!Number.isSafeInteger(cents)||cents<1||!Number.isSafeInteger(rateBp)||rateBp<1||rateBp>=10000||!['up','down'].includes(direction))return NaN;
 const mult=10000+(direction==='up'?rateBp:-rateBp);
 let result=(BigInt(cents)*BigInt(mult)+5000n)/10000n;
 if(minimumChange){
  const base=BigInt(cents);
  if(direction==='up'&&result<=base)result=base+1n;
  if(direction==='down'&&result>=base)result=base-1n;
  if(result<1n)result=1n;
 }
 return result<=BigInt(Number.MAX_SAFE_INTEGER)?Number(result):NaN;
}
function minimumChangeApplies({code,asOf}){
 return day(asOf)&&asOf>='2026-07-06'&&['sh-main','sz-main','chinext','star'].includes(boardOf(code));
}

function boardOf(code){
 if(!/^\d{6}$/.test(code||''))return null;
 if(code.startsWith('688'))return 'star';
 if(code==='302132'||/^(300|301)/.test(code))return 'chinext';
 if(/^(8|4|920)/.test(code))return 'bse';
 if(code.startsWith('60'))return 'sh-main';
 if(/^(000|001|002|003)/.test(code))return 'sz-main';
 return null;
}
// ST 判定以调用方显式标记为准；仅当未提供时才按名称提示并标注推断来源。
function rateBpFor({code,st,asOf}){
 const board=boardOf(code);
 if(!board)return {status:'unknown',reason:'unsupported-code'};
 return rateBpForBoard({board,st,asOf});
}
// An anonymous research chart may declare a board without an instrument code.
// Never invent a sample code or use this path to repair an invalid code.
function rateBpForBoard({board,st,asOf}){
 if(!['sh-main','sz-main','main','star','chinext','bse'].includes(board))
  return {status:'unknown',reason:'unsupported-board'};
 if(!day(asOf))return {status:'unknown',reason:'invalid-as-of'};
 const stFlag=st===true;
 switch(board){
  case 'star':return {status:'ok',board,rateBp:2000,regime:'star-20pct-since-2019-07-22'};
  case 'chinext':
   return asOf<'2020-08-24'
    ?{status:'ok',board,rateBp:stFlag?500:1000,regime:'chinext-10pct-before-2020-08-24'}
    :{status:'ok',board,rateBp:2000,regime:'chinext-20pct-since-2020-08-24',stNote:stFlag?'创业板ST自2020-08-24起仍适用20%（注册制口径）':null};
  case 'bse':
   return asOf<'2021-11-15'
    ?{status:'unknown',reason:'bse-not-listed-before-2021-11-15'}
    :{status:'ok',board,rateBp:3000,regime:'bse-30pct-since-2021-11-15'};
  default:
   return {status:'ok',board,rateBp:stFlag&&asOf<'2026-07-06'?500:1000,regime:asOf<'2026-07-06'?'main-board-10pct-st-5pct':'main-board-2026-10pct-including-risk-warning'};
 }
}
// Reuse the existing A-share price-unit check without inferring a market or
// granting rule/execution approval to a price alone.
function priceToTickCents(price){
 if(typeof price!=='number'||!Number.isFinite(price)||price<=0)return null;
 const cents=price*100,rounded=Math.round(cents);
 return Number.isSafeInteger(rounded)&&Math.abs(cents-rounded)<=1e-6?rounded:null;
}
function exactLimitPrices({code,preClose,st,asOf,noLimit=false}){
 if(typeof preClose!=='number'||!Number.isFinite(preClose)||preClose<=0)return {status:'unknown',reason:'invalid-preclose'};
 const c=priceToTickCents(preClose);
 if(c===null)return {status:'unknown',reason:'preclose-not-tick-aligned'};
 const rate=rateBpFor({code,st,asOf});
 if(rate.status!=='ok')return rate;
 if(noLimit===true)return {status:'ok',board:rate.board,regime:rate.regime,noLimit:true,limitUpCents:null,limitDownCents:null,evidenceStatus:'baseline-table-pending-2026-audit'};
 const minimumChange=minimumChangeApplies({code,asOf});
 const up=roundToTickCents(c,rate.rateBp,'up',{minimumChange}),down=roundToTickCents(c,rate.rateBp,'down',{minimumChange});
 if(!Number.isSafeInteger(up)||!Number.isSafeInteger(down))return {status:'unknown',reason:'price-out-of-range'};
 return {status:'ok',board:rate.board,regime:rate.regime,noLimit:false,
  limitUpCents:up,
  limitDownCents:down,
  rateBp:rate.rateBp,stNote:rate.stNote??null,
  evidenceStatus:'baseline-table-pending-2026-audit'};
}
// 边界恰好相等视为触及涨/跌停（整数分比较，无浮点容差）。
function isLimitUp(priceCents,limitUpCents){return Number.isSafeInteger(priceCents)&&Number.isSafeInteger(limitUpCents)&&priceCents>=limitUpCents;}
function isLimitDown(priceCents,limitDownCents){return Number.isSafeInteger(priceCents)&&Number.isSafeInteger(limitDownCents)&&priceCents<=limitDownCents;}
module.exports={exactLimitPrices,roundToTickCents,minimumChangeApplies,boardOf,rateBpFor,rateBpForBoard,isLimitUp,isLimitDown,priceToTickCents};
