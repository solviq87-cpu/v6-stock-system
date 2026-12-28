# 02 闭环 A 组组装裁决（FD024/FD138/REPORT03/FD048，2026-12-19）

> 本地源 `~/workspace/fayo-frontend-wiring-src`，只 #1149，
> 未推送、未合并、未部署、零新增费用。绑定四号不换任务：
> 组装已有供数+接线+证据逐号裁决。进度口径：真正完整 /
> 差最后一步及具体缺什么 / 326 剩余，不以完成次数计进度。

## 组装实跑（正式入口单链）

供数：已归档 2026-12-18 真实收盘样本
`batch71-line08-sample-20261219.json`（新浪/腾讯双源：三指数
上证 3619.74 / 深证成指 10722.548 / 创业板指 2338.389；
600000 日K 三根，12-18 量 49,476,486 股、额
516,867,852 元 reported）。经
`createLiveEntryMount → injectRealPayloads(/api/state,
/api/kline) → dispatchLive` 逐号判定；空供数与未知角色
反例同跑。永久回归 `V6_BO/test/muse-02-a-group-closeout.test.mjs`
3 项，与 02 全量实跑 + p3bc21 生产者合跑 **11/11 pass**。
注：今晚实时取数复跑免费源超时未取得新样本，不重复打源，
以已归档真实样本为准（如实标注，非盘中、非后端回包）。

## 本批补齐的组装断点（自主可解，已修）

注入整表真实载荷后，REPORT03 此前由 partial 变
missing（载荷无 cardsTotal 等字段）/ rejected（指数行
epoch `at` 触信封日期校验），本地注册表复算证据被整表
覆盖丢失。已修 hub 派发（`muse-integration-hub.mjs`）：
本地复算编号（REPORT01/03）载荷未带其字段且信封未拒绝
时走生产者复算；显式带字段仍按载荷判定（自报查满不
掩盖），拒绝信封不绕过。修复后注入态 REPORT03 回到
partial（34/40，未查 6），与空载荷口径一致。

## 逐号裁决

| 编号 | 组装后状态 | 真正完整？ | 差最后一步（具体缺什么） |
|---|---|---|---|
| FD024 `/api/kline rows[].volume`（C06） | 真实样本 **consumed**，空供数 missing 反例成立，`ok=false`、`responseVerified=false` | 否 | ①后端 `/api/kline` 登录真实回包逐行核量单位（股/手定版+`volumeUnit`）——现供数是免费源 adapter-mapped，producer 明示「后端供量额原始值与单位」；②中央裁决登记转档（各线不自报）。两步齐即可转完整，无其他开发缺口 |
| FD138 `/api/state dashboard.indices[]`（C01/C02/C17/C38） | 真实三指数 **consumed**，空供数 missing，`ok=false`、`responseVerified=false` | 否 | ①后端 `/api/state` 登录真实回包指数原始行（key/name/price/prevClose/date/量额单位）逐行核对——producer 明示「后端供指数原始行」；②中央裁决登记。开发/接线/反例已齐 |
| REPORT03 全部卡片逐项验收清单 | 本地注册表复算 **partial**：40 卡有证据 34、未查 6（C20 策略竞争、C21 AI研究与因子、C26 数据采集与研究证据、C34 受控源码、C35 发布收件箱、C36 外观与本机偏好，均为无字段契约/note 证据卡），`responseVerifiedCards=0` | 否 | ①6 卡字段契约/note 证据（主工程补契约，开发侧不可自创字段冒充证据）；②40 卡登录真实回包逐卡验收（responseVerified 0/40）；③中央裁决。组装断点已修，剩余全是证据真源 |
| FD048 `/api/lock/status role`（C13/C33） | 注入行情后 **missing**（lock/status 无回包不填零）；空载荷 view 会话投影曾 consumed——那是会话角色投影非后端真值，不计；未知角色不 consumed | 否 | ①后端 `/api/lock/status` 登录真实回包 `role` 真值（edit/view/null）与会话角色一致性核对——producer 明示「后端供 role 真值」；②中央裁决。接线/判定/反例已齐 |

## 汇总（按新机制口径）

- **真正完整：0/4**。四号均未转完整，不虚报。
- **差最后一步：4/4**，且最后一步全部是外部真源+中央
  裁决，无自主开发缺口：FD024/FD138/FD048 各差一份
  对应路由登录真实回包；REPORT03 差 6 卡契约证据+
  40 卡真实回包逐卡。四号共同最后一步含中央裁决登记
  （19 号组装裁决更新台账），本线不自报转档。
- **326 剩余：326 项**（转完整 0，正式签收 453/1229
  新增 0）。本批价值是把 A 组从「局部 consumed/partial」
  组装到「只差外部真源一步」并修掉注入态证据丢失断点，
  剩余数未减少如实报。
- 外部条件单独记录：登录真实回包（四号共同）、6 卡
  契约（主工程）、中央裁决；不阻塞其他编号开发。
- 未验：盘中新鲜度、真机、飞书、写闭环、全量回归与
  CI（中央攒批）。待中央统一攒批推送 #1149。
