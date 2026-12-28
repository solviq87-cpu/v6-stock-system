# 12下一波：63缺提取器真实回包验证推进（2026-12-19）

> 边界：只改 `muse-p1a-closeout.mjs`、`muse-live-entry.mjs`
> + 本路专项测试 + 本凭据；本地源 #1149，未推送、未合并、
> 未部署、零新增费用。63 与 326 交集 0（P1-A 116 内），
> **转完整仍 0/326、剩余 326，正式签收 453/1229 新增 0**。
> partial ≠ 转完整/签收，acceptance 恒
> not-formally-accepted。

## 结论先行

extractorWired 116 逐项核完：**缺提取器 0**（专用 53 +
规格 63 全接、空载荷 116 全 missing 无假绿）。真实回包
验证此前卡在供数链三处断点，本波打通两处、登记一处
中央待办；用 2026-12-18 真实公开值逐项审计，2 条
partial（FN010 真实指数、POOL01 名册分母 5582），其余
114 条按供数类型如实 missing，不虚报 verified。

## 探针复现的断点与修复

1. **统一入口白名单丢供数**（wave19 中央待办）：直调
   `dispatchP1a('POOL01', state表, {poolDenominators})`
   = partial，经 `createLiveEntryMount.dispatchLive`
   = missing `denominator`——`executionSupply` 白名单
   不含 `poolDenominators`/`supplyById`。已补透传；
   身份字段 `code`/`accountId` 不入白名单，只认宿主
   `getCtx`（新增 ctx.code/accountId → opts 身份锚点），
   supply 自报身份不采，防串股/串账户。修复后经统一
   入口 POOL01 = partial、C01 supplyById 到达提取器
   （缺 quoteAt 等真实字段如实 missing，不再恒
   sourceRoute 无从解包）。
2. **专用 53 不认逐条直供**：规格 63 有
   `opts.supplyById[id]` 兜底，专用 53 没有——25 条
   无声明路由专用条目经统一入口只有路由表时恒
   missing，宿主直供视图载荷被丢弃。已同口径补：
   无直供/无本条路由回包时兜底，已取真实回包不被
   覆盖，账本 7 回读不覆盖宿主直供（双证据不一致
   仍标 conflict）。
3. **116 无逐项审计入口**：新增
   `auditP1aRealPayloads(input, opts)` +
   `P1A_ALL_EXTRACTOR_IDS`（116）。宿主一次喂
   routeTable + payloadById + poolDenominators，逐条
   实派并登记 state/missing/conflicts/payloadSource/
   supplyNeed、缺提取器清单、missing 字段汇总、
   supplyNeeds 取数清单。防假绿：`realPayloadVerified`
   只在 `sourceKind='fetched'` 且判定 partial/ready
   且载荷源非 none/隔离账本时计数；manual/injected/
   synthetic 只验形状 verified 恒 0。

## 逐项审计实测（2026-12-18 真实公开值，fetched 口径）

供数：`/api/state` 收盘档案形态 + `/api/reference-indexes`
真实指数（上证 3619.74 / 深证 10722.548 / 创业板
2338.389）+ POOL01 分母 5582（12-18 腾讯名册全到数）。

- 提取器接线 116/116，缺提取器 **0**；状态
  missing 114 / partial 2（POOL01、FN010）。
- realPayloadVerified **2**、未验 **114**（同载荷
  manual 口径 verified 0、状态分布不变，专项 A2 实测）。
- 114 missing 按供数需求分列：声明路由待取回包 **44**、
  直供视图载荷（supplyById）**49**、poolBoard+逐池
  分母 **21**。missing 字段高频：sourceRoute 未登记
  49、count/items/denominator 各 23、day 8、source 7、
  code 6——均为真实供数缺失，非提取器缺失。
- 注：页面 ctx.rosterSize 为已取回包汇总、非权威全
  名册，**不自动升格为池分母**；分母须宿主以
  poolDenominators 明示 value+day+source 供给。

## 验证

- 新增专项 `muse-12-extractor116-audit` **4/4**：
  116 审计缺提取器 0/空供数全 missing、真实值
  fetched 计 2/manual 计 0、统一入口透传+身份不认
  自报、专用直供兜底不覆盖真实回包。
- 关联回归：本路+wave19+group-d+live-entry+
  p1a-integration **34/34**；architecture-convergence
  +hub-shape **25/25**。未跑全量（20 路并行同目录
  改动中，待中央攒批统一全量+CI）。

## 剩余 / 中央待办（如实）

- 114 条真实供数本身：44 条声明路由后端回包
  （lock/holdings/push-log/learn-status/research 等）、
  49 条直供视图载荷生产、21 池 poolBoard 行+逐池
  同日分母真源——须登录会话/后端真值，开发侧不可
  自产；宿主按审计 `supplyNeeds` 清单取数后以
  `sourceKind='fetched'` 复跑登记。
- 中央（本路未直改共享页防并行冲突）：`muse-live.html`
  mount 尚无 `executionSupply`，须宿主供给
  poolDenominators（名册/扫描分母+day+source）与
  supplyById（无路由条目），并在取到真实回包后调用
  `auditP1aRealPayloads` 逐项登记。
- 未验：登录真实回包 114 条、正式入口实测、真机
  双端、自然盘中、全量回归与 CI 终态、中央/主工程
  裁决。转完整 0、326 剩余 326、签收新增 0。
