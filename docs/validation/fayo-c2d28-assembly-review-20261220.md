# C2d28 整组组装复核（2026-12-20 加速批 Q-B）

> 只 #1149 本地源，未推送/未合并/未部署、不介入 #1148、零新增费用、零真实 POST。
> 剩余 **307 不变，销账 0，签收 453/1229 新增 0**，`countsAsReal=false`。
> 复核对象：`fayo-ready100-unlock78-c2d28-assembly-20261220.md/.json`
> + `muse-ready100-unlock78-c2d28-assembly.mjs`（并行线已组装，本批独立复核不重复开发）。

## 复核结论（批量）

- 选号对账：C2d28 = holdings11（FN022–032）+ paper5（FN035–039）
  + authority7（FN040/042/043/044/045/046/097）
  + route5（RT041/042/011/065/071），唯一无重复，与 unlock78 子组真源一致；
  307=ready100+blocked207，unlock78 未组装余 17（C5b15+FN106/FN109）。
- 本地链 28/28（契约+owner 接线+隔离执行），机制证据共采一次
  （双账隔离+权威账本：幂等重放不重执行、收据回读、审计/哈希链、
  空载荷/错权限/错字母拒）；hub 同步派发 25/28，FN038/FN043/FN046
  owner=batch72 hub undecided 如实登记、ownerWired=true，不抢线。
- 正式入口已由集成线 `mount.integrationNext11` 接入（本批未改公共层/入口）。
- 证据齐备 0、候选冻结 28；每号恰差 4 外部槽共 112：
  persistence-ruling / identity-truth / contract-truth /
  real-write-readback 各 28。守卫真值如实：白名单缺口 10、冲突 2、
  M 字母未定义 1、一致 1，`backendPayloadTruth=missing-in-repo`。

## 独立反例探针（本批实跑，9 组全冻结）

空证据 / 似真来源+占位哈希 / local 来源 / synthetic 来源 / mock 来源 /
缺 hash / 未来时点（2099）/ 顶层 simulated 信封 / 未知编号：
`evidenceCompletePendingCentral` 全为空、候选冻结恒 28，
模拟信封 `bagRejected=true`。假证据不能冒充齐备。

## 验证

合跑 c2d28 专项 3 + integration-next11 2 = **5/5 pass**。
未验：真实身份/归属、落库定性、后端契约/字母定版、本人登录真实写+回读、
真机、盘中、飞书实发。

## 差最后一步 / 下一动作

28 号候选冻结送中央滚动批量裁决；外部 4 条件任一到账，逐槽填入
`assembleC2d28`（精确键+具名真实来源+归档 ref+非占位哈希）→
齐备号进 evidence-complete-pending-central → 中央逐号复裁，不整包扣减。
下一子组 C5b15+FN106/FN109（17 号）照同模板组装即可清 unlock78 余量。
