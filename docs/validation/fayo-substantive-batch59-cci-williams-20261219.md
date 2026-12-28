# batch59 日线 CCI14/Williams%R14（2026-12-19 周六离线）

集成基线：PR #1149 batch58 量能累积，专项 822/822。十路
并行本地开发不变，本批由统一代理串行攒批单次推送，减少
重复 GitHub API 请求；不关闭检查、不降覆盖标准、不绕 CI
门禁。限流优化方案已交主工程审核，未擅自改共享工作流。

## 本批业务推进（守卫冻结、增量对抗）
- 新增 `muse-cci-williams.mjs`（API sol 骨架：CCI14=
  [TP-SMA14(TP)]/[0.015*MAD14]，TP=(H+L+C)/3；%R14=
  -100*(HH14-C)/(HH14-LL14)；不足 14 根记 NA，MAD=0 或
  HH=LL 记 NA；CCI 无界，%R∈[-100,0]）：CCI14/
  Williams%R14/两者 5 日变化。本线更严：样本不足全 null
  不用部分窗口，分母为 0 逐项 null 不造 0，5 日变化需
  19 根；%R 浮点极值钳制 [-100,0] 并归一 -0。kind=
  calculated、未复权 adjust=none 随证据暴露；不设策略
  阈值、不升级裁决；核心链 ok/stale 双路径 wired，
  pipeline cciWilliamsNative 证据自洽校验，dataTiers
  强制日级（自报 realtime 不能升级）。MoneyFlow 日级
  厂商计算口径不变，不冒充盘中实时。

## 真实隔离实测（周六）
腾讯日线本次 missing 如实记录；新浪日线 600000 真实
120 根至 2026-12-18（末根收 10.41）：CCI14 143.08、
Williams%R14 -32.14、CCI 5 日变化 +161.25、%R 5 日
变化 +21.80。expectedDate=12-19 正确判 stale，裁决仍
blocked，不冒充信号。

## 增量红方（API sol，仅攻新增面）
红方提出重复 K 线凑 bars、恒定价零分母伪值、只校验
边界不复算三类：重复/乱序日期已由 compute 严格递增
校验判 invalid；恒定价伪值与值域内伪造属 pipeline
无 bars 无法复算的证据层固有边界，登记不循环（与既有
各组同口径）。本轮引入问题 2 处（%R 极值 -0 与
-100.00000000000001 浮点越界）实测发现，已钳制归一
+永久回归，未扩散冻结面。

## 分开统计
- 专项测试：825/825（822+3，fail/cancelled 0，全量复跑）
- 业务闭环：核心链新增 CCI/Williams 组；仍缺 order、
  形态正式阈值 spec、rules36 正式口径、账户 verified。
  1229 分布 full37/partial715/missing477 未变
- 真实业务签收：453/1229，新增 0；干净轮次仍 0
- 已知未修登记 12 项，重大新增 0
- API sol 消耗：骨架 512 + 红方 698 = 1,210 tokens

## 可复用清单
直接复用 `muse-cci-williams.mjs` 及此前各解析/计算模块；
修改后复用 `muse-core-chain.mjs`、`muse-pipeline.mjs` 证据段。
外部单独：正式入口/真实回包逐卡、真机、自然盘中（盘中主力/
涨速/板块授权源验证）、飞书、写闭环、6卡契约、RT095、
453清单、D24、全量回归与签收归主工程。
