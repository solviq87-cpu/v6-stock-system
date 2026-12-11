"""Render aggregate observations; no estimator, network access or raw-row export."""
import json
import os
import tempfile
from pathlib import Path
from datetime import datetime, timezone, timedelta
from qs_result_contract import validate_publication, load_json

folder=Path(__file__).resolve().parent
result_bytes=(folder/'real-ohlc-result.json').read_bytes()
data=load_json(result_bytes)
receipt=load_json((folder/'real-ohlc-independent.json').read_bytes())
contract=validate_publication(data,result_bytes,receipt)
fields={field['id']:field for field in contract['fields']}
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib import font_manager
if not any(f.name=='Noto Sans CJK JP' for f in font_manager.fontManager.ttflist):
    raise RuntimeError('中文图表需要现有Noto Sans CJK JP字体；未自动安装或覆盖已提交图表。')
plt.rcParams['font.family']='Noto Sans CJK JP'
plt.rcParams['axes.unicode_minus']=False

estimates=fields['results']['value']
sample=fields['period']['value']
source=fields['source']['value']
observations=sample['returnObservations']
annual_days=sample['periodsPerYear']
values=[row['annualizedVolatilityPct'] for row in estimates.values()]
minimum,maximum=min(values),max(values)
cutoff=datetime.fromtimestamp(data['clocks']['originalResearchCutoff']/1000,timezone(timedelta(hours=8))).date().isoformat()
max_delta=max(receipt['varianceAbsoluteDeltas'].values())
names={'parkinson':'Parkinson','garmanKlass':'Garman-Klass','rogersSatchell':'Rogers-Satchell','yangZhang':'Yang-Zhang','closeToClose':'收盘到收盘'}
fig,ax=plt.subplots(figsize=(8,4.8),layout='constrained')
ax.barh(list(names.values()),[estimates[k]['annualizedVolatilityPct'] for k in names],color=['#7165ae']*4+['#355e83'])
ax.set_xlim(0,max(1,maximum*1.18))
ax.set_xlabel(f'年化波动估计（%）· 按每年{annual_days}日缩放')
ax.set_title(source['symbol']+' · 同一封存窗口的五种描述性估计',loc='left')
for i,k in enumerate(names):
    ax.text(estimates[k]['annualizedVolatilityPct']+.25,i,f"{estimates[k]['annualizedVolatilityPct']:.2f}%",va='center')
ax.spines[['top','right']].set_visible(False)
fig.text(.01,-.045,f"腾讯封存观察 | {data['sample']['from']}至{data['sample']['to']} | {observations}个相邻观测\n供应商定稿与交易日覆盖未认证；不是预测、策略收益或独立样本认证。",fontsize=8)
rows='\n'.join(f"|{names[k]}|{estimates[k]['annualizedVolatilityPct']:.4f}%|{estimates[k]['assumptions']}|" for k in names)
report=f"""# 同一组日线，为何有不同的波动估计？

同一封存窗口的五种估计为{minimum:.2f}%至{maximum:.2f}%。它们采用不同价格范围与假设；数值高低不能证明谁更会预测，也不表示可以赚取这些收益。

![五种实际估计的同窗对照](real-ohlc-estimators.png)

原研究对象为{source['symbol']}，腾讯未复权日线。首根仅作前收参考，{observations}个相邻观测，价格区间为{data['sample']['referenceDate']}至{data['sample']['to']}。原研究截点为{cutoff}；本次{data['clocks']['calculatedOn']}事后重算，不将计算日期当成行情日期。{observations}个日线变化不是{observations}个独立前向策略样本；独立成熟效果样本为0。

|方法|年化波动估计|原方法假设|
|---|---:|---|
{rows}

年化只把每日方差按{annual_days}日约定缩放，不是未来一年的波动预测。比较基准为同窗收盘到收盘估计；无指数相对收益或策略排名。最高与最低差约{maximum-minimum:.2f}个百分点，单股单窗不能判定普遍差异。此前收盘峰值到后续低点的最大回撤为{data['pathRisk']['maxDrawdownPct']:.4f}%，未计费用、滑点和成交约束，不是账户亏损。

支持证据是同一{observations}个相邻观测及原公式对账；反对外推的证据是单股、单来源和单时期。供应商定稿、完整交易日覆盖、公司行为及历史修订仍未独立认证。没有逐笔或盘口，不能推断订单流、机构身份或买卖队列。没有策略收益和因果结论。

原始档案的压缩及正文SHA已核对，原取得时点保留，未联网、未执行策略回放、未外发消息。只保存派生汇总，不复制原行情行。Python标准库独立算术复核五种方差最大绝对差{max_delta:.3g}、回撤差{receipt['drawdownAbsoluteDeltaPct']:.3g}；该复核验证给定原行的算式，不认证供应商事实。回执见[独立算术复核](real-ohlc-independent.json)。本页绑定完整结果正文SHA256为`{receipt['resultSha256']}`（{receipt['resultBytes']}字节），回执或正文不匹配时拒绝重新发布并保留原页面。该身份绑定不替代签名或对同时伪造两份本地文件的鉴定。结构化结果见[real-ohlc-result.json](real-ohlc-result.json)，原始证据沿该文件的archivePath及SHA查询；完整源回执见[原采集归档](../../validation/fayo-intelligence-quality-20261130/live-intake/README.md)。

复现（仓库根目录）：

计算器使用Node内置库，独立算术复核仅用Python标准库；绘图使用本环境已有matplotlib与Noto中文字体，不自动安装依赖。缺绘图工具时仍可复核结构化数值，已提交图表保留原证据身份。

```sh
node docs/research/qs-statistical-completeness-20261211/real-ohlc-study.cjs
python3 docs/research/qs-statistical-completeness-20261211/verify-real-ohlc.py
python3 docs/research/qs-statistical-completeness-20261211/render-real-ohlc.py
```

复用现有`ohlcVolatilityResearch`，同一合同原已有`runEvolutionDiagnostics.volatilityResearch`和`nova/evolution-view.js`消费者。本页是离线中文实例，不能代替正式页面部署或持续运行验收；不修改D的UI文件。后续需合法同口径多证券、独立时期、修订版本及外部复核，方可评价稳定性。来源/许可/样本未齐的条件保持未知，不做当前市场结论或正式策略升级。历史修订由Git版本及结果implementationSha256/formulaFingerprint追踪，不覆盖原归档。
"""
formula_rows='\n'.join(f"|{names[key]}|{data['method']['formulas'][key]}|{estimates[key]['dailyVariance']:.8g}|" for key in names)
report+='\n<details><summary>详细计算口径与实际日方差</summary>\n\n|方法|冻结公式|实际日对数收益方差|\n|---|---|---:|\n'+formula_rows+'\n\n方差单位为小数对数收益的平方；年化波动为其乘声明日数后开方、再换算为百分比。不是可成交收益。\n\n</details>\n'
state_labels={'observed':'已有观察','zero':'真实零值','missing':'数据缺失','insufficient-samples':'样本不足','immature':'尚未成熟','not-run':'未运行','failed':'运行失败','not-applicable':'不适用'}
report+='\n## 研究成果字段与状态\n\n|字段|状态|值或说明|\n|---|---|---|\n'
for field in contract['fields']:
    value=field['value']
    if field['id']=='source':value_text=source['provider']+' / '+source['symbol']+'；来源观察未独立认证；原记录 '+source['runId']
    elif field['id']=='period':value_text=sample['referenceDate']+' 至 '+sample['to']+f'；{observations}个相邻观测，首根作参考'
    elif field['id']=='updated':value_text='原研究截点 '+cutoff+'；事后计算日期 '+data['clocks']['calculatedOn']
    elif field['id']=='method':value_text='冻结五种估计公式及实际日方差已在详细计算口径表逐项列示'
    elif field['id']=='basis':value_text='不复权；日对数收益方差；每年'+str(annual_days)+'日缩放；方法 '+data['method']['formulaVersion']
    elif field['id']=='results':value_text='；'.join(names[key]+' '+format(estimates[key]['annualizedVolatilityPct'],'.4f')+'%' for key in names)
    elif field['id']=='revision':value_text=value['version']+'；'+value['operation']+'；'+value['history']
    else:value_text={'not-run':'未运行','not-applicable':'不适用'}.get(field['state'],'未知') if value is None else str(value)+((' '+field['unit']) if field['unit'] else '')
    text=value_text+(('；'+field['reason']) if field['reason'] else '')
    report+=f"|{field['label']}|{state_labels[field['state']]}|{text.replace('|','／').replace(chr(10),' ')}|\n"
# Build both outputs before replacing either published file. Invalid data and
# rendering failures leave the previous report/plot intact. This is not a
# power-loss atomic multi-file transaction.
with tempfile.TemporaryDirectory(prefix='.qs-publication-',dir=folder) as temporary:
    stage=Path(temporary)
    fig.savefig(stage/'real-ohlc-estimators.png',dpi=150,bbox_inches='tight',metadata={'Software':'FAYO QS original aggregate renderer'})
    plt.close(fig)
    (stage/'REAL_OHLC.md').write_text(report)
    old={name:(folder/name).read_bytes() if (folder/name).exists() else None for name in ('REAL_OHLC.md','real-ohlc-estimators.png')}
    try:
        for name in old:os.replace(stage/name,folder/name)
    except OSError:
        for name,previous in old.items():
            if previous is None:(folder/name).unlink(missing_ok=True)
            else:(folder/name).write_bytes(previous)
        raise
print('Rendered aggregate chart and Chinese evidence page; no network or raw rows.')
