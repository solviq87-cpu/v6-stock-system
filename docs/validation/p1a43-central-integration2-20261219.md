# 中央集成2：p1a43-extract / m09x 接 dispatchP1a/hub 唯一真源（2026-12-19）

## 结论
- 复杂22提取唯一真源 = `V6_BO/public/nova/muse-p1a43-extract.mjs`
  （含模块09子集8条 C22/C31/C37/C39/REVIEW09/REVIEW11/REVIEW12/
  REVIEW13，m09x 的更严校验已合并入此：present 类型无效标
  conflict、串日门、分页/配置保存、快照冒充、零分母 conflict、
  枚举并集、backendStopped 显式证据、率别名与 derived 标注）。
- `muse-p1a-m09x.mjs` 不再双份实现，只做形状适配委托 p1a43
  （missing→unjudged、verdictLabel/title/module），导出面不变。
- 统一派发唯一入口 = `dispatchP1a`（`muse-p1a-closeout.mjs`）：
  提取器 53 = 收口10 + 中等21 + 复杂22；`dispatchP1a43`/
  `p1a43Remaining`/`p1a43Candidate`/`p1a43CoreChain` 随派发层
  移至 closeout（避免 closeout↔p1a43 循环导入 TDZ），hub
  `dispatchIntegrated` 经 dispatchP1a 消费并 re-export
  `dispatchP1a43`。候选页既有 `dispatchIntegrated(id,payload)`
  自动覆盖复杂22，无需改页面。
- 编号清单 `P1A_MEDIUM21_IDS`/`P1A43_IDS`/`P1A43_COMPLEX22_IDS`
  定义于 p1a43、closeout re-export；`P1A_CLASSIFICATION.complex`
  直接引用复杂22清单，不再手抄第二份。

## 口径（不升级、不签收）
- complex22 分档保留 `complex`：提取已接 ≠ 外部阻断解除，
  `externalRemaining` 逐条保留且 `remaining` 同值；空载荷走
  提取器报 `missing`（m09x 形状 `unjudged`），不填零、不假 ready。
- `p1aRemaining`：116 wired / 提取器 53 / 代码完整等集成 94 /
  提取未补 0 / 复杂22提取已接 22 / 数据源外部阻断 22 /
  真实回包未验 116 / 正式签收新增 0。
- hub `INTEGRATION_WIRED` 新增 `p1aExtractor=53`、`p1a43=43`、
  `p1aComplexExtractionWired=22`、`p1aSourceOrExternalBlocked=22`。
- m09 覆盖：复用已有 11 + 新补 8 + 等真实回包 3，
  `extractorWired=19`、`dispatchRoute='dispatchP1a'`。

## 测试
- 专项：`muse-p1a-integration`（含新增 central2 同源对账：
  复杂22 hub/dispatchP1a/dispatchP1a43 三路 deepEqual、m09x8
  正/反/空三路一致）+ `muse-p1a43-extract` + `muse-p1a-m09x`
  （原测试未改口径）+ `muse-p1a-medium21`：22/22 通过。
- 关联回归：backend-gaps / integration-hub-p2b / batch83 /
  batch84-offline / p1a-closeout / p1b-dispatch 共 49 条，
  48 通过、1 失败为并行中央集成4 recon 接线使 `09.a` 已
  wired、p1b-dispatch 旧断言未更新（route=
  `p1b-recon-health-readback`），非本批改动，未擅改。
- 未推送、未合并、未部署；真实回包/数据源/真机/写链仍未验。
