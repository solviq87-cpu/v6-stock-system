// Read only the original evaluator's frozen, independently dated horizons.
// No model calls, price reconstruction, cross-forecast voting or writes.
const list=x=>Array.isArray(x)?x:[];
const labels={up:'向上',down:'向下',flat:'持平',unknown:'未知'};
const states={pending:'尚未到期','observed-unverified':'已有未认证观察','missing-outcome':'缺少到期行情','unusable-outcome':'到期行情不可用于核验','input-unavailable':'原输入不可核验','repeated-origin':'同起点重复记录，不参与比较'};
const text=x=>x==null?'未知':String(x);
const price=x=>typeof x==='number'&&Number.isFinite(x)?x.toLocaleString('zh-CN',{maximumFractionDigits:6}):'未知';
const verification=h=>h.directionMatched===true?'方向一致':h.directionMatched===false?'方向不一致':'结果未知';
const status=h=>states[h.observationStatus]||'未知';
function node(tag,value,cls){const el=document.createElement(tag);if(value!=null)el.textContent=value;if(cls)el.className=cls;return el;}
function facts(values){const dl=node('dl',null,'fy-facts');for(const [label,value]of Object.entries(values)){const row=node('div',null,'fy-fact');row.append(node('dt',label),node('dd',text(value)));dl.append(row);}return dl;}
function disclosure(title,...body){const el=node('details',null,'fy-details');el.append(node('summary',title),...body);return el;}
export function forecastHorizonView(contexts){
 const panel=node('article',null,'fy-panel');panel.dataset.forecastHorizons='readonly';panel.append(node('h3','多期限独立核验'));
 if(!contexts||contexts.researchOnly!==true||contexts.canTrade!==false||!Number.isSafeInteger(contexts.total)||contexts.total<0||!Array.isArray(contexts.rows)){
  panel.append(node('p','原服务未提供多期限上下文，不能从不同预测拼接判断。','fy-muted'));return panel;
 }
 panel.append(node('p','同一封存预测的不同期限各自核验；不合并为交易票数或获利概率。价格单位为元，沿原未复权口径，最多显示六位小数。','fy-muted'));
 panel.append(facts({'原封存预测数':contexts.total,'本页上下文':contexts.rows.length,'原展示上限':contexts.limit,'未展示上下文':contexts.omitted}));
 if(!contexts.rows.length){panel.append(node('p','没有本截点可知的封存预测。','fy-muted'));return panel;}
 for(const c of list(contexts.rows).slice(0,20)){
  const direction=c.mixedDirections===true?'期限方向相反':c.mixedDirections===false?'已列期限未见相反方向':'期限方向关系未知';
  const horizons=list(c.horizons).slice(0,4).map(h=>disclosure(text(h.horizon)+' 个交易日 · '+text(h.targetDate)+' · '+status(h)+' · '+verification(h),
   facts({'原预测方向':labels[h.pointDirection]||'未知','原起点收盘价':price(h.baseline),'封存预测价':price(h.point),'后续观察状态':status(h),
    '后续实际方向':labels[h.actualDirection]||'结果未知','方向核验':verification(h),
    '原输入摘要':h.inputFingerprint,'后续观察引用':h.outcomeRunId}),node('p',text(h.verification),'fy-muted')));
  panel.append(disclosure(text(c.symbol)+' · '+text(c.originDate)+' · '+direction+' · '+(list(c.horizons).slice(0,4).map(h=>text(h.horizon)+'日'+status(h)+'，'+verification(h)).join('；')||'没有可核验期限'),
   facts({'封存预测引用':c.forecastId,'原研究引用':c.runId,'模型身份摘要':c.modelKey,'原来源':({tencent:'腾讯',eastmoney:'东方财富',sina:'新浪'})[c.provider]||c.provider,'期限关系':direction}),...horizons,
   node('p',text(c.note),'fy-muted')));
 }
 return panel;
}
