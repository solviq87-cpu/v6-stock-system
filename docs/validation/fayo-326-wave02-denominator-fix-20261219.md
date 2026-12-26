# 326 路02 对账全集/分母指纹修复（2026-12-19）

范围：B1 9 条（11.a/11.b/13.a/30.d/30.f/30.g/40.a/STR04/STR09）
+ C2a 分母子集 21 条，共 30 条。本地源 #1149，未合并、未部署、
零新增费用、不签收。转完整 0，326 还剩 326，签收 453/1229 新增 0。

## 本路实际修复（原反例复跑）

分母判定层 `muse-p1b-recon-health-denominator.mjs` 专项此前
9 条中 4 条失败，两处根因：

1. 合法来源标注误杀：`provenance.kind='historical-rows'`（真实
   历史行）被通用 `simulatedMarker` 因 historical 词干判为模拟
   数据整包拒绝，研究样本历史行永远到不了候选、名册类也拿不到
   `historical-rows-not-asof-roster` 如实标注。修复：仅剥离已
   校验的 kind 枚举值再查模拟标记，provenance 其他字段与全载荷
   仍全量检查；新增反例测试证明 kind 合法但 source 为模拟值
   仍拒绝，不开绕过口。
2. 清单换行语义错位：严格 manifest 签发后换行，复算层以
   rejected + `manifest-mismatch` 违规停算，分母层此前只认
   `recalc.manifest.state`（该字段不存在）而报 rejected。修复：
   违规文本含 manifest-mismatch 时还原为 mismatch 停显分母。

修复后：分母专项 10/10；关联回归（denominator + readback +
recalc + central4-recon-wiring）32/32，fail/cancelled/skipped 0。
未跑全量（并行组同目录改动中，中央攒批统一全量+CI）。

## 仍缺真值（不虚报转完整）

30 条逐条缺件已登记在 `RECON_DENOMINATOR_SPECS.missingTruth`：
真实全集导出（当日/当时名册、策略候选、恢复序列、机会全集、
分层/研究样本）、恐慌/容量阈值正式值、核心股资格真值、严格
manifest、集成方钉住期望。空载荷审计 30 条全 missing、候选 0。
合成行只验判定逻辑，不冒充真实全集；49.d 为 E4 外部不纳入。

## 中央接线点（中央串行文件，本路未直改）

分母层当前只有测试调用，hub 派发（`muse-integration-hub.mjs`
recon-health 分支）仍只调 `dispatchReconHealth`。中央集成时在
该分支对 30 条编号附加分母判定：
`verifyReconDenominator(rhId,payload,{...manifestOpts 钉住期望,
thresholdOpts})`，结果以 `denominatorVerdict` 附加、不得覆盖
复算判定；`verified-candidate` 只进待裁决队列，不转完整。
pinned 期望（expected/指纹/计数）只认 opts，载荷自带不参与。
