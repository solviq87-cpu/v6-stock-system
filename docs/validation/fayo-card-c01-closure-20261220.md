# 40卡下一卡 C01 刷新与时点状态胶囊闭环（2026-12-20）

本地源只 #1149，未推送/未合并/未部署，剩余307不变，
转完整0，签收453/1229新增0，零新增费用，工作台未写仓库。

## 选卡依据
组装中7卡中 C02/C06/C07/C17 已有卡级闭环/组装，C01
14/27、缺12后端快照；原始规格（semantics-423）criteria
「交易日、行情时点、收件时间分列，切后台再返回不能刷新
旧时点」公开侧可全核，后端字段不伪造。

## 落地
- 新模块 `muse-card-c01-closure.mjs`：`createTimeCapsule`
  三时点分列（tradingDay/quoteAt/receivedAt，dateOrder
  quoteAt<=receivedAt、quoteAt 上海日=tradingDay 防串日、
  receivedAt 未来拒、拒绝/模拟标记接判定真源整包拒）；
  `markReturnedFromBackground` 切后台返回只标记并算
  quoteAgeMs，quoteAt/receivedAt 原值保留
  （backgroundNoRefresh）；`refreshTimeCapsule` 仅 quoteAt
  严格更新的新真实报价可刷新，旧/同/串日整包拒保留旧胶囊，
  不把返回时刻写成行情时点。`adjudicateC01` 齐备只判
  candidate-public，complete 恒 false。
- 顺修并行线重命名中间态一处导入（under-next-entry
  plan309Waves→plan308Waves，与其同文件调用一致）。

## 真实实跑（2026-12-20 01:08 CST，tradeDay 2026-12-18）
- 新浪三指数源原生时点逐只登记：上证15:43:57、深成/
  创业15:00:03（同日、时刻不一如实，不冒充同时刻），
  quoteAt 取最大值，receivedAt 为宿主收件时钟。
- 切后台返回状态机实跑：quoteAtPreserved/
  receivedAtPreserved 均 true，quoteAtRefreshed=false，
  status=candidate-public，missing=[]。

## 验证
C01 专项3 + C02 2 + C07/C17 6 合跑11/11 pass，含时序
倒置/串日/未来收件/后台刷新/模拟/旧同时点不刷新原反例。
架构门禁12/13，红项为并行线新模块
`muse-feishu-channel-config.mjs` 未接判定真源，非本批
引入，如实登记待其线修复，不冒充全绿。

## 差最后一步/外部
/api/state 与 /api/diag 后端快照时点字段登录真实回包
逐字段核对 + 中央裁决；真机切后台/返回实测、盘中未验。
C01 不单独减少307，销账以中央台账为准。
