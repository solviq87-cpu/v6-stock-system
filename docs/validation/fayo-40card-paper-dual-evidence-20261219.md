# 40卡组 C10/C27 模拟双账逐指标证据核对 + FN106/FN109 外部清单（2026-12-19）

## 结论先行
- 真正完整/销账：**0 号**。326 剩余仍 **326 项**，不虚报。
- C10 模拟盘、C27 权威账本：页面此前只有核心链文本与隔离回放，
  无双账逐指标展示面（独立模拟盘页未接通）。本批补齐逐指标
  证据面并接正式入口页面，真实登录回包未到前
  `responseVerified=false`，不计完成、不计签收。

## 原始需求与契约现状
- C10：按独立模拟账户及原始交易日核委托、成交和拒绝，杜绝
  切换后显示上一账户结果；note：sim 当前返回 null，模拟账务
  取 paper.pool、paper.pre 分别显示，申报持仓不能补模拟账本。
- C27：以各自权威账本为准，模拟/申报/正式不可拼接或互写。
- 契约：C10 四路由（/api/paper、/api/paper/ledger、
  /api/paper/execution-score、/api/paper/execution-report）
  全部 edit-only、**契约字段 0、note 字段 3**；C27 两路由
  （/api/research/order-account 写/未确认、/api/paper/ledger）
  **契约字段 0、note 字段 1**。真实回包逐卡 0/40 口径不变。

## 本批落地
- `V6_BO/public/nova/muse-card-paper-dual-evidence.mjs`：
  pool/pre 两账户各 18 指标逐项判定——双侧对账指标
  （accountId/day/对账状态/revision/fingerprint/checkedAt/
  可用现金/预留现金/现金勾稽/权益勾稽/市值/初始资金/持仓行）
  经 paperView 双账对账，ready 才展示值；成交行仅
  id:code:shares:amount 部分口径标 partial-basis；
  totalPnl/totalPct/eventCount/pxBasis 仅单侧标 single-side
  不升级；partial 金额 withheld 留空不补零；冲突标 conflict；
  拒绝/模拟回包整卡 rejected（判定真源 payloadRejection）。
- 原始需求缺口逐项列名：委托 orders、拒绝 rejections、
  切换防串显 displayedAccountId 均 missing（无提取/无切换面）；
  sim external（note 登记当前 null）；execution-score/report
  no-contract 不自动调用不展示。
- 页面：`muse-live.html` secCoreChain 新增 C10/C27 双账区，
  edit 点击新鲜取 /api/paper+/api/paper/ledger，查看/未知
  不发请求如实未判定，身份代际守卫防旧账目写回，
  身份清除同步清本区。
- 验证：专项 5 项（ready/partial/conflict/拒绝/缺口契约）
  + card-evidence-display + batch82 双账合跑 **13/13 pass**；
  live-ui-restore + live-formal-entry **4/4 pass**。
  architecture-convergence 1 红为并行模块
  `muse-cards-c1-public-evidence.mjs` 未接判定真源，
  非本批文件，未擅改，攒批前须其归属线修复。

## FN106 / FN109 外部阻塞清单（单独记录，不阻塞其他编号）
| 编号 | 已完成 | 尚缺真实证据 | 合法替代 | 需谁提供 | 解除后验收 |
|---|---|---|---|---|---|
| FN106 cacheLedger 内存回测 POST /api/research/cache-ledger | 本地闭环：真实新浪日K60根回放2笔，权益勾稽 equity=100015.08，空 entries 不空真勾稽，弱 ok 门已整改（顶层 ok 恒 false） | 本人登录 edit 会话 fetched 真实回包，cacheId/from/to/maxRows 与本地账目逐字段对账，maxRows 内存预算边界不超限 | 无（manual/injected 不升级，隔离样本不冒充） | 所有者登录宿主取回包 / 主工程提供回包样本 | 同一运行器换 fetched 来源复跑，equity/cash/marketValue 容差0.01、不串日不串账户，中央裁决转完整 |
| FN109 diskLedger 磁盘回测 POST /api/research/disk-ledger | 本地闭环：注入 storage 落盘读回逐字相等且可解析、字段一致校验 | 本人登录 edit 会话 fetched 真实回包对账 + 后端重启后读回一致（磁盘持久证据） | 无（本地 storage 不冒充后端磁盘） | 所有者登录宿主取回包并重启后端复读 / 主工程提供 | 同上复跑 + 重启读回一致，中央裁决转完整 |

两号台账现状：326 隔离层 classified-isolated-contract，
本地链可裁决但真实回包未到，不申请转完整。
详见 `fayo-15-fn106-fn109-adjudication-20261219.md`。

## C10/C27 外部清单
1. 本人登录 edit 真实 /api/paper + /api/paper/ledger 回包逐指标核验。
2. execution-score/execution-report 契约字段登记（主工程）。
3. 委托/拒绝行字段契约、账户切换防串显真机验证。
4. 盘中落账后 revision/fingerprint 推进回读。
