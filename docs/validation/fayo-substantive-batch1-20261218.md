# 实质开发整改第一批（2026-12-18 晚）

口径：不申请交付、不正式签收；正式签收仍 453/1229（主工程），本批新增签收 0。
453 与未签 776 交叉核对：776=A161+B262+C329+D24，与已签无重叠（审计
`fayo-1229-full-audit-20261218.md` 已逐条解析），不重复开发已验收功能。

## 真正解决
1. **RT102 越权泄漏**：`/api/system/readiness` 期望 E 但 view 可达。根因：
   在 READ_ONLY_ROUTES 不在 EDIT_ONLY_ROUTES。已加入 EDIT_ONLY（权限单一真源，
   前端与服务端 handler 共用）。view/unknown 拒绝、edit 放行、POST 全拒。
   全部 RT 路由矩阵审计无其他泄漏。永久回归 `muse-regression-rt102.test.mjs`。
2. **C329 通用判定清零**：原 generic 152 条（模块 02/03/05/06/08/09/10/12）
   逐项建真实业务语义 handler（`muse-semantics-mod0912/060302/050810.mjs`，
   88+46+24=158 条含原 partial 独占条），并入 `muse-wiring-semantics.mjs`
   分发链（dispatchBinding 真实调用）。每条独立参数域/计算复核/串项拒绝，
   缺参 missing、违反 rejected、空载荷 329 全 missing 不假成功。
   分布：full 16→37、partial 161→292、**generic 152→0**。
   1229 分布：full 37 / partial 527 / generic 148 / missing 517
   （missing 含 453 已签清单不在本仓 453 + D24 24 + 423 待后台/待验证 40）。

## 实际跑通
全专项 `node --test V6_BO/test/*.test.mjs` **342/342 通过**（含新增 104 条
模块语义测试与 RT102 回归 4 条）。partial 通过不冒充后端/实发/真机/正式验收。

## 剩余重大缺陷
- 423 中 generic 148（非 FD 已完成视图层未逐项语义核）、missing 40
  （待后台/待验证）；FD235 partial 待真实回包逐卡核。
- 正式入口集成、真实回包、真机双端、盘中、飞书实发、写闭环实调未验。
- 连续两轮红蓝无新致命/高风险未达成，不申请交付。

## 无法独立解决
D24 外部阻断（自然盘中/真机/飞书授权/长周期/发布授权）、453 逐条清单
不在本仓、正式签收与集成归主工程、真实凭据核查需有权限的人。
