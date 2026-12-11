"""Chinese scientific figures from the bound research result, no market fetch."""
import hashlib,json,math,tempfile,os
from pathlib import Path
folder=Path(__file__).resolve().parent
raw=(folder/'result.json').read_bytes();data=json.loads(raw)
receipt=json.loads((folder/'independent.json').read_text())
assert receipt['resultSha256']==hashlib.sha256(raw).hexdigest(),'结果与独立复核回执不符'
assert receipt['status']=='arithmetic-reproduced-on-supplied-archive','独立算术尚未通过'
assert data['researchOnly'] is True and data['canTrade'] is False and data['canNotify'] is False
stats=data['statistics'];n=data['coverage']['providedDateAdjacencies'];intervals=data['conditionalMeanIntervals']
assert stats['positive']+stats['negative']+stats['unchanged']==n
assert [row['blockLength'] for row in intervals]==data['plan']['blockLengths']
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib import font_manager
assert any(f.name=='Noto Sans CJK JP' for f in font_manager.fontManager.ttflist),'需要现有中文字体，未自动安装'
plt.rcParams['font.family']='Noto Sans CJK JP';plt.rcParams['axes.unicode_minus']=False
fig,axes=plt.subplots(1,2,figsize=(12,4.8),layout='constrained')
axes[0].bar(range(len(stats['histogram'])),[r['count'] for r in stats['histogram']],color='#6861a6')
axes[0].set_xticks(range(len(stats['histogram'])),[r['interval'] for r in stats['histogram']],rotation=30)
axes[0].set_xlabel('相邻提供日期的收盘变化（%），零值单列')
axes[0].set_ylabel('观察数（个）');axes[0].set_ylim(bottom=0)
axes[0].set_title(f'{n}个已提供邻接变化的经验分布',loc='left')
for i,row in enumerate(stats['histogram']):axes[0].text(i,row['count']+.3,str(row['count']),ha='center',fontsize=9)
for i,row in enumerate(intervals):
    lo,hi=row['interval'];mean=row['estimate']
    assert all(math.isfinite(x) for x in (lo,hi,mean)) and lo<=mean<=hi
    axes[1].errorbar(mean,i,xerr=[[mean-lo],[hi-mean]],fmt='o',capsize=5,color='#355e83')
axes[1].axvline(0,color='#999999',linestyle='--',label='零变化参照')
axes[1].set_yticks(range(len(intervals)),[f"区块长度 {r['blockLength']}" for r in intervals])
axes[1].set_xlabel('均值的条件重采样区间（百分比点）')
axes[1].set_title('三种预声明假设全部保留',loc='left');axes[1].legend(loc='lower right', bbox_to_anchor=(1, 1.02))
for ax in axes:ax.spines[['top','right']].set_visible(False)
fig.text(.01,-.045,f"腾讯600000原封存观察 | {data['source']['from']}至{data['source']['to']} | 原11月30日取得，非12月行情\n来源未独立认证；95%为条件重采样分位，非未来价格/策略收益/已验证覆盖率；区块按提供记录位置计算。",fontsize=9)
q=stats['quantiles'];interval_rows='\n'.join(f"|{r['blockLength']}|{r['interval'][0]:.4f} 至 {r['interval'][1]:.4f}|{r['replications']}|" for r in intervals)
cross=all(r['interval'][0]<=0<=r['interval'][1] for r in intervals)
gate=data['sequenceGate'];gate_text='原函数内部日历与收据门禁返回描述性通过；没有新增外部认证。' if gate['status']=='descriptive-only' else '原函数保持未评估：'+gate['reason']
tail_rows='\n'.join(f"|{kind}|{r['from']}→{r['to']}|{r['value']:.4f}%|" for kind,rows in [('样本低端',data['extremes']['lowest']),('样本高端',data['extremes']['highest'])] for r in rows)
report=f"""# 这段封存价格变化有多分散，均值有多不确定？

同一单股窗口中，{stats['positive']}次上涨、{stats['negative']}次下跌、{stats['unchanged']}次不变。平均变化{stats['meanPctPoints']:.4f}%，中位数{q['0.5']:.4f}%。{'三种区块假设的条件均值区间都包含零，这个样本不足以确认稳定正向均值。' if cross else '区块区间需按全部预声明结果共同阅读，不选择最有利的一组。'}这不是策略胜率、盈利能力或未来走势判断。

![经验分布与条件均值区间](distribution-and-uncertainty.png)

## 核心数字

|指标|实际结果|含义|
|---|---:|---|
|提供日线 / 邻接变化|120 / {n}|首根仅作前收参考，不是120个策略信号|
|平均 / 中位变化|{stats['meanPctPoints']:.4f}% / {q['0.5']:.4f}%|同一提供窗口的描述值，不年化|
|中间一半变化|{q['0.25']:.4f}% 至 {q['0.75']:.4f}%|经验四分位范围，不是置信或预测区间|
|四分位距|{stats['returnIqrPctPoints']:.4f}个百分点|中间一半变化的宽度，Type-7口径|
|总体描述标准差|{stats['returnPopulationSdPctPoints']:.4f}个百分点|分母为这{n}项，不是年化风险|
|样本最低 / 最高变化|{q['0']:.4f}% / {q['1']:.4f}%|已观察极值，不是未来损失边界|
|独立成熟效果样本|0|没有可用于策略效果认定的前向样本|

## 区块假设与反对证据

原有`blockBootstrap`按原日期顺序计算，固定seed={data['plan']['seed']}，每种区块长度{data['plan']['replications']}次；没有使用排序后的收益做区块抽样。三个预声明结果全部保留，没有挑选最窄或最正面的区间。

|区块长度（提供记录位置）|均值条件区间（百分比点）|重采样次数|
|---:|---:|---:|
{interval_rows}

95%是算法使用的分位水平，未经真实重复采样验证覆盖率。循环抽样会人为连接窗口末尾与开头；近似稳定性及区块长度都是研究假设，不是市场事实。1、5、10不是三份独立支持证据，也不自动等于1、5、10个交易日。{gate_text}

## 观察案例与失败边界

|类别|提供日期对|收盘价格变化|
|---|---|---:|
{tail_rows}

这些只是预声明排序选择的样本尾端，不是成功入选或失败入选案例。没有完整冻结信号、未选分母和成熟标签，四类策略样本、胜率、因子IC、上涨概率校准和自主学习效果仍不能计算，不能把119项价格变化变成119个独立策略样本。

## 数据、方法与后续验证

数据为腾讯600000原未复权日线，{data['source']['from']}至{data['source']['to']}，原记录`{data['source']['runId']}`，实际取得时点及原研究截点保留在[result.json](result.json)，本次{data['clocks']['calculatedOn']}仅作事后计算。没有增加或回填12月数据。源正文SHA256为`{data['source']['archiveSha256']}`，只复用原有限离线研究范围，不重复发布原价格行。

复用原`returnDistribution`和`blockBootstrap`，分位采用Type-7；原`closeSequenceResearch`门禁结果原样保留。Python独立复核从原价格数值文本计算、核对分母/分布及固定随机采样，回执见[independent.json](independent.json)。本页仅对应结果正文SHA256 `{receipt['resultSha256']}`；算术复现不认证供应商、历史时点或市场有效性。

未知与反证：仅单股、单源、单时期，供应商定稿、公司行为、完整交易日覆盖与观察独立性未外部认证。未复权价格变化不是含分红总收益；未计费用、可成交、市场冲击；不能从这些价格推断资金身份、因果或全市场环境。

后续应在合法完整的更多证券、独立时期、公司行为及版本证据上重新预声明验证；源不足不调正式阈值。本研究只积累一个可被后续样本推翻的描述性观察，不代表已实现自主学习或正式知识晋级。正式页面及持续更新仍由C/D接线，未发送研究消息或操作生产。

复现：`node docs/research/qs-price-distribution-20261211/study.cjs`，然后执行同目录`verify.py`与`render.py`。绘图仅用已有matplotlib/中文字体；无新依赖或外部采集。不能把草稿或本地复核当成完整集成验收。
"""
with tempfile.TemporaryDirectory(prefix='.qs-distribution-',dir=folder) as temp:
    stage=Path(temp);fig.savefig(stage/'distribution-and-uncertainty.png',dpi=150,bbox_inches='tight');plt.close(fig)
    (stage/'RESULTS.md').write_text(report)
    os.replace(stage/'distribution-and-uncertainty.png',folder/'distribution-and-uncertainty.png')
    os.replace(stage/'RESULTS.md',folder/'RESULTS.md')
print('Rendered observed distribution and conditional mean intervals; not a strategy or forecast.')
