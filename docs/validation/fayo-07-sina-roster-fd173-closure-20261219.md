# 07闭环 新浪hs_a补科创/北交合并名册+FD173分母证据（2026-12-19）

绑定编号：全市场名册/扫描覆盖 + FD173（不换任务，闭环到底）。

## 真正完整（本批实证）
- 新模块 `V6_BO/public/nova/muse-sina-roster.mjs`：
  `fetchSinaHsARoster`（count先行定分母、sort=symbol升序、
  每页100串行分页、逐页重试、去重/撞键/号段/缺失原因登记）、
  `mergeFullMarketRoster`（腾讯行优先、新浪补腾讯整段缺失
  逐只标 source=sina-hs_a、分母只认 hs_a count）、
  `fetchMergedFullMarketRoster`、`fd173CoverageEvidence`。
- 扫描桥默认名册源由腾讯单源改合并名册
  （`muse-scan-core-bridge.mjs` startAuthoritativeRound）；
  正式入口文案同步（muse-live.html）。snapshot 新增
  `fd173Coverage`，wiredLine 显示 FD173分母/实扫/差后端归档。
- 真实拉取实测（2026-12-19晚，本机出口，串行低频）：
  腾讯4605 + 新浪补977（科创688×617 + 北交bj920×360）
  = 5582/5582，coveragePct=100，segmentCounts
  沪主板1700/深主板1493/创业板1412/科创617/北交360，
  撞键0、缺失原因0，scope=merged-hs_a-full-roster。
  名册/覆盖分母这一环真实闭环，不再是4605冒充全市场。

## 授权口径（恒标注）
腾讯/新浪均为公开网页接口，非官方开放API，零鉴权不等于
授权、无额度承诺；`authorization.authorized=false`、
`fullMarketVerified=false` 恒定，只作名册分母与覆盖证据，
不作正式授权或签收依据。浏览器端新浪域 Referer 由页面
origin 自动携带、不可伪造，正式页实点可达性未验（真机/盘中）。

## FD173 差最后一步（不虚报）
- 已齐：coverage 分母 totalStocks=5582（hs_a count）、
  扫描轮 totalScanned 对账、号段/补齐段证据。
- 差：后端 archive.matches 回包
  （items/totalSignals/tradeDate）——后端全市场扫描归档
  真值，本层不臆造。`fd173CoverageEvidence` 恒
  state=undetermined-backend-matches、totalSignals/items=null、
  countsAsReal=false。后端回包一到即可逐项判定转候选。

## 验证
- 新增 `muse-sina-roster-07.test.mjs` 4项；关联
  sina-roster+tencent-roster+scan-core-bridge+06-scan-trigger
  合跑 16/16 pass。
- architecture-convergence 本批同跑1红为并行线
  muse-distill15-paper-closure 弱ok判定，非本批文件，已登记
  待其作者/中央清零，攒批前复跑。

## 如实口径
- 转完整 0，326 还剩 326，签收新增 0。FD173 未转完整：
  差后端 matches 归档一步，属外部/主工程真值，不阻塞名册环。
- 未验：盘中两源名册漂移、正式页浏览器实点新浪可达、
  真机、下一交易日全市场两轮实扫覆盖。
- 成果在 #1149 本地源，未推送未合并未部署，零新增费用。
