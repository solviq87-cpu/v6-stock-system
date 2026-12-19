# 03 闭环机制：扫描/名册/异动绑定 51 逐号组装（2026-12-19）

本地源 `~/workspace/fayo-frontend-wiring-src`，只 #1149，
未推送、未合并、未部署，零新增费用。按新机制绑定原始编号
不换任务：局部成果集中组装，逐号报真正完整/差最后一步/外部。

## 绑定集（51，全部在 326 台账内）

- B4 行情扫描 16：FD138/FD141/FD116/FD243/FD160/FD024/FD025
  （strong）、FD161（weak）、FD140/FD178/FD182/FD196/FD200/
  FD225/FD229（sample-pool）、FD173（扫描分母）。
- C5a 四池 POST 35：FD187–195、FD205–213、FD234–242、FD251–258。

## 组装链（新模块 `muse-03-scan-closure.mjs`）

ScanExecutor 轮次覆盖（应扫/实扫/缺码/补缺）→ matches 分母
`totalScanned/totalStocks/completeForScope`（只认本轮整数覆盖，
自报 complete 与覆盖矛盾拒绝供分母；名册口径标注，腾讯板块
4605 不冒充沪深北 5582）→ producer-feed 供数判定 → 正式入口
mount 注入供数路由 + `dispatchLiveSummary(51, expectedTotal:51)`
→ 逐号分类。异动/重点轮只登记，盘中时延列外部。

关键组装增量：此前 FD173 因 coverage 分母缺失恒 undetermined；
扫描轮次真实覆盖组装后 FD173 转 consumed 候选（分母来自本轮
扫描而非臆造后端真值，名册范围如实标注）。

## 逐号结果

- **真正完整：0/51**。本链不签收，consumed/候选 ≠ 转完整。
- **差最后一步（本地链已齐）**：strong 7（FD138/FD141/FD116/
  FD243/FD160/FD024/FD025，完整真实历史口径）+ FD173（分母
  组装后）= 8。缺：中央裁决 + 正式入口登录真实回包逐号核验；
  盘中项（FD141 雷达/FD160 异动关注/扫描两轮）另待自然交易
  时段连续两轮覆盖、异动插队 5–10 秒、15 秒门实测，列外部。
- **差后端真值**：sample-pool 7 缺后端池成员资格；FD161 缺
  后端 watch condition 真值。
- **外部阻断**：四池 35 缺后端 POST 真实回包（edit 会话）+
  池语义中央裁决；隔离执行不计真实。
- **326 还剩 326，转完整 0，签收 453/1229 新增 0**，不虚报。
  绑定集剩余 51，其中 8 只差中央裁决/真实回包/盘中最后一步。

## 验证

- 新增 `test/muse-03-scan-closure.test.mjs` 4 项：绑定集唯一、
  分母畸形/自报矛盾拒绝、ScanExecutor 实跑覆盖补 FD173 分母
  + mount 注入派发 51 汇总、四池逐号外部、无轮次不臆造分母。
- 合跑 closure + missing-fill + producer-feed-market
  **16/16 pass**（fail/cancelled 0）。

## 未验（如实）

自然盘中两轮/异动插队/15 秒、登录真实回包逐号、后端四池
POST、真机。下一交易日按离线验收备表实测后，8 条差最后一步
再提请中央裁决转完整。
