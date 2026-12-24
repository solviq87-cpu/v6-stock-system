// C类第五批：模块09复盘学习61。隔离纯函数，供主工程复用审查。
// 口径：缺失null不填零；尾部不足窗口不算收益；防未来函数；样本按时间切分；权重防过拟合。
import {payloadRejection,simulatedMarker,isNegativeBasisText,isStrictDateString} from './muse-wiring-state.mjs';
const fin=v=>typeof v==='number'&&Number.isFinite(v);
export const miss=r=>({value:null,kind:'missing',reason:r});

// T+n收益：prices按日升序，t为信号日索引，买入价须为t之后可成交价由调用方保证；不足窗口返回missing
export function windowReturn(prices=[],t,n,costPct=0){
  if(!Array.isArray(prices)||!Number.isInteger(t)||!Number.isInteger(n)||n<=0)return miss('input-invalid');
  if(t<0||t+n>=prices.length||!fin(costPct)||costPct<0||costPct>10)return miss('window-incomplete-or-cost-invalid');
  const buy=prices[t],sell=prices[t+n];
  if(!fin(buy)||buy<=0||!fin(sell)||sell<=0)return miss('price-missing');
  const v=(sell/buy-1)*100-costPct;
  if(!fin(v))return miss('return-overflow');
  return {value:v,kind:'calculated',buy,sell,n};
}
// 多窗口复盘 T+1/3/5/10/20
export const reviewWindows=(prices,t,windows=[1,3,5,10,20],costPct=0)=>{
  if(!Array.isArray(windows)||windows.some(n=>!Number.isSafeInteger(n)||n<=0)||
     new Set(windows).size!==windows.length)return miss('windows-invalid');
  return Object.fromEntries(windows.map(n=>[`T+${n}`,windowReturn(prices,t,n,costPct)]));};
// 命中率：收益>阈值(费+滑点)才命中，无效样本不计分母
export function hitRate(returns=[],thresholdPct=0){
  if(!Array.isArray(returns)||!fin(thresholdPct))return miss('input-invalid');
  const valid=returns.filter(r=>fin(r)&&r>=-100&&r<=10000); // batch89: 域外收益不计命中
  if(!valid.length)return miss('no-valid-samples');
  const hits=valid.filter(r=>r>thresholdPct).length;
  return {value:hits/valid.length*100,kind:'calculated',hits,total:valid.length,invalid:returns.length-valid.length};
}
// 盈亏比与期望
export function payoff(returns=[]){
  if(!Array.isArray(returns))return miss('input-invalid');
  const valid=returns.filter(r=>fin(r)&&r>=-100&&r<=10000); // batch89: 同 hitRate 域
  const wins=valid.filter(r=>r>0),losses=valid.filter(r=>r<0);
  if(!valid.length)return miss('no-valid-samples');
  const avg=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
  const aw=avg(wins),al=avg(losses);
  return {value:aw!=null&&al!=null&&al!==0?aw/Math.abs(al):null,kind:'calculated',
    avgWin:aw,avgLoss:al,expectancy:avg(valid),winRate:wins.length/valid.length*100,total:valid.length};
}
// 防未来函数：特征时点不得晚于决策时点
export function noLookahead(features=[],decisionTime){
  if(!fin(decisionTime))return {ok:false,violations:['decision-time-missing'],reason:'decision-time-missing'};
  if(!Array.isArray(features))return{ok:false,violations:['input-invalid'],reason:'input-invalid'};
  const bad=features.filter(f=>!fin(f?.time)||f.time>decisionTime);
  return {ok:!bad.length,violations:bad.map(f=>f?.name??'unknown'),reason:bad.length?'future-feature':'ok'};
}
// 样本按时间切分 train/valid/test，禁止随机打乱
export function timeSplit(samples=[],ratios=[0.6,0.2,0.2],purge=20){
  if(!Array.isArray(samples)||samples.length<3||!Array.isArray(ratios)||ratios.length!==3||ratios.some(r=>!fin(r)||r<=0)||Math.abs(ratios.reduce((a,b)=>a+b,0)-1)>1e-9)return miss('input-invalid'); // batch89: ratios 非三段不猜
  if(samples.some(s=>!fin(s?.time)))return miss('time-missing');
  const sorted=[...samples].sort((a,b)=>a.time-b.time);
  if(new Set(sorted.map(s=>s.time)).size<3)return miss('time-not-distinct');
  const n=sorted.length;let nTrain=Math.max(1,Math.floor(n*ratios[0])),nValid=Math.max(1,Math.floor(n*ratios[1]));
  if(!Number.isSafeInteger(purge)||purge<0)return miss('purge-invalid'); // batch89: 非法 purge 此前静默回退 20
  const gap=purge;
  if(nTrain+nValid+gap*2>=n)return miss('split-invalid-purge');
  const train=sorted.slice(0,nTrain),valid=sorted.slice(nTrain+gap,nTrain+gap+nValid),test=sorted.slice(nTrain+gap+nValid+gap);
  if(!train.length||!valid.length||!test.length)return miss('split-invalid');
  if(!(train.at(-1).time<valid[0].time&&valid.at(-1).time<test[0].time))return miss('time-overlap');
  return {train,valid,test,purge:gap};
}
// 学习权重更新：学习率限幅+权重上下限+样本量门槛，防过拟合/单样本大改
export function updateWeight(current,gradient,opts={}){
  const {lr=0.01,maxStep=0.05,min=0,max=1,minSamples=20,samples=0}=opts&&typeof opts==='object'?opts:{};
  if(![lr,maxStep,min,max].every(fin)||lr<0||maxStep<0||min>max||
     !Number.isSafeInteger(samples)||samples<0||
     !Number.isSafeInteger(minSamples)||minSamples<0)return miss('input-invalid');
  if(!fin(current)||!fin(gradient))return miss('input-missing');
  if(samples<minSamples)return {value:current,kind:'unchanged',reason:'samples-insufficient'};
  const rawStep=Math.max(-maxStep,Math.min(maxStep,lr*gradient));
  const value=Math.max(min,Math.min(max,current+rawStep));
  return {value,kind:'calculated',step:value-current};
}
// 权重归一化：负权重/缺失不参与，全缺失返回missing
export function normalizeWeights(weights={}){
  if(!weights||typeof weights!=='object')return miss('input-invalid');
  const entries=Object.entries(weights).filter(([,v])=>fin(v)&&v>0);
  if(!entries.length)return miss('no-valid-weights');
  const maxW=Math.max(...entries.map(([,v])=>v));
  const scaledSum=entries.reduce((s,[,v])=>s+v/maxW,0);
  return {value:Object.fromEntries(entries.map(([k,v])=>[k,(v/maxW)/scaledSum])),kind:'calculated',excluded:Object.keys(weights).length-entries.length};
}
// 复盘证据完整性：信号日/代码/窗口/收益/数据源齐全才可入学习样本
export function reviewEvidence(ev={}){
  if(!ev||typeof ev!=='object'||payloadRejection(ev)||simulatedMarker(ev)||
      (typeof ev.source==='string'&&isNegativeBasisText(ev.source)))
    return {complete:false,missing:['payload-rejected-or-simulated'],learnable:false};
  const need=['code','signalDate','window','returnPct','source'];
  const missing=need.filter(k=>ev[k]==null||ev[k]==='');
  if(!/^\d{6}$/.test(ev.code??''))missing.push('code-format');
  // batch23 M4：signalDate 垃圾/window bogus 不 complete
  if(ev.signalDate!=null&&!isStrictDateString(String(ev.signalDate)))
    missing.push('signalDate-format');
  const winNum=Number.isSafeInteger(ev.window)?ev.window:
    (typeof ev.window==='string'&&/^T\+(\d+)$/i.test(ev.window.trim())?Number(ev.window.trim().slice(2)):null);
  const windowOk=winNum!=null&&winNum>=1&&winNum<=250;
  if(ev.window!=null&&ev.window!==''&&!windowOk)missing.push('window-format');
  if(ev.source!=null&&(typeof ev.source!=='string'||!ev.source.trim()))
    missing.push('source-format');
  if(ev.returnPct!=null&&(!fin(ev.returnPct)||ev.returnPct<-100||ev.returnPct>10000))
    missing.push('returnPct-domain');
  if(typeof ev.code!=='string')missing.push('code-format');
  const complete=!missing.length;
  return {complete,missing:[...new Set(missing)],learnable:complete};
}
// 学习状态机：待复盘→已复盘→已学习，证据不全不进学习
export function learningState(state='pending',ev){
  if(state==='pending'&&reviewEvidence(ev).complete)return {state:'reviewed',changed:true};
  if(state==='reviewed'&&reviewEvidence(ev).learnable)return {state:'learned',changed:true};
  return {state,changed:false,reason:'evidence-incomplete-or-state-final'};
}
// 滚动样本外：窗口内命中率序列，样本不足显missing不填零
export function rollingHitRate(returns=[],window=20,thresholdPct=0){
  if(!Array.isArray(returns)||!Number.isInteger(window)||window<=0||!fin(thresholdPct))return miss('input-invalid');
  const out=[];
  for(let i=0;i<returns.length;i++){
    if(i+1<window){out.push(null);continue;}
    const slice=returns.slice(i-window+1,i+1),valid=slice.filter(fin);
    out.push(valid.length<window*0.8?null:valid.filter(r=>r>thresholdPct).length/valid.length*100);
  }
  return {value:out,kind:'calculated'};
}
// 策略失效判定：样本外期望<=0且样本达门槛才判失效，样本不足不判
export function strategyHealth(returns=[],minSamples=30){
  if(!Array.isArray(returns))return{health:'unknown',reason:'input-invalid',total:0,invalid:0};
  minSamples=Math.max(30,Number.isSafeInteger(minSamples)?minSamples:30);
  let valid;
  try{valid=returns.filter(fin);}catch{return{health:'unknown',reason:'input-unreadable',total:0,invalid:returns.length};}
  const invalid=returns.length-valid.length;
  if(valid.length<minSamples)return {health:'unknown',reason:'samples-insufficient',total:valid.length,invalid};
  // batch89: 无效样本占多数此前仍 healthy,证据主体不可靠不判健康
  if(invalid>valid.length)return {health:'unknown',reason:'invalid-majority',total:valid.length,invalid};
  // 安全均值：先缩放防溢出；收益域外（<-100% 多头不可能）不判健康
  if(valid.some(r=>r<-100||r>10000))
    return {health:'unknown',reason:'return-domain-invalid',total:valid.length,invalid};
  const mean=a=>{const m=Math.max(...a.map(Math.abs),1);return a.reduce((s,x)=>s+x/m,0)/a.length*m;};
  const exp=mean(valid);
  const wins=valid.filter(r=>r>0).length;
  const sorted=[...valid].sort((a,b)=>a-b);
  const mid=Math.floor(sorted.length/2);
  const median=sorted.length%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2;
  const recent=valid.slice(-Math.min(10,valid.length));
  let peak=0,cum=0,maxDrawdownPct=0;
  for(const r of valid){cum+=r;peak=Math.max(peak,cum);maxDrawdownPct=Math.min(maxDrawdownPct,cum-peak);}
  return {health:exp>0&&wins/valid.length>=0.4?'healthy':'degraded',
    expectancy:exp,median,winRate:wins/valid.length*100,total:valid.length,invalid,
    invalidRatio:returns.length?invalid/returns.length*100:0,
    recentExpectancy:mean(recent),maxDrawdownPct,
    note:'healthy口径:期望>0且胜率>=40%(既有口径未改);invalid/recent/drawdown为证据字段'};
}
