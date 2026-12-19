# 04再下一波：13/14补注册 hub + 五处重叠裁决建议（2026-12-19）

口径：只 #1149 本地源，未推送、未合并、未部署、零新增费用。
注册追加式，不进 INTEGRATION_WIRED 计数、不认领 dispatchIntegrated
编号、countsAsReal 恒 false、signoffDelta 0。326 转完整 0、还剩
326 项，签收 453/1229 新增 0，不虚报。

## 一、补注册（已落地）

`V6_BO/public/nova/muse-integration-hub.mjs` 的 `DISTILL_MODULES`
由 5 件扩为 7 件，`DISTILL_WIRING.modules` 同步 7 项：

| 命名空间键 | 模块 | 此前状态 |
|---|---|---|
| `supplyScan13` | `muse-distill13-supply-scan.mjs`（buildSupplySnapshot/runSupplyScan/SCAN_SCENARIOS） | 已有 market-scheduling、source-supply 生产消费，hub 未注册 |
| `feishuCards14` | `muse-distill14-feishu-cards.mjs`（buildFeishuCard/FEISHU_CARD_TYPES/DASHBOARD_FIELD_ORDER，恒 not_sent） | 仅测试引用，hub 未注册 |

永久回归 `V6_BO/test/muse-distill-hub-registration.test.mjs` 已更新：
七键全集断言 + 两件经 hub 真跑（未知扫描场景 ok:false/signal:false；
未知卡型拒绝、delivery.state='not_sent'、countsAsReal:false）。
验证：hub 注册 + supply-scan + feishu-cards 合跑 12/12 pass；
architecture-convergence + batch83-architecture-wiring 23/23 pass
（判定真源覆盖/死 import 门禁未被新注册破坏，两件均已接
payloadRejection）。

未做：正式入口 muse-live.html/live-entry 接线（formalEntryWired
仍 false，留中央串行）；飞书真实发送（待本人配置通道，本模块
只构建载荷）。

## 二、五处重叠裁决建议清单（待中央拍板，本批未擅自合并/删除）

### 1. 风控两套：core.preTradeCheck vs 15.preTradeRiskCheck【已执行 2026-12-19，见 fayo-distill-risk-unification-20261219.md】

- 现状：`muse-distill-core.mjs:206 preTradeCheck(order,ctx)` 与
  `muse-distill15-backtest-risk.mjs:15 preTradeRiskCheck(order,account,limits)`；
  模拟闭环 simulatePaperOrderLoop 已用 15 号版。
- 关键差异（实测）：core 版未知 side（'hold'）且无 ctx 时返回
  `{allowed:true,checks:[]}`——零检查假放行；缺失字段以 `??0`
  兜底。15 号版缺失=undetermined 不放行、安全整数校验、卖出
  碎股须清仓、单量/下单流量/撤单上限。core 版独有：fresh-quote
  快照新鲜门、suspended/limitLocked、冻结现金/可卖扣减。
- 建议裁决：**15 号版为唯一事前风控门**。把 core 独有的三项
  （快照新鲜门、停牌/涨跌停锁定、冻结扣减）以可选 ctx 并入
  15 号版；core.preTradeCheck 标 legacy 保留导出兼容既有测试，
  禁新调用方，待中央确认无生产消费后删除。并入前 core 版不得
  接任何正式下单/模拟入口（假放行反例在案）。

### 2. 样本外两套：core.rollingOosSplits vs 14.walkForwardSplits【已执行 2026-12-19，见 fayo-distill-oos-unification-20261219.md】

- 现状：core 版 train/valid/test 三段、purge 双侧、只回日期端点、
  无入参校验/重复日期不查；14 号版 train/test 两段、purge+embargo、
  回完整日期数组、非法入参 status:'invalid'、重复日期拒绝。
- 建议裁决：**14 号版为研究/因子样本外唯一口径**（校验与
  embargo 更严）。确需 valid 段时给 14 号版加可选 validSize，
  不保留第二套切分逻辑；core 版标 legacy，消费者迁移时注意
  端点→数组的形状变化。两套 purge 语义一致（标签窗隔离），
  迁移不改样本外结论口径。

### 3. 缓存两套：core 缓存组 vs 16.MaterializedCache【已执行 2026-12-19，见 fayo-distill-cache-unification-20261219.md】

- 现状：core 有 createUniqueParamCache（无界 Map、JSON 键、
  无版本/过期/拒绝语义的同步 memo）、cacheKey（schema/snapshot/
  adjust/factor/indicator/pool 版本拼键）、ManifestWatermark
  （分区提交/水位，非缓存）。16 号 MaterializedCache：有界 LRU、
  键=dataset@version#参数指纹、stale 只标记不冒充、拒绝信封不
  入缓存、值深冻结克隆；supply-scan 已实际使用 16 号版。
- 建议裁决：**供数/扫描结果缓存统一 16 号 MaterializedCache**；
  core.cacheKey 的 adjust/factorVersion/indicatorVersion/poolVersion
  字段折入 16 号版 params 指纹，不再拼第二种键。
  createUniqueParamCache 仅限纯函数 memo 且须加容量上限，
  否则退役。ManifestWatermark 与缓存不同职责（分区水位/幂等
  提交），保留，与 16 号版并存不算重叠。

### 4. 漏斗 vs 22池

- 现状：cascadeScreen（便宜级先行、缺失保留未判定）+
  screening13.runScreeningFunnel（声明式 profile 硬过滤/曲线
  评分/行业上限/利空封顶，signal 恒 false），经 supplyScan13
  串成供数扫描链；22池走 poolBoard 全量回包（ready/empty/
  undecided），是冻结产品定义与策略成员口径。
- 建议裁决：**22池为产品真源，漏斗只做候选预筛**。漏斗入选
  不得改写/替代池成员与阈值，不得与池命中重复计票（同族
  consensusByFamily 只计 1 票）；漏斗输出须带快照版本 +
  undetermined 名单进入池证据，缺失保留不淘汰。profile 阈值
  仍全由调用方声明注入，模块零内置阈值口径不变。

### 5. 快照三口径

- 现状：core.validateSnapshot（信封新鲜门：source/asOfMs/
  maxAgeMs，stale/未来/拒绝阻断，不产快照）；16.createSnapshot/
  verifySnapshot（不可变数据集快照：schema+内容指纹版本、
  跨数据集/跨快照拒绝，面向历史/持久化）；supplyScan13.
  buildSupplySnapshot（批量回包→逐行场景分档新鲜校验
  10分钟/5–10秒/15秒、同股去重、版本=行集指纹、覆盖率）。
  另 screening13.snapshotMeta 为漏斗侧摘要，非第四口径。
- 建议裁决：**三层分工保留，不合并、不新增第四套**——
  buildSupplySnapshot=行情批量摄入快照；createSnapshot=持久化/
  历史数据集快照；validateSnapshot=决策时点新鲜门（只校验
  不生产）。中央接线时统一字段映射：version（16/supply-scan）
  与 snapshotVersion（core 信封）、asOf 日期与 asOfMs 毫秒，
  在 hub 边界做一次转换，下游只认一套字段名。漏斗入参已由
  runSupplyScan 适配 supply 快照，后续直通不再手拼。

## 三、待中央事项

1. 五处裁决逐项拍板后由中央串行迁移（本批只建议，未动
   core/14/15/16 既有实现，避免并行冲突）。
2. 正式入口接线 supplyScan13/feishuCards14 与否、飞书真实
   发送通道配置（本人）另行决定。
3. 裁决落地后同步更新本清单状态，legacy 导出删除前全仓搜
   消费者（含浏览器检查脚本）。
