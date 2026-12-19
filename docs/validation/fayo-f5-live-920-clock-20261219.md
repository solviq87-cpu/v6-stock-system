# F5 正式页逐段适配（920xxx / decisionClock）2026-12-19

范围：只 #1149 本地源，未推送、未合并、未部署，未整页/整分支覆盖。
承接 `fayo-f5-candidate-920-clock-20261219.md` 剩余项：正式页
`muse-live.html` 同款猜市场 + 无 decisionClock，本批同法逐段适配。

## 原反例（适配前实证）
- `muse-live.html` 核心链段：`const market = /^[69]/.test(code) ? 'sh' : 'sz'`
  → 920xxx 北交所股误判 sh、报价 key 必错；4/8 旧码误判 sz。
- `coreArgs` 无 `decisionClock` → 核心链 MD30 判定前重取时不触发，
  慢取数可延长报价寿命。

## 逐段适配（只改正式页四段，复用既有模块）
文件：`V6_BO/public/nova/muse-live.html`
1. 导入既有 `normalizeStockCode`（`muse-code-normalize.mjs`，不新写
   第二套归一）。
2. 核心链入口（扫描/取数前）：`codeNorm = normalizeStockCode(code)`；
   `status !== 'ok'`（unknown/invalid，如 399 指数段、未知段）如实显
   「市场未判定」并返回，不开扫描轮、不发取数、不回退默认市场拼 key。
3. 市场/报价 key 改 `codeNorm.market` / `codeNorm.key`（920→bj920xxx）；
   wired 留痕 `codeNormalize:<key>/<basis>`，legacy 旧码标注
   「旧码须核920新码」；既有扫描桥/fourDomain wired 保留。
4. `coreArgs` 注入 `decisionClock: () => Date.now()`，触发核心链既有
   MD30 重验（时钟回拨/异常核心链已 fail-closed）。

## 验证
- 新增永久回归 `V6_BO/test/muse-f5-live-920-clock.test.mjs` 2 项
  （920→bj、600→sh、000→sz、830 legacy bj、399/未知段未判定
  market/key 为 null；接线顺序归一在扫描/取数之前）。
- 关联合跑 f5-live + live-formal-entry + live-ui-restore +
  scan-core-bridge：9/9 pass；code-normalize：10/10 pass。
  合计 **19/19 pass**，fail/cancelled/skipped 0。

## 如实口径与剩余
- 转完整 0，326 还剩 326 项，签收 453/1229 新增 0，不虚报。
- 未验：北交所真实回包（bj920xxx 新浪/腾讯实收）、浏览器实点核心链、
  盘中 15 秒重验、真机。
- 旁注（非本批改动）：候选页既有回归
  `muse-f5-candidate-920-clock.test.mjs` 当前 1 项失败——断言
  `const quoteKey = codeNorm.key` 而候选页无此行（候选页 wired 直接用
  `codeNorm.key`）；本批只限正式页未直改候选页，待中央/候选线对齐
  测试与页面二选一，攒批前须复跑。
