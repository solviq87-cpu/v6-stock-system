# ready100 归档17 逐号组装执行（2026-12-20）

> 只 #1149 本地源，未推送/未合并/未部署，零新增费用，API 消耗 0。
> 剩余 307 = ready100（unlock78+归档17+handler5）+ blocked207。
> **组装齐备 0、候选冻结 17、销账 0，签收 453/1229 新增 0**，
> countsAsReal=false。不自报销账；齐备号只送中央逐号复裁。

## 本地补齐（接线缺口）

此前归档17 只登记证据槽，`localEvidence` 为文字，未实际调用
q3 预检 / p3bc21 生产者 / REPORT 复算器。新增
`V6_BO/public/nova/muse-archive17-assembly-run.mjs`
`runArchive17Assembly({archiveById, evidenceById, revision, nowMs})`：
逐号实跑 q3Precheck+produceP3bc21Item（ACT12+OUT01）、
recalcA18Reports+生产者（REPORT4），与证据槽合并判定；
执行全过且槽全 provided 才 `assembly-complete-pending-central`，
执行通过不自动填槽，自报/串项/非归档17原件 fail-closed。
明细：`fayo-archive17-assembly-run-20261220.json`（无原件实跑）。

## 逐号缺口（无原件实跑结果）

| 编号 | 本地件 | 缺什么（差最后一步） | 外部限制 |
|---|---|---|---|
| ACT01 | 预检+生产者已接线，producer=missing | 原件 data{query,items,generation,displayedGeneration}+槽 archive-original/producer-rerun | 正式入口实跑/真实回包原件 |
| ACT02 | 同上 missing | data{filters,itemsBefore,itemsAfter}+两槽 | 同上 |
| ACT03 | 同上 missing | data{quoteAtBefore,quoteAtAfter,receivedAt}+两槽 | 同上 |
| ACT06 | 同上 missing | data{stack[≥2]}+两槽 | 同上 |
| ACT07 | 同上 missing | data{stack,savedState,restoredState}+两槽 | 同上 |
| ACT08 | 同上 missing | data{selectedDay,displayedDay,generation,displayedGeneration}+两槽 | 同上 |
| ACT09 | 同上 missing | data{historyDay}+两槽 | 同上 |
| ACT10 | 同上 missing | data{code,period,bars}+两槽 | 同上 |
| ACT12 | 同上 missing | data{mode,previousMode,dataDay}+两槽 | 同上 |
| ACT13 | 同上 missing | data{sequence[{code,displayedCode}]}+两槽 | 同上 |
| UI07 | 同上 missing | data{accountId,allLedgerRows,allRejectedRows,page,pageSize}+两槽 | 同上（真实账本行） |
| 80.i | 同上 missing | data{samples[{kind}]}+两槽 | 同上 |
| OUT01 | 预检+生产者已接线，missing | data{packageContent\|packageHash,version,testedSteps,rollbackPlan,testedRevision,packageRevision}+槽 package-hash-binding/rollback-tested-record/producer-rerun | 打包/回退实测归档 |
| REPORT01 | 生产者 local-computed produced、复算 consistent=true、ready=false（issues=40 pending） | 底层体检真实回包+原始归档行+槽 underlying-health-return/report-archive-original/recompute-rerun | 后端/正式入口体检回包 |
| REPORT02 | 复算 consistent=false、cross=no-archive | sources 原始行（covered/stale/conflict/universe/asOf）+两槽 | 原始行供给 |
| REPORT07 | 复算 consistent=false、cross=no-archive | flows 原始行（ranAt+steps[]）+两槽 | 原始行供给 |
| REPORT12 | 复算 consistent=false、cross=no-archive | issues 原始行（id/verified/evidenceRef）+两槽 | 原始行供给 |

原件信封统一：{id,provenance=real-return/formal-entry-replay,
capturedAt,revision,sourceRef,data}；槽凭据新契约
{condition,status:provided,source,at,ref,hash}。
本地已无可补项：17 号差的均为外部原件/原始行/回包到账后
同链复跑+槽登记，再送中央核 provenance 真伪逐号复裁。

## 验证

`node --test` 新专项 4 + archive17-handler6 + q3-archive-kit +
p3bc21-producer + unlock78 + local-next101 合跑 **35/35 通过**
（0 fail/0 cancelled）。合成原件仅在测试内验证接线通路
（ACT09 原件+槽→待中央、自报原件拒绝），不构成真实证据。
未跑全量回归/CI（未推送）；未验：归档原件、REPORT 原始行、
底层体检回包、正式入口、真机、盘中、飞书实发。
