# batch88 本地攒批统一收口（2026-12-19 晚）

基线远端 head `be2c31f0bc94e32f42391149d4676b4cdb3656e0`
（分支 `feat/muse-frontend-wiring-20261218`，草稿 PR #1149，
台账 #168）。本地攒 14 组真实业务闭环/离线缺陷统一测试审查、
单次推送，禁止小批；含 batch87 遗留 wave13 三文件
（source/test/doc）；未扩 research。不自报转完整、不改分布。

## 本批 14 组离线缺陷（原反例复跑，muse-batch88-offline-defects）

1. wave13 腾讯主力（`muse-source-wave13`）：字符串/布尔强转
   数值、垃圾 fetchTime 此前 usable → 原生有限数 + 时点域校验。
2. wave13 富途主力：布尔/字符串强转、拒绝信封、任意 truthy
   time、非交易时刻此前 usable → 信封 + HH:MM 交易时段校验。
3. wave13 涨速自算：负窗口、末点负价、同刻冲突样本此前
   产出涨速 → 窗口/样本域 + 同刻冲突整组拒绝。
4. wave13 板块/批量：对象 sectorCode、小数成分股数、小数
   总量/批大小、天文总量此前 usable → 代码形状 + 整数域。
5. 六形态证据（`muse-patterns6`）：手造 `{status:'ok'}` +
   域外指标（效率 99/离散负/量比负）此前转证据 → 须与
   computePatterns6 产物同形且指标在物理域内。
6. 数据分层（`muse-data-tiers`）：id='constructor' 原型链
   键取继承函数作 tier、counts 污染且可进研究白名单；
   异日实时（旧日 date + 新鲜 at）进盘中白名单 → 自有
   属性判定 + 实时异日拒绝。
7. 十四条件（`muse-fourteen-recheck`）：op='constructor'
   取继承函数判 hit、op='__proto__' 直接抛错、ok 非布尔
   被忽略 → 自有 op 白名单 + ok 非布尔降 unknown。
8. 模拟订单（`muse-core-order`）：qty/shares、price/
   limitPrice 别名冲突静默取一，mode='REAL' 大小写变体、
   realTrading=1 绕隔离门，数字型 code 强转 → 冲突整单
   conflict、真实标记非 false 拒绝、code 须字符串。
9. 雷达离线（`muse-radar-offline`）：间隔 >2 分钟价格翻倍
   产出涨速/反弹事件、量能末点远早于价格末点仍以当前
   时点报量能放大 → 相邻跳变 >50% 与间隔无关整组拒，
   量末点须在末点 2 分钟内。
10. 日线首根高低比：11 个日线模块（technical/returns/
    patterns6/radar/review-prices/candle/cost/gap/
    price-position/volatility/volume-structure）首根
    高低比 >2 因 prev=null 漏检报 ok → 首根亦检。
11. 代码归一（`muse-code-normalize`）：880 板块指数段
    显式 sh 此前 ok 生成个股 key → 与 399 同口径拒绝
    （裸码仍 unknown 不猜）。
12. 卡片证据展示（`muse-card-evidence-display`）：手造
    畸形展示对象字段非数组直接抛错、limit 负数截断
    口径错乱 → 畸形归一空列、limit 域校验。
13. 指标组补 batch78 物理校验：accumulation/aroon/cci/
    chaikin/ichimoku/keltner/money-flow/oscillators/
    parabolic/trend/ultimate/vortex 共 12 模块此前缺
    开盘跳变 >50%/高低比 >2 校验报 ok → 与核心日线
    模块同口径整组 invalid。
14. 指标组补 batch79 amount 校验：同 12 模块 amount
    均价出高低外、零量有额此前 ok → 整组 invalid。

## 三计数（分开，不混）

- 专项测试：本批新增原反例 14/14；指标组专项 36/36。
  本地全量（中央集成7统一攒批快照，含本批33文件）2245 pass/2246、fail 0、cancelled 0、skipped 1。基线 2188 pass/2189。本批由中央集成7单次推送 d814847 收口，未小批单推。
- 1229 分布：已签 453 + 代码完整等集成 362 + 还需继续
  开发 390 + 外部阻断 24 = 1229，本批不改桶、不自报
  转完整。
- 正式签收：453/1229，本批新增 0。

## 审查与未验

- API `gpt-5.6-sol` 整批单次小审查 416 tokens
  （prompt 140 + completion 276）：暂无明显漏网或过度
  拦截，提示补测空值/时区/原型污染并确认 880 拒绝口径；
  本批 880 仅显式市场时拒绝、裸码 unknown，如实登记。
- 未合并、未部署、不签收。真实回包逐卡、正式入口集成、
  真机双端、自然盘中、飞书实发、真实写闭环、干净环境
  CI 仍未验，外部项不冒充。wave13 待盘中验项（腾讯
  hsfundtab 延迟、富途境内限频、通达信扣分、扶摇 Key）
  不变。
- 并行线在写文件未纳入本批推送，不覆盖并行。
