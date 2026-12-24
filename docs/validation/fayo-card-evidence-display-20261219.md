# 40卡逐卡真实运行证据核验（离线归档）+ 缺字段证据展示接线（2026-12-19）

分支 `feat/muse-frontend-wiring-20261218` / PR #1149，本地源
`~/workspace/fayo-frontend-wiring-src`。未推送、未合并、未部署、不签收。
本轮未调用付费 API。

## 先说清证据边界（不冒充）

- 本地源内**没有真实回包归档样本**（仅 1 个 batch71 样本 JSON，
  与 40 卡无关），正式入口登录真实回包逐卡仍未验。故本轮
  「真实运行」= 在本地真实执行核验代码逐卡跑 40 卡（空载荷、
  view 角色），不是真实后端回包；`responseVerified` 0/40，
  全部封顶 partial，真实签收新增 0。
- 机器可读归档：`docs/validation/fayo-card40-offline-archive-20261219.json`
  （逐卡 verdict/缺字段逐项列名/note 未见/无契约路由/skipped，
  只记字段名不记值）。

## 本轮补的接线（缺字段证据展示）

缺口实测：候选页 FD 逐卡校验此前只报 missing 计数与分级摘要，
不列缺哪些契约字段、note 字段缺哪些、哪些路由无契约字段；
`verifyAllCardsWithTier` 未接任何展示。核验者无法逐项对照
补契约/补回包。

- 新增 `V6_BO/public/nova/muse-card-evidence-display.mjs`：
  `evidenceDisplay`（单卡展示模型：missing/invalid/rejected
  字段逐项、note present/absent、无契约路由、skipped、
  卡外路由、gaps）、`formatEvidenceDisplay`（页面文本，
  超 12 项截断并报总数）、`evidenceDisplayAll`（40 卡批量
  归档汇总，计数分开）。
- 拒绝载荷经判定真源 `payloadRejection` 复核：拒绝路由字段
  单列 `rejectedFields` 不计证据、不冒充已见或缺失；
  敏感字段（如 C14 ticket/otpToken）只记名，值不进模型/文本。
- 候选页 `muse-candidate.html` 逐卡校验已接：普通分支与
  无证据卡早返回分支都追加「证据缺口：…」逐项列名；
  区文案同步。候选页模块脚本 `node --check` 通过。

## 40卡逐卡状态（空载荷 view 角色实跑）

汇总：契约卡 22 / note 卡 12 / 无证据 6（C20/C21/C26/C34/C35/C36）；
分级 简单5/中等17/复杂17/本地1；verdict missing 22 /
blocked-no-contract 17 / local-only 1，wiring-complete-offline 0。
268 唯一契约绑定（逐卡合计 297，共享路由重复 29，分开统计）；
105 路由中 32 条有契约字段、73 条无。空载荷缺契约字段实例
297（=逐卡合计）、note 字段未见 31/31。

| 卡 | 层级 | 证据 | verdict | 路由 | 契约字段 | note字段 | 缺字段 | note未见 | 无字段路由 | skipped(view) |
|---|---|---|---|---|---|---|---|---|---|---|
| C01 刷新与时点状态胶囊 | simple | contract | missing | 2 | 27 | 0 | 27 | 0 | 0 | 0 |
| C02 市场脉冲 | medium | contract | missing | 2 | 20 | 0 | 20 | 0 | 1 | 0 |
| C03 机会池（七池） | simple | contract | missing | 7 | 65 | 0 | 65 | 0 | 0 | 3 |
| C04 竞价复盘 | complex | note | blocked-no-contract | 3 | 0 | 4 | 0 | 4 | 3 | 0 |
| C05 全局搜索 | simple | contract | missing | 1 | 5 | 0 | 5 | 0 | 0 | 0 |
| C06 个股详情 | medium | contract | missing | 4 | 25 | 0 | 25 | 0 | 2 | 0 |
| C07 自动推送偏好与实发 | medium | contract | missing | 4 | 21 | 0 | 21 | 0 | 1 | 4 |
| C08 持仓资产簿 | medium | contract | missing | 2 | 12 | 0 | 12 | 0 | 1 | 2 |
| C09 风控巡检 | medium | contract | missing | 3 | 12 | 0 | 12 | 0 | 2 | 3 |
| C10 模拟盘 | complex | note | blocked-no-contract | 4 | 0 | 3 | 0 | 3 | 4 | 4 |
| C11 推送记录与回执 | medium | contract | missing | 3 | 5 | 0 | 5 | 0 | 2 | 3 |
| C12 检测中心 | simple | contract | missing | 1 | 7 | 0 | 7 | 0 | 0 | 0 |
| C13 身份与访问 | medium | contract | missing | 3 | 6 | 0 | 6 | 0 | 2 | 2 |
| C14 口令安全（修改密码） | complex | note | blocked-no-contract | 4 | 0 | 2 | 0 | 2 | 4 | 4 |
| C15 设备授权与管理 | medium | contract | missing | 5 | 5 | 0 | 5 | 0 | 4 | 5 |
| C16 找回手机 | medium | contract | missing | 4 | 3 | 0 | 3 | 0 | 3 | 4 |
| C17 板块主线与指数 | medium | contract | missing | 3 | 20 | 0 | 20 | 0 | 2 | 0 |
| C18 ETF 及大资金 | simple | contract | missing | 1 | 5 | 0 | 5 | 0 | 0 | 1 |
| C19 政策事件与新闻公告 | complex | note | blocked-no-contract | 2 | 0 | 5 | 0 | 5 | 2 | 1 |
| C20 策略竞争 | complex | none | blocked-no-contract | 3 | 0 | 0 | 0 | 0 | 3 | 1 |
| C21 AI 研究与因子 | complex | none | blocked-no-contract | 3 | 0 | 0 | 0 | 0 | 3 | 3 |
| C22 历史回测 | complex | note | blocked-no-contract | 3 | 0 | 4 | 0 | 4 | 3 | 2 |
| C23 复盘进化与学习 | medium | contract | missing | 4 | 7 | 0 | 7 | 0 | 3 | 4 |
| C24 研究档案 | medium | contract | missing | 3 | 3 | 0 | 3 | 0 | 2 | 3 |
| C25 通知路由与通道 | medium | contract | missing | 3 | 5 | 0 | 5 | 0 | 2 | 3 |
| C26 数据采集与研究证据 | complex | none | blocked-no-contract | 9 | 0 | 0 | 0 | 0 | 9 | 9 |
| C27 权威账本 | complex | note | blocked-no-contract | 2 | 0 | 1 | 0 | 1 | 2 | 2 |
| C28 风险证据导入 | complex | note | blocked-no-contract | 1 | 0 | 1 | 0 | 1 | 1 | 1 |
| C29 36 规则 | complex | note | blocked-no-contract | 2 | 0 | 1 | 0 | 1 | 2 | 2 |
| C30 自适应与完整实验 | complex | note | blocked-no-contract | 3 | 0 | 1 | 0 | 1 | 3 | 3 |
| C31 缓存磁盘实验 | complex | note | blocked-no-contract | 6 | 0 | 4 | 0 | 4 | 6 | 6 |
| C32 模型运行与容量检测 | complex | note | blocked-no-contract | 3 | 0 | 1 | 0 | 1 | 3 | 3 |
| C33 系统就绪与版本 | medium | contract | missing | 2 | 6 | 0 | 6 | 0 | 1 | 1 |
| C34 受控源码 | complex | none | blocked-no-contract | 2 | 0 | 0 | 0 | 0 | 2 | 2 |
| C35 发布收件箱 | complex | none | blocked-no-contract | 4 | 0 | 0 | 0 | 0 | 4 | 4 |
| C36 外观与本机偏好 | local | none | local-only | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| C37 决策中心与每日选股复盘 | medium | contract | missing | 3 | 7 | 0 | 7 | 0 | 2 | 2 |
| C38 机会雷达与异动盯盘 | medium | contract | missing | 5 | 28 | 0 | 28 | 0 | 2 | 2 |
| C39 投资助手 | complex | note | blocked-no-contract | 2 | 0 | 4 | 0 | 4 | 2 | 2 |
| C40 证据工作台与深度研究 | medium | contract | missing | 5 | 3 | 0 | 3 | 0 | 4 | 5 |

## 实测

- 专项 `muse-card-evidence-display` 4/4：40 卡归档计数、
  C05 缺字段逐项、C04 note 未见、C20 无证据列路由、C36 本地、
  C01 截断报总数、全见仍非真实回包、拒绝字段单列、
  C14 敏感值不出现、C18 查看者 skipped 可见、候选页双分支接线。
- 相关回归 37/37（evidence/tiers/tier-verify/wiring-cards/
  closure-batch3/4/5/batch76-candidate-hub + 本专项）；
  架构收敛扫描 9/9（期间并行线新模块一度弱 ok 判定 fail，
  其负责人已自愈，复跑通过；非本线改动）。
- 未跑全量（并行线同目录改动中，全量由统一代理攒批时跑）。

## 分开统计与剩余

- 专项测试 4/4、相关回归 37/37；实际功能 partial；
  真实回包逐卡、正式入口、真机双端、盘中、飞书实发、
  写闭环未验；正式签收 453/1229，新增 0。
- 剩余阻断不变：复杂 17 卡契约（note 12 + 无证据有路由 5）、
  73 条无字段路由、中等 17 卡无字段/写路由阻断，
  均待主工程契约与正式入口真实回包逐卡核对后，
  才可凭来源与断言证据升级 responseVerified。
