# A29 / L25 原工程闭环交接

源基线：`1cbcb3bdf414601af8b6e24062bdbd34b3b5a5ac`。代码与测试已冻结，详细 files / scope / remaining / 精确 testPath+title 见 `sentiment-finance-review.json`。不登记本地 CI 编号。

## 原编号结论

- A29：原本地情绪规则工作流已接到原 journal/replay/双端共用 UI，真实市场情绪及外部 alphaear 仍未启用/认证；待精确候选 CI 可登记本地工程机制。
- L25：实际原 bytes/receipt → 原 worker/cache → 决策中心、选股条件消费者、原 server 后台增量 SSE 回调全部验证；待精确候选 CI 可登记原工程机制。隔离供数不是市场事实认证，不另加生产/自然日门槛。

## 最终验证

- 财报原消费者：102/102，失败 0，跳过 0。
- 新闻/回放/UI 原消费者：152/152，失败 0，跳过 0。
- 新财报链：6/6。旧 main-thread cache 负对照 6/6 失败；旧新闻 projection 负对照 4/4 失败。
- 10 股一次 cached GET 75 个独立 lstat，20 次同输入新 worker 0；另股新增回执仅该股增加 1 次 worker。
- 无新前端依赖。无外部传输、账户交易、生产调度或权限变更。

## 重要机制

财报原 fd 的 dev/ino/mode/nlink/size/mtimeNs/ctimeNs 通过实际哈希校验后绑定给 worker，parent 等 worker 真正退出后再核对；元数据只做失效提示，未替代原 SHA256 和解析一致性校验。修订期间旧分数不可读。

新闻 counts 仅按已分组文本；无法分组记录单列。未知不是中性，撤稿/修订冲突留痕，先前截点不因晚到修订重写。规则判断不等于市场情绪。

## 协同

`research-interaction-workbench.js` 的 newsAttention 三处胶水由 knowledge_failure 统一编辑。root 负责共同配置、发布文档、版本和精确 CI 引用。
