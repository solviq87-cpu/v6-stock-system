# 04闭环：缓存编号 MD30/SYS38 正式入口共享实例（2026-12-19）

机制：`fayo-326-closeout-mechanism-20261219.md`，04 绑定缓存
相关编号不换任务。口径：只 #1149 本地源，未推送、未合并、
未部署、零新增费用。326 转完整 0、还剩 326 项（不自报
转完整，中央 19 裁决），签收 453/1229 新增 0。

## 绑定编号与缺口（组装已有局部成果）

- MD30：排名缓存 10 分钟同交易段；即时信号/发布前须定向
  复取 15 秒内（语义真源 `muse-semantics-mod060302`）。
- SYS38：后台版本已变化缓存不得复用（`muse-wiring-semantics`）。
- 已有局部：重叠裁决3 已统一 MaterializedCache 口径
  （`fayo-distill-cache-unification-20261219.md`），但正式入口
  三消费面各默认自建实例，凭据明列最后一步：「正式入口是否
  注入共享 MaterializedCache 实例留中央串行接线」。

## 本批组装（最后缺失环节）

- `muse-live.html`：建一个 `coreSharedCache`
  （MaterializedCache，8192）注入三面——供数日级
  `createMarketSupply({materializedCache})`、K线计划
  `new KlineCache({planCache})`、扫描
  `createScanCoreBridge({scanCache})`；同实例同失效口径
  （键=dataset@version#参数指纹，版本变旧值永不命中，
  stale 只标记不冒充新鲜，盘中实时报价不入缓存）。
  `window.__FAYO_CACHE_STATUS__()` 暴露共享/size/供数/扫描
  证据（不回显缓存值）。
- `muse-scan-core-bridge.mjs`：新增 `scanCache` 透传
  ScanExecutor；`snapshot().cache={sharedInjected,size}`
  证据行，未注入/伪造形状由执行器自建不冒充共享。

## 证据验证（实际执行，非只静态）

- 新增永久回归 `V6_BO/test/muse-04-cache-closeout.test.mjs`
  3 项：正式入口静态接线三面同实例；按正式入口构造实际
  执行——桥执行器持有同一实例、K线 plan 写入共享且二次
  cacheHit、供数 materializedCacheSize 读同一实例、SYS38
  版本变 missing/stale 标记；MD30 排名同段可用/跨段声称
  可用 rejected/信号无复取 missing/复取15秒内可用。
- 合跑 cache-closeout + cache-unification + storage-snapshot
  + semantics-mod060302：15/15 pass。
- 关联 scan-core-bridge + live-entry 10/10；live-formal-entry
  + source-supply + market-scheduling 31/31 pass。

## 真正完整 / 差最后一步

- 真正完整（自报）：无。MD30/SYS38 开发→供数→接线→实际
  执行→证据验证已闭环到可裁决状态，转完整须中央 19 按
  台账裁决，本批不自报，326 剩余仍按 326 计。
- 差最后一步：①中央裁决 MD30/SYS38 是否转完整并更新台账；
  ②下一交易日盘中真实扫描/排名缓存命中率与失效时效实测
  （外部条件：自然盘中）；③候选页供数仍自建实例（非正式
  入口，中央决定是否同法注入）。

## 续批：候选页同法注入 + 裁决材料（2026-12-19 23:01）

- `muse-candidate.html`：同正式入口法建 `coreSharedCache`
  （MaterializedCache，8192）注入供数日级面
  `createMarketSupply({materializedCache: coreSharedCache})`，
  暴露 `window.__FAYO_CACHE_STATUS__()`（shared/size/
  supplySize/page=candidate，不回显缓存值）。候选页无
  K线计划/扫描桥消费面，如实不虚构；后续新增消费面须
  注入同一实例（代码注释钉住）。上节差最后一步③已清。
- 证据：`muse-04-cache-closeout.test.mjs` 增第4项（候选页
  静态接线+供数面读同一实例+SYS38版本变missing实际
  执行），4/4 pass；cache-unification 4/4；关联
  candidate-entry/f5-candidate/source-supply 20/20 pass。

### 中央19裁决材料（MD30/SYS38）
| 编号 | 开发 | 供数 | 接线 | 实际执行 | 证据 |
|---|---|---|---|---|---|
| MD30 | 语义check+共享缓存 | 供数日级/扫描排名入共享实例 | 正式页三面+候选页供数面同实例 | 同段可用/跨段rejected/信号无复取missing/复取15秒内可用 | closeout测试3+4项 |
| SYS38 | 版本键失效口径(裁决3) | dataset@version#指纹 | 同上 | 版本变missing、stale只标记 | closeout测试2+4项 |

- 建议裁决：两号内部环节已全闭环；剩余仅外部——下一
  交易日盘中真实命中/失效时效实测。若中央口径要求盘中
  实测才转完整，则两号列「差最后一步=盘中外部」，326
  剩余维持326；若离线闭环可转，则转完整2、剩余324。
  本批不自报，以中央裁决为准。
