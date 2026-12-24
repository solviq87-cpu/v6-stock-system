# 40卡下一：C07/C17 组装推进（2026-12-20）

本地源只 #1149，未推送/未合并/未部署，零新增费用。剩余308不变，转完整0，正式签收453/1229新增0，responseVerified 0/40。承接 c-group 逐卡账：C07 3/21、C17 14/20（GET 分母不变，本轮推进在 route24 契约层与卡级裁决层，不混计 GET 有值）。

## C17 板块主线与指数（真供数推进）
- 根因修复①：`muse-sector-board` 此前只留 top/bottom、丢弃全量 boards，`sectors[]` 无从组装；additive 透出 `boards[]`（原序，旧字段/判定不变，missing/invalid 回空数组）。
- 根因修复②（实测掉线）：新浪三指数整组 missing/invalid——`hq.sinajs.cn` 无 Referer 回非 200；带 Referer 后 12-18 收盘上证时刻 15:43:57、深市 15:00:03，被 15:30 时刻上限与 120 秒时刻差拼包门双误杀。修复：fetch 带 `Referer: finance.sina.com.cn`；时刻上限放宽至 16:30 结算窗（夜盘 23:59 仍 invalid）；拼包门改为盘中任一 <15:00 时才查 120 秒差，三指数同日全 ≥15:00 为收盘冻结快照。原反例（15:43:57/15:00:03 ok、09:30 拼包 invalid、夜盘 invalid）已锁回归。
- 新模块 `muse-card-c07-c17-assembly.mjs` 组装 route24 两路由（此前契约已立、供数为空）：`decision-sector-context` sectors 49 行业（成分合计3027、领涨股逐行核、mainInflow 未知保留 null 不以成交额冒充）+ source，date=null 如实（源无日期，不拿交易日冒充板块数据日）；`reference-indexes` 三指数同交易日 items+date+source。
- 新鲜实跑（2026-12-20 01:06 CST，tradeDay 2026-12-18）：boards ok 49、indexes ok（上证3619.74 +0.1023% 15:43:57、深成10722.548 -0.8386%、创业2338.389 -1.1867%，均 15:00:03）、两融沪市单市 note 真实（深市同日未出 empty-or-date-mismatch 如实）。route24 有值 0→5/6（sector 2/3，date 未判定；reference 3/3）。
- 裁决仍 last-step：criteria「板块日期与指数交易日匹配」因板块 date 真值缺失判未达成（dateMatch=false），不假绿；state 后端快照 5 字段（snapshotSchemaVersion/sessionRole/closeSession/closeSession.cards/configRevisionHint）仍后端真值。

## C07 自动推送偏好与实发（门禁组装，无公开真值）
- config/holdings/investment-assistant 全会话真值，公开源无真值可供，GET 有值 3/21 不变，不伪造配置/持仓/通道。
- 卡级裁决门禁落地：实际范围只认 config 真值（revision 非负整数、writable 布尔、investmentAssistant 对象）；编辑起点 revision 与当前冲突→mustReread；muted 只认布尔回读（字符串 "false" 不认）；watch limit 契约20、超限/串码/重码整组不认；量比/涨速/换手等条件型关注识别为 condition-typed-not-plain-watch（禁存普通关注），价格条件形状未核保持未判定不猜枚举；externalSendAllowed 须 confirmed 且无冲突且 writable，三者缺一恒 false。本模块无任何发送/写入函数。
- 空会话输入实跑裁决 last-step、externalSendAllowed=false，缺项逐项登记（后端真值17字段清单）。

## 验证
- 新增 `muse-card-c07-c17-assembly.test.mjs` 6 项；专项+关联（batch77/86/94、route24、c02-closure）53/53 pass；core-chain+c-group+real-cards-d 78/78 pass（指数/板块修复无退化）。
- 终跑 `node V6_BO/public/nova/muse-card-c07-c17-assembly.mjs` exit 0。

## 差最后一步/外部
C17 板块数据日与 state 5 字段须后端登录回包；C07 全部 17 会话字段 + watch condition 形状须登录真实回包（explicit-write 永不自动触发）；深市两融同日、盘中、真机未验。候选/转完整 0 新增。

> 历史标注（2026-12-20 扫改）：本文 308/309 为写作时点历史记录，保留原值不改历史事实；现行剩余307（中央台账§16：FD025 309→308、C31 308→307），不得以本文 308/309 作现行分母。
