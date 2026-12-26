# 64 波架构门禁核查：新模块判定真源 / 弱 ok 扫描（2026-12-19）

本地源快照 2026-12-19 19:27（北京时间，含刚落盘的
`muse-64-adjudication.mjs`）。只新建本文件：不改代码、不推送、
不合并、不部署、不签收。结论先行：**现行架构门禁形式通过，
但不足以证明判定真源全覆盖**——查出 1 处高、2 处中、若干低，
均为门禁假通过面，新模块（含 64 波）须按下面口径整改后再谈收敛。

## 门禁现状（证据）

- 门禁本体：`V6_BO/test/muse-architecture-convergence.test.mjs`
  两条扫描——(1) nova 目录 `ok!==false|ok===false` 弱判定
  （同行含 `payloadRejection` 豁免）；(2) 业务模块源码须含
  `muse-wiring-state` 或 `businessRejection` 字符串，12 个豁免。
- 本轮复跑：架构专项 9/9 + 64 裁决专项 6/6 = 15/15 pass，
  fail 0、cancelled 0（未跑全量，攒批口径）。
- 覆盖盘点（nova 137 个 `.mjs` + 2 个 `.html`）：非豁免 125 个
  全部真实 import 真源（124 个 import `muse-wiring-state`，
  `muse-closure-batch3` 经 runtime `businessRejection`），
  无「只写字符串/注释冒充 import」；豁免 12 个中 4 个仍 import
  真源并实际调用（cards/sensitive/write），8 个完全不接
  （state 本身、permissions、batch12、field-semantics、
  wiring-semantics、semantics-mod050810/060302/0912）。
- 新模块 `muse-64-adjudication.mjs`（64 条裁决汇总）接线合格：
  import `isRejectedOk/payloadRejection/simulatedMarker` 并实际
  调用，ok 只认 `Object.is(ok,true)`，无弱 ok。64 波其余新模块
  若新增 `.mjs`，落盘即被扫描 (2) 覆盖，但只验字符串存在（见下）。

## 弱 ok 广扫（超出门禁正则，nova+server+muse-takeover 源码）

- 门禁形 `ok!==false|ok===false`：源码 0 处（仅测试与注释提及）。
- 松散形 `ok==false/ok!=false/ok==true/ok!=true`、默认真
  `ok??true`/`ok||true`/解构 `ok=true`、`Boolean(ok)`、
  `success!==false`：全部 0 处。
- 严格形 `ok!==true` 19 行/14 文件、`ok===true` 17 行/11 文件
  （nova）：正向严判，合格；其中 ack-collision、p3a 系列、
  envelope 等与真源并用。
- 真值形 `!x.ok` 61 行/23 文件（nova）、14 行/3 文件（server）：
  绝大多数是内部 gate/plan/auth 结果（自有模块恒布尔 ok），
  不构成外部载荷弱判；唯一外部面 `muse-minute-series.mjs:102`
  `typeof response.ok==='boolean' && !response.ok`——注入的假
  fetch 若 `ok:'false'` 会放行到解析层，但解析层
  `parseTencentMinute` 有 `payloadRejection` 兜底，定低。
  server `muse-server-handler.mjs:199` 裁决 `result.ok?200:422`
  前已验 `typeof result.ok==='boolean'`，合格。

## 查出的问题（原反例实测，非静态猜测）

### 高：豁免模块 field-semantics 自判终态，拒绝载荷报成功

`muse-wiring-field-semantics.mjs` 在豁免清单内且不 import 真源，
其 `payloadTerminalState` 只看 locked/freeze/snapshot/generatedAt，
不查信封拒绝。实测：

- `payloadTerminalState({ok:false})` → `{state:'ok',success:true}`
- `payloadTerminalState({status:'error'})` / `{meta:{ok:false}}` /
  `{locked:'locked'}` 同样 `success:true`（locked 只认布尔 true）
- 传播：`validateFieldSet({ok:false,count:1,items:[…]},[])` →
  `ok/valid/success` 全 true；`semanticFieldView({ok:false,count:3},
  [{id:'FD001',path:'count'}])` 行 `state:'ok',success:true`；
  `muse-wiring-batch13.fieldView` 同样 success:true（batch13 本身
  import 真源过门禁，但此路径未调用）。
- 缓解面：`muse-closure-batch3.validateCardPayload` 调用前有
  `businessRejection` 闸，不受影响；preview 页经 `fieldView13`
  渲染的路径上游 `api()` 是否先过闸本轮未验，不冒充已挡。
- 整改口径：`payloadTerminalState`（或 `validateFieldSet` 入口）
  接 `payloadRejection` 后再判终态，并把 field-semantics 移出
  豁免或给豁免加「不得自判 success」约束 + 原反例回归。

### 中：3 个模块 import 真源但从未调用，门禁字符串假通过

`muse-p2a52-card-candidate`、`muse-p3a-idem`、
`muse-p3a77-write-loop` 均 `import {payloadRejection}` 后零调用
（另豁免的 `muse-semantics-423` 同样零调用，但其 dispatch 经
envelope `semanticsEntryGate` 实际过闸，属死 import 低问题）。

- p2a52 靠委托 `consumeComplex52` 过闸，实测拒绝路由
  verdict 全 undetermined、consumed 0、success false——行为合格，
  死 import 应删或真调用，二选一，不得留作门禁通行证。
- p3a 两模块的导出复核函数只严判顶层 `ack.ok!==true`，不查
  嵌套/状态拒绝。实测：
  `verifyLockReadback('FD064',{req:'r1',allow:true},
  {ok:true,req:'r1',allow:true,meta:{ok:false}},{ok:true,list:[]})`
  → `{ok:true}`（`payloadRejection(ack)` 实为 rejected）；
  回读 `{ok:true,status:'error',list:[]}` 同样放行；
  `verifyIdemReadback('FN019',{ok:true,runId:'run-1',
  meta:{ok:false}},{ok:true,runId:'run-1'})` → `{ok:true}`。
  内部调用方传的是 `executeWrite` 结果（上游已过闸），但两函数
  是导出入口，门禁声称的「接真源」在此不成立。
  整改：两函数入口加 `payloadRejection(ack)||payloadRejection(back)`
  拒绝，并补嵌套拒绝原反例。

### 低：死 import 与门禁扫描面缺口

- 部分死 import：`muse-closure-batch5` 的
  `isRejectedOk/isTruthyFlag`、`muse-pipeline` 的
  `isMeaningfulValue` 导入未用（其余真源函数在用，不影响判定）。
- 门禁只扫 nova：`V6_BO/server` 5 个模块与
  `V6_BO/muse-takeover` 6 个 re-export 垫片不在扫描面。本轮人工
  核：server auth/handler/write 均 import 真源/runtime，
  `muse-server-recon` 委托 nova handler，`muse-atomic-claim`
  为文件锁不判载荷；takeover 垫片只 re-export nova 模块。
  当前无洞，但新 server 模块落盘不会被门禁发现。
- HTML 只扫弱 ok、不要求接真源：candidate/preview 两页靠 import
  的模块过闸，内联脚本新写判定不会被覆盖扫描发现。
- 弱 ok 正则可绕过：改名解构 `const {ok:good}=p; good!==false`、
  松散 `==`、真值形判外部载荷均不在正则内（本轮广扫为 0，
  靠人工而非门禁）。

## 门禁升级建议（供中央/主工程裁决，本轮不改代码）

1. 覆盖扫描从「字符串存在」升级为「import 且至少一处实际调用」
   （AST 或调用计数，注释/字符串不计），死 import 即 fail。
2. 豁免清单逐项标注理由并加约束测试：豁免模块不得导出自判
   `success/ok` 的终态函数；field-semantics 先整改再议豁免。
3. 扫描面扩到 `V6_BO/server`（atomic-claim 类非载荷模块显式
   豁免）与 HTML 内联脚本的判定函数。
4. 弱 ok 正则扩松散形与默认真形；真值形 `!x.ok` 对外部载荷
   变量名（payload/resp/response/ack/back）单独告警，内部 gate
   结果白名单，避免误杀。
5. 每新模块落盘自带拒绝反例（顶层 ok:false、嵌套 meta.ok:false、
   status:'error'、locked 非布尔）四件套，缺一不算接真源。

## 三计数（分开，不混）

- 专项测试：本轮架构 9/9 + 64 裁决 6/6 = 15/15；全量未跑。
- 1229 分布：本核查不转分布（待主工程裁决），不冒充。
- 正式签收：453/1229，本轮新增 0。

## 未验

真实回包逐卡、正式入口集成、真机双端、盘中、飞书实发、写闭环
仍未验；preview 上游 `api()` 对 fieldView 路径是否先过闸未验。
本文件为本地核查凭据，未推送、未合并、未部署。
