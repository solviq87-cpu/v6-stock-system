# 模块6 40卡18契约99字段公开供数扩（2026-12-20）

本地源 `~/workspace/fayo-frontend-wiring-src`，只 #1149，
未推送、未合并、未部署、不签收，零新增费用。剩余 309
不变（本批转完整 0，签收 453/1229 新增 0）。

## 落地

- 新模块 `V6_BO/public/nova/muse-card18-public-expand.mjs`：
  `supplyCard18Expanded(input)` 在原 `supplyCard18Public`
  6/99 基础上扩供三类：①公开市场事实（巨潮公告组
  C19 symbol/asOf/items/retrievalCoverage、板块榜
  C26 public-sectors、广度）②本机真值（模拟账
  C10/C27/C28、回测记录 C22、本机扫描 C31、偏好/历史
  C39、agent 本机状态 C21/C32、策略注册表 C20、
  strategy36 目录 C29、观察/归档 C26）③自算派生
  （C30 regime 广度涨占比公式明示、C26 relations
  板块→领涨、C21 missingFactors 全集差）。
- 不供（真值/写路由不冒充）：C14 全部、C34 授权、
  C35 发布、C29 observe、C26 accepted/imported、
  C20 research status、C21 factors 写、C22/C30 taskId、
  C31 verifiedLive/history-refresh、riskLevel。
- 防假绿：每组须来源+时点（5 分钟时钟偏差容忍、远
  未来拒）、数组非空行形合法、公告串股整组不供、
  模拟标记（simulated/mock/demo/sampleData 行内）
  整组不供、拒绝信封经判定真源不计；空供数仅 C36
  本机 2/99。`complete:false` 被判定真源误杀已改
  `coverageComplete`。responseVerified 恒 false，
  supplyCaliber 逐路由标注 adapter-mapped/local/
  self-calculated，不冒充后端回包。
- 正式页接线：muse-live.html 18卡证据行改用扩供
  （页面真有输入：选中股+可信交易日+本机主题，
  页面内即得 C04 code/date、C26 观察状态、C36）；
  其余组无真源输入时不供、逐项列缺。

## 真实取数证据（2026-12-20 凌晨实跑）

- 巨潮 600000 公告 5 行（首行《…2026年第二期绿色
  金融债券发行完毕的公告》）；新浪 hs_a 全册广度
  涨1631/跌3725/平226、分母5582；东财板块榜 20 行
  （首行水产饲料 +5.1%、领涨 603668；首跑曾回 HTML
  被拦、复跑通，如实记录源不稳定）；本机扫描用
  validation 目录真实文件清单。
- 真实 valued **38/99**（原 6/99）：C04 2/6、C19 6/7、
  C21 2/5、C26 8/12、C30 3/6、C31 7/9、C32 3/4、
  C36 2/2、C39 5/5；C10/C20/C22/C27/C28/C29 本批
  无真实本机记录输入故 0（模块已备，记录到达即供，
  全输入专项 ≥55/99）；C14/C34/C35 恒不供。
- 授权口径：巨潮/新浪/东财公开网页接口非官方开放
  API，adapter-mapped 标注，不作正式授权依据。

## 验证

- 专项 muse-card18-public-expand 3 项（扩供/空供数/
  串股·未来·空账本·模拟反例）+ contract18 5 项 +
  live-formal-entry 2 项合跑 10/10 pass。
- 架构门禁 1 红为并行线 `muse-43-unlock-check.mjs`
  未接判定真源，非本批文件未擅改；本模块已 import
  判定真源。
- 差最后一步：C10/C20/C22/C27/C28/C29 真实本机
  记录喂入页面、后端回包逐卡、真机、盘中；中央
  裁决/攒批推送。

> 历史标注（2026-12-20 307口径防重门滚动复核）：本文 308/309 为写作时点历史记录，保留原值不改历史事实；现行剩余307（中央台账§16：FD025 309→308、C31 308→307，307=ready100+blocked207），不得以本文 308/309 作现行分母/重复销账。
