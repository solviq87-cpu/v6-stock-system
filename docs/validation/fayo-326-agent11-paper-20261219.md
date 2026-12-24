# 11号模拟双账本批（2026-12-19，#1149 本地源）

范围：模拟盘/双账持仓可卖量与订单证据组装。只改
`V6_BO/public/nova/muse-core-order.mjs` + 新增专项测试 + 本凭据；
未改中央文件，未推送（统一代理攒批串行推送防限流）、未合并、
未部署、零真实交易/通知、零新增费用。

## 探针复现的真缺陷（修复前实跑）

1. **可卖量超过持仓量双账洗白**：双侧同为
   `shares=1000, available=10000` 时，卖 5000 股组装
   `status=ok, sellableQty=10000, findings=[]`。双账一致
   不能证明不可能账成立。
2. **shares/quantity 别名冲突隐藏**：同行
   `shares=1000, quantity=10, available=600` 静默取 shares，
   卖 600 判 ok。
3. **意图金额亚分洗白**：`amount=1000.004` 四舍五入后与
   qty×限价 1000 相等判 ok。

## 修复

- `sellableEvidence` 逐行核：shares/quantity 别名须一致且为
  非负安全整数；可卖量不得超过持仓量；frozen/frozenQty
  给出时别名须一致且可卖+冻结不得超持仓；汇总溢出
  conflict。任一不符整单 `conflict` 不产单。
- 意图 amount 须分位精确，亚分直接 conflict。
- 注：带 `frozen` 字段的回包当前先被上游
  payloadRejection 判 invalid（fail-closed），冻结守卫为
  纵深防御，未放宽上游判定。

## 验证

- 新增 `V6_BO/test/muse-326-agent11-paper.test.mjs` 4/4
  （三原反例翻转 + 正常卖单不回归）。
- 关联合跑 agent11 + core-order + paper-equity +
  batch88 + batch94：**42/42 pass**，fail/cancelled/
  skipped 0。未跑全量（中央攒批口径）。

## 如实口径

转完整 **0**，326 还剩 326，正式签收 453/1229 新增 0。
本批只消除模拟双账假绿，不冒充业务转完整。剩余阻断：
真实后端双账回包/登录会话验证、正式入口单链、盘中与
真机、中央裁决与统一推送。
