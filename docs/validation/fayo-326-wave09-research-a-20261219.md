# 326 wave09 研究复算样本 C2a 前半（2026-12-19）

> 路 09，owner `muse-p1b-research38a-pipeline`（前半 19 条：
> 09.a/09.o/09.p/09.r/41.c/41.d/42.b/44.a/45.a/45.b/48.c/48.e/
> 49.b/49.e/49.g/51.a/51.b/51.c/51.d）。只改 owner 模块 + 自己
> 专项测试 + 本凭据；未改中央文件、未推送、未合并、未部署、
> 不签收、不申请交付。转完整仍 0/326，正式签收 453/1229 新增 0。

## 本波交付：样本全集 ingest + 复算执行回读

既有单条层 `runResearch38a`（逐行派生后效/双臂差/公平指纹
重算、防未来、防幸存者、声称不算证据）之上新增全集层：

- `ingestResearch38aFullSet(bundle, trusted)`：`entries` 支持
  对象映射与数组 `[{id,payload}]` 两种导出形态。19 条逐编号
  登记（canonical 顺序）；缺条目判 `missing-sample-source`
  （分母/分子/比率停显，不拿其余条目凑全集）；后半/外部编号
  进 `extraIds` 不执行不冒充覆盖；数组重复条目同载荷去重
  计数、异载荷整集 `rejected`（同编号两份样本不知哪份是真）。
- 样本真源钉住：载荷自报 `datasetId/source` 不算真源；须可信
  注入 `expectedDatasetId+expectedSource`（`trusted.common`
  或 `trusted.perId[id]` 覆盖）且一致才 `sourcePinned`。
  未钉住照常复算供候选核对，但逐条标
  `sample-truth-source-not-pinned`、全集判
  `incomplete-full-set`；钉住不一致由单条层整批拒绝。
- 执行回读：每条同一输入执行两次，结果指纹（状态/分母/分子/
  比率/指标/错误/不完整）与输入指纹绑定 `receiptFingerprint`；
  两次不一致或执行改动输入即 `readback-mismatch`。
  `verifyResearch38aReadback(id,payload,trusted,receipt)` 供
  落盘回执事后复跑比对：篡改分子/分母/比率/指纹、或换样本
  后用旧回执，必 `mismatch`；后半编号 `out-of-scope`。
  回读只证确定性与未篡改，不证样本为真。
- 全集 `full-set-computed` 须四条件全满：19/19 在场、19/19
  computed、19/19 真源钉住、19/19 回读匹配，且无 extra、
  无重复冲突。红线不变：`isolated=true`、`countsAsReal=false`、
  `formallyAcceptedNew=0`、`acceptance=not-formally-accepted`，
  不回显 sampleId。

## 测试（本代理实跑）

- `node --test V6_BO/test/muse-p1b-research38a-pipeline.test.mjs`
  ：20/20 pass（原 15 + 新增 5：全集 19 条跑通/输入未改动、
  空集与缺 2 条+后半编号/未钉真源/错钉、数组重复同/异载荷、
  回执篡改四类+换样本、单条未来函数全集降级）。
- 相邻回归 `muse-p1b-research38b-radar.test.mjs`：10/10 pass
  （未改后半，仅确认无串扰）。
- 夹具为合成数据（测试文件头已标注），只验全集/回读语义，
  合成只到候选，不计真实、不转完整。注：夹具源名若含
  synthetic 字样会被模拟标记正确拦截，故源名用中性导出名，
  合成性质以本凭据与测试注释为准，不冒充真实导出。

## 剩余 / 阻断（缺样本真源如实）

- **真实研究样本全集真源缺失**：本地源内无前半 19 条的真实
  样本导出（决策记录/双臂运行/公平排名原始输入），无后端
  样本导出回包、无可信 `expectedDatasetId/expectedSource`
  钉住值、无可信阈值/minSamples/horizon 正式口径注入。
  因此真实全集 ingest 尚未发生；空载荷实测为 0/19 在场、
  19 条 `missing-sample-source`，与协调表「账本/研究样本
  真源属真值型阻断」一致，开发侧不可自产、不造样本。
- 中央接线未做（禁改中央文件）：`ingestResearch38aFullSet`
  尚未被 `muse-live-entry`/`muse-integration-hub`/
  `muse-dispatch-truth` 引用，正式入口单链可达待中央攒批
  集成；当前 19 条在中央台账仍为隔离层
  `incomplete-denominator`，本波不改分布、不自报转完整。
- 待外部/验收：真实样本导出 + 真源钉住值 + 正式阈值口径
  注入后逐条复跑、真实回包逐卡、盘中样本（视标题）、
  主工程裁决登记与签收。

## 中央集成需求（只提需求不直改）

1. 中央将全集层接正式入口时，传入后端样本导出 entries 与
   可信钉住值；缺导出时保持 `missing-sample-source` 如实
   呈现，不得以合成/历史行情冒充研究样本全集。
2. 回执落盘后用 `verifyResearch38aReadback` 复跑核对再登记
   证据；回读 matched 不单独作为转完整依据，仍须五条件齐。
