"""Bound observed scatter and Chinese interpretation; no acquisition."""
import json,hashlib,tempfile,os,math
from pathlib import Path
p=Path(__file__).resolve().parent
raw=(p/'result.json').read_bytes();d=json.loads(raw);i=json.loads((p/'independent.json').read_text())
assert i['resultSha256']==hashlib.sha256(raw).hexdigest() and i['resultBytes']==len(raw)
assert i['status']=='arithmetic-reproduced-on-supplied-archive'
assert d['canTrade'] is False and d['canNotify'] is False and d['sourceIndependentlyAuthenticated'] is False
points=d['points'];n=d['coverage']['providedDatePairs'];assert len(points)==n==20
assert all(math.isfinite(r[k]) for r in points for k in ['centeredLogVolume','returnPctPoints'])
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib import font_manager
assert any(f.name=='Noto Sans CJK JP' for f in font_manager.fontManager.ttflist)
plt.rcParams['font.family']='Noto Sans CJK JP';plt.rcParams['axes.unicode_minus']=False
fig,ax=plt.subplots(figsize=(8.3,5.2),layout='constrained')
ax.scatter([r['centeredLogVolume'] for r in points],[r['returnPctPoints'] for r in points],s=42,color='#6861a6',label=f'全部{n}个提供日期对')
ax.axvline(0,color='#aaaaaa',linestyle='--',linewidth=1);ax.axhline(0,color='#aaaaaa',linestyle='--',linewidth=1,label='本窗对数量均值 / 零价格变化参照')
ax.set_xlabel('当日log1p(成交股数) − 本窗均值（无量纲）');ax.set_ylabel('相邻提供日期收盘变化（%）')
ax.set_title(f"单股同期量价关联接近零：r = {d['metric']['value']:.5f}",loc='left')
ax.legend(loc='lower right',bbox_to_anchor=(1,1.02),fontsize=8)
ax.spines[['top','right']].set_visible(False)
fig.text(.01,-.055,f"腾讯600000封存档 | 配对{d['coverage']['from']}至{d['coverage']['to']}，前收参考{d['coverage']['referenceDate']}\n20对非独立效果样本；11月30日取得，{d['clocks']['calculatedOn']}事后计算；源/公司行为/连续交易日未外部认证。",fontsize=8)
r=d['metric']['value'];pointrows='\n'.join(f"|{x['date']}|{x['returnPctPoints']:.4f}%|{x['centeredLogVolume']:.6f}|" for x in points)
report=f"""# 成交量与涨跌幅：这个窗口的线性关联接近零

原有量价因子的实际值为 **{r:.5f}**，接近零。这表示在这一个单股的20对观察中，价格涨跌幅与当日对数成交量同期线性关联较弱；不是证明市场普遍无关联，也不是未来方向判断。

![20对全部观察与零参照](price-volume-scatter.png)

|核心数字|实际结果|普通解释|
|---|---:|---|
|证券 / 数据源|600000 / 腾讯原封存|单股、单来源，不能代表全市场|
|原输入 / 固定参考窗 / 实际配对|120根 / 21根 / {n}对|只用原有最后20期因子定义，没有挑窗口|
|配对日期|{d['coverage']['from']}至{d['coverage']['to']}|前收参考为{d['coverage']['referenceDate']}|
|Pearson相关系数|{r:.5f}|−1到1的同期线性关系，0为参照，不是收益率或概率|
|排除 / 应有配对|0 / 20|原固定提供窗口齐全，不代表全部交易日已认证|
|独立成熟效果样本|0|不能作策略胜率、因子IC或样本外收益验证|
|置信区间 / p值|未计算|不机械假定20对彼此独立，不用显著性包装小样本|

横轴把同日`log1p(成交股数)`减去本窗均值，便于观察高低量；不是净流入。纵轴为相邻收盘变化，包含上涨、下跌及零值，所有20点都保留。图中零线只作描述参照，没有拟合预测线。

## 方法与真实来源

复用已有`evaluateQualityMomentumResearch`中的`price_volume_corr20`，先通过原120根输入检查，再固定最后21根形成20对。一次调用纯研究诊断，函数内部会计算既有其他诊断，本批只保留这一因子；没有执行历史策略回放、评价其他策略或改变正式权重。原函数保留5位小数，Python从原价格数值文本和原成交量映射独立计算，详见[independent.json](independent.json)与[verify.py](verify.py)。

原供应商响应的成交手数按原适配器声明乘100成为股数，120行精确核对0差异；[source-audit.json](source-audit.json)保留原正文/收据/归档SHA及单位来源。`log1p`不具备严格单位缩放不变性，本次固定使用归档股数，没有在手和股之间改换。这些是供应商报告成交量，不是主动买单、卖单、资金净额或机构身份；单位及供应商事实未向交易所独立认证。

原整包接收时点保留在[result.json](result.json)，仅能确认11月30日取得，不能倒填历史每日可知。本次{d['clocks']['calculatedOn']}是事后计算日期，数据不是12月行情。未复权价格变化不含分红、费用、成交约束或真实收益。

## 支持、反对与未知

支持的仅是一个有限描述：本窗点云和相关系数接近零。它不支持直接用这项同期线性关系认定“较高成交量伴随较大正向涨幅”是稳定规律。小样本、单时期、非线性、波动、市值及市场环境等替代解释仍未知，接近零不代表不存在任何关系。没有未来标签、匹配基准和样本外时期，不能评价这项因子的独立信息或策略增量，不能认定有效或失效。

后续须取得合法多证券、可核版本与公司行为、完整交易日、冻结特征及成熟前向标签，再沿既有因子评价流程验证；当前不调整正式策略。原`research-explanation-projection`已有`qualityFactors`消费者，本次新结果只进入这个离线中文附件，正式页面与持续更新仍由C/D原责任线接入，未冒充上线或自主学习完成。

## 全部配对证据

不重复发布原价格/成交量行，保留原日期及派生观察，支持返回原SHA限定档案核算。

|观察日期|相邻收盘变化|中心化对数成交量（无量纲）|
|---|---:|---:|
{pointrows}

结果正文SHA256：`{i['resultSha256']}`。独立算术复现不等于供应商、因果或市场效果认证。复现按同目录`study.cjs`、`verify.py`、`render.py`顺序；已有回执有效时不重复消耗实验。仅现有Node/Python标准库与绘图依赖，零新采集、付费资源、通知或生产操作。
"""
with tempfile.TemporaryDirectory(prefix='qs-volume-render-',dir=p) as tmp:
 t=Path(tmp);fig.savefig(t/'price-volume-scatter.png',dpi=170,bbox_inches='tight');(t/'RESULTS.md').write_text(report)
 os.replace(t/'price-volume-scatter.png',p/'price-volume-scatter.png');os.replace(t/'RESULTS.md',p/'RESULTS.md')
plt.close(fig)
print('Rendered complete observed scatter; no prediction or causal claims.')
