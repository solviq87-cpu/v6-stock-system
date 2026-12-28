# 307 外部备料统一运行器总装（加速批-开源审查，2026-12-20）

> 只 #1149 本地源，未推送/未合并/未部署，零新增费用。
> **销账 0、真正完整 0、剩余 307 不变、签收 453/1229 新增 0。**

## 总装内容

- 新增 `muse-307-unified-prep-runner.mjs`：一次运行全覆盖
  ready100（`buildLocalNext101Pack`）+ blocked207
  （`assessBlocked208`），逐号统一登记 side/root/state/
  readyForCentral/missing，候选汇总送中央滚动批量裁决。
- 覆盖证明：307 行、编号互异、两侧重叠 0
  （`UNIFIED307_COVERAGE.overlap=[]`），`coverageComplete=true`。
- 顶层模拟/拒绝信封整批未判定（候选清零）；未知编号
  `unknownIds` 如实登记不吞；不自动发请求、不产证据。
- 正式入口 `mount.unified307Prep` 真接可调用。

## 实跑（空输入，外部条件未到账如实）

- total 307 = ready100 + blocked207；候选 0、冻结 307。
- ready 侧根：unlock b5 19/c2c 16/c2d 28/c5b 15、
  archive act 13/report 4、handler 5×1。
- blocked 侧根：登录 76、后端样本 38、治理 47、
  研究样本 36、生产注入 7、40卡回包 1、正式入口真机 1、
  行业授权 1。
- 外部条件一到：同一证据包喂入统一运行器，逐号候选
  自动汇总，中央滚动批量裁决，不再逐包串行等待。

## 验证

- 统一运行器专项 2 + 架构门禁合跑 15/15 pass
  （含顶层模拟整批拒、未知编号登记原反例）。
- 差最后一步：外部真值到账后同运行器复跑逐号送裁；
  盘中/真机/登录/飞书未验。
