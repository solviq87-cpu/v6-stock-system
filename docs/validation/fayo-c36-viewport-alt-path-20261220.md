# 加速批-审查：C36 双视口替代实测路径（2026-12-20）

只 #1149 本地源，未推送/未合并/未部署，零新增费用，
工作台未写仓库。C36 属 116，与剩余 307 交集 0：
本批销账 0、**剩余 307 不变**，签收 453/1229 新增 0，
116 真正完整 16 不变（C36 仍差最后一步，不假转）。

## 替代路径批量审查（非 Chromium 布局引擎）

| 路径 | 结论 |
|---|---|
| 本机 Chromium | Hatch WebGL 域策略拦启动（既有登记），不绕过 |
| Firefox/WebKit/wkhtml/WeasyPrint/Playwright | 本机均未安装（实查 which/模块）；下载外部引擎代码未经授权，不装 |
| jsdom/happy-dom 类 | 无布局，scrollWidth/clientWidth 恒 0；候选门须 >0 已拒，假证据进不了门 |
| 静态 CSS 审计 | 只能查风险，不能冒充实测（见下，结果干净） |
| **页面自测生产者（采纳）** | 正式页在用户真实浏览器自测落盘，实测发生在真实布局引擎 |

## 静态溢出审计（风险排查，非实测证据）

- `main/.shell/.search-inner` 均为 max-width 流式
  （1120/1280/720），非固定宽；viewport meta 齐；
  border-box 全局；网格 minmax(auto-fill) 流式；
  无 nowrap 规则。
- 表格 min-width 520（≤640 时 460）均在
  `.twrap{overflow-x:auto}` 滚动容器内（8 表全包裹）。
- 媒体查询 820（藏侧栏+移动操作条）/640 两档齐。
- 风险点：`html,body{overflow-x:hidden}` 会掩盖横向
  溢出，单看 scrollWidth 证据偏弱——自测生产者已
  用逐元素右缘扫描补强。

## 落地：页面自测生产者

- 新模块 `muse-c36-viewport-selfmeasure.mjs`：
  `measureViewport` 实测 width/clientWidth/scrollWidth
  + 逐元素 `getBoundingClientRect().right` 扫描
  （滚动容器内部豁免，防 .twrap 宽表格误报；
  offenders 逐项登记）；无布局（clientWidth=0）
  如实返回 null 不造证据。
- `mergeScreenEvidence` 按侧（手机≤820/桌面>820）
  保留最新，拒绝/模拟信封整包不合并（直连判定真源）。
- 正式页接线：加载 800ms 后自测 + resize 防抖复测，
  按侧落盘 `fayo.muse.c36Screens`，暴露
  `window.__FAYO_C36_SCREENS__` 只读面；存储失败
  如实 stored=false。
- 证据形状与 view3 候选门兼容（width/clientWidth/
  scrollWidth/measuredAt/overflow），专项实测喂门
  candidate=true、countsAsComplete 恒 false。

## 验证

- 新专项 6 项（无溢出/掩盖下抓溢出/滚动容器豁免/
  无布局 null/按侧合并+模拟拒绝/落盘回读喂门）
  + c36-closure + view3 合跑 **18/18 pass**。
- 架构门禁 13/13；正式页模块脚本 node --check 通过。
- 注入式假文档只验生产者逻辑，不冒充真实布局证据。

## 差最后一步（解除条件收窄为一次真实打开）

用户手机 + 桌面各打开正式页一次（并各点一次
深浅色/密度确保 theme/density 落盘），页面自动
落盘双侧实测；回读 `fayo.muse.c36Screens` 两侧
overflow=false 后同门复裁转完整，不重复开发。
未验：真实双视口数值、真机、盘中。
