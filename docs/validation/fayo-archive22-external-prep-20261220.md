# 归档17+handler5 共22号外部备料运行器（加速批-开源审查，2026-12-20）

> 只 #1149 本地源，未推送/未合并/未部署、不介入 #1148、
> 零新增费用、工作台未写仓库。复用既有净室实现
> （MIT/Apache-2.0 机制借鉴），不下载/运行外部代码。
> **销账0、真正完整0、剩余307不变、签收453/1229新增0**，
> countsAsReal=false。备料就绪≠销账，ready 只送中央
> 滚动批量逐号裁决。

## 对账（真源派生，不手抄）

22 = 归档17（ACT01/02/03/06/07/08/09/10/12/13/UI07/80.i/
OUT01/REPORT01/02/07/12，派生自 `ARCHIVE17_IDS`）+
handler5（C03/C04/C22/C37/C39，派生自 `HANDLER5_IDS`），
唯一22，`archive17Handler6Reconcile` 对账 ok。
307 = external285（unlock78+blocked207）+ 本组22，
外部备料运行器至此全覆盖307。C31 已销账，证据混入
登记 issues+outOfScope，不进包不计数。

## 落地：统一运行器（只读组装，新文件）

`V6_BO/server/muse-archive22-external-prep.mjs`：

- `buildArchive22Plan()`：四组（archive-act12/out01/
  report4/handler5）编号/条件槽/专属槽/差最后一步/
  周一执行序一次看全。
- `assessArchive22({archiveById, evidenceById,
  handlerInput, revision, nowMs})`：同一次运行跑
  `runArchive17Assembly`（q3预检+p3bc21生产者+REPORT复算）
  + `assembleHandler5`（账本入账+提取器实派）+
  `buildArchive17Handler6Pack` 22号证据槽统一判定。
  ready = 本地执行齐备（归档 executionPass / handler
  提取器 ready）且证据槽全 provided，两侧不互替；
  同哈希跨号复用整组冻结；模拟/拒绝顶层整包拒；
  任一号缺失只挡该号，不整包扣减。

## 逐组差最后一步（外部解除方）

| 组 | 号数 | 差最后一步 |
|---|---:|---|
| archive-act12 | 12 | 正式入口实跑/真实回包原始记录归档原件+生产者同链复跑 |
| archive-out01 | 1 | 受测包内容/哈希与revision绑定+回退实测记录+生产者复跑 |
| archive-report4 | 4 | 原始归档行+复算器复跑（REPORT01另须底层体检真实回包） |
| handler5 | 5 | 逐号后端真值入账+dispatchLive同日复跑（C03七池/C04冻结档案/C22后端任务/C37决策凭据/C39助手回包） |

## 验证（实跑）

- 新专项3项 + archive17组装 + handler5组装 + 候选包 +
  external285 + watchpool-paper12 合跑 **27/27 pass**：
  22唯一对齐、空输入 ready0/frozen22（12/1/4/5分组冻结）、
  模拟整包拒、C31混入登记不计数、证据槽齐备但本地
  执行未齐仍冻结（探针形状验门，非真实证据不计）。

## 周一/条件到账执行序

1. 正式入口实跑/登录回包原始记录逐号归档注入。
2. 后端真值逐号入账，handlerInput 同日复跑。
3. 证据槽逐号登记（具名真实来源+真哈希+归档ref）。
4. `assessArchive22` 出 ready 清单，滚动送中央逐号裁决。
5. 未 ready 逐号登记 missing/解除方，下一条件同链复跑。

未验：归档原件、后端真值回包、登录回包、盘中、真机、
飞书实发——均为外部条件本身，备料侧已就绪。
