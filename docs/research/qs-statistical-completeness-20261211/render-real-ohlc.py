"""Render aggregate observations; no estimator, network access or raw-row export."""
import json
from pathlib import Path
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib import font_manager
if not any(f.name=='Noto Sans CJK JP' for f in font_manager.fontManager.ttflist):
    raise RuntimeError('中文图表需要现有Noto Sans CJK JP字体；未自动安装或覆盖已提交图表。')
plt.rcParams['font.family']='Noto Sans CJK JP'
plt.rcParams['axes.unicode_minus']=False

folder=Path(__file__).resolve().parent
data=json.loads((folder/'real-ohlc-result.json').read_text())
estimates=data['estimates']
names={'parkinson':'Parkinson','garmanKlass':'Garman-Klass','rogersSatchell':'Rogers-Satchell','yangZhang':'Yang-Zhang','closeToClose':'收盘到收盘'}
fig,ax=plt.subplots(figsize=(8,4.8),layout='constrained')
ax.barh(list(names.values()),[estimates[k]['annualizedVolatilityPct'] for k in names],color=['#7165ae']*4+['#355e83'])
ax.set_xlim(0,27)
ax.set_xlabel('年化波动估计（%）· 按每年252日缩放')
ax.set_title('600000 · 同一封存窗口的五种描述性估计',loc='left')
for i,k in enumerate(names):
    ax.text(estimates[k]['annualizedVolatilityPct']+.25,i,f"{estimates[k]['annualizedVolatilityPct']:.2f}%",va='center')
ax.spines[['top','right']].set_visible(False)
fig.text(.01,-.045,f"腾讯封存观察 | {data['sample']['from']}至{data['sample']['to']} | 119个相邻观测\n供应商定稿与交易日覆盖未认证；不是预测、策略收益或独立样本认证。",fontsize=8)
fig.savefig(folder/'real-ohlc-estimators.png',dpi=150,bbox_inches='tight',metadata={'Software':'FAYO QS original aggregate renderer'})
plt.close(fig)
rows='\n'.join(f"|{names[k]}|{estimates[k]['annualizedVolatilityPct']:.4f}%|{estimates[k]['assumptions']}|" for k in names)
report=f"""# 同一组日线，为何有不同的波动估计？

同一封存窗口的五种估计为21.88%至23.51%。它们采用不同价格范围与假设；数值高低不能证明谁更会预测，也不表示可以赚取这些收益。

![五种实际估计的同窗对照](real-ohlc-estimators.png)

原研究对象为600000，腾讯未复权日线。首根仅作前收参考，119个相邻观测，价格区间为{data['sample']['referenceDate']}至{data['sample']['to']}。原研究截点为2026-11-30；本次2026-12-11事后重算，没有增加或回填任何12月行情。119个日线变化不是119个独立前向策略样本；独立成熟效果样本为0。

|方法|年化波动估计|原方法假设|
|---|---:|---|
{rows}

年化只把每日方差按252日约定缩放，不是未来一年的波动预测。比较基准为同窗收盘到收盘估计；无指数相对收益或策略排名。最高与最低差约1.64个百分点，单股单窗不能判定普遍差异。此前收盘峰值到后续低点的最大回撤为{data['pathRisk']['maxDrawdownPct']:.4f}%，未计费用、滑点和成交约束，不是账户亏损。

支持证据是同一119个窗口及原公式对账；反对外推的证据是单股、单来源和单时期。供应商定稿、完整交易日覆盖、公司行为及历史修订仍未独立认证。没有逐笔或盘口，不能推断订单流、机构身份或买卖队列。没有策略收益和因果结论。

原始档案的压缩及正文SHA已核对，原取得时点保留，未联网、未执行策略回放、未外发消息。只保存派生汇总，不复制原行情行。Python标准库独立算术复核五种方差最大绝对差小于3e-19、回撤差0；该复核验证给定原行的算式，不认证供应商事实。回执见[独立算术复核](real-ohlc-independent.json)。结构化结果见[real-ohlc-result.json](real-ohlc-result.json)，原始证据沿该文件的archivePath及SHA查询；完整源回执见[原采集归档](../../validation/fayo-intelligence-quality-20261130/live-intake/README.md)。

复现（仓库根目录）：

计算器使用Node内置库，独立算术复核仅用Python标准库；绘图使用本环境已有matplotlib与Noto中文字体，不自动安装依赖。缺绘图工具时仍可复核结构化数值，已提交图表保留原证据身份。

```sh
node docs/research/qs-statistical-completeness-20261211/real-ohlc-study.cjs
python3 docs/research/qs-statistical-completeness-20261211/verify-real-ohlc.py
python3 docs/research/qs-statistical-completeness-20261211/render-real-ohlc.py
```

复用现有`ohlcVolatilityResearch`，同一合同原已有`runEvolutionDiagnostics.volatilityResearch`和`nova/evolution-view.js`消费者。本页是离线中文实例，不能代替正式页面部署或持续运行验收；不修改D的UI文件。后续需合法同口径多证券、独立时期、修订版本及外部复核，方可评价稳定性。来源/许可/样本未齐的条件保持未知，不做当前市场结论或正式策略升级。历史修订由Git版本及结果implementationSha256/formulaFingerprint追踪，不覆盖原归档。
"""
(folder/'REAL_OHLC.md').write_text(report)
print('Rendered aggregate chart and Chinese evidence page; no network or raw rows.')
