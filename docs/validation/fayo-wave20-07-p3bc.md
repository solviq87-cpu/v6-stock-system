# 20路第7路：P3-BC 证据 hub / 入口接线只读核查（2026-12-19）

基线：本地源 `~/workspace/fayo-frontend-wiring-src`（#1149 独立分支口径），
核查时点约 20:30–20:35（Asia/Shanghai）。只读核查，未改共享代码、
未推送/合并/部署，不签收，零新增费用。审计期间 hub 有并行「中央集成7」
落盘（p3bc15 描述符/隔离派发），下文行号以核查末态为准、可能继续漂移。

## 结论

P3-BC 证据层**已接 hub 派发与候选页逐项展示**，但**中央证据包汇总
没有入口消费者**，且候选页有一处把「无外部阻断」误报为「证据齐备」
的假正常文案。正式入口仍未接。49/49 仍 partial、正式签收新增 0。

## 接线链（实测）

```
muse-candidate.html run423Check()
  → muse-live-entry.createLiveEntryMount().dispatchLive()
    → muse-dispatch-truth.dispatchByTruth()（owner=integrated）
      → muse-integration-hub.dispatchIntegrated()
        → muse-p3bc-closeout.p3bcCheck() + evidence:p3bcEvidenceSpecFor(id)
          (+ 中央集成7 attachCentral7 的 p3bc15 描述符，15 条子集)
  → 候选页渲染 overlay 原因 + 证据规格（来源/需/外部阻断）
```

- hub `muse-integration-hub.mjs:5-7` import closeout / p3bc36-evidence /
  p3bc-ev 三层；`:64-107` 导出 `P3BC_EVIDENCE_WIRING`、
  `p3bcEvidenceSpecFor`、`summarizeP3bcEvidenceCentral` 并转出
  assemble/gaps/compare/反例复跑；`:342-343` P3-BC 分支 route=
  `p3bc-overlay49`、结果带静态 `evidence` 规格（不回显载荷）。
- 计数派生不手抄：`INTEGRATION_WIRED` p3bc=49、p3bcEvidence49=49、
  simple13=13、candidates34=34、blocked15=15、p3bc36=36、
  p3bc36Candidates21=21、p3bc36Blocked15=15（实测输出一致）。
- 空载荷扫 49 条：49/49 route=`p3bc-overlay49`、state=`missing`、
  带 evidence 规格、外部阻断恰 15（STATE7+复杂8）。
- 经 live-entry 实测（候选页同路）：ACT04/REPORT01 owner=integrated、
  route=`p3bc-overlay49`、带 evidence；`80.I` 归一 `80.i`；
  `__proto__`/未知编号 owner=null fail-closed，不贴标。
- 中央汇总空包实测：`summarizeP3bcEvidenceCentral({items:[],revision})`
  → ok=false、consistent=true、reviewSubsetReady=false、
  readyForMainReview=false、signoffAllowed=false、missing=49；
  null 入参不抛、ok=false。双视图对账/污染门/反例门/跨包回归
  由专项测试覆盖（见下）。
- 中央集成7（审计期间落盘）：`p3bc15For` 描述符挂到 15 条子集的
  owner 结果（STATE01→state7、UI05→ui05、ACT11→external7，
  proof=isolated/countsAsReal=false），不改 owner state/计数；
  `dispatchP3bc15Isolated`/`runP3bc15Summary` 为 hub 命名隔离入口。

## 缺陷 / 缺口（按严重度）

### D1（高，假正常文案）候选页把「无外部阻断」显示为「证据齐备」

`muse-candidate.html:1120-1121`：证据规格行仅按
`integrated.evidence.externalBlocker` 二选一，无阻断即渲染
「证据齐备可交主工程复核（未正式验收）」，**不看**
`closeoutReady`/state。实测 34 条可复核候选空载荷 state 全为
`missing`、closeoutReady=false，页面仍会显示「证据齐备」——
与上一行 overlay「未达标」自相矛盾，属规格（需要什么）冒充
证据（已有什么）。中央集成6 文档亦以「齐备可交复核」描述该
展示，口径需一并更正。专项测试只静态断言字符串存在
（`muse-p3bc-evidence-integration.test.mjs` 候选页用例），
未覆盖该语义，故未拦住。建议（本路不改共享）：文案改
「无外部阻断，仍须按上列规格提交证据」；仅 closeoutReady
时才显示可交复核，并补空载荷渲染反例测试。

### D2（中）中央证据包汇总无入口消费者（hub 内孤儿入口）

`summarizeP3bcEvidenceCentral` 及 hub 转出的
assembleP3bcEvidence/assembleP3bc36Evidence/gaps/compare/
verifyP3bc36CounterexampleReplay，在 `V6_BO/public`（含候选页）、
`V6_BO/server` 中**零消费者**，仅测试直调。候选页只能逐编号看
规格，无法组装/提交 49/36 证据包、看缺口清单或中央就绪门；
`window.__FAYO_LIVE_ENTRY__` 宿主注入面也只收 /api/ 回包表，
不暴露证据包入口。即「证据 hub」目前是可 import 的库函数，
不是页面/宿主可达功能，不得报入口已接通。

### D3（中）入口 opts 与 P3-BC 权威注入断链

候选页 `checkCtx()` 给 `{now, tradeDay, roster, ...}`，
live-entry `dispatchLive` 只透传 `{now, tradeDay, roster}`；
而 `p3bcCheck` 认 `{nowMs, today, expectedModules,
expectedCards, denominators, isolatedEntries, revision}`，
证据层另需 `artifactResolver`。后果：经候选页/正式入口挂载
路径，时点回落 `Date.now()`（非可信交易日锚定）、权威分母/
隔离入口注册表/证据原件 resolver **无注入通道**，REPORT04/11、
SITE05 及原件校验类条目经入口永远无法达标（只能测试直调
hub/模块时注入）。另：注入/已取回包为 /api/ 路由表时整表作为
单项 payload 传入 P3-BC，逐项字段不在表顶层，恒 missing——
逐项证据实际只能靠手动粘贴 JSON（页面已标注非真实回包）。

### D4（低）p3bc15 隔离层只挂描述符，页面不展示不执行

中央集成7 后 owner 结果带 `p3bc15` 描述符，但候选页无
`p3bc15` 渲染，`dispatchP3bc15Isolated`/`runP3bc15Summary`
在 public/server 零消费者。STATE7 故障注入/UI05 隔离状态
在入口不可见，与 P3-A19 已有隔离展示不对齐；描述符本身
不冒充执行（proof=isolated），仅登记可见性缺口。

### D5（低）台账文档滞后于代码

`fayo-390-progress-wave20-20261219.md` 与
`fayo-390-reuse-map-20261219.md` 仍记 p3bc36-evidence /
p3bc-ev「未接 hub」，与中央集成6 落盘后实态不符（两文
11:16–11:17、中央集成6 文档 11:19）。引用进度时以代码+
`p3bc-evidence-central-integration-20261219.md` 为准，
勿按旧表重复派工「接 hub」。

## 测试证据（只读复跑）

`node --test` 六文件合跑 **35/35 pass、fail/cancelled 0**：
muse-p3bc-evidence-integration、muse-p3bc-dispatch-integration、
muse-p3bc-ev、muse-p3bc36-evidence、muse-live-entry、
muse-dispatch-truth。覆盖：49 派发带规格/阻断15、34 齐备
双视图一致、污染门、子集/自报/拒绝信封、反例门+跨包回归、
opts 直调透传、live-entry 唯一真源。未跑全量（中央攒批）；
D1/D2/D3/D4 均不在现有断言覆盖内。

## 完成 / 剩余（分开统计）

- 已接线（代码层）：49/49 逐项判定+证据规格经 hub→live-entry→
  候选页可达；中央汇总函数与双视图/污染/反例门已实现并有
  专项测试；p3bc15 描述符已挂 owner 结果。
- 未接/未验：中央证据包汇总的页面/宿主入口（D2）、权威
  分母/原件/隔离入口的入口注入通道（D3）、p3bc15 页面
  展示与隔离执行入口（D4）、D1 文案整改、正式入口（非
  候选页）集成、真实回包逐项复跑、真机双端、盘中、飞书、
  全量回归与正式签收（归主工程/外部）。
- 正式口径不变：49/49 partial、外部阻断 15 恒不解除、
  签收新增 0、390 与 453/1229 不变；是否转「代码完整等
  集成」由中央裁决，本路不自报。
