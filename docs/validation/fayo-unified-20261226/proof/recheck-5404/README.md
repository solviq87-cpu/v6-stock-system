# C18 观察时间和资金口径

以 54040488e65584a4ce80c9a1e77ad3088028864d 为基准。复核独审 c7c5af870bb82930df99d7746a79c85633e5faeb 的 post1973/C18-clock.diff，保留原 C18、FN086、MD21 范围。独审 19739e0a 与本基准的原提取器内容相同。独立样本中的股票主力净额为估计值，不能认定为 ETF 资金流、机构成交或交易信号。

- P1A 旧提取器早于观察时间 1 毫秒读取，原来仍为 ready。来源缺失或非 ETF 冒充 ETF 时，在 missing 或 conflict 下仍可能有 tradeClaimAllowed=true。经原 dispatchIntegrated → dispatchP1a → extractC18 核对。保留实时默认读时钟，历史由调用方显式传入，未提供历史时点不能据此证明当时可见。缺来源、未来时间、无时区、日期无效、估算冒充成交和上下文冲突时均不得保留成交标记。金额零与缺失分开。
- 即便在读取时点刚好可见且字段全，标记也仅说明声明自洽，不能认证成交。原 ok、realPayloadVerified、签收和外部证据限制保持。原天枢 C18 卡另经 capital-policy-readout-v1 的只研究校验，未发现主卡实发交易的证据。本次没有添加卡、行情请求、通知或正式规则。
- 原行情 689009 的持仓归类建议涉及冻结范围，未改。存托凭证可卖规则待核。深市收盘前收参考差异需要原工作簿逐条匹配，只能回顾，不能回填盘中。没有把公开行情目录视为授权。

在 V6_BO 用 Node 22 运行 `node --test --test-concurrency=2 test/muse-p1a*.test.mjs` 及 `node scripts/sw-cache-version.js --check`。原测试补充合成边界，未使用真实账户或私有原始行情。回滚撤销本提交会恢复旧读取缺陷，不影响储存格式。
