# batch56 日线趋势强度 ADX14（2026-12-19 周六离线）

集成基线：PR #1149 head `889d123`（batch55 成本结构，
专项 813/813）。十路并行本地开发不变，本批由统一代理串行
攒批单次推送，减少重复 GitHub API 请求；不关闭检查、不降
覆盖标准、不绕 CI 门禁。限流优化方案已交主工程审核，本线
未擅自修改共享工作流。

## 本批业务推进（守卫冻结、增量对抗）
- 新增 `muse-trend-strength.mjs`（API sol 骨架要点：TR 与
  +DM/-DM 互斥、Wilder 平滑 S=S-S/14+X、+DI/-DI、DX、
  首个 ADX 为连续 14 个 DX 均值后递推）：ADX14/+DI14/-DI14/
  DX14/DI 差/ADX 5 日变化。样本不足 28 根完整窗口全 null
  不用部分窗口冒充，恒定价平滑 TR 为 0 时全 null 不造 0。
  kind=calculated、未复权 adjust=none 随证据暴露；ADX 只表
  趋势强度不表方向，不设策略阈值、不升级裁决；核心链
  ok/stale 双路径 wired，pipeline trendStrengthNative 证据
  自洽校验，dataTiers 强制日级（自报 realtime 不能升级）。
  MoneyFlow 日级研究口径未动，不冒充盘中实时主力资金。

## 真实隔离实测（周六）
腾讯日线本次三次取数均 missing（源不可达），如实记录，
未用夹具冒充真实回包；本批以真实形状日线夹具验证计算
与判定（上升趋势 +DI>-DI、DI/DX 公式自洽），真实日线
复测待源恢复或下个交易时段集中验证。

## 增量红方（API sol，仅攻新增面）
红方提出 10 类伪造组合。成立并修复 2 处+永久回归：
+DI 与 -DI 之和须 ≤100（同权重 Wilder 平滑下
S(+DM)+S(-DM)≤S(TR)）、bars 须为整数。零分母任意 DX、
字符串数字、NaN、0/空混淆已被既有校验挡住；成熟全空为
恒定价合法 null 形态；adxChange5 与 ADX 历史不可本地重算
为证据层固有边界，登记不循环。

## 分开统计
- 专项测试：816/816（813+3，fail/cancelled 0，全量复跑）
- 业务闭环：核心链新增趋势强度组；仍缺 order、形态正式
  阈值 spec、rules36 正式口径、账户 verified。1229 分布
  full37/partial715/missing477 未变
- 真实业务签收：453/1229，新增 0；干净轮次仍 0
- 已知未修登记 12 项，重大新增 0
- API sol 消耗：骨架 660（空返回）+414 + 红方 1,511
  = 2,585 tokens

## 可复用清单
直接复用 `muse-trend-strength.mjs` 及此前各解析/计算模块；
修改后复用 `muse-core-chain.mjs`、`muse-pipeline.mjs` 证据段。
外部单独：正式入口/真实回包逐卡、真机、自然盘中（盘中主力/
涨速/板块授权源验证）、飞书、写闭环、6卡契约、RT095、
453清单、D24、全量回归与签收归主工程。
