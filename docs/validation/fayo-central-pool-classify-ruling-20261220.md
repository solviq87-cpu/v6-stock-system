# 中央裁决：POOL 分类方案选 C 并落地（2026-12-20）

只 #1149 本地源，未推送/未合并/未部署，不介入 #1148，
零新增费用，工作台未写仓库。剩余 **307** 不变
（116 与 307 交集 0），转完整 0，签收 453/1229 新增 0。

## 裁决

选 **C 提取层短路**。A（改映射 not-run）有假 partial
风险须附加硬化；B（gate 窄豁免 locked）触判定真源面
最大且直供 locked 满供可假 partial；D 不修持续把
权限未请求误报数据拒绝、missing 信息丢失。C 不改
gate/规格真源，风险最小。

## 落地

`muse-p1a-closeout.mjs` `extractBySpec423`：池行
`state='forbidden'` 时短路返回 `state=missing`、
`permission='edit-session-required'`、
`missing=[denominator,count,items]`、
`externalRemaining=本人edit会话poolBoard行+逐池同日分母`、
`reason=permission-blocked-not-data-rejected`，不进
dispatch423。poolBoard 与 poolBoardRows 两路径同短路。

## 实测（2026-12-18 基线）

- view/null 六池 POOL05/06/07/20/21/22 全
  missing+permission，missing 三字段逐号恢复。
- edit 六池行为不变 missing 三字段（不触发短路）。
- 直供 locked 全字段仍 rejected；locked+claimedZeroHit
  仍 rejected；模拟信封仍 rejected。
- poolBoardRows 注入 forbidden+rows+宿主分母：
  missing+permission，不 partial。
- 审计 view missing108/rejected6 → missing114/rejected0，
  与 edit 一致；闭环六池仍 incomplete，未登记外部类。

## 专项

pool-rejected6 6/6、classify-fix-packet 7/7、
closure116 4/4、architecture-convergence 13/13 pass；
public-supply103 已同步（历史 missing103 分类表不扩容，
六池单独对账；夹具补连板网题材源、REVIEW06
caliber=theme，C2 missing109→95、C3 missing98），
与 public31/internal-truth-unlock 合跑 28/28 pass。
专项期望已同步 rejected6→missing6，未放宽判定。

差最后一步：本人 edit 会话 poolBoard 行+逐池同日分母
真解锁；盘中/真机未验。countsAsReal=false。

## 中央复核硬化（同日）

短路收窄为 editOnly 池 + 非 edit 角色 + 路由来源非
模拟/拒绝三条件齐备。新增反例实测：edit 角色注入
forbidden、非 editOnly 池（POOL02）伪造 forbidden、
模拟路由表下 forbidden 均落回 locked 由 gate
rejected，不洗成权限缺失/ready/partial；view/null
六池 missing+permission、直供 locked rejected、
注入 forbidden+rows+分母 missing 不 partial 均不变。
116 状态：审计 rejected6→missing6（missing114/
partial2 与 edit 一致），闭环六池仍 incomplete，
真正完整新增0、差最后一步（edit 会话真解锁）不变、
外部58不变，剩余307不变（交集0），签收新增0。
