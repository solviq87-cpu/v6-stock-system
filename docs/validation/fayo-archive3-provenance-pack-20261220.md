# 加速批-模块：归档批三号出处核实包（2026-12-20）

只 #1149 本地源，未推送/未合并/未部署、不介入 #1148，
零新增费用、零真实 POST、工作台未写仓库。
**销账 0、转完整 0、剩余 307 不变、签收 453/1229 新增 0。**

## 背景与本批（中央 §21 下一滚动队列「归档批」）

中央 §21 裁决 REPORT02/REPORT12/OUT01 维持差最后一步：
REPORT02 原始行未随包保留出处不可核、REPORT12 问题全集
分母未绑定且 verified 自报、OUT01 包内容/回退计划自报
未实际执行；自造材料喂生产者仍达组装齐备。本批补本地
可补部分，新模块 `muse-archive3-provenance-pack.mjs`：

- **REPORT02**：逐源原始行随包保留+逐源 runRef+行哈希；
  covered/stale/conflict/universe 须非负整数且不超
  universe，率一律复算、自报率不一致整源退回；asOf
  严格日期且不晚于上海今日。无原始行/无 runRef 恒冻结。
- **REPORT12**：分母绑定——universe.issueIds 与 issues
  逐号恰等（缺号/多号/重复整包退回），universe 须带
  sourceRef+sourceHash；verified 不收自报，由注入证据
  解析器实际解析 evidenceRef 且哈希一致才派生为真，
  自报与派生不一致登记冻结。
- **OUT01**：包内容哈希实算与 revision 绑定（绑定哈希
  可复算）；回退实际执行——经注入 store 适配器写入候选
  →读回核哈希→写回上一包→读回核哈希恢复，testedSteps
  由实际执行步派生。无 store 恒冻结，计划文本不冒充。
- 三号 ready 只送中央滚动逐号裁决，不整包扣减、不自
  销账；拒绝/模拟信封整包拒，countsAsReal=false。

## 真实材料实跑（明细 JSON 同目录）

- REPORT02：新浪/腾讯双源交叉 12 行（tradeDay
  2026-12-18，checkpoint-realrun 原件），逐源
  covered 12/universe 12（样本 universe=交叉行数，
  非全市场，如实标注）、stale 0、conflict 0（价差全 0），
  原始行随包保留、runRef 指向原件、复算覆盖 100%。
- REPORT12：分母=归档批三号，universe 绑定中央 §21
  裁决文件哈希；逐条证据为真实文件（本模块/专项/裁决
  件），解析器读文件实算 sha256 与 evidenceHash 一致，
  derivedVerified 3/3。
- OUT01：上一包=归档17生产者模块原件、候选=本模块
  原件，内容哈希实算绑定 revision；store 为本地文件
  适配器实际执行两步读回全过，终态恢复上一包。
  生产发布回退另计，未冒充。
- 三号均 provenance-complete-pending-central。

## 验证

- 新专项 4 项（齐备待中央/§21 原反例自报材料不得齐备/
  分母缺多号+自报率+证据哈希不一致冻结/回退读回不
  一致冻结+模拟整批拒+空输入冻结）+ archive17 生产者
  +组装合跑 12/12 pass；新模块模板自查 violations=[]。
- 架构门禁 12/13，唯一红为并行线新模块
  `muse-research36-owner-leg-drill` 未接判定真源，
  非本批引入，未抢改未放宽。

## 差最后一步

中央滚动逐号裁决三号出处包是否等价原件（REPORT02
样本 universe 非全市场逐源全集、REPORT12 分母为归档
批三号非问题全集、OUT01 本地 store 非生产发布回退，
均已如实标注供中央定性）；全集材料到账同链复跑。
未验：登录回包、盘中、真机、飞书实发、正式入口挂载
（归集成线）。API 消耗 0。
