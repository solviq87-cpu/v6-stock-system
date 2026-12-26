# 14号下一波：cascadeScreen 缺字段保留未判定（红队 N6 整改，2026-12-19）

> 成果在 #1149 本地源，待中央统一攒批推送，未推送/未合并/未部署，
> 零新增费用，未下载/运行外部代码。326 转完整 0、还剩 326，
> 签收 453/1229 新增 0，不虚报。

## 缺陷（探针先复现）

`muse-distill-core.mjs` 的 `cascadeScreen` 此前只认 stage test 的
三态返回：行缺字段时朴素谓词（如 `r.turnoverPct>=5`，字段不存在/
为 null 时返回 false）被当真未命中直接 eliminated，与凭据
「缺失=未判定保留」口径不一致（红队下一波 N6，
`fayo-red17-next-20261219.md`）。嵌套缺字段（`r.fund.net`，
fund 不存在）更直接抛 TypeError 中断整轮扫描。

## 修复（stage 契约写明于源码注释）

`V6_BO/public/nova/muse-distill-core.mjs` `cascadeScreen`：

- stage 可声明 `fields`/`requires`/`requiredFields`：声明字段缺失
  时不调用 test，直接保留标 `unknown`，理由
  `<stage>:missing:<字段,...>`，并在 survivor `missing[]` 逐级登记
  `{stage, fields}`。
- 未声明时用 Proxy 追踪 test 实际访问的顶层字段：访问到缺失字段
  （不存在/undefined/null/NaN；0/false/'' 是真实值不算缺失）即
  证据不完整，无论 test 返回 true/false 一律保留 `unknown`，
  不淘汰也不冒充命中。`'x' in row` 探缺同样登记。
- `optionalFields` 为明确可选字段的逃生口：缺失不算未判定，
  由 test 自行处理（如 `r.bonus==null || r.bonus>0` 可判 hit）。
- test 抛错（无缺字段访问）记 `<stage>:error`、返回非三态值记
  `<stage>:invalid-verdict`，均保留未判定，不淘汰、不中断扫描。
- 任一级缺失后，后续级命中也不升级为 `hit`（verdict 恒 unknown）。
- 字段齐全的真未命中（false）照常淘汰，funnel 形状不变
  （`{stage,in,out,eliminated}`），消费方
  `muse-distill13-supply-scan` 无需改动。

## 验证

- 原反例复跑：缺 `turnoverPct` 行 → survivor `verdict:'unknown'`、
  `reasons:['cheap:missing:turnoverPct']`、funnel eliminated 0；
  嵌套缺 `fund` → unknown 不再抛错；字段齐全 `turnoverPct:1`
  未命中仍 eliminated 1。
- 新增永久回归 3 项（`V6_BO/test/muse-distill-core.test.mjs`）：
  N6 原反例（不存在/null/NaN 三种缺失 vs 齐全未命中/命中）、
  声明 fields 不调用 test + optionalFields + 0/false 非缺失、
  嵌套抛错/非三态保留且后续命中不升级。
- `muse-distill-core` + `muse-distill13-supply-scan` 合跑
  **18/18 pass**，fail/cancelled/skipped 0。

## 未验/剩余

- Proxy 只追踪顶层字段访问；test 经闭包读外部数据、或先
  `Object.keys`/展开再判缺失的写法不被追踪，仍须靠声明
  `fields` 或返回 null 表达缺失（契约已写明）。
- 真实全市场快照注入漏斗、正式入口/hub 中央接线、盘中实测
  未验；转完整不计，待中央统一集成后走正式链复跑反例。
