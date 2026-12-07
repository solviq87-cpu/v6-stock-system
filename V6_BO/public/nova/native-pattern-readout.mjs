// Read-only presentation of six existing native/research pattern receipts.
const record=x=>x&&typeof x==='object'&&!Array.isArray(x);
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const date=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const code=c=>typeof c==='string'&&/^\d{6}$/.test(c);
const states=['pass','fail','unknown'];
const label={pass:'原条件命中',fail:'原条件未命中',unknown:'证据未知'};
const names={impulseOrdered:'首段收盘严格递升',pullbackWithinRange:'回撤高低点边界合格',triggerBullish:'末根收阳',downCrossAgeBars:'下穿距末根（根）',sustained:'下穿后短线持续不高于中线',volumeRatio:'量比（倍）',priorHigh60:'前60根最高价',close:'末根收盘价',volumeRatioAtLeast:'量比至少（倍）',closeAbove:'严格突破',priorWindow:'前置根数',
 ma5:'MA5',ma10:'MA10',ma20:'MA20',spreadPct:'均线离散（%）',spreadPctBelow:'离散小于（%）',advancePct:'首段涨幅（%）',retracement:'回撤占首升幅（比例）',peakHigh:'首段最高价',pullbackClose:'回撤最低收盘',triggerClose:'末根收盘',
 impulseBars:'首段根数',pullbackBars:'回撤根数',advancePctAtLeast:'首段涨幅至少（%）',retracementMin:'回撤比例下限',retracementMax:'回撤比例上限',triggerVolumeRatioAtLeast:'末量比至少（倍）',breakout:'突破条件',
 top:'箱顶',bottom:'箱底',rangeRatio:'箱体振幅（比例）',priorBars:'前置根数',rangeRatioBelow:'振幅小于（比例）',
 ma60:'MA60',priorMa60:'此前MA60',downCrossDate:'下穿日期',recross:'末根再上穿',depth:'回撤深度（比例）',pullbackVolumeRatio:'回撤量比',triggerVolumeRatio:'末量比',aboveLongMean:'短均线持续高于长均线',ma:'均线周期',downCrossAgeMin:'下穿距末根至少',downCrossAgeMax:'下穿距末根至多',ma60RiseBars:'长均线上升对照根数',depthMin:'深度下限',depthMax:'深度上限',pullbackVolumeRatioBelow:'回撤量比小于',
 nativeChannel:'原通道',selectedStrongChannel:'选择强势通道',ma20up:'MA20上行',aboveMa10:'收盘达到MA10的99.5%',partBull:'原部分多头条件',drawdownPctRounded:'原回撤（%）',drawdownRatio:'原回撤比例',limitGeneCount:'涨停基因数',limitStreak:'连续涨停数',hiWindow:'高点窗口',geneWindow:'基因窗口'};
const formula={prior60High:'前60根最高价','max(ma5,ma10,ma20)':'MA5/10/20最大值','close>impulseHigh':'收盘严格超过首段最高价','close>priorHigh':'收盘严格超过箱顶'};
function scalar(v){return v===null?'未知':typeof v==='boolean'?(v?'是':'否'):finite(v)?String(v):typeof v==='string'&&v.length>0&&v.length<=160&&!/[\x00-\x1f]/.test(v)?(Object.hasOwn(formula,v)?formula[v]:v):Array.isArray(v)&&v.length<=6&&v.every(finite)?v.join(' / '):null;}
function fieldText(o,keys){if(!record(o))return null;const out=[];for(const k of keys){if(!Object.hasOwn(o,k))return null;const value=scalar(o[k]);if(value===null)return null;out.push(names[k]+' '+value);}return out.join('；');}
function unique(rows,id){const found=Array.isArray(rows)?rows.filter(x=>x?.id===id):[];return found.length===1&&states.includes(found[0].status)?found[0]:null;}
const unknown=(id,title,origin,rule)=>({id,title,origin,rule,status:'unknown',statusText:label.unknown,window:'未知',observed:'未知',threshold:'未知',note:'原回执缺失、不完整或身份冲突'});
function row(id,title,origin,rule,read){const blank=unknown(id,title,origin,rule);if(!read)return blank;return {...blank,...read,statusText:label[read.status],note:read.status==='unknown'?'原条件未得到完整输入；不能视为未命中':'只描述供应的日线条件，未认证实时信号'};}
function windowText(x,expected,end){return x.windowBars===expected&&date(x.windowStartDate)&&x.windowStartDate<=x.windowEndDate&&x.windowEndDate===end?expected+' 根 · '+x.windowStartDate+' 至 '+end:null;}
function nativeRule(p,id,ruleId,min,observedKeys,thresholdKeys){
 const x=unique(p.patterns,id);if(!x||x.ruleId!==ruleId)return null;
 const observed=fieldText(x.observed,observedKeys),threshold=fieldText(x.threshold,thresholdKeys);if(observed===null||threshold===null)return null;
 if(x.status!=='unknown'){
  if(!Number.isSafeInteger(p.barCount)||p.barCount<min||!date(p.inputEndDate))return null;
  const o=x.observed,t=x.threshold;let matched;
  if(ruleId===3){if(![o.ma5,o.ma10,o.ma20,o.close].every(v=>finite(v)&&v>0)||!finite(o.spreadPct)||o.spreadPct<0||!finite(t.spreadPctBelow)||t.spreadPctBelow<0||t.closeAbove!=='max(ma5,ma10,ma20)')return null;matched=o.spreadPct<t.spreadPctBelow&&o.close>Math.max(o.ma5,o.ma10,o.ma20);}
  else{if(!finite(o.volumeRatio)||o.volumeRatio<0||![o.priorHigh60,o.close].every(v=>finite(v)&&v>0)||!finite(t.volumeRatioAtLeast)||t.volumeRatioAtLeast<0||t.closeAbove!=='prior60High'||t.priorWindow!==60)return null;matched=o.volumeRatio>=t.volumeRatioAtLeast&&o.close>o.priorHigh60;}
  if(matched!==(x.status==='pass'))return null;
 }
 return {status:x.status,window:date(p.inputEndDate)?(p.barCount??'未知')+' 根原输入 · 截至 '+p.inputEndDate:'未知',observed,threshold};
}
// Recheck the original research predicate from its original execution facts.
// No new thresholds, live strategy, or additional bar calculation. Legacy
// receipts without the predicate facts cannot be upgraded to a verified row.
const positive=v=>finite(v)&&v>0;
const bool=v=>typeof v==='boolean';
const near=(a,b)=>finite(a)&&finite(b)&&Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(b));
function researchPredicate(id,x){
 const o=x.observed,t=x.thresholds;
 if(!record(o)||!record(t))return null;
 if(id==='research/n-reversal'){
  if(t.impulseBars!==3||t.pullbackBars!==3||t.advancePctAtLeast!==6||t.retracementMin!==.2||t.retracementMax!==.65||t.triggerVolumeRatioAtLeast!==1.2||t.breakout!=='close>impulseHigh'||
    !finite(o.advancePct)||o.advancePct<=-100||![o.peakHigh,o.pullbackClose,o.triggerClose,o.volumeRatio].every(positive)||
    ![o.impulseOrdered,o.pullbackWithinRange,o.triggerBullish].every(bool)||
    (o.advancePct>0?!finite(o.retracement):o.retracement!==null)||o.impulseOrdered&&o.advancePct<=0)return null;
  return o.impulseOrdered&&o.advancePct>=t.advancePctAtLeast&&o.retracement!==null&&o.retracement>=t.retracementMin&&o.retracement<=t.retracementMax&&
   o.pullbackWithinRange&&o.triggerClose>o.peakHigh&&o.triggerBullish&&o.volumeRatio>=t.triggerVolumeRatioAtLeast;
 }
 if(id==='research/web-box-break-close'){
  if(t.priorBars!==15||t.rangeRatioBelow!==.08||t.breakout!=='close>priorHigh'||![o.top,o.bottom,o.triggerClose].every(positive)||o.top<o.bottom||
    !near(o.rangeRatio,o.top/o.bottom-1))return null;
  return o.rangeRatio<t.rangeRatioBelow&&o.triggerClose>o.top;
 }
 if(id==='research/old-duck-head'){
  if(!Array.isArray(t.ma)||t.ma.length!==3||t.ma.some((v,i)=>v!==[5,10,60][i])||t.downCrossAgeMin!==3||t.downCrossAgeMax!==12||t.ma60RiseBars!==5||
    t.depthMin!==.02||t.depthMax!==.15||t.pullbackVolumeRatioBelow!==1||t.triggerVolumeRatioAtLeast!==1.2||
    ![o.ma5,o.ma10,o.ma60,o.priorMa60,o.triggerClose].every(positive)||!bool(o.recross)||o.recross&&o.ma5<=o.ma10)return null;
  if(o.downCrossDate===null)return ['downCrossAgeBars','depth','pullbackVolumeRatio','triggerVolumeRatio','aboveLongMean','sustained'].every(k=>o[k]===null)?false:null;
  if(!date(o.downCrossDate)||o.downCrossDate<x.windowStartDate||o.downCrossDate>=x.windowEndDate||!Number.isSafeInteger(o.downCrossAgeBars)||
    o.downCrossAgeBars<t.downCrossAgeMin||o.downCrossAgeBars>t.downCrossAgeMax||!finite(o.depth)||o.depth>=1||
    ![o.pullbackVolumeRatio,o.triggerVolumeRatio].every(positive)||![o.aboveLongMean,o.sustained].every(bool)||
    o.aboveLongMean&&(o.ma5<=o.ma60||o.ma10<=o.ma60))return null;
  return o.recross&&o.sustained&&o.aboveLongMean&&o.ma60>o.priorMa60&&o.depth>=t.depthMin&&o.depth<=t.depthMax&&
   o.pullbackVolumeRatio<t.pullbackVolumeRatioBelow&&o.triggerVolumeRatio>=t.triggerVolumeRatioAtLeast&&o.triggerClose>o.ma5&&o.triggerClose>o.ma10;
 }
 return null;
}
function experimental(t,id,origin,expected,observedKeys,thresholdKeys){
 const r=t.researchPatterns,x=unique(r?.candidates,id);
 if(!x||r.schemaVersion!==1||r.version!=='research-bar-patterns-v1'||r.scope!=='supplied-daily-bar-research'||r.verifiedLive!==false||r.sourceAndFinalityCertified!==false||r.canTrade!==false||x.version!==r.version||x.origin!==origin||x.researchOnly!==true||x.canTrade!==false)return null;
 const window=windowText(x,expected,t.inputEndDate),threshold=fieldText(x.thresholds,thresholdKeys);
 const observed=x.observed===null&&x.status==='unknown'?'未知':fieldText(x.observed,observedKeys);
 if(threshold===null||observed===null||x.status!=='unknown'&&!window||x.eventDate!==(x.status==='pass'?t.inputEndDate:null))return null;
 if(x.status!=='unknown'){
  const matched=researchPredicate(id,x);
  if(matched===null||matched!==(x.status==='pass'))return null;
 }
 return {status:x.status,window:window||'未知',observed,threshold};
}
function strong(t){
 const x=unique(t.patterns,'analysis/strong-trend-shape');
 if(!x||x.sourceRule!=='analysis.trendPoolCheck/strongOk')return null;
 const window=windowText(x,60,t.inputEndDate);
 const keys=['nativeChannel','selectedStrongChannel','ma20up','aboveMa10','partBull','drawdownPctRounded','drawdownRatio','limitGeneCount','limitStreak','hiWindow','geneWindow'];
 const observed=x.details===null&&x.status==='unknown'?'未知':fieldText(x.details,keys);
 if(observed===null||x.status!=='unknown'&&(!window||x.details.formalPoolAdmission!==null||x.details.hiWindow!==60||x.details.geneWindow!==60))return null;
 if(x.status!=='unknown'){
  const d=x.details;
  if(![d.ma20up,d.aboveMa10,d.partBull,d.selectedStrongChannel].every(bool)||
   ![null,'温和','强势','V反'].includes(d.nativeChannel)||d.selectedStrongChannel!==(d.nativeChannel==='强势')||
   ![d.limitGeneCount,d.limitStreak].every(v=>Number.isSafeInteger(v)&&v>=0&&v<=60)||
   !finite(d.drawdownRatio)||d.drawdownRatio<0||d.drawdownRatio>=1||
   !near(d.drawdownPctRounded,+(d.drawdownRatio*100).toFixed(1)))return null;
  const matched=d.ma20up&&d.aboveMa10&&d.drawdownRatio<=.20&&d.partBull&&d.limitGeneCount>=1&&d.limitStreak<4;
  if(matched!==(x.status==='pass')||d.selectedStrongChannel&&!matched)return null;
 }
 return {status:x.status,window:window||'未知',observed,threshold:'原 strongOk：MA20上行、收盘≥MA10×99.5%、回撤≤20%、部分多头、60根内涨停≥1、连板<4；非正式准入'};
}
export function projectSixPatternReadout(report){
 const auto=report?.patternReadout,manual=report?.systems?.fourteen;
 if(!auto&&!manual?.patternEvidence&&!manual?.technicalPatternEvidence)return null;
 const invalid={status:'unavailable',reason:'六类形态原回执身份、输入日期或权限声明待核验，不显示旧命中。'};
 let p,t,symbol,provider=null,asOf=null;
 if(auto){
  if(auto.schemaVersion!==1||auto.scope!=='original-workspace-native-pattern-readout'||auto.verifiedLive!==false||auto.canTrade!==false||auto.rankingModified!==false||auto.priceBasis!=='unadjusted'||!code(auto.symbol)||auto.symbol!==report.symbol||auto.provider!==report.provider||!['eastmoney','tencent','sina'].includes(auto.provider)||!date(auto.tradeDate)||auto.tradeDate!==report.tradeDate||!Number.isSafeInteger(auto.asOf)||auto.asOf<Date.parse(auto.tradeDate+'T15:10:00+08:00')||auto.asOf>Date.now())return invalid;
  p=auto.patternEvidence;t=auto.technicalPatternEvidence;symbol=auto.symbol;provider=auto.provider;asOf=auto.asOf;
 }else{
  if(report.mode!=='independent-research'||report.rankingModified!==false||manual.available!==true)return invalid;
  p=manual.patternEvidence;t=manual.technicalPatternEvidence;symbol=t?.code;
 }
 if(!code(symbol)||p?.schemaVersion!==1||p.scope!=='original-fourteen-bar-input'||p.evaluatorVersion!=='v6-fourteen-native-2'||p.verifiedLive!==false||p.canTrade!==false||
 t?.schemaVersion!==1||t.scope!=='original-analysis-bar-input'||t.code!==symbol||t.verifiedLive!==false||t.canTrade!==false||t.sourceAndFinalityCertified!==false||
 !Array.isArray(p.patterns)||p.patterns.length!==4||!Array.isArray(t.patterns)||t.patterns.length!==3||p.inputEndDate!==t.inputEndDate||t.inputEndDate!==null&&!date(t.inputEndDate)||auto&&t.inputEndDate!==auto.tradeDate)return invalid;
 const rows=[
 row('research/n-reversal','N字反转','独立实验定义 v1','通用N字反转，非原N字涨停',experimental(t,'research/n-reversal','experimental-v1',7,['advancePct','retracement','peakHigh','pullbackClose','triggerClose','volumeRatio','impulseOrdered','pullbackWithinRange','triggerBullish'],['impulseBars','pullbackBars','advancePctAtLeast','retracementMin','retracementMax','triggerVolumeRatioAtLeast','breakout'])),
 row('fourteen/volume-left-peak','倍量过左峰','十四条原规则第13条','原倍量及前60根高点',nativeRule(p,'fourteen/volume-left-peak',13,61,['volumeRatio','priorHigh60','close'],['volumeRatioAtLeast','closeAbove','priorWindow'])),
 row('fourteen/ma-glue-break','均线粘合突破','十四条原规则第3条独立分支','粘合子条件，非第3条整体得分',nativeRule(p,'fourteen/ma-glue-break',3,60,['ma5','ma10','ma20','close','spreadPct'],['spreadPctBelow','closeAbove'])),
 row('research/web-box-break-close','箱体突破','原WEB收盘公式研究重放','非原平台突破，未执行原WEB运行时',experimental(t,'research/web-box-break-close','V6_WEB/box_break-close-replay',16,['top','bottom','rangeRatio','triggerClose'],['priorBars','rangeRatioBelow','breakout'])),
 row('research/old-duck-head','老鸭头','独立实验定义 v1','再金叉研究候选',experimental(t,'research/old-duck-head','experimental-v1',80,['ma5','ma10','ma60','priorMa60','downCrossDate','downCrossAgeBars','recross','sustained','depth','pullbackVolumeRatio','triggerVolumeRatio','aboveLongMean','triggerClose'],['ma','downCrossAgeMin','downCrossAgeMax','ma60RiseBars','depthMin','depthMax','pullbackVolumeRatioBelow','triggerVolumeRatioAtLeast'])),
 row('analysis/strong-trend-shape','强势趋势','原分析函数','仅 strongOk 形态，非正式趋势池准入',strong(t))];
 return {status:'available',symbol,provider,asOf,inputEndDate:t.inputEndDate,rows,verifiedLive:false,canTrade:false,rankingModified:false};
}
