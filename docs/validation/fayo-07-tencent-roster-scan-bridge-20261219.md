# 07下一波 权威全名册接扫描桥（腾讯名册分页，2026-12-19）

## 断点
扫描桥全市场轮名册为页面已取回包 code-name 汇总（非权威），
覆盖分母随页面取数而变，不能作全市场扫描对账分母。

## 实测（2026-12-19 周六，本机出口，低频）
- 端点 `proxy.finance.qq.com/cgi/cgi-bin/rank/hs/getBoardRankList`
  `board_code=aStock&sort_type=price&direct=down&offset&count`：
  count=200/页可用，count=1000/5000 返回空（上限按 200 钳制）；
  sort_type=code/zdf 返回 code=1619377101 拒绝，只能按价排序，
  盘中分页漂移（重复/漏只）须去重登记，不假定同刻快照。
- **aStock total=4605，不是旧台账约 5582；bjs total=0。**
  即腾讯 aStock 板 ≠ 沪深北全市场，差 -977 只的板块口径
  （北交所/科创板/ST/停牌等构成）未判定，绝不冒充 5582 签收。
- 分页中途超时实测发生过一次：逐页失败重试一次、登记
  page-failed 并继续后续页，不整册作废不填零。
- 公开网页接口非腾讯官方开放 API，零鉴权不等于授权；名称
  可能截断（XD贵州茅），不作 code-name 绑定真源。

## 实现
- 新增 `V6_BO/public/nova/muse-tencent-roster.mjs`：
  `fetchTencentRoster` 串行分页（200/页、片间隔、逐页重试一次、
  信封过判定真源），去重漂移、裸码撞键整组剔出扫描名单防串股
  （sh000001/sz000001 类）、total 漂移/空页/无效行/整页失败/
  board-empty 逐项登记缺失原因；覆盖率分母=腾讯板块 total，
  与 5582 参考差额单列 `vs-reference-5582`，`fullMarketVerified`
  恒 false，权威范围只到 `tencent-board-total/partial`。
- 扫描桥 `startAuthoritativeRound({fallbackCodes})`：先取腾讯
  名册再开轮，覆盖率/缺失原因随轮次进 snapshot/wired 行；
  名册完整到板块 total 才按 06 描述符口径标 authoritative
  （provenance+source 双齐），partial 如实非权威；名册失败/为空
  回退页面回包汇总并标注非权威+失败原因。在途（取册或扫描）
  防重开。snapshot 新增扫描覆盖率与逐码缺失原因聚合
  （missingReasons），wired 行同显名册缺失原因。
- 正式入口核心链点击与「全市场扫描」按钮改走
  startAuthoritativeRound（fallback=页面名册），触发面文案同步；
  逐卡 roster 仍为页面汇总口径，未混改。

## 验证
- 新增 `V6_BO/test/muse-tencent-roster.test.mjs` 4/4（分页去重/
  撞键/覆盖率、整页失败重试+首页失败未判定+bjs 空板、桥开轮
  覆盖率+失败回退、正式入口接线）；扫描桥既有 3/3 同跑 7/7。
- 关联 architecture-convergence + live-formal-entry +
  live-ui-restore + market-scheduling 合计 32/32 pass。
- 真实分页探针（新模块全册）：24 页、4605/4605、覆盖率 100%
  （对腾讯 aStock total）、对 5582 参考 82.5%、差 -977 登记
  vs-reference-5582、重复/无效/撞键/失败页均为 0。

## 如实口径
- 转完整 0，326 还剩 326，签收新增 0，不虚报。
- 未验：自然盘中分页漂移量、连续两轮 10 分钟覆盖、4605 与
  5582 差额构成（北交所/科创板等）、国内出口 proxy 可达性、
  真机。盘中名册+扫描全链待下一交易时段实测。
- 本地 #1149 源待中央统一攒批推送，未合并、未部署、零新增费用。
