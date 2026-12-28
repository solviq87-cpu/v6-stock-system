# 中央裁决 116 view3（C01/C36/EV14，2026-12-20）

范围：116 视图三号。只 #1149 本地源，未推送/未合并/
未部署、零新增费用、工作台未写仓库。116 与剩余 307
交集 0，本裁决不改变剩余 **307**，签收 453/1229 新增 0。
材料包：fayo-116-view3-packet-20261220.md，候选 C01/EV14，
C36 差最后一步。中央独立复跑 view3 专项 5/5 pass，
另行探针核规格提取器与生产者形状（见下）。

## 裁决：分拆——C01 选 A 转完整，EV14/C36 暂缓

### 选 A（有条件）转真正完整：C01

116 complete 14→15。依据：C01 规格（semantics-423）
为 done-view 视图语义——tradingDay/quoteAt/receivedAt/
returnedFromBackground 四字段 + dateOrder/background
NoRefresh 两检查，真值在本机胶囊状态机，不等后端。
真实实跑新浪三指数原生时点 15:43:57/15:00:03/
15:00:03（2026-12-18）建胶囊、切后台返回旧时点
原值保留，第二源腾讯同交易日时点交叉（差 30 分钟，
门限 1 小时登记）。与 C02/C05 等先例同口径：
真实生产 + 第二源交叉 + 语义门全过。

条件（每次运行须全满足，否则回落 last-step）：
1. 胶囊须由状态机生产（createTimeCapsule +
   markReturnedFromBackground 回执，返回前后
   quoteAt/receivedAt 逐值相等）；手填
   quoteAtPreserved/receivedAtPreserved 布尔不算
   证据——候选门现只查自报标记，生产回执为
   本裁决强制条件，门硬化前以回执登记为准。
2. 第二源同交易日交叉、时点差 ≤1 小时登记；
   串日/未实演切后台/模拟信封不候选。
3. 恒标注 adapter-mapped、countsAsReal=false；
   /api/state、/api/diag 后端快照时点字段登录
   回包另计，不冒充；状态机切后台 ≠ 真机切后台，
   真机实测另计。
4. 已知形状不一致登记：runC01Closure 输出
   quoteAt/receivedAt 为 ISO 串，候选门收 epoch
   胶囊，两形状须在下一批统一（门收胶囊或生产者
   附 epoch 原值），统一前以胶囊原值供门。

### 暂缓：EV14（候选门与规格提取器形状不符）

本批五要素内容属实（89 条逐项派生、总数对账），
但中央探针实证：呈现 missingItems 为对象数组，
116 规格提取器 extractEV14 只认字符串数组，
喂入后 state=missing、missingItems=null——候选门
通过 ≠ 规格判定通过，与 C1 提取器形状错位同类，
不得按候选门自报转完整。另标题语义为「页面呈现」，
解除包口径须页面错误上下文生产者，本呈现派生自
内部解除清单且页面实呈现未验（正式入口无此呈现
渲染）。解除条件：①missingItems 改字符串形态
（id+need，明细另字段保留）并喂 extractEV14
实跑 ready；②页面错误上下文生产者供给或正式
入口实呈现证据。硬化后同材料复裁，不重复开发。
既有 produceEV14（字符串形态+取数证据门）可复用
对齐形状。

### 暂缓：C36（维持差最后一步）

本机无真实页面 storage 与双视口实测，实跑如实
不候选，口径正确。解除：真实页面 theme/density
落盘回读 + 手机/桌面双视口实测
（scrollWidth<=clientWidth+measuredAt）+ 复裁。

## 计数与未验

- 116 真正完整 14→15（新增 C01）；EV14 候选保留
  待硬化，C36 差最后一步。
- 剩余 **307 不变**，签收 453/1229 新增 0。
- 未验另计：C01 后端快照字段/真机切后台、EV14
  页面实呈现、C36 真机双视口、盘中、授权明示。
