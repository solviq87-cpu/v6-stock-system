# 任务E：C1 17 + B1 9 账本/对账供数与分母指纹计算链（2026-12-19）

> 范围：#1149 本地源 `~/workspace/fayo-frontend-wiring-src`，未推送、
> 未合并、未部署，不签收、不申请交付。零新增费用，API 消耗 0
> （本路未调用付费 API）。只新增 p1a/p1b-recon 相关供数模块 +
> 测试 + 本凭据，未改判定真源（ledger7/internal-closure/p1a43
> 提取/recon-health9 复算/manifest/双读回读均只复用）。

## 根因与补法

根因（`fayo-rootcause-zero-complete-20261219.md`）：只有判定层、
没有供数层。C1 账本7 有落账但分母无指纹绑定，闭环10 只有步序
判定、无落账存储且分母为声称计数；B1 只有 `loadRows` 注入点，
无行集积累/导出组装，manifest 分母与复算分母口径无人交叉核对。

新增 `V6_BO/public/nova/muse-p1a-p1b-ledger26-supply.mjs`：

- **C1 闭环10 行级账本**（C22/C31/C37/C39/REVIEW09/REVIEW11/
  REVIEW13/R20/REVIEW12/C26）：逐行落账（同 id 同内容幂等、异
  内容冲突拒绝、meta 身份钉住串批次拒绝、只追加）；分母/分子/
  胜率/排行（逐样本聚合）/明日计划（watch 行生成）/档案行数
  全部由行派生，不收声称计数；payload+steps 喂既有
  `dispatchP1a`（提取+闭环判定）。C31 在隔离 KV 真实执行
  scan→confirm→write→readback 摘要重算比对，未确认不写；C39
  预览/保存/送达分离登记，configHash 由内容计算、保存回读重算；
  C22 步序由登记动作派生，取消查询不产生 stopped 证据，停止后
  结果不落账；C26 只读档案落账+指纹核对，capture/import 写动作
  本层不执行（如实 blocked，授权后执行仍归外部通道）。
- **分母指纹链（C1 17 全覆盖）**：每条分母行集经既有
  `buildSampleManifest` 签发三指纹（sampleIdHash/
  denominatorIdHash/contentHash），回读以当前行集
  `verifySampleManifest` 复算；账本7 经 `recordLedger7` 落账时
  同步登记分母行集（七池 route/分母/代码、EV10 输入集、R18
  信号集等），直用 ledger7 实例落账则指纹 `not-registered`
  如实标注。行集追加后旧 manifest 复算必 mismatch、分母停显；
  篡改行 contentHash 必变（测试实跑）。
- **B1 对账供数仓**（11.a/11.b/13.a/30.d/30.f/30.g/40.a/
  STR04/STR09）：逐编号行集积累（串数据集 meta/ctx 串版拒绝）→
  `buildSampleExport` 组装 `{rows,manifest,claimed?,ctx?}` →
  `loadRows(id,query,phase)` 直插既有双读 handler 与 server
  注入点 `createReconReadHandlers`；`verify` 走
  `verifyReadbackPair`+严格 manifest，并交叉核对 manifest 分母
  =行集全集、复算分母按口径（11.b=通过集、13.a=命中集、其余
  =全集）与行集派生一致。claimed 只透传调用方声称，
  `derivedClaimed` 派生值标注 derived 不自动注入防自证。
  排除行无理由时 manifest 签发拒绝→导出为空→unknown，不静默
  缩小分母；统计类样本不足 `insufficient-samples`；阈值缺失
  复算拒绝，不自定正式阈值。

## 可转完整报告（候选 ≠ 转完整）

`ledger26Report({c1,b1})` 以实跑结果判定：供数 produced/ok +
分母指纹 verified + 闭环 closed（C1）/双读一致（B1）=
`candidate-pending-external`。隔离合成行实跑下 **26/26 达候选
条件**（C1 17 派发 ready/闭环 closed/指纹 verified；B1 9 双读
一致/严格 manifest verified/分母口径交叉一致）。这只证明开发
侧计算链闭合，**不转分布、不计签收**：转完整仍须逐条齐备——

| 组 | 编号 | 开发侧状态 | 转完整还差（外部） |
|---|---|---|---|
| C1 账本7 | C03/EV09/EV10/C04/R14/R15/R18 | 落账→回读 ready+分母指纹 | 真实回包逐卡、正式入口挂载、中央裁决、全量回归+CI |
| C1 闭环10 | C22/C31/C37/C39/REVIEW09/11/13/R20/REVIEW12/C26 | 行级派生→ready/closed+指纹 | 同上；另 C26 capture/import 执行、C31 真实磁盘写入、C39 真实送达回执、C22 后台停止实调归外部/授权 |
| B1 对账9 | 11.a/11.b/13.a/30.d/30.f/30.g/40.a/STR04/STR09 | 供数仓→双读 ok+严格 manifest | 真实全集样本导出、正式阈值定版（恐慌/容量/healthy）、正式入口集成、中央裁决、全量回归+CI |

未供数时 26/26 均为 `not-candidate`（空仓 undetermined/unknown
不填零，测试实跑）。

## 验证证据

- 新增专项 `V6_BO/test/muse-p1a-p1b-ledger26-supply.test.mjs`
  8 项全过：C1 17 供数全链、空账/冲突/串日/域外拒绝、分母指纹
  追加失效与篡改、C22/C31/C39/C26 原反例、B1 9 双读+分母口径、
  空仓/样本不足/阈值缺失/排除无理由、双读漂移停算+handler/server
  直插、26 条汇总候选判定。
- 关联回归全过：p1a-ledger7、p1a-internal-closure、
  p1b-recon-health-recalc/readback、p1b-manifest、p1b-recon2、
  central4-recon-wiring（62 项）；p1a-closeout、p1a-integration、
  p1b-manifest-wiring（28 项）。未跑全量回归（攒批统一跑）。
- 三计数分开：专项新增 8 项过；功能 26 条供数计算链闭合（隔离
  合成行）；真实签收 453/1229 新增 0，1229 分布不变。
  `countsAsReal` 恒 false，真实回包/全集导出/真机/飞书/写实调
  全部未验。

## 剩余缺陷与下一步

- 供数仓为隔离内存账本：持久化后端、正式入口挂载
  （`opts.p1aLedger7` 注入供数层 ledger7、`loadRows` 注入供数仓）
  归中央集成；真实行集来源（后端账本/样本导出）仍待主工程供数
  接口，合成行不冒充真实全集。
- C26 capture/import、C31 磁盘持久化、C39 真实送达、C22 后台
  停止为外部执行项，本层只登记证据不执行。
- B1 正式阈值（panicThresholdPct/maxParticipationPct/minSamples
  等）仍由调用方 ctx/thresholdOpts 定版注入，本层不自定。
