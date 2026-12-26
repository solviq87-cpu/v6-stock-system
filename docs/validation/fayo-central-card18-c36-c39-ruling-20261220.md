# 加速批中央滚动裁决：card18 candidate-local C36/C39（2026-12-20）

范围：待供数18卡批量闭环 candidate-local 2卡
（fayo-card18-batch-closure-20261220.md，valued 33/99、
candidate-local C36 2/2 + C39 5/5、last-step 16卡）。
只 #1149 本地源，未推送/未合并/未部署、零新增费用、
工作台未写仓库。中央独立复跑 card18-batch-closure +
card-c36-closure + card18-public-expand 10/10 pass；
c36-viewport-selfmeasure + 116-view3 + card-local-records
+ card-contract18 23/23 pass。

## 裁决：2卡均不转真正完整，销账0，剩余307不变

candidate-local 的定义即「契约字段全 valued 且本机/公开
来源、complete=false 待中央裁决」，字段有值只证明形状，
不证明语义真值。逐卡核对原规格后，两卡均未满足转完整
前提（对照 REVIEW02-05 / C05 先例：规格字段全供齐 +
市场事实第二源交叉；本批两卡缺的正是规格内语义本身）。

- **C36 外观与本机偏好 不转完整（40卡/116 口径，
  不在307销账队列）**：contract18 仅 theme/syncClaim
  2字段，valued 2/2 属实，但原规格另含不同屏幕适配，
  116 口径另须 density/cloudSyncClaimed。density 页面
  控件已落地（EV14/C36 批裁决），双视口自测机制已建
  （muse-c36-viewport-selfmeasure，正式页挂载，无布局时
  如实 null 不造证据），但真实浏览器/真机手机+桌面
  双视口实测（scrollWidth<=clientWidth + measuredAt）
  与 theme/density 落盘回读证据仍未到账。维持差最后
  一步，材料一到同门复裁，不重复开发。
- **C39 投资助手 不转完整、不销账（在307内，
  与 §18 C1五号裁决一致，不重复计数）**：5/5 valued
  为对象类型齐备，语义逐项不成立——preferences 实供
  {theme, syncClaim} 是 C36 外观偏好冒充投资助手偏好；
  deliveryReadiness 为飞书挂载状态且恒 not_sent，非
  真实投递就绪/回执；runtime 为页面运行模式；
  historyCoverage/items 为本机历史归档分区清单，非
  助手历史。页面空态实跑仅 3/5，5/5 依赖本机记录
  输入。解除条件不变：后端 preferences/delivery/
  history 三回包，或真实用户偏好落盘回读 + 真实助手
  历史分页 + 真实投递回执（飞书未实发恒 not_sent
  另计）。

## 批量计数

- 本批新增验收：candidate-local 2卡逐卡裁决完成；
  转真正完整 0，正式销账 0。
- 剩余 **307 不变**，签收 453/1229 新增 0，
  responseVerified 0/40，countsAsReal=false。
- card18 其余 16卡 last-step 维持：login-backend
  47字段 + explicit-write-owner 19字段，公开/本机
  可供缺口 0，条件到账同链复跑逐项销。
- 未验另计：C36 真机双视口、C39 后端三回包/真实
  投递、盘中、授权明示。台账 §20 登记。
