# 原16/17/22：日线风险与缩量支撑的原谓词研究

单股600000、2026-06-05至11-30的原120根腾讯未复权日线；收件后数学重建，**不是历史当时可知决策、竞价或分钟回放**。原knownAt统一保留1796043917596，未倒填各历史日。研究沿[共享#168](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7618526629)，不新增策略。

原完整函数实际运行，再选择6个既有命名输出；原全局不足门禁、默认阈值与所有未命中/不足均保留。旧5个目标定义未重算，旧600个五期限价格变化标签按原公开文件SHA复用，没有重新计算收益或标签。600标签中可用561、未成熟39；6×120是720个谓词状态，不能算720个独立市场样本。

|原谓词|matched|not_matched|资料/前缀不足|T+5匹配后可用标签|匹配后T+5均值%|反向T+5观察案例数（最多3）|
|---|---:|---:|---:|---:|---:|---:|
|乌云盖顶|2|114|4|2|0.175137|1|
|上涨后射击之星|3|111|6|3|0.684492|3|
|原试盘标签：上影放量|0|101|19|0|样本无/未成熟|0|
|20日低点放量破位|0|100|20|0|样本无/未成熟|0|
|放量长阴|0|100|20|0|样本无/未成熟|0|
|缩量支撑企稳候选|3|97|20|3|-0.405969|2|

正数表示后续收盘价上涨，负数表示下跌，均不是可成交收益。风险形态匹配后上涨只是反向价格观察，不能据此认证策略预测错误；未匹配也不等正式拒绝或正确拒绝。独立/总体优势、因果、市场状态、交易费用及真实生存能力均未认证。

全部五期限、三类状态、均值/中位数/最小最大/上下平计数和不成熟分母在result中；稀少或零匹配照实保留，不降低阈值凑样本。以下例子按原日期排序取首3个T+5反向观察，没有事后挑最好/最差。

**乌云盖顶**：2026-08-25，T+5价格变化 2.973568%

**上涨后射击之星**：2026-09-03，T+5价格变化 0.862999%；2026-11-02，T+5价格变化 0.397614%；2026-11-04，T+5价格变化 0.792864%

**原试盘标签：上影放量**：没有满足预声明方向/成熟条件的案例；不虚构失败。

**20日低点放量破位**：没有满足预声明方向/成熟条件的案例；不虚构失败。

**放量长阴**：没有满足预声明方向/成熟条件的案例；不虚构失败。

**缩量支撑企稳候选**：2026-07-09，T+5价格变化 -1.447661%；2026-08-13，T+5价格变化 -0.762527%

## 定义、门禁与证据边界

- **darkCloud**：original candle whole function minimum5; prior up body/range>.5,current open>prior close,current down body/range>.5,current close<prior body midpoint
- **shootingStar**：original detectPatterns whole gate min3; rule min7, prior up context; body/range<=.35, upper>=max(2body,.001),lower<=max(body,.001)
- **volumeUpperShadow**：original volPricePattern whole min20; current-volume/inclusive20mean>=1.5,upper/high*100>=2,close<high*.995
- **breakdown**：original detectPatterns min21,prior20volume>0; close<prior20low,volume>=1.5*prior20mean
- **heavy**：original min21/volume>0,close<=prevClose*.97,close<open,volume>=2*prior20mean
- **support**：original min21,ATR14>0/prior20volume>0,high20-close>=2ATR14,RSI14 in[30,55],volume<=.7prior20mean,low>=.96low10,close>open

“试盘”仅是原函数的上影放量标签；原why中的主力意图文字不作为研究结论发布。同OHLCV是一份证据族，不把重叠谓词当多份独立证据。

early-opportunity的gap_fade/failed_breakout需要原明确closed/fresh/当日时点；本档案不满足，单列不可评，不补闭合旗标、fresh或历史收件时间。资金背离、竞价失败、分钟路径、天地板、历史name/ST/涨跌停/可成交性也未认证。

QS#1017固定head b69d00802ce7bd4252337aaf272c0163e774e1da仍为open/draft资料，其[量价研究](https://github.com/solviq87-cpu/v6-stock-system/blob/b69d00802ce7bd4252337aaf272c0163e774e1da/docs/research/qs-price-volume-20261211/RESULTS.md)、[价格分布](https://github.com/solviq87-cpu/v6-stock-system/blob/b69d00802ce7bd4252337aaf272c0163e774e1da/docs/research/qs-price-distribution-20261211/RESULTS.md)直接引用，不冒已合并，不重算其相关/分布。

## 实际执行与只读复核

原Node组退出0、wholechild 0.114380秒、退出后wait4 RSS 41908 KiB；独立Fraction核验状态differences-preserved，差异39。精确谓词不容差；统计数值预声明绝对1e-10+相对1e-12，差异保留不调阈值。

内核禁网/负控制后执行，Node old-space256MiB、Python地址空间256MiB；各child15秒外层/CPU5秒/core0。未执行真实采集、模型训练、正式策略升级、账户、通知或生产操作，无新增费用。正式成熟效果样本0。所有原stdout/stderr、工具、源码/旧manifest身份、真实退出与错误在plan/result/run-receipt保留。

```bash
python V6_BO/docs/validation/digital-twin-20261211/risk-pattern-window.py --check baseline
```

此check仅核哈希/Git源/原stdout/旧600标签来源/已保存独立回执/中文一致，不执行Node或独立算术，不重新生成市场结果。本地Git不代远端永久保存或生产验收；原C/QS/D/A/OPS责任不变。
