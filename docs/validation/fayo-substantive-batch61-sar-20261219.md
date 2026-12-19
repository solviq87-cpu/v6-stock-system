# batch61 日线 Parabolic SAR 0.02/0.02/0.20（2026-12-19 周六离线）

集成基线：PR #1149 batch60 一目均衡表，专项 828/828。十路
并行本地开发不变，本批由统一代理串行攒批单次推送，减少
重复 GitHub API 请求；不关闭检查、不降覆盖标准、不绕 CI
门禁。限流优化方案已交主工程审核，未擅自改共享工作流。

## 本批业务推进（守卫冻结、增量对抗）
- 新增 `muse-parabolic-sar.mjs`（API sol 骨架：SARt=SARt-1+
  AF*(EP-SARt-1)，EP 为趋势内极值，AF 初值 0.02 每创新极值
  加 0.02 上限 0.20，上升 SAR 不高于前两根低点、下降反之，
  价格穿越 SAR 即反转：SAR 设为原 EP、趋势翻转、AF 重置
  0.02）：SAR 值/方向/价相对 SAR%/AF/EP/EP 相对收盘%/
  距上次反转根数/近 20 根反转次数。初始化方向由第 2 根收盘
  相对第 1 根定、EP/SAR 取前两根极值；SAR 对起始点敏感，
  样本不足 20 根全 null 不用短窗冒充稳定值。kind=
  calculated、未复权 adjust=none 随证据暴露；不设策略阈值、
  不升级裁决；核心链 ok/stale 双路径 wired，pipeline
  parabolicSarNative 证据自洽校验（样本门 20、AF 为 0.02
  步进至 0.20、方向与价相对 SAR% 符号、EP 与方向/收盘关系、
  SAR 与 EP 关系、(1+sarVsClose%)(1+epVsClose%)=ep/sar
  交叉复算、AF 与距反转根数联动、flips20 与距反转联动），
  dataTiers 强制日级（自报 realtime 不能升级）。MoneyFlow
  日级厂商计算口径不变，不冒充盘中实时。

## 真实隔离实测（周六）
腾讯日线本次 missing 如实记录；新浪日线 600000 真实 120 根
至 2026-12-18（末根收 10.41）：SAR 10.06、方向 up、价相对
SAR +3.48%、AF 0.04、EP 10.59、EP 相对收盘 +1.73%、距
反转 2 根、近 20 根反转 2 次。expectedDate=12-19 正确判
stale，裁决仍 blocked，不冒充信号。

## 增量红方（API sol，仅攻新增面）
红方提出预热期 null 攻击、方向符号、比例恒等式、AF 状态机、
EP/翻转计数五类：成立并修复 1 类交叉一致性（AF 上限与距
反转根数、flips20 与距反转此前未联动校验，已加 pipeline
校验+永久回归）；其余属 pipeline 无 bars 无法复算的证据层
固有边界或 compute 层已挡（日期严格递增、异股/跳变/模拟
整组 invalid），登记不循环。本轮引入问题即此 1 类，未扩散
冻结面。

## 分开统计
- 专项测试：831/831（828+3，fail/cancelled 0，全量复跑）
- 业务闭环：核心链新增 Parabolic SAR 组；仍缺 order、形态
  正式阈值 spec、rules36 正式口径、账户 verified。1229
  分布 full37/partial715/missing477 未变
- 真实业务签收：453/1229，新增 0；干净轮次仍 0
- 已知未修登记 12 项，重大新增 0
- API sol 消耗：骨架 884（空返回）+242 + 红方 801 =
  1,927 tokens

## 可复用清单
直接复用 `muse-parabolic-sar.mjs` 及此前各解析/计算模块；
修改后复用 `muse-core-chain.mjs`、`muse-pipeline.mjs` 证据
段。外部单独：正式入口/真实回包逐卡、真机、自然盘中（盘中
主力/涨速/板块授权源验证）、飞书、写闭环、6卡契约、RT095、
453清单、D24、全量回归与签收归主工程。
