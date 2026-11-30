# 形态研究与修复提醒：基线核查

核查日期：2026-11-30（北京时间）。本专项独立工程基线为
`15cbd5186c54ee3c84359bcba5c2d9d56d4d24bb`，工作区为
`/workspace/scratch/efe976623be8/fayo-patterns`。本记录区分代码接线、隔离执行和真实效果；未查询生产节点、未发送通知、未改用户持仓。

## 工作区保全与边界

| 已有工作区 | 本地 HEAD / 分支 | 核查时状态 |
| --- | --- | --- |
| `e614497535fc/v6-intelligence` | `15cbd5186c54ee3c84359bcba5c2d9d56d4d24bb` / `work/fayo-intelligence-quality-20261130` | 39 个未提交文件；随后只读续接报告为 42，仍在开发 |
| `0b55d9319a70/v6-stock-system` | `ef7cc41482107f4f7ff53a599a39fdba818db49f` / `work/fayo-assistant-closeout-20261130` | 182 个未提交文件；推送专项 |
| `d1231d228727/fayo` | `28abdbbc67ba9909dab8ef5317f8ad2eac3d41f2` / `work/fayo-assistant-closeout-20261130` | 22 个未提交文件 |
| `d1231d228727/fayo-reviewed` | 同上 HEAD / `work/fayo-assistant-reviewed-fixes-20261130` | 64 个未提交文件 |
| `9dffe103f177/v6-stock-system` | `a36750cd65a509f01c45b65f4be1e97e0978becf` / `feat/kline-unified-learning-20261122` | 干净，但属于旧基线 |

上述为 `/workspace/scratch/` 下的相对路径。未对这些工作区执行 checkout、reset、clean、写文件或提交。

另一智能分析组的未提交改动包括 `live-candidate-bridge`、`candidate-rationale`、
`scan-with-rationale`、`market-sector-pattern-linkage`、`research-workspace*`；另有新增
`research-evaluation-protocol`、`screening-research-context`、`research-context-evidence`、
`research-daily-conclusion`。这些不是本专项基线成果，不能用本地 HEAD 或本报告宣称已经合并。
接口可协调复用，最终冲突由总管集成。检查本地 `origin/dev` 缓存不能证明远端最新状态。

## 五轴能力矩阵

“盘中接线”仅说明代码被生产定时器或入口引用，不代表本轮已观察真实盘中运行。
“测试存在”也不等于本轮已通过。

| 能力 | 代码存在 | 历史回放 | 盘中实际调用链 | 推送接线 | 策略效果验证 |
| --- | --- | --- | --- | --- | --- |
| `bazi.js` 的洗盘位 | 有 | 旧测试存在 | `rebuildPool` 调用并影响排序/闸门 | 原精选池文案携带结果 | 尚未验证 |
| `analysis.js` 十日量能/出货嫌疑 | 有 | 纯函数与旧测试存在 | 候选池、`nextplan` 消费 | 经原候选/计划文案消费 | 尚未验证 |
| `washVsDistribute` | 有 | 可独立执行 | 洗盘池、个股分析、持仓观察调用 | 原 `pushAll` | 尚未验证 |
| `relayWashOf` 修复红黄灯 | 有 | 函数可独立执行 | **30/35 根断点，真池提前返回** | 字段和文案存在，但该路径无法触发 | 尚未验证 |
| `a-share-patterns` 形态库 | 有 | 原研究回放及测试 | 研究 API；不是生产主池授权 | 研究模式不通知 | 尚未验证 |
| `signal-pool-lifecycle` | 有 | 因果/重复/倒序测试存在 | 原研究扫描调用 | 不外发 | 并非本次五状态验收 |
| `pattern-outcome-study` 等 | 有 | 原时点、日历、未来结果隔离 | 研究接口/离线使用 | `canNotify:false` | 历史关联，未认证前向效果 |
| `holdings.js` 独立持仓风险 | 有 | 原测试存在 | 原持仓巡检调用 | 原私密提醒 | 本专项不得覆盖风险边界 |
| 修复信号→参与计划→失效同步 | 不完整 | 无完整联调证据 | **计划来源未接洗盘信号** | 缺状态变更/撤回闭环 | 尚未验证 |

## 可复现的真实断点

### 断点一：扫描输入与修复模型要求冲突

基线 `V6_BO/server.js` 的 `relayWashOf` 要求 `rows.length >= 35`。
`washTrendScan` 却令 `tail = rows.slice(-30)`，随后调用 `relayWashOf(tail, day, env)`。
已从当前函数文本提取到独立 VM 执行；提供 80 根历史后按原调用切片，实际返回：

```json
{
  "actualPoolArgumentRows": 30,
  "relayResult": {
    "verdict": "none",
    "score": 0,
    "breakout": {"fired": false, "level": "", "text": ""},
    "reasons": [{"side": "note", "text": "K线仅 30 根（不足 35 根），中继形态判不出"}]
  }
}
```

此外，原洗盘预筛当日涨幅范围为 `[-5.5%, -0.5%]`，修复 `yellow` 条件要求
`pct > 0.5`。吸筹补充只容纳 `[-6%, +2%]`，正向强确认日和持续破坏日仍可能消失。
修复需连续跟踪原候选，并把失效记录保留；不能用降低筛选条件来增加推荐数量。

### 断点二：候选研究与参与计划不连通

基线 `nextPlanUniverse` 只合并涨停、补涨、大单、趋势四类来源，没有消费 `S.washTrend`
或版本化修复信号。`NP.buildPlan` 已生成进场范围、止损、目标、确认/失效条件，
应保留其责任，并将新信号明确交给原消费者复核。只有新标签/评分不能算接线完成。

## 提醒与历史记录缺口

- 洗盘池原去重键是 `日期:code`，同日首次观察可能屏蔽随后确认、失败或转弱更新。
- 持仓洗盘提醒按 `日期:code:verdict` 去重，内存 Set 无重启连续性。
- 两处都在 `pushAll` 之前写去重；发送失败与持久回执之间缺少完整协议。
- 原字段缺少完整 `signalId`、策略版本、有效期、被替代信号及失败撤回关系。
- 统一消息中心由另一组建设；本组应输出结构化变更，经原通道消费，不另建外发通道。

## 可复用资产与边界

- `bazi.js` 已有关键缺失降观察及 `research-score/calibrationCertified:false`，保留。
- `analysis.js` 的趋势、MA、MACD、量价及 `chipPeakOf` 可复用；筹码字段只是成交量加权收盘价直方图近似。
- `a-share-patterns.js` 已有突破、旗形、动量、低点抬高类蜡烛、放量破位；涨停类保留独立分类和元数据要求。
- `market-sector-pattern-linkage.js` 复用来源、原始观察时点及冲突证据；不回填当前板块到旧样本。
- `signal-pool-lifecycle.js` 已有同日不重复确认、倒序拒绝升级、研究时钟确认延迟；不能把原 `focus` 直接等同修复确认。
- `signal-outcome-journal.js` 冻结原信号后另算未来结果，但只收看涨命中，仍缺全部扫描样本。
- `six-linkage-research-runner.js` 有原子落盘、哈希、重启及倒序保护，明确研究模式、无通知。
- `pattern-outcome-study.js` 有首次可知时间和连续交易日；主要是下一日条件频率，不能替代多日结果协议。
- `public-rule-forward-audit.js` 有冻结规则、成本、下一开盘、涨跌停和环境分组；需核实标签跨界 purge，不沿用旧胜率。
- `nextplan.js` 已有 `entry/stop/target/reasons/risks/invalid/confirm`。
- `holdings.js` 的止损、盈利回撤、重大负面及形态风险继续独立有效，本组不得放宽。

## 旧文案的确定性问题

`washVsDistribute` / `relayWashOf` 中“在买不在撤”“不是真实抛压”“洗而非出”“抛压衰竭”
“主力成本区支撑有效”“主力控盘强”“洗盘结束、升势确认”等，超出了量价观察可证明的范围。
改进应分别保留支持证据、反面证据和替代解释；确认仅表示预设形态条件成立。

## 本次核查实际执行范围

已读取根及 `V6_BO/AGENTS.md`、相关部署段落，执行只读 `context:resume`；检查函数、
定时器、API、候选/计划/提醒消费链，并执行上述原函数 VM 反例。

尝试 `node V6_BO/_test_wash_trend.js`：到 W32 后因缺失 `V6_BO/_publish.py` 抛 `ENOENT`，
不能标通过。该脚本主要为源码正则，不能覆盖本次真实扫描死路径。
未跑全量回归，未调用真实行情/通知，未观察生产环境，未验证策略真实效果。

## 本专项实际调用反例

新增 `V6_BO/tests/repair-pattern-server-wiring.test.js` 提取原服务器函数执行，
保留原候选循环、分组及风险门槛；只隔离数据获取、私有状态和发送边界。

```bash
FAYO_REPAIR_BASELINE_REF=15cbd5186c54ee3c84359bcba5c2d9d56d4d24bb \
  node --test --test-reporter=tap V6_BO/tests/repair-pattern-server-wiring.test.js
```

初版实际 **7 项，3 通过、4 失败、0 跳过**（进程退出 1），原始结果 `before.tap.gz`。
四个失败分别为 30/35 根输入、+3% 确认日失去追踪、-8% 且负面事件/流出的破坏日失去追踪、
`nextPlanUniverse` 未把信号交给参与计划适配器。三个正常对照验证低流动性/小市值/ST 旧门槛、
原计划市值/名称过滤、副本不外发及原报价时点保留。它们不证明策略收益或实盘成功。

初版测试 SHA-256：`068e4307193dd33ca7ab5070ecb966a2052ff055963f1ae00a4d2814f3162e04`。
原始 `before.tap.gz` SHA-256：`7245364a2e28192b4440b2418abd5a7a4d6ce1a5bd1efcddac284aad38c7e271`。
后续运行时契约稳定后可以扩展夹具和断言，但不得覆盖该初版失败记录。

### 回源窗口的追加反例

继续追踪发现 `klineRows` 基线回源同样固定为 30 根；即使 relay 调用不再切片，冷缓存仍然不足。
扩展真实函数夹具，使用原研究日历的 80 个不同会话日期（合成价格，非真实效果数据）。
新增原函数内存 30→80、磁盘 30→80、30 根请求失败后首次 80 根请求三项反例，
以及未指定长度时保留旧 30 根缓存行为的正常对照。

相同基线及命令实际 **11 项，4 通过、7 失败、0 跳过**，退出 1，原始结果 `before-history.tap.gz`。
此扩展测试 SHA-256：`23e95f0f1c7454a3e7ea4e337348f73f1f8c75b118399be3271c7e314f8aa512`；
`before-history.tap.gz` SHA-256：`595174e8bd8cdb59840d81acf259947a870b38d5baca58800d2b870f95b6621b`。

## 第一轮基础修复与第二轮接线检查回执

本节记录工作区增量，不反写前述基线。完整11类体系、数据需求和新方法补强位置见 `STRATEGY_MAP.md`。

| 实跑范围 | 修前 | 修后 | 回执与含义 |
| --- | --- | --- | --- |
| `volume-chip-contract.test.js` 首12个量能/成交峰边界 | 0过12败 | 包含新增bazi/价基反例后17/17通过 | `volume-chip-before.tap.gz` / `volume-chip-after.tap`；只证明计算合同 |
| bazi 缺失量能、洗盘位越过确认层等新增反例 | 选中5项，2过3败 | 包含在上述17项通过 | `bazi-before.tap.gz`；原72.6分“可介入”现保持分数、明确观察 |
| chip 外部参考价格基准 | 选中4项，2过2败 | 包含在上述17项通过 | `chip-price-basis-before.tap.gz`；前复权历史与未复权现价不混用 |
| 真实 `washTrendScan/nextPlanUniverse/klineRows` VM | 最初7项3过4败；扩展11项4过7败 | 再扩展16/16通过 | `before.tap.gz` / `before-history.tap.gz` / `after-wiring.tap`；实际函数执行、合成数据、无网络/外发 |
| 旧精选池硬维度守门 | 修H14夹具后11过8败 | 19/19通过 | `legacy-pool-before.txt` / `legacy-pool-after.txt`；原解析器误取参数对象，修复且不删除旧断言 |

实际修复：完整20日窗口、未知/零/异常量分离、涨跌日均量与总量比及参与天数分离、上方峰相对已核对参考价、消费者 usable/unknown、风险方向与解释一致。默认历史末收盘参考不宣称已核对当前报价；日线 volume-at-close 始终标粗略近似，不称真实持仓成本。

真实 VM 另外验证：低资金流仍不入池但保留扫描样本；腾讯价格乘量估算额不能通过流动性证据；档案写入失败不发布新判断；读档失败使依赖草案失效且保留原entry/stop；冻结旧池前处理信号到期并同步草案；80根回源不被30根内存、磁盘或旧失败缓存拦住。

实测边界：盘中跟踪使用当时已获得的完整日线。+3% 与 -8% 当日测试证明原候选继续进入评估和负面事实保存，不能称为未收盘K线已经形态确认。真实行情源的前复权历史无法直接对未复权现价生成参与价；计划的同价基校验必须继续有效。原通知队列与另一组订阅、持久回执去重的完整联调仍须总管验收，不以内存Set或 `pushAll` 接受入队作为实际送达证据。

失败TAP使用无损gzip留存；本文件记录的原始TAP SHA-256均针对解压后的原始字节。对应压缩文件与原始哈希映射见 EVIDENCE_ARCHIVES.json。空白、断言和失败堆栈均未修改。
