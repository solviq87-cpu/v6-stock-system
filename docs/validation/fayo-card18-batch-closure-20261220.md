# 待供数18卡批量卡级闭环裁决（2026-12-20 加速批）

本地源只 #1149，未推送/未合并/未部署，剩余307不变，
转完整0、销账0，签收453/1229新增0。整组推进不逐卡单报。

## 落地

- 新模块 `V6_BO/public/nova/muse-card18-batch-closure.mjs`：
  `adjudicateCard18Batch(input)` 一次供数（公开/本机扩供
  `supplyCard18Expanded`）+一次99字段契约校验，18卡
  （C04/C10/C14/C19/C20/C21/C22/C26/C27/C28/C29/C30/
  C31/C32/C34/C35/C36/C39）逐卡定性：
  candidate-local（契约全valued且本机/公开来源，仍
  complete=false待中央裁决）/last-step（公开本机已供齐，
  缺口只剩登录后端真值或显式写）/supply-gap（公开本机
  可供未供，逐项列明不冒充外部）/rejected（invalid或
  拒绝信封整卡不候选）。缺口按归属分组汇总
  login-backend/explicit-write-owner/host-local-record/
  public-fetch，条件到账同链复跑逐项销。宿主注入真实
  后端回包 `hostPayloadByRoute` 可并入逐字段核对，拒绝
  信封整路由不计；顶层模拟/拒绝信封整批拒。写路由永不
  触发，responseVerified恒false，不冒充后端回包/签收。
- 未改正式页/正式入口（公共文件唯一负责人制），集成线
  下一批挂载即可；页面现有扩供+本机记录喂入不变。

## 真实复跑（2026-12-20 凌晨，tradeDay 2026-12-18）

- 真实取数：新浪hs_a全册5582/5582（56页全到、覆盖
  100%，号段1700/1493/1412/617/360），广度涨1631/
  跌3725；巨潮600000公告5行（首行《…2026年第二期
  绿色金融债券发行完毕的公告》）；本机扫描/历史用
  validation目录真实文件清单，agent本机状态如实
  configured=false。首跑广度字段名错致0/0假供已查出
  修正重跑，不拿假值报数。
- 结果 valued **33/99**：candidate-local 2卡
  （C36 2/2、C39 5/5）；last-step 16卡（C04 2/6、
  C10 0/6、C14 0/6、C19 6/7、C20 0/5、C21 2/5、
  C22 0/7、C26 5/12、C27 0/4、C28 0/4、C29 0/3、
  C30 3/6、C31 7/9、C32 1/4、C34 0/3、C35 0/5）；
  supply-gap 0、rejected 0。
- 缺口归属：login-backend 47字段（本人edit登录真实
  回包）、explicit-write-owner 19字段（改密/回测启动/
  导入/发布/observe等显式写，须本人动作+后端真源），
  公开/本机缺口0。18卡当前条件下已无可自主供数字段，
  剩余全为外部条件，逐卡逐字段清单由模块输出。

## 验证

- 专项 card18-batch-closure 3项（空供数整组定性/
  供齐last-step/模拟与宿主拒绝信封）+ card18-public-
  expand + contract18 + card-local-records +
  architecture-convergence 合跑 **28/28 pass**。
- 差最后一步：中央滚动批量裁决 candidate-local 2卡；
  登录回包47字段+显式写19字段到账后同链复跑；
  盘中、真机未验。授权口径：新浪/巨潮公开网页接口
  非官方开放API，adapter-mapped标注。
