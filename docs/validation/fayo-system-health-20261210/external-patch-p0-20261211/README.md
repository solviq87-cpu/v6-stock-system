# 原外部补丁P0独立增量修复

唯一原编号EXT-7616516675-P0，#168原审查7616516675/协调7616765472/本线接续7617076301，不新增专项分母。基线dev ead8b820；仅原multi-source-price-consensus及原行为回归，没有新模块/接口/缓存/依赖。外部ZIP当前不可取得，未宣称应用其原文、认证其SHA或执行其测试；按当前代码独立复现后修复。

## 实际行为

- 直接fuse入口的规范quote可选open/high/low/close允许缺省/null，已声明者须有限正数；high/low约束同一quote的price/open/close，单侧边界独立检查，等高低一字价合法。previousClose属前一交易日，不纳当日包络；不要求close等于price，不补造缺项。
- 直接fuse的volume/amount若声明须有限非负，合法0保持；不推断未知字段单位、不换算数量、不把零量推成停牌。
- 公共入口先检查每个原quote，再调用原projectProbe。被规范投影丢弃的OHLC/amount异常保留为原originalEvidenceVeto，不能投票；一家此类异常不污染另两家正常来源。原price-only公共适配不新增OHLC必填。
- **原公共probe的volume原本必填且非负有限，不是此次新增的可选字段**。该公共入口volume缺省/null/负值仍可使整包投影失败，本次保原合同；不能宣称所有异常均已逐源隔离。直接fuse可选volume与公共probe必填volume是两层既有合同，不混用。两个原边界已明确测试。
- 原证券/交易日/交易所/CNY/未复权/原时点/来源类别/接收时间/限流及停牌门禁不变，canTrade/canNotify/certifiedLive均不提升。未改正式策略、评分、账户、生产或发送。

## 真实验证

`node --test --test-reporter=tap V6_BO/tests/multi-source-price-consensus.test.js V6_BO/tests/public-quote-real-sample-20261110.test.js V6_BO/tests/fayo-d-quote-class-integrity.test.js V6_BO/tests/public-quote-probe.test.js V6_BO/tests/parallel-market.test.js V6_BO/tests/parallel-market-risk.test.js`

实际106/106、失败/取消/跳过0（after.tap.gz）。同一最终共识测试文件在原ead8实现的临时副本执行：59中45过/14失败，before.tap.gz；仅适配require绝对路径，无原源修改。包括反向高低、现价/开收盘越界、负量/额、字符串/无穷、规范投影丢失、合法null/零/跳空、一家异常两家正常、停牌以及原公共volume必填边界。合成控制不冒生产真实行情；原600519封存解析回归仅继承其既定历史单位/原时钟范围，不作全市证明。

`npm run check`、`node --check V6_BO/src/core/multi-source-price-consensus.js`及`git diff --check`通过；源/测试SHA与实际命令回执见receipt.json。独立只读复核97/97仅属其子集，不与106累加；最后新增两个公共volume合同控制后本线组合106全过，未删失败测试或放宽断言。

## 接续与正式验收条件

本线负责最小工程补丁与独立行为验证；原C统一集成负责稳定窗口后的准确组合完整CI/浏览器/覆盖及正常合并，A原独立反验，D既有界面与P2不改。原A1009/D1019冻结头不追加本改动，不取消其作业、不推进dev抢合。

状态只到代码完成/定向独立验证；本候选完整CI、正常合并、部署/供应商真实供数与全市场一致性未验，不拿#1020的15337绿灯代本候选或新组合。原P0并非5582→0或422资金缺数根因证明。P1由C/#1022接续，P2由D/#1019接续，本补丁不代三项同时结案。

集成验收应保持所有原有效控制，再核原高低/负量额及投影丢失14旧反例拒绝，price-only/null/合法零/一字价/跳空与停牌保持；实际source adapter合同及原接收身份不冲突，按准确最终SHA取得全部原必要门禁再正常合并。若后续调整公共volume必填合同，须独立评估全部原producer/消费者，不能借本P0静默放宽。

回滚仅撤原共识入口及对应测试增量，保留全部行情原件/记录/来源状态/账户/历史/通知。本增量无数据格式迁移或生产操作；新增费用0。
