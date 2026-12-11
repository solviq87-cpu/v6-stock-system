"""Observed source-version differences. Zero differences stay visible zeros."""
import hashlib,json,datetime,tempfile,os,math
from pathlib import Path
p=Path(__file__).resolve().parent
raw=(p/'result.json').read_bytes();d=json.loads(raw);i=json.loads((p/'independent.json').read_text())
assert i['status']=='arithmetic-reproduced-on-supplied-archive'
assert i['resultSha256']==hashlib.sha256(raw).hexdigest() and i['resultBytes']==len(raw)
assert d['canTrade'] is False and d['feedIndependenceCertified'] is False and d['sourceIndependentlyAuthenticated'] is False
assert d['coverage']['actualCommonDates']==len(d['rows'])==119
labels={'open':'开盘','high':'最高','low':'最低','close':'收盘'}
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib import font_manager
assert any(f.name=='Noto Sans CJK JP' for f in font_manager.fontManager.ttflist)
plt.rcParams['font.family']='Noto Sans CJK JP';plt.rcParams['axes.unicode_minus']=False
fig,axes=plt.subplots(1,2,figsize=(11.2,4.3),layout='constrained',gridspec_kw={'width_ratios':[1.6,1]})
dates=[datetime.date.fromisoformat(r['date']) for r in d['rows']];delta=[r['deltaCny']['close'] for r in d['rows']]
assert all(math.isfinite(v) for v in delta)
axes[0].plot(dates,delta,'.-',markersize=3,linewidth=.7,color='#6861a6',label='全部119日期实际差额')
axes[0].axhline(0,color='#999999',linestyle='--',linewidth=.8,label='相同价格参照：0元')
if not any(delta):axes[0].set_ylim(-.01,.01);axes[0].set_yticks([-.01,0,.01]);axes[0].text(.5,.65,'119个收盘差额全部为真实零',transform=axes[0].transAxes,ha='center')
axes[0].set_ylabel('腾讯 − 新浪收盘价（元）');axes[0].set_title('全部共同日期的收盘差额',loc='left');axes[0].tick_params(axis='x',rotation=25)
axes[0].set_xlim(dates[0],dates[-1]);chosen=[dates[j] for j in [0,23,47,71,95,118]];axes[0].set_xticks(chosen,[day.strftime('%m-%d') for day in chosen]);axes[0].set_xlabel('提供日期（2026年）')
axes[0].legend(loc='lower left',fontsize=8);axes[0].spines[['top','right']].set_visible(False)
axes[1].axis('off');axes[1].set_title('四字段完整汇总：差额单位为元',loc='left')
cell=[[labels[s['field']],str(s['equalDates']),str(s['differentDates']),f"{s['absoluteDifferenceCny']['median']:.4f}",f"{s['absoluteDifferenceCny']['max']:.4f}"] for s in d['summary']]
table=axes[1].table(cellText=cell,colLabels=['字段','相同','不同','绝对差\n中位','最大\n绝对差'],loc='center',cellLoc='center');table.auto_set_font_size(False);table.set_fontsize(9);table.scale(1,2)
fig.text(.01,-.06,'600000未复权封存版本 | 共同日期2026-06-05至11-27 | 每字段119项，476不是独立样本数\n新浪11月27日、腾讯11月30日取得；2026-12-11事后计算。价格一致不认证来源独立/定稿/真实交易可用；±0.01仅展示刻度，非误差界。',fontsize=8)
total=sum(s['equalDates'] for s in d['summary']);all_equal=total==476
rows='\n'.join(f"|{labels[s['field']]}|{s['comparedDates']}|{s['equalDates']}|{s['differentDates']}|{s['absoluteDifferenceCny']['median']:.6f}|{s['absoluteDifferenceCny']['p95']:.6f}|{s['absoluteDifferenceCny']['max']:.6f}|" for s in d['summary'])
rel='\n'.join(f"|{labels[s['field']]}|{s['absoluteRelativePct']['median']:.6f}%|{s['absoluteRelativePct']['p95']:.6f}%|{s['absoluteRelativePct']['max']:.6f}%|" for s in d['summary'])
report=f"""# 两份封存版本的四价是否一致？

固定119个共同日期中，开、高、低、收合计{total}/476项相同。{'四字段所有价差均为真实零。' if all_equal else '存在价差，逐字段和逐日期证据完整保留。'}这只说明两份已封存版本在这些字段上的一致性，不证明供应商独立、谁更准确、历史每日可知或行情可以交易。

![全日期价差和四字段汇总](source-price-differences.png)

## 核心数字

|字段|共同日期|相同日期|不同日期|绝对差中位（元）|95分位（元）|最大绝对差（元）|
|---|---:|---:|---:|---:|---:|---:|
{rows}

分位为Type-7经验统计，不是置信区间。每字段119项来自同一股票、相同日期；476是四字段比较次数，不是476只股票或独立效果样本。

|字段|相对绝对差中位|相对绝对差95分位|相对绝对差最大|
|---|---:|---:|---:|
{rel}

相对差分母固定使用较早取得的新浪版本，只是比较参照，不把新浪当真值。未设结果后的容忍阈值或修改原价格。

## 时间范围和不比较的内容

新浪120根提供日期为2026-06-04至11-27，腾讯120根为06-05至11-30；交集119日，新浪独有06-04和腾讯独有11-30各1日不进入价格对照，不补值。共同范围内缺失比较值0、排除畸形行0；完整交易日覆盖仍未知，未把日期交集当交易所认证。

两份数据均声明600000、未复权、人民币价格，新浪于11月27日15:48:01.090 UTC取得，腾讯于11月30日13:05:17.596 UTC取得。时间不同，源时间、终态、修订及公司行为未外部认证；这是一项事后版本核对，不是同时行情核验或12月现状。

成交量差异与容量敏感性已经由DTL实际完成，本批不重算；沿[原容量结果](../../../V6_BO/docs/validation/digital-twin-20261211/CAPACITY.md)和`capacity-result.json.volumeSourceComparison`，只引用其原结论。两个版本缺成交额，不造成交额或VWAP。四价一致不能抵消其他字段的已知差异。

## 支持、反对和未知

这项计算支持“这两份版本在共同日期的价格字段相同”。它不支持“两个独立来源已经证明这些价格一定正确”。同一上游、共同数据处理或后来修订都是尚未排除的解释；不能依据价格一致确定独立性或提高正式数据认证等级。原研究仍保留单股、源真实性、历史时点及独立效果样本0的限制。

所有日期都保留在[result.json](result.json)的派生差额中，可按日期返回原SHA限定档案核对。当前不存在非零价差案例；`largestDifferenceReference`按日期顺序给首个并列日期，仅作可查询定位，不捏造失败或异常。没有策略成功/失败、因果、预测或交易收益结论。

## 可复核与后续条件

[源审计](source-audit.json)保存新浪内嵌原响应、归一档、腾讯原包、单位/复权映射及SHA；[固定计划](plan.json)在计算前规定全交集、四字段、参照及容差。独立Python从两份原响应数值文本作Decimal核对，不读取JS期望作为答案，回执见[independent.json](independent.json)。结果正文SHA256 `{i['resultSha256']}`。算术复核不认证源事实。

后续若取得合法原始定稿、修订链、共同精确时点和独立上游证明，应在新版本下重新评价；现在不降低原`compareMarketFeeds`独立imported/时点门禁，不伪造其合格身份。当前只为离线中文证据，正式数据质量消费者和持续更新仍需C/D接线，未部署或实发。

复现原版本按同目录`study.cjs`、`verify.py`、`render.py`；有效原结果优先复用，不重复市场计算。只使用原公开有限离线档案和已有依赖，无新增采集、付费资源、生产操作、策略修改或真实交易。
"""
with tempfile.TemporaryDirectory(prefix='qs-source-render-',dir=p) as tmp:
 t=Path(tmp);fig.savefig(t/'source-price-differences.png',dpi=165,bbox_inches='tight');(t/'RESULTS.md').write_text(report)
 os.replace(t/'source-price-differences.png',p/'source-price-differences.png');os.replace(t/'RESULTS.md',p/'RESULTS.md')
plt.close(fig)
print('Rendered actual source-version differences, retaining real zero values.')
