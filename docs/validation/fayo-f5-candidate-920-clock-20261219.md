# F5 候选段逐段适配（920xxx / decisionClock）2026-12-19

范围：只 #1149 本地源，未推送、未合并、未部署，未整分支覆盖。
依据：`fayo-independent-branchB-reuse-20261219.md` F5 剩余项——候选页
`normalizeStockCode` / `decisionClock: Date.now` 注入只在 A 分支，本地
候选页/正式页均无；核心链侧 decisionClock 重验已在（MD30）。

## 原反例（适配前实证）
- `muse-candidate.html` 核心链段：`const market = /^[69]/.test(code) ? 'sh' : 'sz'`
  → 920xxx 北交所股误判 sh、报价 key `sh920xxx` 必错；4/8 旧码误判 sz。
- `coreArgs` 无 `decisionClock` → 核心链 MD30 判定前重取时不触发，
  慢取数可延长报价寿命。

## 逐段适配（只改候选页两段，复用既有模块）
文件：`V6_BO/public/nova/muse-candidate.html`
1. 导入既有 `normalizeStockCode`（`muse-code-normalize.mjs`，C6 已落地，
   不新写第二套归一）。
2. 核心链入口（取数前）：`codeNorm = normalizeStockCode(code)`；
   `status !== 'ok'`（unknown/invalid，如 399 指数段、未知段）如实显
   「市场未判定」并返回，不发取数、不回退默认市场拼 key。
3. 市场/报价 key 改 `codeNorm.market` / `codeNorm.key`（920→bj920xxx）；
   legacy 旧码在 wired 留痕「旧码须核 920 新码」。
4. `coreArgs` 注入 `decisionClock: () => Date.now()`，触发核心链既有
   MD30 重验（时钟回拨/异常核心链已 fail-closed）。

## 验证
- 新增永久回归 `V6_BO/test/muse-f5-candidate-920-clock.test.mjs` 2 项。
- 关联合跑 f5 + code-normalize + candidate-gen-h345 +
  batch84-core-closure-wiring：**25/25 pass**。

## 如实口径与剩余
- 转完整 0，326 还剩 326 项，签收 453/1229 新增 0，不虚报。
- **正式页 `muse-live.html` 仍有同款 `/^[69]/` 猜市场且无 decisionClock
  注入**（本任务只限候选段，未直改正式页防并行冲突；待中央同法适配，
  改动与候选页逐段相同）。
- 未验：北交所真实回包（bj920xxx 新浪/腾讯实收）、浏览器实点核心链、
  盘中 15 秒重验、真机。

## 续记：quoteKey 断言对齐（2026-12-19 下一波）
- 背景：正式页适配凭据 `fayo-f5-live-920-clock-20261219.md` 旁注候选页
  回归 1 项失败——断言 `const quoteKey = codeNorm.key` 而候选页无此行
  （wired 直接用 `codeNorm.key`）。复现确认：`muse-f5-candidate-920-clock`
  第 2 项在该断言处 ERR_ASSERTION。
- 对齐方式（不降断言、未改测试）：改页面与正式页同写法——候选页
  `muse-candidate.html` 在 `const market = codeNorm.market` 后新增
  `const quoteKey = codeNorm.key;`，wired 留痕改用 `${quoteKey}`
  （变量真被消费，非只为过断言加死行）；归一/未判定/decisionClock
  口径不变。
- 复跑：f5-candidate + f5-live + code-normalize **14/14 pass**；
  candidate-overview-evidence + candidate-gen-h345 **8/8 pass**；
  fail/cancelled/skipped 0。
- 如实口径：转完整 0，326 还剩 326 项，签收 453/1229 新增 0；
  只 #1149 本地源，未推送、未合并、未部署。未验：北交所真实回包、
  浏览器实点、盘中、真机（同上）。
