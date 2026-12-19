# 并行线G 十四条件离线复算核对（2026-12-19 周六离线）

分支 `feat/muse-frontend-wiring-20261218` / PR #1149，未合并、未部署、
不签收。并行多线同推，本线只新增独立文件，不碰 core-chain /
pipeline / 冻结守卫，避免冲突。MoneyFlow 日级口径不变。

## 探针发现（fourteenView 过报）

fourteenView（batch10）只复算单项 val/op/threshold，结构缺陷仍判
ready/14 可判，探针实测：

- i 全重复（全为 1）或 0-13：ready。core-chain 按 fourteen-${i}
  组 id，pipeline 去重后只剩 1 条 + 13 unknown，与 view 自相矛盾。
- tradeDate=2026-13-45（不存在的日历日期）：ready。
- at 未来一周：ready（未来证据未拦）。
- name 全空：ready。

另登记：ok:false 全 miss 被冻结守卫 payloadRejection 当拒绝标记
误杀（fourteenView 同样 error）。合法 miss 是否放行须主工程裁决，
本线不改冻结守卫，复算如实 invalid 不冒充。

## 本线交付

新增 `muse-fourteen-recheck.mjs`（API sol 核对清单：恰好 14 条
无缺号、必填字段类型、op 白名单、有限可比、时区边界统一）：
独立复算三态（hit/miss/unknown，字符串数值不强转、ok 冲突降
unknown）、结构核对（i 唯一 1-14 完整集、name 唯一含零宽字符
伪装、tradeDate 真日历日期、at 上海日期须等于 tradeDate，
晚为 lookahead、早为 stale），并与 fourteenView 交叉比对
viewOverclaims。op/threshold 仍由主工程回包传入，不自创阈值、
不升级裁决。主工程集成时在 core-chain fourteen 段前调用
recheckFourteen，status 非 ok 时不进 pipeline 证据。

本轮引入并修复：dateOk 对 2026-13-45 抛 RangeError（同类
price-position 写法亦有此风险，登记供主工程核查），已加有限性
守卫 + 永久回归。

## 增量红方（API sol，仅攻新增）

3 类：类型/零宽同名伪装、时区换算绕过、数值强转/op 空格。
成立 1 处（零宽同名绕去重）已修复 + 回归；其余已被严格类型、
上海日期换算、op 白名单挡住并补回归。

## 分开统计

- 专项：新增 5 条全过；全量复跑见推送汇报（并行线同改，
  计数以实测为准）。
- 实际功能 partial；真实签收 453/1229，新增 0；干净轮次仍 0。
- API sol：719（空返回）+ 286 + 红方 1,156 = 2,161 tokens。
- 直接复用：muse-fourteen-recheck.mjs。修改后复用：core-chain
  fourteen 段接 recheck 门（主工程集成时）。
- 外部单独：十四真实回包逐项（正式入口登录后）、ok:false
  合法 miss 守卫裁决、正式入口集成、全量回归与签收归主工程。
