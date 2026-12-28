# 40卡下一卡 C38 机会雷达与异动盯盘闭环（2026-12-20）

本地源只 #1149，未推送/未合并/未部署，剩余307不变，
转完整0，签收453/1229新增0，零新增费用，工作台未写仓库。

## 选卡依据
组装中7卡中 C01/C02/C06/C07/C17 已有卡级闭环/组装，
C03 七池已有成员级公开证据，C38（16/28）为组装中唯一
无卡级闭环者。原始规格（semantics-423 C38）：
receiverId/enabled/triggers/subscriptionId 必填，
checks=distinctIds，标题「雷达接收与异动订阅区分。
目标身份、启用状态和支持的触发条件必须可回读」。

## 落地
- 新模块 `muse-card-c38-closure.mjs`：
  `createC38Config` 接收器/订阅双身份严格区分（同 id
  整包拒 distinctIds）、enabled 严格布尔、triggers 只认
  本地支持词表（first-seal/broken-board/strong-pool-entry，
  未知/重复触发拒，不静默接受）、watch limit 契约20、
  代码锚定六位互异、名称必填、空订阅不冒充盯盘正常；
  `saveC38Config/readbackC38Config` 配置写入本地 store
  后回读，身份/启用/触发/盯盘代码逐项+FNV 指纹一致才
  算可回读，篡改任一检出；`adjudicateC38` 雷达事件类型
  须在接收器支持触发内、时点上海日=交易日不串日不未来、
  空事件不等于雷达正常（last-step）、回读未验证不候选；
  condition 缺失逐只计数登记后端缺口不冒充。齐备只判
  candidate-public，complete 恒 false。
- 本地身份显式 `local-` 前缀，不冒充后端接收器；本地
  触发词表不冒充后端支持集。

## 真实实跑（2026-12-20 01:16 CST，tradeDay 2026-12-18）
- 东财涨停池首封事件+炸板池事件共雷达事件 67 条
  （type/at/code/name 逐行，首封时点为事件时点），
  poolErrors=[]。
- 盯盘取涨停池前3只真实成员（002045 国光电器、
  002583 海能达、002660 茂硕电源），新浪报价逐只核
  名称与交易日一致；condition 3/3 缺失如实登记。
- 配置写入→回读一致（指纹 cda96fe8），
  status=candidate-public，missing=[]。
- 实跑期间并行线重命名中间态一处语法红
  （muse-309-asset-graph），其线自愈后复跑通过，
  非本批引入。

## 验证
C38 专项4 + C01 3 + C02 2 合跑9/9 pass，含同id/未知
触发/重复触发/非布尔启用/模拟/回读篡改四类/空事件/
不支持事件类型/串日/超limit/串码/重复码原反例。
架构门禁11/13，2红为并行线新模块
（muse-market-scheduling 弱ok判定、
muse-43-four-conditions-collection 未接判定真源），
非本批引入，如实登记待其线修复，不冒充全绿。

## 差最后一步/外部
/api/opportunity-radar/receiver status/revision/focus/
minimumPriority 与 watch condition 登录真实回包逐字段
核对、后端触发词表定版 + 中央裁决；盘中自然异动、
真机未验。C38 不单独减少307，销账以中央台账为准。
