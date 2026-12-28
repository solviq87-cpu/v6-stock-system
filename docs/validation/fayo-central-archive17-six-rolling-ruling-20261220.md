# 中央滚动批量裁决：ready100 本地语义筛查 + 归档17齐备6号（2026-12-20加速批）

只 #1149 本地源，未推送/未合并/未部署、不介入 #1148、零新增费用。
**批量结论：销账 0、转完整 0、剩余 307 不变、签收 453/1229 新增 0**，
countsAsReal=false。材料：fayo-archive17-original-producer-20261220.md/.json
（组装齐备6号 ACT01/ACT02/ACT10/OUT01/REPORT02/REPORT12）、
fayo-307-accel-batch-queue-20261220.md、台账§18/§19/§20。

## ready100 本地语义筛查（整批，不逐号空转）

307 = ready100（unlock78+归档17+handler5）+ blocked207。
按 C31 先例（语义本身即本地实验、本地真实执行即语义真值）整批筛：

- handler5（C03/C04/C22/C37/C39）：§18 已逐号裁决销账0，语义含
  后端定性/正式口径，不重复裁。
- unlock78：§19 落库定性已裁（persistence槽74→0）；余 identity62/
  contract78/real-write-readback78 及 FN106/109 专属槽
  （login-fetched-reconcile、max-rows-boundary、backend-restart-readback）
  均为原规格语义，非本地可自产；FN106 本地回放/FN109 本地落盘
  只证明机制，fetched 对账与后端重启读回不豁免。本地语义号 0。
- 归档17：齐备6号本批裁决（下）；其余11号维持冻结——ACT03 差
  盘中报价推进，ACT06/07/08/09/12/13+REPORT07 差正式入口页面
  复跑原件，UI07 差真实账本行，80.i 差四类样本，REPORT01 差
  底层体检真实回包（issues=40）。
- card18 candidate-local C36/C39 §20 已裁，与307无交集不重复计。

筛查结论：ready100 中可按本地语义直接销账者 **0 号**；下批候选
只能来自外部条件到账（登录/契约/真实写回读/页面复跑/盘中），
或下述6号解除条件补齐后同链复跑。

## 齐备6号逐号裁决（0 销账 / 6 维持差最后一步）

中央独立复跑：archive17-original-producer + assembly-run 专项
8/8 pass。另构造原反例：自造20行名册/15根K线/任意 packageContent
字符串/自报 testedSteps+rollbackPlan/自报 issues 行喂
runArchive17ProducerClosure，ACT01/ACT02/ACT10/OUT01/REPORT12
仍达 assemblyCompletePendingCentral——provenance 面
（real-return/package-artifact）为生产者按号盖章、非核实结论，
材料真伪生产者不验。故组装齐备只证明执行链通，不证明原件
等价；真实材料实跑（名册5582/5582、日K60根）保留为部分证据，
不按齐备状态销账。

| 号 | 裁决 | 理由与解除条件 |
|---|---|---|
| ACT01 搜索 | B 维持 | 原标题「双端真实操作与状态校验」；生产者只跑 searchPublicRoster 模块，generation/displayedGeneration 硬编码1/1，未证双端页面操作、代际竞态与 leadingZero。解除：正式入口桌面+移动双视口搜索实操原件（query/items/双代际实测值）同链复跑 |
| ACT02 筛选 | B 维持 | 同双端标题；筛选逻辑为生产者内自写 filter，非正式页筛选面实操。解除：双视口正式页筛选实操原件（filters/前后计数/行）复跑 |
| ACT10 K线周期切换 | B 维持 | 同双端标题；aggregateKline 日→周聚合属实，但非页面周期切换实操，未证双端 barPeriod 展示一致。解除：双视口正式页周期切换原件（code/period/barPeriod/bars）复跑 |
| OUT01 | B 维持 | Q3 口径须受测包哈希绑定+回退实测记录；现 packageContent 为调用方字符串、testedRevision=packageRevision=调用方 revision 自绑定、rollbackPlan 为文本未执行。解除：真实受测包制品（内容哈希↔revision 绑定可复算）+回退实际执行记录（恢复后校验） |
| REPORT02 逐源质量 | B 维持 | 复算 consistent/ready 属实，但证据包 JSON 未保留 sources 原始行与逐源运行出处，中央无法核 covered/stale/conflict/universe/asOf 来源真伪（反例自报行亦可 produced）。解除：提交逐源原始行+每源运行引用/哈希+同链复算一致 |
| REPORT12 问题闭环 | B 维持 | issues 为调用方清单，verified+evidenceRef 自报、证据存在性未核，「全部」分母（问题全集）未绑定。解除：问题全集分母绑定（与台账/审计清单对账）+逐条 evidenceRef 可复核（文件/哈希存在）后复跑 |

与先例区分：C31 语义即本地缓存/磁盘实验且六路由逐项真实执行
入账；REVIEW02-05/C05 规格语义即市场事实且第二源交叉。本批6号
语义含双端实操/制品回退/归档出处核实，模块执行与自报材料
不等价，选 A 即降标准。

## 下一批滚动队列（条件到账即裁，不等齐）

1. 页面复跑批：ACT01/02/06/07/08/09/10/12/13+REPORT07 双视口
   正式入口实操原件一次采集、entryReplay 同链批量复裁（10号）。
2. 盘中批：ACT03 周一盘中报价推进复跑。
3. 归档批：REPORT02 原始行包、REPORT12 全集+证据复核包、
   OUT01 制品+回退执行包、UI07 真实账本行、80.i 四类样本、
   REPORT01 体检回包，任一到账单独滚动裁决。
4. unlock78：identity/contract/real-write 条件到账逐槽填入
   同包复跑逐号复裁，不整包扣减。

未验/另计：双端真机、盘中、登录回包、飞书实发、正式签收、
公开接口授权。API 消耗 0。
