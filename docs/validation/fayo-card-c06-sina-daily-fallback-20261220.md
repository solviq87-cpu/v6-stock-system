# 40卡下一卡 C06 焦点股日K新浪兜底（2026-12-20）

本地源只 #1149，未推送/未合并/未部署，剩余309不变，
转完整0，签收453/1229新增0，零新增费用。

## 根因（新鲜实跑发现）
runBatchD 实跑：腾讯榜单超时已由新浪 hs_a 全册兜底
（5582，涨1631/跌3725/平226，upRatio 29.2189，
C01/C02/C17/C38 恢复14/14/14/17），但 bSupplyGaps
透传暴露新掉线：焦点股 sh600000 腾讯 fqkline 返回
WAF 非JSON，daily status=invalid，analyze/kline 整组
不供，C06 仅11/25。单源日K无兜底是根因。

## 落地
- `muse-daily-bars.mjs` 新增 `parseSinaDailyBars`：
  新浪 getKLineData 格式，量股→手统一口径，校验同
  腾讯（串日/未来/跳变>50%/零量有区间/拒绝信封整组拒），
  source=sina-daily 如实标注。
- `muse-real-cards-b.mjs`：腾讯日K非ok时取新浪日K
  兜底（fetch 层先判腾讯解析状态再决定是否取新浪，
  含非JSON响应 catch 不崩）；analyze/kline 来源标注
  随实际源动态生成，不冒充腾讯。双源皆坏仍不供。
- 专项 `muse-sina-daily-fallback.test.mjs` 2项 +
  real-cards-b 合跑6/6 pass。

## 真实复跑
fetchRealSupplyB：dailyBars ok 60根末根2026-12-18，
ma5 10.364/ma10 10.348/ma20 10.4185，gaps=[]，
analyze/kline 恢复供数（本轮腾讯源已恢复走主源；
新浪兜底路径由专项+此前新浪实取200/末根12-18
收盘10.410量49476486股证据覆盖）。

## 差最后一步/外部
C06 仍差 paperHidden 登录回包（+授权/真机/盘中）；
真正完整0卡新增，待中央裁决/攒批。

> 历史标注（2026-12-20 扫改）：本文 308/309 为写作时点历史记录，保留原值不改历史事实；现行剩余307（中央台账§16：FD025 309→308、C31 308→307），不得以本文 308/309 作现行分母。
