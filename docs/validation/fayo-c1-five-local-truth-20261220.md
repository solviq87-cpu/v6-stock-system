# C1剩余5号批量本地真值（2026-12-20，剩余307，只#1149本地）

一次真实运行（2026-12-18 交易日，errors=[]）：东财三池/七池
证据实取 + 入选前10只新浪日线 + 指数日历，五号同批组装入
C1账本（5/5 ok+readbackOk）→提取器消费登记，串日 consumed=0。
明细 JSON 同目录。模块 `muse-c1-five-local-truth.mjs`，
专项合跑 13/13（five2+extractor4+ledger4+real-sample3）。

## 逐号（本地真值，恒标注不冒充后端）
- C03 ready：七池逐池成员/分母/分页/route 入账——auction3
  （首封<=09:25子集）、intraday50/wash17/preseal17/
  shortline50/matches67 公开派生口径逐池标注；quant 无公开
  等价恒 unpublished。差：后端成员资格/阈值口径裁决。
- C04 missing[frozenSignal,nextTradingDay]：冻结档案本地派生
  present（首封<=09:25 共3只，首只002045），但提取器门与
  frozenSignal 键碰撞（判定真源 locked、碰撞豁免剔除后提取器
  判缺失）——门/提取器口径矛盾待中央定；nextTradingDay 因
  日历末根=12-18、下一交易日未覆盖恒 null 不臆造，
  nextDayReturnPct 同理 null。差：中央定 frozenSignal 消费
  口径 + 下一交易日到账复跑。
- C22 ready：本地回测任务全生命周期——启动登记、10只无未来
  函数回放（信号日12-17收盘>MA5，6只信号，次日收益实算）、
  结果回读、第二任务停止回读 stopped（backendStopped=false
  如实）。差：后端任务归属裁决（本地执行即语义与否，类C31）。
- C37 ready：本地决策凭据——selected50/rejected12/pending17
  分母79守恒，selectedCodes 逐只在场实证 arrived，
  firstPromptHash 6a1e7d65、首选股收盘13.46。差：后端
  decision-center 口径裁决。
- C39 ready：本地助手——偏好保存回读 configSaved、投递本地
  队列回执（externalSent=false 恒未外发）、历史5条分页翻页
  实证。差：后端 preferences/delivery 口径裁决。

## 口径
销账0、剩余307不变、签收新增0，countsAsReal=false，公开接口
授权未明示恒标注。未推送/未合并/未部署。待中央批量裁决：
C22/C39 本地执行语义（类C31先例）、C03/C37 公开/本地口径、
C04 门矛盾定版后同包复裁。
