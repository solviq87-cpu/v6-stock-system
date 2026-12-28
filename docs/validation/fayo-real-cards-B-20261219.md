# 任务B 40卡逐卡逐指标逐证据真实历史核验（2026-12-19）

分支 `feat/muse-frontend-wiring-20261218` / PR #1149，本地源
`~/workspace/fayo-frontend-wiring-src`。未推送、未合并、未部署、不签收，
零新增费用，未调用付费 API。只新建
`V6_BO/public/nova/muse-real-cards-b.mjs` +
`V6_BO/test/muse-real-cards-b.test.mjs`，不改他人文件。

## 方法与证据边界

- 真实取数（2026-12-19 周六 21:23 北京时间实取，fetchedAt
  2026-12-19T13:23:40.808Z）：新浪免费批量报价 + 腾讯免费逐码交叉 +
  腾讯未复权日K（焦点股 600000，60 根，末根 2026-12-18）。
  全部为 2026-12-18 收盘：上证 3619.74（+0.10%）、深证成指
  10722.55（-0.84%）、创业板指 2338.39（-1.19%）、浦发银行
  10.41（-0.95%）、平安银行 11.70（-0.68%）、宁德时代 205.30
  （-0.69%）、沪深300ETF 4.078（+0.22%）；个股与指数新浪/腾讯
  双源价差一致（crossVerified）。日K均线（computed 标注）：
  MA5 10.364 / MA10 10.348 / MA20 10.4185。
- 只补「行情可派生」供数映射（`REAL_CARDS_B_SUPPLY_MAP`，4 路由
  27 唯一字段，native/computed/converted 逐字段标注来源）：
  `/api/state` 5（marketClock.day/trading、snapshotDay、
  dashboard.observedAt、dashboard.indices[]）、`/api/search` 5
  （样本范围仅本次取数 4 代码，非全市场搜索）、`/api/analyze` 8
  （code/name/price/pct/asOf/ma5/10/20）、`/api/kline` 9
  （code/rows 日期开收高低/量手转股/n/priceBasis）。
  adapter-mapped 载荷标注来源时点，不冒充后端回包。
- 不伪造不填零：池成员资格/信号/雷达（C03/C38 其余）、会话角色、
  情绪广度（3 股样本不冒充全市场）、两融、持仓/模拟盘/推送实发/
  身份设备/研究账本等后端真值一律未供，逐卡记缺失并给缺口归属
  （`UNSUPPLIED_ROUTE_REASONS`）。日K无成交额：rows[].amount 与
  amountMethod 如实缺失，不以收盘×量估算冒充 reported。
- 判定复用真源：auditCard/evidenceDisplay/verifyCardWithTier
  （view 角色、tradeDay=2026-12-18）。指标有值=契约字段判定 ok，
  缺失=missing，未判定=invalid/stale/future/rejected 或无契约
  不可判定。`responseVerified` 恒 false，正式签收新增 0。

## 结果（如实）

- 40 卡：契约 22 / note 12 / 无证据 6（C20/C21/C26/C34/C35/C36）。
- 逐卡指标合计 297（唯一绑定 268，共享重复分开统计）：
  **有值 42**（唯一绑定 27；/api/state 5 字段被 C01/C02/C17/C38
  共享计 20 + search 5 + analyze 8 + kline 9）、**缺失 255**、
  **未判定字段 0**；note 字段有值 0/31 全缺失；18 卡无契约指标
  （note 12 + 无证据 6）整卡未判定（blocked-no-contract 17 +
  local-only 1）。
- **真达卡 6**（≥1 指标由真实数据有值）：C01/C02/C05/C06/C17/C38；
  **全指标有值 1**：C05 全局搜索 5/5（wiring-complete-offline，
  仍非真实回包签收；且样本范围仅 4 代码）。
- verdict 分布：wiring-complete-offline 1 / invalid 5 /
  missing 16 / blocked-no-contract 17 / local-only 1。注意
  C01/C02/C06/C17/C38 的 invalid 源于缺路由 issue 触发
  validateCardPayload 状态口径，其字段 invalid 数为 0
  （有值+缺失），非真实值无效——上游口径问题，登记不擅改。
- 与空载荷基线对照：缺契约字段实例 297 → 255（真实行情补 42）；
  note 未见仍 31/31；73 条无契约字段路由不变。

## 40卡逐卡状态（真实喂数后）

| 卡 | 层级/证据 | verdict | 指标有值/总 | 缺失 | 未判定 | note有值/总 | 已喂路由 |
|---|---|---|---|---|---|---|---|
| C01 刷新与时点状态胶囊 | simple/contract | invalid | 5/27 | 22 | 0 | 0/0 | /api/state |
| C02 市场脉冲 | medium/contract | invalid | 5/20 | 15 | 0 | 0/0 | /api/state |
| C03 机会池（七池） | simple/contract | missing | 0/65 | 65 | 0 | 0/0 | - |
| C04 竞价复盘 | complex/note | blocked-no-contract | 0/0 | 0 | 0 | 0/4 | - |
| C05 全局搜索 | simple/contract | wiring-complete-offline | 5/5 | 0 | 0 | 0/0 | /api/search |
| C06 个股详情 | medium/contract | invalid | 17/25 | 8 | 0 | 0/0 | /api/analyze,/api/kline |
| C07 自动推送偏好与实发 | medium/contract | missing | 0/21 | 21 | 0 | 0/0 | - |
| C08 持仓资产簿 | medium/contract | missing | 0/12 | 12 | 0 | 0/0 | - |
| C09 风控巡检 | medium/contract | missing | 0/12 | 12 | 0 | 0/0 | - |
| C10 模拟盘 | complex/note | blocked-no-contract | 0/0 | 0 | 0 | 0/3 | - |
| C11 推送记录与回执 | medium/contract | missing | 0/5 | 5 | 0 | 0/0 | - |
| C12 检测中心 | simple/contract | missing | 0/7 | 7 | 0 | 0/0 | - |
| C13 身份与访问 | medium/contract | missing | 0/6 | 6 | 0 | 0/0 | - |
| C14 口令安全（修改密码） | complex/note | blocked-no-contract | 0/0 | 0 | 0 | 0/2 | - |
| C15 设备授权与管理 | medium/contract | missing | 0/5 | 5 | 0 | 0/0 | - |
| C16 找回手机 | medium/contract | missing | 0/3 | 3 | 0 | 0/0 | - |
| C17 板块主线与指数 | medium/contract | invalid | 5/20 | 15 | 0 | 0/0 | /api/state |
| C18 ETF 及大资金 | simple/contract | missing | 0/5 | 5 | 0 | 0/0 | - |
| C19 政策事件与新闻公告 | complex/note | blocked-no-contract | 0/0 | 0 | 0 | 0/5 | - |
| C20 策略竞争 | complex/none | blocked-no-contract | 0/0 | 0 | 0 | 0/0 | - |
| C21 AI 研究与因子 | complex/none | blocked-no-contract | 0/0 | 0 | 0 | 0/0 | - |
| C22 历史回测 | complex/note | blocked-no-contract | 0/0 | 0 | 0 | 0/4 | - |
| C23 复盘进化与学习 | medium/contract | missing | 0/7 | 7 | 0 | 0/0 | - |
| C24 研究档案 | medium/contract | missing | 0/3 | 3 | 0 | 0/0 | - |
| C25 通知路由与通道 | medium/contract | missing | 0/5 | 5 | 0 | 0/0 | - |
| C26 数据采集与研究证据 | complex/none | blocked-no-contract | 0/0 | 0 | 0 | 0/0 | - |
| C27 权威账本 | complex/note | blocked-no-contract | 0/0 | 0 | 0 | 0/1 | - |
| C28 风险证据导入 | complex/note | blocked-no-contract | 0/0 | 0 | 0 | 0/1 | - |
| C29 36 规则 | complex/note | blocked-no-contract | 0/0 | 0 | 0 | 0/1 | - |
| C30 自适应与完整实验 | complex/note | blocked-no-contract | 0/0 | 0 | 0 | 0/1 | - |
| C31 缓存磁盘实验 | complex/note | blocked-no-contract | 0/0 | 0 | 0 | 0/4 | - |
| C32 模型运行与容量检测 | complex/note | blocked-no-contract | 0/0 | 0 | 0 | 0/1 | - |
| C33 系统就绪与版本 | medium/contract | missing | 0/6 | 6 | 0 | 0/0 | - |
| C34 受控源码 | complex/none | blocked-no-contract | 0/0 | 0 | 0 | 0/0 | - |
| C35 发布收件箱 | complex/none | blocked-no-contract | 0/0 | 0 | 0 | 0/0 | - |
| C36 外观与本机偏好 | local/none | local-only | 0/0 | 0 | 0 | 0/0 | - |
| C37 决策中心与每日选股复盘 | medium/contract | missing | 0/7 | 7 | 0 | 0/0 | - |
| C38 机会雷达与异动盯盘 | medium/contract | invalid | 5/28 | 23 | 0 | 0/0 | /api/state |
| C39 投资助手 | complex/note | blocked-no-contract | 0/0 | 0 | 0 | 0/4 | - |
| C40 证据工作台与深度研究 | medium/contract | missing | 0/3 | 3 | 0 | 0/0 | - |

## 缺口（还差什么才能继续真达）

1. 后端真实回包（正式入口登录）：state 其余 15 字段、diag、
   config/holdings/paper/push-log/lock、decision-center/learn、
   capital-policy（C18，ETF 报价不能替代大资金政策真值）等
   16 张 missing 契约卡的主缺口不在行情。
2. 池/信号真源：C03 七池 65 指标、C38 雷达其余 23 指标须后端
   候选成员与信号判定，真实报价喂入只能冒充入选，禁止。
3. 复杂 17 卡契约：note 12 卡 31 字段 + 无证据有路由 5 卡，
   待主工程补字段契约（类型/权限/时效）后才能逐指标判定。
4. 日K成交额：新浪/腾讯免费日K均无 amount，须东财/后端归档
   或盘中源；amountMethod 不估算冒充。
5. 全市场搜索/广度：search 全量名册、mood.upRatio 须全市场
   采集（腾讯名册链），本次 4 代码样本只证字段形状可达。

## 实测

- 专项 `muse-real-cards-b` 3/3（真实捕获样本离线复跑：4 路由
  供数/来源时点、40 卡计数 42/255/0、旧日期与空供数不冒充）。
- 相关回归 13/13（real-cards-b + card-evidence +
  card-evidence-display + card-tier-verify）。
- 未跑全量（并行线同目录改动中；期间 parseSinaQuote 被并行线
  修复名称/指数口径，本模块已同步适配并复跑通过）。
- 分开统计：专项 3/3、相关回归 13/13；实际功能 partial；
  真实回包逐卡、正式入口、真机双端、盘中、飞书实发、写闭环
  未验；正式签收 453/1229，新增 0。
