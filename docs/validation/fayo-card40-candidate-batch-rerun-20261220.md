# 40卡 candidate 批量复跑（2026-12-20 加速批）

只 #1149 本地源，未推送/未合并/未部署，工作台未写仓库。
剩余 **307 不变**，销账 0，转完整 0，签收 453/1229 新增 0，
responseVerified 0/40，countsAsReal=false。40 卡与 307 无交集，
不整包扣减；candidate 只送中央滚动逐卡裁决。

## 同一次真实运行（01:57 CST，tradeDay 2026-12-18）

- `runCandidateBatch()` 一次并行：runBatchD + C01/C02/C07C17/C38
  闭环 + C05 探针（smartbox 全名、连搜代际），errors={}。
- valued 112 / missing 179 / undecided 6。
- candidate-public 5：C01 14/27、C02 14/20、C05 5/5、
  C06 23/25、C38 17/28。
- last-step 3：C03 22/65、C07 3/21、C17 14/20。
- C05 回落门八项全过 failedChecks=[]，searchItems
  5582=expectedTotal 5582，noPriceRows=1（301611），
  维持 complete-public-conditional，每轮门不过自动回落。
- 交叉核：breadth-up batch=1631=c02；C06 amount filled 59；
  扫描 up1631/down3725/flat225、有效样本5581（剔零价1），
  腾讯扫描 TimeoutError 如实登记、新浪名册派生标注。

## 可复现性

与 01:51 轮（fayo-c05-fallback-gate-batch）逐项比对：
tradeDay/valued/missing/undecided/candidate/lastStep 及
8 卡 valued+closureStatus 全一致，非单轮偶然。

## 验证

candidate 批量+验收包+C05 专项 13/13 pass。

## 差最后一步 / 未验

candidate 5 卡均差登录后端真实回包逐字段对账（backendMissing
逐卡登记于 JSON）；last-step 3 卡差后端语义字段/配置。
登录回包、公开接口授权、盘中、真机未验，不冒充签收。
