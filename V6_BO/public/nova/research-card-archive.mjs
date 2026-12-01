// Share the existing editor-only workspace read among cards on the same route.
const reads = new WeakMap();
export async function readCardArchive(ctx, symbol) {
  const scope = ctx.signal || ctx;
  const code = typeof symbol === 'object' && symbol ? (symbol.code || symbol.symbol) : symbol;
  if (code && !/^\d{6}$/.test(code)) throw Error('归档证券代码无效');
  const previous = reads.get(scope);
  if (previous && previous.code === code) return previous.job;
  const query = new URLSearchParams({limit:'1'});
  if (code) query.set('symbol',code);
  const job = ctx.api('/api/research/workspace?' + query,{signal:ctx.signal}).then(response => {
    if (response?.ok !== true || !response.result) throw Error('研究档案暂时无法读取');
    if (code && response.result.selectedRun && response.result.selectedRun.symbol !== code) throw Error('归档证券不一致');
    return response.result;
  });
  reads.set(scope,{code,job});
  try { return await job; }
  finally { if (reads.get(scope)?.job === job) reads.delete(scope); }
}

export function projectCardArchive(view, section) {
  const run = view.selectedRun;
  if (!run) {
    if (section==='decision' && view.dailyConclusion?.sourceScreenId &&
        view.screening?.runId===view.dailyConclusion.sourceScreenId && Number.isSafeInteger(view.screening.inputTotal)) return {result:{
      source:'封存筛选',asOf:view.dailyConclusion.sourceScreenAsOf,archiveHash:view.dailyConclusion.sourceScreenId,
      scope:view.dailyConclusion.scope,priority:view.dailyConclusion.priority,watch:view.dailyConclusion.watch}};
    return {result:{status:'此范围缺少封存研究记录'},archiveMissing:true};
  }
  const base = {symbol:run.symbol,name:run.name,tradeDate:run.tradeDate,source:run.provider,
    asOf:run.asOf,archiveHash:run.id,note:'封存记录 · '+[run.name,run.symbol].filter(Boolean).join(' ')};
  switch (section) {
    case 'decision': return {result:{...base,assessment:run.decisionAssessment}};
    case 'market': return {result:{...base,regime:run.regime,market:run.context?.indices,scope:run.regimeMeaning}};
    case 'systems': return {result:{...base,systems:run.systems}};
    case 'rules36': return run.research36 ? {result:{...run.research36,...base}} :
      {result:{...base,status:'此归档缺少36项战法运行结果'},archiveMissing:true};
    case 'factors': return {result:{...base,evidence:run.evidence,limitations:run.limitations}};
    case 'linkage': return {result:{...base,linkage:view.marketLinkage}};
    case 'history': return {result:{...base,stock:{symbol:run.symbol,name:run.name,provider:run.provider,priceBasis:run.priceBasis,bars:run.bars}}};
    default: throw Error('未识别的研究档案内容');
  }
}
