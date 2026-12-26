# 中央滚动裁决 C1五号（2026-12-20加速批，剩余307，只#1149本地）

裁决对象：C03/C04/C22/C37/C39 本地真值包
（fayo-c1-five-local-truth-20261220.md，一次真实运行
2026-12-18、errors=[]、入账5/5回读、串日consumed=0）。
五号均在307内，未销账过，无重复计数。独立复跑
five+extractor+ledger+real-sample四专项13/13 pass。

## 裁决：销账0，剩余307不变

C31先例的成立前提是该号语义本身即本地缓存/磁盘实验，
本地真实执行即语义真值。本批五号语义均含后端定性/
正式口径，本地派生/自造执行不替代；提取器ready只是
判定面形状通过（ok恒false），与§12/§14口径一致，
加速不降标准。逐号：

- **C03 机会池七池 不销账**：quant恒unpublished空池；
  intraday与shortline同为涨停50、wash与preseal同为炸板17
  （模块自注not wash judgment/no preseal threshold/
  not shortline signal），matches为两池并集自注not signal
  hit，auction为首封子集。七池成员资格/阈值口径未实现，
  denominator=count自报非扫描分母。解除：后端七池成员+
  分母+分页真回包，或池定义定版后按定义逐池真实计算
  并与后端样本交叉一致。
- **C04 竞价复盘 不销账**：提取器仍missing
  [frozenSignal,nextTradingDay]；档案为首封<=09:25本地
  派生3只，非后端冻结信号；nextTradingDay/nextDayReturnPct
  恒null（下一交易日未到账）。解除：frozenSignal消费
  口径定版+下一交易日到账同包复跑，或后端冻结档案回包。
- **C22 历史回测 不销账**：回放计算真实（10只无未来函数
  MA5信号6只、次日收益实算），但策略为本地自选MA5，
  非正式六大策略/阈值口径；样本为当日涨停前10只，
  宇宙按结果日入选存在选择偏差；停止为第二任务在Map中
  直接置stopped的探针，backendStopped=false，未真实中断
  运行中任务。§14解除条件为后端任务启动/result/停止回读，
  未满足。解除：正式策略口径回测（宇宙事前定义、费用
  口径、真实可中断任务）或后端backtest回包。
- **C37 决策中心 不销账**：selected50/rejected12/
  pending17仍为涨停/跌停/炸板三池计数改名（§12已判
  不足），新增selectedCodes/哈希不改变定性；
  firstPromptAt为组装时点（运行当日）非实际首次提示
  时刻，凭据时点不真实。解除：后端decision-center+
  pick-review凭据（实际首次提示时点/价格/分母到账）。
- **C39 投资助手 不销账**：偏好为本地自造
  （balanced/pushEnabled=true非用户真实偏好）、历史5条
  为循环自生成assistant-brief、投递为本地队列自造回执
  externalSent=false。保存回读/分页是对自造数据的自洽
  验证，非preferences/delivery/history真值。解除：
  后端三回包，或真实用户偏好落盘回读+真实历史记录
  分页+真实投递回执（飞书未实发恒not_sent另计）。

## 计数
销账编号：无。剩余307不变，签收453/1229新增0，
countsAsReal=false，公开接口授权未明示恒标注。
未推送/未合并/未部署，零新增费用。台账§18登记。
