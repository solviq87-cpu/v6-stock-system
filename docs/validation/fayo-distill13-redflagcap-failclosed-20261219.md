# 13号再下一波：applyRedFlagCap 畸形配置 fail-closed（2026-12-19）

> 范围：本地源 `~/workspace/fayo-frontend-wiring-src`，草稿 PR #1149，
> 未推送/未合并/未部署，零新增费用。对应红队中组 N5
> （`fayo-red17-next-20261219.md`）。

## 原反例（修复前探针复现）

- `applyRedFlagCap(90, flags, 35)` 读 `.severities.includes`
  抛 `TypeError`，非 fail-closed 返回；字符串/布尔/数组/`{}` 同样抛错。
- `{cap:'35', severities:['major']}` 字符串 cap 被隐式强转封顶；
  `{cap:35, severities:'major'}` 字符串 severities 靠 `String.includes`
  子串匹配误判命中。
- `{cap:35, severities:[]}` / `severities:[123]` 红旗被静默忽略、
  原分 90 放行；`redFlagCap:false/0` 按未配置放行。
- `redFlags` 传字符串抛 `filter is not a function`。
- `validateScreenProfile` 对 `severities:[123]`、`redFlagCap:false`
  判 ok，与封顶层口径不一致，漏斗路径可带畸形配置进入。

## 修复

文件：`V6_BO/public/nova/muse-distill13-screening.mjs`

- 新增单一口径 `readRedFlagCap`：仅 `null/undefined` 为未配置
  （合法可选）；其余必须恰为 `{cap:有限数, severities:[非空字符串,...]}`，
  数字/字符串/布尔/数组/空 severities/非字符串 severity/NaN/Infinity
  cap/getter 抛错一律畸形。校验后快照 cap 与 severities，
  防校验与使用之间换值。
- `applyRedFlagCap`：畸形配置、畸形红旗入参（非数组）、非法分数
  （非有限数）、红旗条目读取异常，一律返回
  `{score:null, capped:false, verdict:'未判定', undecided:true, note:...}`，
  不抛错、不原样放行分数。合法配置行为不变（有证据封顶、
  无红旗通过、未配置通过）。
- `validateScreenProfile` 改用同一口径，畸形 `redFlagCap`
  报 `redFlagCap-bad`，漏斗整批 `ok:false/signal:false`。
- `runScreeningFunnel`：单股封顶结果未判定（畸形红旗入参/
  `redFlagsByCode` 非对象/getter 抛错）时该股进 `scoreUndecided`，
  `score:null` 带 `capNote`，不进排名、不入选。

## 验证

- 新增永久回归 `muse-distill13-screening.test.mjs`：
  「red flag cap malformed config: undecided, no throw, no
  pass-through (red17 N5)」，覆盖 19 种畸形配置、畸形红旗、
  非法分数、未配置、合法封顶、profile 校验同口径、漏斗整批拒绝
  与单股未判定。
- 专项合跑：`muse-distill13-screening` + `muse-distill13-supply-scan`
  共 **16/16 pass**，fail/cancelled/skipped 0。
- 原反例探针复跑：`35/'35'/true/[]/{}/cap字符串/severities字符串/
  severities空/severities[123]/false/0` 全部
  `score:null/undecided:true/note:red-flag-cap-config-invalid-undecided`，
  无抛错；`null/undefined` 未配置 90 通过；合法配置封顶 35 不变。

## 如实口径

- 转完整 **0**，326 还剩 **326 项**，正式签收 453/1229 新增 0，
  不虚报。本批只关红队 N5 畸形配置抛错/放行面。
- 未验：中央 hub/正式入口接线（仍待中央统一集成）、真实全市场
  快照与真实红旗回包、盘中、真机。待中央统一攒批推送 #1149。
