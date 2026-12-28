# 40卡/105路由/268字段分级与接近完成接线（2026-12-19）

分支 `feat/muse-frontend-wiring-20261218` / PR #1149，未合并、未部署、不签收。
仅新增 3 个独占文件，不改注册表/执行器/预览页等共享文件，避并行冲突。

## 最新代码核对（实跑 auditAllCards + registry.stats）

- 40 卡：契约 22、note 12、无证据 6（C20/C21/C26/C34/C35/C36）。
- 268 唯一契约绑定，逐卡合计 297，共享路由重复 29，不混称覆盖量。
- 105 唯一路由：32 条有契约字段、73 条无；其中非只读/待确认且
  无字段契约的 pending 路由 37 条（pendingRoutes）。
- 语义已知 253/268（标注率，非已验证），未知 15，敏感字段 5。
- `responseVerified` 0/40：绑定≠真实回包验收。
- 注意：`muse-card-evidence.mjs` 文件头注释仍写「23卡/11卡/29字段」，
  与实跑 22/12/31 不符，属共享文件未擅改，待其负责人修正。

## 分类（简单/中等/复杂/本地）

判据：简单=有契约且全路由有字段；中等=有契约但有无字段路由；
复杂=note/无证据且有路由（前端补不了，待主工程契约）；本地=无路由。
与注册表 stats 对齐：confirmed 5 / partial 17 / pending 17 / local 1。

- 简单 5：C01 C03 C05 C12 C18（C03 三池、C18 为仅编辑可读，
  查看者仍 partial，不算完成）
- 中等 17：C02 C06 C07 C08 C09 C11 C13 C15 C16 C17 C23 C24
  C25 C33 C37 C38 C40
- 复杂 17：C04 C10 C14 C19 C20 C21 C22 C26 C27 C28 C29 C30
  C31 C32 C34 C35 C39（note 12 + 无证据有路由 5）
- 本地 1：C36（外观本机偏好，无后台请求）

接近完成排序（阻断=无字段路由+写/未确认路由，升序）：
C03/C01/C12/C05/C18（0）→ C07/C02/C08/C33（1）→
C38/C17/C37/C24/C06（2，C06 另有 11 字段含义未收录）→
C09/C23/C11（3）→ C13/C25/C40（4）→ C16（6）→ C15（7）。

## 本轮补的接线（独占新文件 muse-card-wiring-tiers.mjs）

原缺口实测：note 卡（如 C04）在 viewModel 中 fields 为空、证据不可见；
C18 查看者零请求却显 confirmed/missing；C36 空转无状态。
新增 `classifyCard/classifyAllCards/nearCompleteCards/executeTieredCard`：

- 逐路由 outcome：requested / skipped-role / skipped-param /
  skipped-write-or-unconfirmed，skipped 绝不计入完成。
- 字段 present/total 与 ratio；无契约字段时 ratio=null 不编造完成率。
- note 字段存在性只记名不记值，null/空不算存在。
- wiringState：local-only / blocked-no-contract / partial-wiring /
  wiring-complete-offline（仅简单卡全请求+全字段 present+状态 ok/ready，
  仍非真实回包验收，responseVerified 恒 false）。

## 分开统计

- 专项：本模块 3/3，连同 card-evidence、wiring-cards 回归 10/10。
- 实际功能 partial；真实回包逐卡、正式入口、真机、盘中、飞书、
  写闭环未验。真实签收新增 0。
- API sol：骨架 824 tokens（prompt 204 + completion 620），仅 1 次调用。
- 剩余：复杂 17 卡契约、73 条无字段路由、37 条 pending 路由、
  中等 17 卡无字段/写路由阻断，均待主工程契约与真实回包。
