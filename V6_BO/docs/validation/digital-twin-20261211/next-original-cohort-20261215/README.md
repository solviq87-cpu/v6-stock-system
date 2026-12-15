# 原选股复盘、同股推荐与评分的证据核验

原范围见 [#168](https://github.com/solviq87-cpu/v6-stock-system/issues/168)、[原条件与缺口](../condition-review-20261215/README.md) 和 [原验收表](../ACCEPTANCE_80.md)。起点为 `f6901a96fb20adf4d65be009bf50aca72a39d702`。本附件只记录取证与修复，未签收整项或条件。

## 新增公开证券归档复核

主线后续取得原漏选、竞价与收盘资料。[逐股交叉核验](MISSED-RESEARCH.md)给出 09.l、09.m、09.q 的有限事后研究候选。下表原有缺口限于当时点冻结、全分母和统计结论，不把后收件当成历史首知。补做的 [50.e 条件置换检验](SCORE-TEST.md)使用同日竞价综合分排序，检验已做，未证实优势。其他 16 句的缺口不变。另有统计与推送复盘文件元信息，未取私档正文。公共雷达跨日研究 GET 被原网关白名单拒绝，未绕过。12 月 15 日信号证据目录内有 16 个证券子目录，不能用数量证明存在合格后效。

## 原件范围

- 主线已核验 12 月 4、7、8、9、10、11、15 日生产 `daily-pick-research` 的 34 条事件，其中 17 次冻结均不可用，扫描未确认，另 17 次后效记录无逐股事实。未重读原件。不可把空行解释为已完成扫描后合法零入选。按 `pick-producer-freeze.js`，七类独立发布与中央冻结共用这份分日档案，但属于各自的发布范围。12 月 8 日[旧回执](../../../../../docs/validation/fayo-intelligence-skills-1.2/v3/increment-delivery-observation-20261208/README.md)中 12 月 4、7 日的四次冻结属于同一来源，不能重复计数。
- 仓库中 11 月 30 日 [600000 单股公开原档复核](../../../../../docs/validation/fayo-cards-pick-review-20261201/PUBLIC_REPLAY.json) 原判依据不足。另两份跨模块回放指向同一事件哈希。历史行情可核实价格，不能补出当日选股决定。12 月 8 日旧回执中的 11 月 24 日工作区分析和诊断也没有形成可复核的信号与后效对。
- 起点 Git 树中检查了 3,086 份 JSON、JSONL 及对应 gzip 文件。按下方原字段检出 40 个文件，逐类核来源。含 8 条独立发布的[原工作进程评估](../../../../../docs/design/fayo-terminal-20261210/evidence/producer-evidence/report.json)、[盘中雷达](../../../../../docs/validation/fayo-opportunity-radar-20261203/report.json)、[真实价格配隔离选股](../../../../../docs/validation/fayo-stage3/maturity-readback.json)、版本回归的漏选清单等均为隔离样本。其余命中包括接口声明、测试夹具、旧回执和调查报告。源码树 `V6_BO/stats.json` 的 signals 为空，不代表生产记录。另检查 15 份 tar.gz 和 zip 成员名，跟踪和雷达命中为源码或测试日志。此检索不排除树外资料或采用其他字段的档案。
- 原接线为 `server.js:1422` 的 signal-evidence、`intraday-discoveries.js` 的公共盘中冻结、`server.js:1740` 的 logSignal 和 `stats.json`、`server.js:15679` 的 learn_missed_seals、`server.js:81` 的 research-workspace。信号目录含非公开范围，只取可合法区分的公共证券字段。统计档按日配额剪枝，不能提供全分母。涨停漏选档按竞价和冲板识别范围保留盘后代码及摘要，没有持久化每只股票的当时扫描阶段与排除依据。通知记录不在本次读取范围。

- 12 月 15 日主线补查的目录级回执 `source-directory-metadata-20261215.json` 显示，`data/signal-evidence` 有 13 个日期目录（11 月 23 至 27 日，12 月 2、4、7 至 11、15 日），`data/research-workspace` 有 310 个文件。目录计数无法证明这些文件的信号类别、公开范围、身份、首知、同源价格与后效，也不能据此断言没有真实信号。原有 `server.js` 的 `strategy-cohort` 只读入口通过 `radar-strategy-cohort.js` 与 `radar-next-session-review.js` 区分公共雷达，将根信号、策略和首个价格锚点与下一交易日观察对照。它的毛价变化不能替代中央选股、未选分母或净收益。

在干净起点仓库根目录可复核字段检索。此处只显示路径和文件数。

```python
import gzip, re, subprocess
paths = subprocess.check_output(['git','ls-files','-z','*.json','*.jsonl','*.json.gz','*.jsonl.gz']).decode().split('\0')[:-1]
keys = re.compile(rb'"(daily-pick-freeze|daily-pick-producer-freeze|calendar-final-ohlcv-v1|missList|evidenceArchiveStatus|publicMarketDiscovery|opportunityRadar|freezeHash|rootSignalId|signalId|signalIds)"')
hits = []
for path in paths:
    with (gzip.open if path.endswith('.gz') else open)(path,'rb') as source:
        if keys.search(source.read()):
            hits.append(path)
print(len(paths),len(hits),*hits,sep='\n')
```

## 接线修复

1. 同一原决策的当日研究、近期四类、退化观察和评分序次共用原时点检查。策略晚于信号、控制报价晚到、旧后效撤回或同期限回执冲突，均保留读取分母并停止把该窗口当作有效后效。原日期回执、历史计数和原始冻结不改写。排名靠后的 near 和去策略对照 contrast 沿原生产者的合格池范围复核，不能代表全市场。
2. 反复推荐的衰减原先会混入仅入选一次的股票。例中甲两次后效为 +1%、+2%，乙仅首次为 +9%。原口径把第二次 +2% 与首组均值 +5% 比较，错误提示衰减。现在保留全部序次原均值，另用同股相对首次的配对差（甲 +1 个百分点）。同股共享前向交易日的后效不再进入独立配对，缺首次后效不借用其他股票。第 5 次起同股先算平均差，再按股汇总。一次配对下降仅是描述，不能证明长期单调退化。
3. 决策中心的 decisionId 已包含日期和代码。相同决定的重复冻结不增加样本。评分桶保留观察总数、成熟与未知数和原均值，另披露成熟证券数及按股等权均值。按既有调用方样本要求核对不同证券，未提供阈值或原始适用身份时保留未知。不同桶仍可能包含同一股票，统计显著性与市场因果均未认证。
4. 所有窗口仍为 T+1、3、5、10、20 个交易日的未复权价格变化。未改策略、权重、费用、日历、评分边界或样本门槛。没有把执行回执、净收益或历史零样本补入原价窗。

## 工程验证

本地 Node v24.22.3。合成反例只验证代码路径。三段修前记录分别为 [8 过 5 败](before.tap.gz)、[0 过 5 败](before-repeats.tap.gz)、[1 过 1 败](before-weighting.tap.gz)，后两段是继续检查同股配对和桶内重复权重时按新增用例单独运行。[修后专项](after.tap) 160 过、0 败、0 跳过。两源码与测试文件 node --check、git diff --check 通过。专项命令从 V6_BO 执行。

```bash
node --test --test-reporter=tap tests/{daily-pick-review,daily-pick-review-defect-batch-a,dtl-nextbatch2-consumers,dtl-resumed-projection-boundaries,dtl-review-caller-contracts,dtl-sprintb-case-feature-exclusion,fayo-l32-strategy-review-linkage,pick-producer-freeze,pick-review-long-window,pick-review-horizons,review-case-contract,intelligent-linkage-review-case-index}.test.js
```

两个源码的历史签认原件保持原字节，当前版本绑定由主线集中更新。全量回归与合并门禁留在统一候选核验，未部署、实发或操作账户。回退按本提交一起撤销两个源码及对应测试，并由主线同步恢复对应的 current 绑定。

## 逐原条件的证据边界

下表只列本次核实的范围和仍需原件，沿用原 owner。新反例均未计为真实股票。七个日期未找到可配对的中央信号，单纯等待这批空行到期无法产生后效。对已经形成的真实信号，须按其原交易所日历等到对应目标日及可核收盘资料，不能以自然日或当前补采时间提前成熟。

|原编号|本次核实与待补原件|原责任|
|---|---|---|
|09.l|已拦截晚于决定才生成的策略依据。待同日真实入选身份、报价和版本匹配原成熟标签。|C、QS、DTL|
|09.m|已让合格池排名对照沿原范围进入近期研究。待实扫与未入选分母、原突出标准和对应收益窗。|C、QS、DTL|
|09.n|撤回及身份冲突不再按旧回执归为失败。待真实失败、原风险上下文和失效时点。|C、QS、DTL|
|09.o|控制报价晚到不再按次日下跌确认正确拒绝。待原拒绝门禁、原价和不佳后效共同出现。|C、QS、DTL|
|09.p|同一期限回执冲突不能算有效退化观察。待同策略、成本和环境的前后期净后效。|C/QS、DTL|
|09.q|按桶并列逐次和按股等权结果。待原始分数、固定的桶边界和成熟同股后效。|C/QS、DTL|
|09.r|范围内未选仍不证明行情异常。待可对时的原行情缺失或冲突、扫描决定和应命中证据。|C/DAT、QS|
|14.b|同股首轮配对，重叠前向窗不作独立观察。待长期原推荐序列和可配对的同期限后效。|C/QS、DTL|
|41.a|成功组不接纳晚到策略。待真实选中、原成功定义和表现良好的成熟实例。|C/QS、DTL|
|41.b|失败组不从已撤回后效恢复。待真实选中及按原定义表现不佳的成熟实例。|C/QS、DTL|
|41.c|逐日和近期的排名未中范围已对齐。待原应扫范围内真实未选且后续突出的股票。|C/QS、DTL|
|41.d|原排除身份仍与普通未选分开。待有原门禁原因且后来确实表现不佳的样本，低于突出标准不足以证明不佳。|C/QS、DTL|
|42.a|特征汇总与重新核验的当前案例对齐。待成功组形成时已知的特征及可对照原样本。|QS、C、DTL|
|42.b|保留基准与未复权价格的口径区别。待可比市场环境、同期限成本、真实基准及独立检验期。|QS、C/DAT、DTL|
|44.a|合格池排名对照只说明局部筛选范围。待明显上涨未选股和当时扫描、过滤、迟到的分支原证。|C/QS、DTL|
|45.a|控制报价时点复核已接入，缺真实原风险或策略门禁排除和同期限可验证后效。|C/QS、DTL|
|45.b|拒绝后的涨跌不等于过滤价值。待同范围、可成交性、成本与同期入选对照。|QS、C/DAT、DTL|
|50.e|[两日历史检验](SCORE-TEST.md)已去重，49 只可比，39 只未知。跨日聚类区间未知，未证明高分有优势。|C/QS、DTL|
|53.e|跨期比较不借用有冲突的毛价窗。待连续、同规则、成本与环境可比的净后效，分离数据、执行和环境变化。|QS、C/DAT、DTL|
|80.i|四类与多期限复盘对齐逐股原后效复核。待真实的成功、失败、漏选和正确拒绝组，以及可追溯的原始分母。|C/QS、DTL|
