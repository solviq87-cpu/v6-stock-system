# 04再下一波：重叠裁决2 样本外统一执行（2026-12-19）

口径：只 #1149 本地源，未推送、未合并、未部署、零新增费用。
326 转完整 0、还剩 326 项，签收 453/1229 新增 0，不虚报。
依据：`fayo-distill-overlap-adjudication-20261219.md` 裁决2。

## 执行结果

14 号版 `walkForwardSplits` 为研究/因子样本外唯一口径
（`V6_BO/public/nova/muse-distill14-strategy-calc.mjs`）：

1. **可选 valid 段**：新增 `validSize`（默认 0）。>0 时
   train→gap→valid→gap→test，两段 gap 同为 purge+embargo
   （不弱于 core 版双侧 purge，purge 语义不变）；`purgeDates`
   为两段 gap 日期并集。=0 时 valid 恒回 `[]` 保形状统一，
   train/test/purgeDates 与旧口径逐字一致。
2. **唯一口径标记**：导出 `WALK_FORWARD_SCHEME`
   （canonical:true、countsAsReal:false、
   replacementFor 指向 core 版），返回值恒带该标记。
3. **入参 fail-closed 补强**：opts 为 null/非对象原抛 TypeError，
   现回 `status:'invalid'`；非字符串/空日期、validSize 负数/
   非整数、重复日期、拒绝信封一律 invalid 不产切分；样本
   不足 undetermined 不冒充 ok。日期按 ISO 字符串字典序排序
   （既有行为，调用方须传 ISO 日期）。
4. **迁移等价**：embargo=0 时与 legacy core 三段端点逐段
   一致（train/valid/test 首尾日期相同），仅形状由端点变
   完整日期数组，迁移不改样本外结论口径（回归已断言）。

## core.rollingOosSplits 标 legacy 禁正式入口

`V6_BO/public/nova/muse-distill-core.mjs`：`@deprecated` 注释 +
导出 `ROLLING_OOS_SPLITS_LEGACY`（legacy:true、
formalEntryAllowed:false、countsAsReal:false、replacement
指向 14 号版）；返回数组恒带同标记。有效切分逻辑保留不删；
原反例关闭：`step<=0` 死循环（探针实测挂死）、重复日期产
重叠假切分、负尺寸/opts 为 null——现 fail-closed 回空数组。
删除待中央确认无生产消费后（删除前全仓搜消费者）。

全仓消费者核查：两函数生产引用仅各自模块定义，消费仅测试
（distill-core / distill14 / 本批 unification）；正式入口
`muse-live.html`/`muse-live-entry.mjs`/`muse-candidate.html`
零引用，hub `DISTILL_WIRING.formalEntryWired` 仍 false。
正式入口接样本外时只能接 14 号版，见 legacy 标记必须拒绝
core 版。

## 验证

- 新增永久回归 `V6_BO/test/muse-distill-oos-unification.test.mjs`
  4 项（无 valid 形状统一、valid 三段双侧隔离+迁移等价、
  非法入参 invalid/样本不足 undetermined、legacy 标记+
  死循环/假切分关闭）。
- 合跑 unification + distill14 + distill-core + hub 注册 +
  architecture-convergence + batch83-architecture-wiring
  **46/46 pass**（判定真源/死 import 门禁未破坏）。

## 未验/待中央

正式入口接 14 号版样本外（复盘/自动学习真实样本注入）、
core legacy 导出最终删除，均待中央串行/真实环境，
不冒充已接通。
