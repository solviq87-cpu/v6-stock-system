# 40卡逐卡核验接 card tiers 集成（2026-12-19）

分支 `feat/muse-frontend-wiring-20261218` / PR #1149，未合并、未部署、不签收。

## 缺口（实测确认）

- `muse-card-wiring-tiers.mjs`（简单5/中等17/复杂17/本地1）此前只有
  专项测试引用，未接任何页面；候选页 FD 逐卡校验
  （simulateContract/validateBoundCard）不显示层级与阻断，两边口径
  互不可见。候选页文案还停在旧口径「23 卡有绑定、17 卡为 0」。

## 本轮接线

- 新增桥接模块 `V6_BO/public/nova/muse-card-tier-verify.mjs`：
  `verifyCardWithTier(cardId, payloadByRoute, ctx)` 把分级
  （classifyCard）、逐卡契约校验（validateCardPayload）、路由计划
  （planCardQuery 角色/写/缺参 skipped）接成单一入口；
  `verifyAllCardsWithTier` 做 40 卡批量核验；
  `summarizeTierVerify` 给页面一行摘要。
- 候选页 `muse-candidate.html` FD 逐卡校验区已接：普通分支与
  无证据卡早返回分支都追加分级核验摘要（角色取服务端会话
  sessionRole，未登录按 view）；区文案更新为现口径
  （简单5/中等17/复杂17/本地1，契约22/note12/无证据6，
  268 唯一契约绑定/105 路由）。

## 口径铁律

- 离线核验封顶 partial，`responseVerified` 恒 false，不计签收。
- 复杂 17 卡载荷再全也 `blocked-no-contract`；本地 C36
  `local-only` 贴载荷不计；中等卡因无字段路由封顶
  `partial-wiring`；只有简单卡全路由未 skipped + 全字段 ok
  才 `wiring-complete-offline`（仍非真实回包验收）。
- 角色/写/缺参 skipped 路由即使贴了载荷也只登记
  `payloadNotCountedRoutes`，不计接线完成（如 C18 查看者、
  C13 lock 写路由）。
- note 字段只记名不记值（C14 ticket/otpToken 值不出现在结果）；
  卡外路由列 `extraRoutes` 忽略，防串卡拼凑；拒绝载荷判 rejected。

## 实测

- 40 卡空载荷批量核验：missing 22 / blocked-no-contract 17 /
  local-only 1，wiringCompleteOffline 0，responseVerified 0/40。
- C05 全字段载荷 → wiring-complete-offline（ok 5/5）；
  C18 查看者贴全载荷 → partial-wiring（skipped-role 不计），
  编辑角色 → wiring-complete-offline；C04 note 全见仍 blocked。
- 专项 3/3；连同 tiers/evidence/closure-batch3/4/5/
  wiring-cards/batch76-candidate-hub 回归 33/33；
  候选页模块脚本 `node --check` 通过。

## 分开统计与剩余

- 实际功能 partial；真实回包逐卡、正式入口、真机、盘中、
  飞书、写闭环未验。真实签收新增 0。
- 剩余：复杂 17 卡契约、73 条无字段路由、37 条 pending 路由、
  中等 17 卡阻断，均待主工程契约与真实回包。
- 本轮未调用付费 API（纯本地接线与实测）。
