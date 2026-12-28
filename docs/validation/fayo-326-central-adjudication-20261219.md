# 326 中央裁决（19-20 统一集成，2026-12-19 晚）

> 范围：#1149 独立分支 `feat/muse-frontend-wiring-20261218`，未合并
> `dev`、未部署、不签收、零新增费用。裁决只定口径，不冒充转完整：
> **本批转完整 0，326 还剩 326**，正式签收 453/1229 新增 0。

## 逐项裁决

- **A18 / FD024 / FD138 候选**：维持候选，不转完整。A18 证据
  overlay 可达但 REPORT04/11 权威分母、SITE05 隔离入口引用仍缺；
  FD024/FD138 真实历史 consumed 只证字段到达，不证标题语义完整
  与正式入口真实回包。须登录真实回包逐项复跑后另行裁决。
- **206 遮蔽 Q1–Q8**：Q1 采 ①方向（影子跑前按规格 route 提取
  扁平字段），实施前影子 missing 只作 supplementary 标注、
  不作转完整依据，也不掩盖真缺字段；Q2 保留
  `dualRunRecommended` 并重定义为「基础语义未被 owner 内含」，
  文案与 206 全双跑对齐；Q3 取严，影子硬拒绝降 counting；
  Q4 写隔离贴标可被基础语义否决，计数真源以 live 入口
  （role 注入）为准，直调结果不计数；Q5 counting/display
  只认 owner 原因，影子原因并列登记；Q6 同层多分支纳入
  双跑模型待办，未纳入前相关编号不转完整；Q7
  wire10Prepare 维持只标注不降级，prepare 失败登记原因；
  Q8 两层口径维持：counting 只认硬拒绝、display/ok 认
  missing/stale/undetermined 全降，ok 恒 false 为
  fail-closed，不以假绿换转完整。
- **研究 38b**：合法样本源核实失败，整组维持外部候选待中央
  重算，不以合成样本转完整；样本源一到按原编号逐项复跑。
- **authority 冲突**：consistent 1 / conflict 2 / 未定义 1 /
  路由缺 10 维持登记，冲突未解前相关编号不转完整，不擅改
  权威口径。
- **池 / sensitive 语义**：四池 POST35 与生产四池语义冲突、
  sensitive15 定性表全部 pending，维持隔离层
  （countsAsReal=false），语义裁决与真实回包齐备前不转完整。

## 集成门禁

- 并行线持续写入，中央以冻结快照为攒批单位：复制时逐文件
  校验 size/mtime 未变，冻结副本跑全量
  `node --test V6_BO/test/*.test.mjs`，fail/cancelled=0
  才单次串行推送 #1149；冻结后新改动留下一批，不推半成品。
- 推送只含与远端 head blob 比对的更新+新增文件；不合并、
  不部署、不操作真实账户、不发真实通知。
