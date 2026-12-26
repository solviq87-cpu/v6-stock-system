# 加速批滚动裁决：EV14 形状硬化 + C36 页面实测（2026-12-20）

范围：116 的 EV14/C36。只 #1149 本地源，未推送/未合并/
未部署、零新增费用、工作台未写仓库。116 与剩余 307
交集 0，本批不改变剩余 **307**，签收 453/1229 新增 0。
承接中央 view3 裁决（C01 已转完整，116 complete 15；
EV14/C36 暂缓并登记解除条件）。

## EV14：解除条件①②落地，转真正完整（116 complete 15→16）

- ①形状硬化：`buildEv14Presentation` 的 missingItems
  改规格提取器认的字符串形态（`id：need`），对象明细
  移 `missingItemDetails` 保留；候选门新增三重校验——
  字符串形态（对象数组原反例不候选）、明细逐项与
  字符串对账、喂 `extractEV14` 须 state=ready。
  实跑：89 条字符串、extractEV14 ready、missingItems
  89 条、呈现 HTML 4513 字节。
- ②页面错误上下文生产者 + 正式页实呈现：新增
  `buildEv14PageContext(audit)` 由正式页本次 116 审计
  items 派生五要素（只收 state≠ready，全 ready/空审计
  返回 null 不造缺项）；`renderEv14Html` 全转义呈现。
  正式页 `muse-live.html` 审计区已接：每次
  `runP1aAudit` 在闭环行后渲染 EV14 五要素缺项清单，
  `window.__FAYO_P1A_AUDIT__.ev14` 登记条数与提取器
  状态。页面脚本 node --check 通过。
- 裁决条件（每次运行须满足，否则回落）：呈现须由
  页面审计/解除包真实条目派生、extractEV14 ready、
  明细对账平；恒 adapter-mapped、countsAsReal=false，
  不冒充后端回包/签收。浏览器 DOM 实测与真机另计
  （本机 Chromium 被 Hatch WebGL 域策略拦启动，未绕过；
  呈现函数转义与结构已专项实测）。

## C36：density 页面控件落地，仍差双视口实测，不转完整

- 正式页此前只有 theme 落盘、无 density 控件。本批补
  「密度」按钮：compact/comfortable/spacious 三档循环，
  落盘 `fayo.muse.density`、恢复只认枚举值、按钮文案
  显示当前档，恒本机不声称云同步。与 view3 候选门
  `readLocalPrefs` 双键口径对齐。
- 双视口实测未完成：本机 Chromium 启动被 Hatch WebGL
  域策略拒绝（`Hatch WebGL domain policy is required`），
  无其他布局引擎；scrollWidth/clientWidth 无法诚实
  实测，不以静态审计冒充实测。C36 维持差最后一步，
  解除只差：真实浏览器/真机手机+桌面双视口实测
  （scrollWidth<=clientWidth+measuredAt）+ theme/density
  落盘回读证据，材料一到同门复裁，不重复开发。

## 验证

- view3 专项 7/7（含新增 EV14 形状硬化原反例、页面
  上下文+呈现转义两项永久回归）。
- 架构门禁 + integrationNext9 合跑 15/15 pass。
- 正式页模块脚本语法检查通过。

## 计数与未验

- 116 真正完整 15→16（新增 EV14）；C36 差最后一步。
- 剩余 **307 不变**，签收 453/1229 新增 0。
- 未验另计：EV14/C36 浏览器 DOM 与真机双视口、盘中、
  授权明示、C01 后端快照字段。
