# blocked 其余57 统一备料运行器（2026-12-20 加速批·批量验收）

> 只 #1149 本地源，未推送/未合并/未部署、不介入 #1148、零新增费用，
> 工作台未写仓库。**销账0，剩余307不变，签收453/1229新增0。**

## 构成对账（派生不手抄）

剩余307=ready100+blocked207；blocked207 中登录76/后端38/
研究样本36 由并行线负责，本包只覆盖其余 **57**，编号全部由
`muse-blocked208-collection-kit` 的 byRoot 派生：

| 根 | 条数 | 编号面 | 条件到账一次采集 |
|---|---:|---|---|
| 治理 | 47 | B1 9 + B3 3（REPORT04/11、SITE05）+ 四池 FD187–195/205–213/234–242/251–258 | 阈值定版（values指纹）/权威名册/池语义互异实质规则+edit回执绑定义指纹 |
| 生产注入 | 7 | STATE01–06、STATE08 | 注入状态+trace归档+回退确认原件（隔离演练不冒充） |
| 40卡回包 | 1 | REPORT03 | 40卡逐卡真实回包 cardsChecked≥40+同日一致 |
| 真机 | 1 | UI05 | 正式入口同股同日 22池/analyze/36规则+真机双视口 |
| 行业授权 | 1 | MD17 | 全登记源 explicit 授权或停用未授权源合规替代后全登记复跑 |

Q6 门禁 83 号中治理47 与本包重合，F36 研究样本36 属样本线，
运行器只取治理47 行，不重复计数。

## 运行器

`V6_BO/public/nova/muse-blocked57-prep-runner.mjs`：
- `blocked57PrepPlan()`：五根备料清单（采集单/门禁/解锁口径）+
  每批≤20 采集批次（治理 20/20/7，其余单批）+ 57 逐号证据模板。
- `runBlocked57Prep({evidenceById,q6Input,md17Input})`：一次运行
  同采五根——blocked208 逐号校验 + Q6 治理47 候选判定 +
  MD17 裁决材料包（blockers/未覆盖/待裁决项）；包外编号
  （登录/后端/样本/ready/未知）只登记 outOfScope 不串计；
  顶层模拟/拒绝整包冻结；直连判定真源
  payloadRejection/simulatedMarker。
- 齐备只到 ready-for-central 逐号送中央滚动裁决，不整包扣减；
  不产证据、不发请求、不注入、不实发，
  countsAsReal=false、signoffDelta=0。

## 实跑（空输入，条件未到账如实）

- 57/57 冻结，ready-for-central 0；Q6 治理47 候选 0；
  MD17 材料包 blockers/待裁决项如实列示。
- 模板原样提交+顶层 simulated+包外 RT073：ready 0、
  outOfScope=[RT073]、整包拒登记，不假绿不串计。
- 专项 `muse-blocked57-prep-runner.test.mjs` 3/3 pass；
  架构门禁 13/13 pass。

## 批量汇报口径

新增验收候选 0、销账 0、剩余 307。关键阻塞全为外部条件：
治理定版/名册/池语义+edit回执、生产注入原件、40卡登录回包、
真机+正式入口回包、行业授权二选一。任一到账：同一次运行
`runBlocked57Prep` 采集证据→逐号 ready 清单→中央滚动批量裁决，
不再逐号零散处理。未验：上述五类条件本身、盘中、飞书实发。
