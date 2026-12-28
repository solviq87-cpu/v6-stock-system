# 主力资金三源整合（东财四档 / 腾讯 zljlr / 新浪 MoneyFlow 日级，2026-12-19）

分支 `feat/muse-frontend-wiring-20261218` / 草稿 PR #1149，未合并、未部署、不签收。
本轮只做归一层整合与离线夹具测试，未发真实请求、未新增费用；真实回包证据沿用仓内既有核查（下注出处），不冒充本轮实测。

## 结论

三源已统一进入 `V6_BO/public/nova/muse-source-mainflow.mjs` 归一层，但**口径严格区分、不混算**：每条记录带 `caliber`（口径标识）+ `market`（市场双证）+ `coverage`（已验证覆盖）；跨口径只比方向，量级差登记 `caliberDifferences` 不判冲突、不造合并值；聚合 `aggregateMainFlow` 按口径分组求和，`grandTotalYuan` 恒 `null`。北交所在三源均无已验证覆盖，默认整条未判定置空、排除计数，绝不以 0 或他源值混入合计/排序。

此前缺口：归一层无腾讯源、无市场字段（920 北交所股与沪市同等放行，腾讯恒 0 会被当真实零净流入求和）、东财 clist/fflow 无桥接、跨源量级差一律判冲突（口径差误判）、新浪余项贴“大单”标签证据不足。本轮逐项补齐。

## 三源口径对照（区分口径的核心）

| 源 | caliber | 字段构成 | 单位/占比 | 粒度与语义 | 阈值口径 | 已验证覆盖 |
|---|---|---|---|---|---|---|
| 东财四档 | `eastmoney-4tier` | 主力 f62 + 超大 f66/大 f72/中 f78/小 f84（clist）；fflow 日/分钟同四档 | 元；占比为 %（桥接 /100 转小数） | clist 当日累计快照（realtime/cumulative，须逐行 date+time）；fflow 日行 daily-total、分钟行 cumulative，粒度由行内时点形态定 | 厂商按单大小分档（超大≥100万/大20–100万/中4–20万/小<4万，厂商口径） | 沪深；全市场 fs 只含沪深，北交所 secid 未核实 |
| 腾讯 zljlr | `tencent-zljlr-total` | 只有主力合计一档，无四档、无占比 | 万元（桥接显式 `wan-yuan` 换算） | 当日累计（realtime/cumulative）；分页非同刻（约 35 页、行间差十来秒），须逐行时刻，缺时刻 invalid；收盘定版须显式 daily | 仅第三方假设（单笔≥20万元或≥6万股），非腾讯官方口径，未证实 | 沪深；**北交所恒填 0** |
| 新浪 MoneyFlow | `sina-moneyflow-daily` | 主力 netamount + r0，余项派生残差；无中/小单 | 元；ratioamount/r0_ratio 为小数 | 日级 daily-total，无时刻，不得称实时；盘中是否更新未验 | 厂商分档；余项是否纯大单未证实（见下） | 沪深；北交所旧码仅 stale、新码未验 |

共同红线不变：全部为厂商按成交单大小分档计算（vendor-calculated），非交易所原生、非账户身份；主力=超大+大恒等式逐条复算，冲突未判定不挑赢家；缺失档位 `null`+missing 不填零；日级/分钟/实时分组隔离，跨粒度不合并、不互证。

新浪余项标注更正：仓内两处证据并存——batch39 定义“主力=特大+大、r0 为特大”，sina-extra 实测勾稽 `netamount=r0_net+r1_net+r2_net`。在 r1/r2 日级字段未拆分核实前，余项（主力−r0）只标 `derived-main-minus-r0-residual` 残差，不贴大单标签；数值不变。腾讯个股 `hsfundtab` 四档是另一口径（当日四档无自带日期、不含北交所），塞入 zljlr 记录的四档一律 invalid 拒绝混入；新浪 r1/r2 冒充大/中单同样拒绝（`tier-*-not-in-source-caliber`）。

## 北交所缺失不混算（守卫规则）

市场判定走 `muse-code-normalize` 双证：显式 `market` 与代码段（920 现行、43/83/87/88 旧码标 legacy）冲突 → invalid；未知段 → 未判定（无法排除北交所/指数/基金）。北交所记录默认（`coverageVerified` 未显式为 true）：

- 状态 `undecided`、`usable:false`，主力与四档一律置空 missing，`vendorNetYuan` 亦置空（不留可被求和的 0）；
- 原值只进 `rawExcluded` 审计；腾讯恒 0 另标 `bse-tencent-zljlr-constant-zero-excluded`，北交所非零值同样未判定（覆盖未实测，防串股/新口径误认）；
- 聚合时排除并计数 `excluded.bse`，覆盖不全标 `partial-coverage`，不得称全市场主力；
- 沪深真实 0 净流入是合法值、正常 usable，与北交所恒 0 严格区分；
- 后续某源北交所覆盖实测通过后，调用方显式传 `coverageVerified:true` 才放行，不改默认。

依据：腾讯 zljlr 北交所恒 0、东财 fs 不含北交所、hsfundtab 不含北交所（`fayo-market-source-wave21-20261219.md`）；东财 `codeToSecid` 对北交所抛错不臆测市场号、分钟资金流现将 bj 落入 `0.` 前缀属未核实（`muse-code-normalize.mjs` 注）；新浪 MoneyFlow 北交所旧码 430047 仅到 2025-09-30 如实 stale（`fayo-substantive-batch39-20261219.md`）。

## 桥接与聚合接口

- `fromEastmoneyClistRow(row,{date,time,granularity})`：parseClistRow 输出 → 归一输入，% 转小数、成交额作占比分母复算；无时刻 invalid，不冒充日级。
- `fromEastmoneyFundFlowRow(row,code)`：parseFundFlow 行 → 归一输入，日/分钟由行内时点形态决定。
- `fromTencentZljlrRow(row,{date,time,granularity})`：`{code|dm,zljlr（万元）,board_code}` → 归一输入，`bjs` 标北交所；不在桥接层改值，恒 0 由归一守卫置空。
- `fromSinaFundFlow` / `fromMinuteFundFlow` 既有桥接不变。
- `normalizeMainFlowBatch`：同粒度同刻才可比；跨口径方向相反仍冲突、量级差只登记；同口径才比量级给区间。腾讯实时与新浪/东财日级分属不同粒度组，永不互证。
- `aggregateMainFlow(records,{granularity,date,expectedCodes})`：按口径+粒度+日期+时刻分组求和并给沪/深分市场小计；同口径同股重复全部排除；`expectedCodes` 未给时 `complete:null` 覆盖未核，不冒充全市场。

## 验证（离线夹具，非真实行情）

`node --test V6_BO/test/muse-source-mainflow.test.mjs`：23/23 通过（原 17 条中 2 条按新语义更新断言：新浪残差标注、跨口径只比方向；新增 6 条：腾讯万元/无时刻/塞四档拒绝/沪市真 0、北交所三源守卫与显式放行、市场双证、东财两桥接、三源同日方向判定、聚合不混算与覆盖标注）。

关联回归：东财/新浪扩展/腾讯扩展/代码归一/核心桥五套共 56 条，55 通过、1 跳过（LIVE 小量公开请求默认跳过）、0 失败。仓内无其他模块消费 `agreement/mainRangeYuan`，语义变更无外部影响。

## 未验（如实登记，不升级结论）

1. 腾讯 zljlr 与东财四档、hsfundtab 同刻对账（相关性/方向一致率/量级差、≥20万元或≥6万股阈值假设）、分页去重后只数与行间时刻差、429/空返回阈值——须下一交易时段低频实测（wave21 清单第 1–2 项），本轮未发请求。
2. 北交所三源真实覆盖：腾讯恒 0 是否仍恒定、东财北交所 secid 市场号、新浪 bj920 新码 MoneyFlow 是否有当日行——未验前守卫默认不放行。
3. 新浪 r1/r2 日级字段拆分与余项构成、盘中当日行更新与延迟——未验，残差标注维持。
4. 东财 clist/fflow 授权与限频（push2 风控 502/404 前科）、腾讯公开网页接口授权边界——零鉴权不等于授权，只作第二口径对照/排序，正式启用归主工程决定。
5. 本整合未接正式入口/信号/推送，未合并未部署；正式签收归主工程。
