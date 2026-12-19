# 40卡下一卡 C36 外观与本机偏好闭环（2026-12-20）

本地源只 #1149，未推送/未合并/未部署，剩余309不变，
转完整0，签收453/1229新增0。

## 选卡依据
C36 为18契约卡中唯一全本机卡，契约2/2（theme/syncClaim）；
原note另含不同屏幕适配，故契约满≠真正完整。

## 落地
- 新模块 `muse-card-c36-closure.mjs` `adjudicateC36`：
  存储可读+stored light/dark（非法值只标page-default-dark
  不冒充已存偏好）+页面实际应用主题一致+手机(≤820)与
  桌面(>820)两视口overflow=false证据齐备，才
  candidate-local-complete；syncClaim恒false不声称云同步；
  存储抛错/应用不一致/溢出/缺视口均last-step逐项列缺。
  countsAsReal=false、responseVerified=false。
- 页面现状核对：muse-live.html btnTheme切换light类并写
  localStorage fayo.muse.theme，加载时读回应用，写失败
  toast提示；与裁决口径一致。

## 验证
专项4 + contract18 5 + card18-public-expand 3 合跑12/12 pass。
反例：无视口证据、存储抛错、非法blue、应用不一致、
手机溢出、空输入均不假绿。

## 差最后一步/外部
真实页面双视口（手机真机+桌面）无溢出实测证据 +
中央裁决；齐备后C36转真正完整（40卡口径，不减少309，
C36不在326销账队列单独计数以中央台账为准）。

> 历史标注（2026-12-20 扫改）：本文 308/309 为写作时点历史记录，保留原值不改历史事实；现行剩余307（中央台账§16：FD025 309→308、C31 308→307），不得以本文 308/309 作现行分母。
