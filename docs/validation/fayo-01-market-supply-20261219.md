# 01 行情供数（2026-12-19）

- 范围：统一供数层 muse-source-supply、调度 muse-market-scheduling、工作台 muse-workbench-market 复核。
- 探针缺陷：decisionGate 对无 price 字段的新鲜行返回 eligible/canSignal=true，缺价可产信号。
- 修复：决策门须有真实正有限 price，缺价一律未判定 price-domain-invalid；既有两处测试补真实价，新增永久回归。
- 验证：scheduling+supply+workbench+batch91 共 44/44 pass。
- 口径：转完整 0，326 还剩 326，签收 453/1229 新增 0。盘中 10 分钟两轮/异动插队/15 秒待下一交易日实测，未推送未合并未部署，待中央统一攒批 #1149。
