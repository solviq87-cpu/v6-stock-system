# wave20 中央集成（20路下一波，2026-12-19晚）

20 路并行只读核查（fayo-wave20-01..20）+ 中央统一接线修复，
成果保留 #1149 独立分支，未合并、未部署、不签收、零新增费用。

## 中央修复（原反例复跑，永久回归 muse-wave20-central.test）

1. hub-shape 防假绿层接入口：`muse-live-entry.dispatchLive` 不再
   恒 `ok:true`，经 `normalizeHubResult` 统一形状，ok 只在 green
   且无信封拒绝/补充拒绝/stale 降级时为 true；结果带 `shape`。
   空载荷 80.i/15.a/18.a 实测 ok=false。
2. `/api/research/risk-center`（FN091）补权限真源 edit-only 登记
   （此前漏登记，edit 也发不出请求，四域 complete 不可达）；
   view/unknown 仍拒绝。
3. 并行新模块 `muse-source-wave12` 接判定真源（拒绝信封不标可用），
   架构门禁复绿。
4. 过期断言更新为当前接线事实：FN095 已接 p1b82 隔离契约
   （wired 但 countsAsReal/realPost=false）；P1-A hub 另挂 producer
   描述符剥离后与单源逐字段一致。

## 326 减少汇报（如实不虚报）

- 326 = 已接可达 145 + 内部可自解 181，外部阻断 43 另计。
- 本波转完整 **0**，326 还剩 **326**。第16路台账：A 档提请中央
  复核候选 18（P3-BC21−3）、B 档已接条件候选 127、C 档内部
  181；候选不等于转完整，须中央裁决+全量回归+真实回包另计。
- 本波价值在入口假绿收口与四域可达性修复，不以测试数充进度。

## 20路主要剩余缺口（详见各路文件）

- P1-A 入口路由表解包/ctx 口径/23-24 路由取数；P1-B owner=null
  56 待中央登记；P2-B 入口载荷形状与后端承接；P3-A 入口仅 19/89
  异步展示；source 27/31 生产零调用者；40卡 gap 孤儿、注入回包
  喂不到逐卡；live-entry 注入面不能作真实回包信任边界；
  patterns6 无阈值 spec 恒 unknown、rules36 研究口径恒不 hit。
- 正式入口 muse-live.html 本地源不存在，真实回包逐卡 0/40，
  真机/盘中/飞书/真实写未验，正式签收 453/1229 新增 0。
