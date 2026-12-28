# P1-A 116 closeout 接候选页/核心链（2026-12-19）

分支 feat/muse-frontend-wiring-20261218 / PR #1149，未合并未部署不签收。
接线前实测：116/116 在集成 hub 全 unwired（候选页 423 入口能进、
hub 行永不显示）；closeout 模块只有分类+10 提取、无统一派发。

## 实际接线（4 文件）

- `muse-p1a-closeout.mjs`：新增 `dispatchP1a`（116 统一派发）、
  `p1aTierFor`、`p1aRemaining`、`p1aCoreChain`。10 条 closeout
  （FN072/FN048/FN049/FN053/FN091/C33/FN067/REVIEW01/EV14/C36）
  走真实提取函数；其余 63 simple 报 `awaiting-real-payload` 不冒充
  ready；21 medium 报 `extraction-unimplemented`；22 complex 报
  `blocked-backend-or-external`。全部 `not-formally-accepted`。
- `muse-integration-hub.mjs`：`dispatchIntegrated` 接入 P1-A
  （权限守卫 P2B 仍优先）；`INTEGRATION_WIRED` 新增
  p1a=116 / p1aCodeComplete=73 / p1aExtractionRemaining=21 /
  p1aBlocked=22；转出 `p1aCoreChain/p1aRemaining/dispatchP1a`。
- `muse-candidate.html`：① 423 校验区 hub 行显示 P1-A 分档+剩余
  （116 条编号输入即实际派发）；② 核心链按钮结果追加
  `p1aCoreChain(freshState ?? statePayload, {day})`——REVIEW01 用
  本次已取 /api/state 真实载荷提取（不新增请求），缺失/串日如实
  missing/conflict、不填零，剩余条数随核心链一并显示。
- 新增 `V6_BO/test/muse-p1a-integration.test.mjs`（6 条）。

## 条数与剩余（分开统计）

- 实际接线：116/116（此前 0/116）；其中真提取运行 10、
  代码完整等真实回包 63、提取未补 21、后端/外部阻断 22。
- 代码完整等集成累计 73；剩余未补 43 = 中等 21
  （EV08/FN085/FN015/FN079/FN080/FN084/C02/C17/FN081/REVIEW06/
  REVIEW07/C24/C30/C32/EV06/FN076/FN092/FN094/FN100/FN102/
  REVIEW10）+ 复杂 22（C03/EV09/EV10/EV12/C26/C04/C18/C19/
  R14/R15/R17/R18/R20/R22/C22/C31/C37/C39/REVIEW09/REVIEW11/
  REVIEW12/REVIEW13）。
- 真实回包逐卡 116 全未验；正式入口集成、真机、盘中、飞书实发
  归主工程/外部。真实签收 453/1229 新增 0，1229 分布不变。

## 验证

- 新增 6/6 + closeout 11/11 + batch76 候选 hub 3/3 = 20/20。
- 候选页 module 脚本 `node --check` 通过；hub 全量派发计数
  simple/awaiting 63 + simple/missing 10（空载荷）+ medium 21 +
  complex 22 = 116，无一 fake-ready。
- 反例：FN091 零证据定级→conflict；FN049 原号不输出；
  REVIEW01 串日→conflict、缺失→missing 且 upCount=null。
- API sol 本线未调用（0 tokens），待统一代理攒批审查/推送。
