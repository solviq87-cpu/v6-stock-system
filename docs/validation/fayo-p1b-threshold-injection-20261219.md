# P1-B9 内部样本注入层：阈值配置契约（2026-12-19）

> 范围：#1149 本地源，只改 P1-B 相关模块 + 测试 + server README；
> 未推送、未合并、未部署、不签收、不申请交付。合成行只验契约与
> 拒绝逻辑，不伪造真实样本。

## 背景与缺口

145 条件清单（`fayo-145-complete-conditions-20261219.md`）P1-B9
转完整条件：①真实全集样本导出注入 ②分母完整性指纹
③阈值正式值确认 ④真实样本原反例复跑。其中 ②已由严格 manifest
三指纹接线完成（`muse-p1b-manifest` + readback + server 注入，
见 `muse-p1b-manifest-wiring.test.mjs`）；①的注入接口
（`createReconReadHandlers.loadRows` 双读）已在，但导出侧组装与
③的配置契约缺失：阈值原由导出载荷 `ctx` 自报，导出方把
`minSamples` 改 1、恐慌阈值改 -0.1、容量门槛改 100 即可自证
通过，与 manifest 自报 `expected/now` 同类自证。

## 本批完成（可自主部分）

1. **阈值配置契约**（新 `muse-p1b-threshold-contract.mjs`）：
   集成方注入 `thresholdOpts={requireThresholdConfig?,
   configVersion, values, byId}`；每编号必填由规格表派生
   （31 条全覆盖，P1-B9：11.a 恐慌/交易日、11.b/STR04 样本门槛、
   13.a 交易日、40.a 容量、STR09 名册时点、30.d/f/g 无阈值）；
   生效 = 剥离载荷全部已知配置键后叠加可信值，未钉住回落代码
   既有默认，载荷自报永不参与；缺必填/无版本/错拼键/越域/
   未知编号 fail-closed；配置指纹绑定版本+生效值；
   `formalValuesConfirmed` 恒 false——只证明阈值来自集成方注入，
   不冒充主工程已确认正式值，本层不自定任何正式数值。
2. **派发/hub/server 全接线**：`dispatchReconHealth` opts、
   `dispatchIntegrated` `opts.thresholdOpts`（畸形配置拒绝不静默
   回落）、`createReconReadHandlers`/`createReconHealthReadbackHandler`
   `thresholdOpts`（结构错构造期抛错、缺必填请求期 422、view 403
   导出零调用不变）。无注入时 legacy 行为不变并如实标
   `unverified-no-trusted-config`。
3. **导出侧组装入口** `buildSampleExport(rows,meta,{claimed?,ctx?})`
   （manifest 模块 + server 同处导出）：严格清单一次成型，脏行
   拒绝组装；`expected/now/maxAgeMs/previousManifest/thresholdOpts`
   等判定侧注入混进导出载荷即自证，拒绝组装。

原反例复跑（`muse-p1b-threshold-contract.test.mjs` 7 项）：
自报 `minSamples=1`/恐慌 -0.1 被覆盖判 `insufficient-samples`；
40.a 自报容量 100 被注入 5 覆盖（可执行 40→20）；STR09 自报
未来名册时点被覆盖；缺必填 422 不回落自报；三层（严格清单 +
双读 + 阈值）server 闭环 edit 200 / view 403 零调用。

## 编号与剩余

- P1-B9（11.a/11.b/13.a/30.d/30.f/30.g/40.a/STR04/STR09）：
  内部注入层（server 接口 + 分母指纹 + 阈值契约）**9/9 可自主
  部分完成**，仍全部 `partial` 封顶，不转完整。
- 145 其余 136 条（P2-B51 + P3-BC21 + P2-A45 + P3-A19）本批未动。
- 剩余外部条件（P1-B9 转完整仍差）：真实全集样本导出（普跌日
  全名册/恢复序列/容量成交额/当时名册）+ 阈值正式值主工程确认
  并以 `configVersion` 注入 + 真实样本原反例复跑 + 正式入口
  集成 + 中央裁决。签收 453/1229 新增 0。
