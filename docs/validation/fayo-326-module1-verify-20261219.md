# 326 模块1（P3-BC 证据生产 A18+B3=21）复验凭据（2026-12-19）

> 本地源 #1149，未合并、未部署、不签收，零新增费用。
> 本代理复验时同模块已有并行改动落地（muse-p3bc36-evidence
> 逐编号判定），为避冲突未重复改同一文件，只做独立复跑核验。

## 实际业务链（已通）

- 证据生产：`muse-p3bc21-producer.mjs`
  `produceP3bc21Evidence/produceP3bc21Item`——REPORT01/03 本地
  真源复算，其余 19 条须本地归档原始记录，计数一律由原始行
  派生、自报计数不采信，原件 SHA-256 绑定可取回重算。
- overlay 判定：`muse-p3bc36-evidence.mjs`
  `assembleP3bc36Evidence` + 新增 `evaluateP3bc21Evidence`，
  A18（18）+B3（REPORT04/11/SITE05）逐编号 verdict：
  candidate/missing/rejected/unmet，complete 恒 false、
  countsAsReal 恒 false，齐备只到可交中央复核候选。
- 正式派发：hub 空载荷经 p3bc21Archive/本地计算供数后走
  p3bcCheck；无归档如实 missing，不填零。

## 独立复跑证据（本代理实测）

- 无归档注入：produced 2（REPORT01/03 本地计算）、missing 19、
  ready 0；逐编号 verdict：missing 19 / rejected 1
  （REPORT01 架构体检 40 问题未达标）/ unmet 1
  （REPORT03 卡片 34/40 未查 6）/ candidate 0。
- 空证据与缺 revision：21 全 missing，B3 missing 3，不造数。
- 专项：p3bc36-evidence + p3bc21-producer + producer-c6
  共 21/21 通过（含波01 新增两项：空证据 21 missing 齐备只到
  候选、缺权威分母/注册表/原件 B3 如实 missing）。
  首跑曾 1 文件失败，复跑全绿，疑并行改动中读到中间态，
  中央攒批全量时须再确认非时序 flake。

## 剩余（不虚报转完整）

- 转完整 **0/21**，326 还剩 326，正式签收 453/1229 新增 0。
- 19 条缺真实归档原件（真实回包/正式入口复跑/权威名册）；
  B3 缺权威分母（indicators/features）与隔离入口注册表真源，
  须中央/主工程注入，开发侧不可自产。
- REPORT01 40 问题、REPORT03 6 卡无证据为真实未达标，
  须底层整改后复跑，不得改判定冒充通过。
- 未验：登录真实回包、真机、自然盘中、飞书实发、全量回归
  与 CI 终态（中央攒批统一跑）。
