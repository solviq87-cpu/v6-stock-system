# blocked207 外部备料 Q-E：登录76+后端38+样本36 统一运行器（2026-12-20）

> 只 #1149 本地源，未推送/未合并/未部署、不介入 #1148、零新增费用。
> **销账0，剩余307不变，签收453/1229新增0**，countsAsReal=false。
> 本批把三组外部备料串成一个可执行入口，条件到账同日批量送裁；
> 不产证据、不冒充已采集，ready 只到中央逐号裁决。

## 对账（真源派生，不手抄）

blocked207 = 登录76 + 后端38 + 样本36 + 治理47 + 生产注入7
+ 40卡1 + 真机1 + 行业授权1。本批覆盖前三组 **150 号**，
其余 57 号归 Q-E 其他路（治理/注入/盘中真机授权）。
编号派生自 `muse-blocked208-collection-kit` 三根，150 唯一、
与三根逐号一致（专项断言）。

## 落地：统一运行器（只读公共层，新文件）

`V6_BO/server/muse-blocked150-external-prep.mjs`：

- `buildExternal150Plan()`：三组编号/批次（登录4批、后端2批、
  样本2批，每批≤20）/provider/ingest 契约/前置条件/周一
  执行序列，一次看全。
- `collectLogin76Once({fetchJson|hostDispatch})`：委托既有
  login-evidence-kit 只读采集（宿主注入已认证 fetch，永不接触
  密码/验证码/Cookie/Token，POST/step-up/预认证人工登记）。
  **补齐缺口**：登录76 中 FD105 不在 75 号清单内，其路由真源
  `/api/holdings` `summary.market` 与 FD101 同会话顺采，
  逐号结论不共享。无宿主 fetch 时如实 `awaiting-host-fetch`、
  collected=0，不发请求。
- `assessExternal150({evidenceById,q5Pack,next11Pack,q6Input,
  loginBundle})`：三组统一 ingest——blocked kit 逐号证据判定
  + 专属校验器同批过（Q5 consumed冻结9整行子键/FD173 matches
  同日分母/C3内键7/C1直供11；next11 B4后端真值11，FD025
  已销剔除；Q6 样本36 授权出处/分母指纹/全集门禁；登录
  bundle 校验），结论不共享、不整包扣减。模拟/拒绝顶层整包拒。

## 三组解除条件（到账即同链复跑）

| 组 | 差最后一步 | 解除方 |
|---|---|---|
| 登录76 | 本人 edit/view 登录回包逐号（B2 51+C4 7+B4 17+FD105） | 本人登录+主工程定版注入（whitelist/handlers/真源/store/碰撞 id 语义） |
| 后端38 | 整行样本子键+成员资格（consumed冻结9、内键7、直供11、B4真值11） | 后端真回包样本包；R15/REVIEW11/R20/REVIEW12 另待阈值、C26 另待授权 |
| 样本36 | 合法样本全集 ingest 复算 | 合法授权全集+可信阈值定版（values 指纹） |

## 验证（实跑）

新专项 3 项 + blocked208 kit + login-evidence-kit + Q5 +
next11 + Q6 门禁合跑 **39/39 pass**：150 唯一对齐、空输入
ready0/frozen150（76/38/36 分组冻结）、无 fetch 等待、
模拟整包拒、模板证据不 ready。

## 周一/条件到账执行序

1. 三组前置逐项核，缺一该组不启动、不阻塞他组。
2. 登录单次会话采集（edit→view→人工登记，顺采 FD105）。
3. 后端样本包双校验器 ingest；样本全集 Q6 门禁 ingest。
4. `assessExternal150` 出 ready 清单，滚动送中央逐号裁决销账。
5. 未 ready 逐号登记 missing/解除方，下一条件同链复跑。

未验：真实登录回包、后端真样本、合法样本全集、盘中、真机、
飞书实发——均为外部条件本身，备料侧已就绪。
