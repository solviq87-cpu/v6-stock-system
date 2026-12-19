# 10号卡片证据（40卡指标/真实证据展示）

- 范围：`muse-card-evidence.mjs`、`muse-card-evidence-display.mjs`
  及永久回归；未改中央 hub/live.html 串行文件，避免并行冲突。
- 现状核实：正式入口 `muse-live.html` 与候选页均已接
  `cardGapCentral`（gap verdict/归属/下一步）、逐卡证据缺口列名、
  注入回包经 `liveEntry.resolvePayload` 真达逐卡；40卡总览含
  证据 verdict/缺口/card-gap 列。真实回包逐卡仍 0/40，
  `responseVerified=false`，不签收。

## 本批修复（探针先复现）

1. `evidenceDisplay('C01',{},null)`、`evidenceDisplayAll(null,null)`
   深处读 `.role` 抛错 → ctx/payloadByCard 畸形降为空，未判定。
2. `auditOfflineSample(...,null)` 读 `.code` 抛错 → opts 降为空。
3. `formatEvidenceDisplay` 畸形对象：`payloadNotCountedRoutes`
   非数组抛错；`fieldSummary {ok:99,total:5}` 照显假比率 99/5；
   语义/敏感计数畸形照显 → 非数组归一、计数只认非负安全整数、
   ok/total 口径不一致标「汇总口径异常，未判定」不显假已见数。
4. `auditCard('c01')` 不归一误报 unknown-card，与
   display/judge/verify 口径不一致 → trim/大写归一。

## 验证

- 新增 `V6_BO/test/muse-326-module10-cards.test.mjs` 2/2。
- 关联回归：module10 + card-evidence + card-evidence-display +
  card-gap + candidate-overview-evidence 合计 16/16 pass。

## 如实剩余

- 转完整 0，326 还剩 326，签收 453/1229 新增 0。
- 正式入口单卡/总览仍以 `sessionRole ?? 'view'` 传角色，
  未知角色按 view 少报 skipped 且 ctx 未传 now/tradeDay 给
  verify/evidence（中央串行文件，待中央统一改，本路未直改）。
- 真实登录回包逐卡、真机、盘中未验；待中央攒批推送 #1149，
  未合并、未部署。
