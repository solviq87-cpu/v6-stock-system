# 自算涨速/放量/板块/封单异动与信号提示证据层（2026-12-19 周六离线）

分支 `feat/muse-frontend-wiring-20261218` / PR #1149，未合并、未部署、
不签收。为降并行冲突，本轮只新增独立模块+测试+本凭据，未改
`muse-core-chain`/`muse-pipeline`/正式入口等共享文件；接入点见文末。

新增 `V6_BO/public/nova/muse-selfcalc-signal.mjs`（487 行），复用
`muse-source-speed-anomaly`（涨速/放量/短时突破/15 秒确认）与
`muse-source-sector-anomaly`（板块三源聚合），不重写既有公式，
只补此前缺失的三层：公式·窗口·来源登记、原生/自算分离与未判定、
异动与信号提示分离（含突破→站稳→回踩提示与证据失效）。
阈值均为展示/研究口径（可覆盖、随证据标注），不是正式策略阈值，
不改策略/权重/交易规则，不下单、不发通知。

## 公式 · 窗口 · 来源（`SELFCALC_FORMULA_CATALOG` 一处可核对）

| 指标 | kind | 公式 | 窗口 | 来源 |
|---|---|---|---|---|
| 涨速 1/3/5 分钟 | calculated | (最新价/锚点价−1)×100，锚点为目标时点容忍内最近点 | 1/3/5 分钟，实际窗口 `actualWindowMs` 标注 | 腾讯分时 / 新浪·腾讯报价序列 |
| 放量倍数 | calculated | 近窗每分钟量 ÷ 此前基线窗每分钟量（累计量差分） | 近 1 分钟 ÷ 此前 5 分钟（可覆盖） | 同序列累计量（手，单位须明示） |
| 板块涨跌幅 | native（共识为 calculated） | 各源原值；跨源一致时共识=中位数 | 各源 `asOf` 时点，无时点降级 | 新浪 49 行业 / 东财 clist / 扶摇已归一记录 |
| 板块涨速 | undetermined-window | 上游原值，本层不复算 | 上游窗口未明示，标未判定，不与自算 1/3/5 分钟混排 | 同板块三源 `riseSpeed` |
| 封单金额 | calculated-from-native | 涨停价 × 涨停价买一量(手) × 100 | 盘口快照，15 秒新鲜内才核验 | 原生盘口（腾讯五档量单位手）+ 原生涨停价 |
| 封单变化 | calculated | (当前封单/此前封单−1)×100 | 两次已核验快照实际间隔 | 同股同日同时段两次原生盘口核验 |
| 突破站稳回踩 | calculated | 见下状态机 | 站稳 ≥2 分钟且 ≥3 点，提示有效期 30 分钟（可覆盖） | 同股同日同时段价格序列 + 关口（来源须标注） |

## 原生 / 自算分离与未判定

- `separateNativeCalculated`：自报 kind 不可信。native 须有
  source+at+value，calculated 须有 formula+window+value，缺一降级
  `undetermined` 并登记原因；estimated 单列、永不升级；
  unknown kind 一律 undetermined，永不默认原生；缺失单列 missing。
- 封单只有新鲜（≤15 秒）、同股、未交叉/非锁盘的原生盘口 + 带来源
  的原生涨停价 + 量单位明示（腾讯五档为手）才能判定
  `sealed`/`not-sealed`；自报 `sealedAmount`/`sealSource` 字符串
  本身不核验（同 EV12 守卫），过期/串股/单位不明/涨停价无来源
  一律 `undetermined`——未判定 ≠ 未封单，`not-sealed` 才是已判定。
- 未判定与无信号严格分离：汇总 `overall` 只有在异动轨与结构轨
  都已判定且无异动无提示时才报 `no-anomaly-no-signal-determined`；
  任一轨证据不足报 `undetermined` 并逐条登记
  `undeterminedReasons`（个股 insufficient/stale/invalid、板块
  缺失/冲突/降级、封单未判定、结构未判定），不用另一轨补位。

## 信号 / 异动分离：突破 → 站稳 → 回踩 → 提示

- 异动轨（发现）：个股涨速/放量/短时突破信号 + 板块事件 + 封单
  异动（封单骤增/骤减 ≥50% 展示口径、开板单列）。异动本身永不
  直接产生提示；15 秒确认（`confirmPoints`）只确认异动延续，
  `anomalyConfirmed ≠ signalPrompt`。板块事件的
  `evidenceTimed` 仅指非降级证据，不是信号确认；板块/封单
  不单独升级提示。
- 信号轨（`evaluateBreakoutHoldPullback` 状态机，只认价格结构）：
  突破 = 价 > 关口×(1+0.05%) 且穿越被实际观测（序列起点已在
  关口上方判未判定）；站稳 = 突破后 ≥2 分钟、≥3 点、最低价
  不破关口；回踩 = 站稳后进入关口上方 0.3% 带内且不破关口；
  提示 = 回踩后重新站上关口×(1+0.05%)。单突破/站稳中/回踩中
  均无提示。关口缺省为此前 5 分钟高点自算并标注来源，此时
  站稳/回踩必然未判定；关口无来源判未判定。
  提示为 `research-prompt-only`、`notOrder=true`。
- 证据失效（`invalidations` 逐条登记，提示撤销）：
  跌破关口×(1−0.2%) 失效线；站稳后跌破关口（未及失效线）
  判 `pullback-below-level`，后续拉回不追认提示；提示超
  30 分钟有效期；证据过期（分钟点超 75 秒新鲜口径）提示扣留；
  突破后序列缺口超容忍判未判定（不能声称一直站稳）；
  异动确认 expired/rejected；封单开板使封单证据失效。

## 验证（离线合成序列，非真实回包/盘中验收）

- 新增 `V6_BO/test/muse-selfcalc-signal.test.mjs` 7 条：公式目录
  完整性、原生/自算分离降级、封单核验与未判定、封单异动/开板、
  突破站稳回踩完整序列与各中间态无提示、证据失效五类、
  汇总分离（anomaly-only / undetermined / evidence-invalidated /
  signal-prompt）。
- 关联复跑：`node --test test/muse-selfcalc-signal.test.mjs
  test/muse-source-speed-anomaly.test.mjs
  test/muse-source-sector-anomaly.test.mjs` → 32/32 通过。
- 红方自查修复 2 处并加永久回归：站稳后跌破关口再拉回曾可追认
  提示、序列起点已在关口上方曾可判突破；另封单非涨停买卖同价
  （锁盘/拼包）判未判定。

## 未验 / 边界（如实登记）

- 周六离线合成序列验证，未做自然盘中真实序列、真实盘口封单、
  板块三源真实回包联调；正式入口未接线（独立模块，待主工程
  在 core-chain 已有 series/book/sector 时调用
  `evaluateSelfCalcSignal` 并把 `overall`/`undeterminedReasons`/
  `invalidations` 进卡片证据，不替代既有异动/雷达口径）。
- 板块涨速上游窗口仍未判定；封单量单位仅腾讯五档（手）已明示，
  其他盘口源须先明示单位才可核验。
- 分开统计：专项 7 条新增全过、关联 32/32；实际功能 partial；
  真实签收新增 0；干净轮次仍 0。全量回归、正式入口集成、
  盘中/真机/飞书与签收归主工程。
