# 第二份智能推送与个人投资助理：完整续接交接

## 最新接续 · 2026-12-01 · 当前 cf7 午夜夹具修复

当前源指纹 `cf7a907529a24ff4334f0a3af3354ef921b75d6030535f2ab106c186b58617b0`，2988文件，父提交 `d1b78cf9f704b63ecf7d75f7cb0793de29ac3f76`。只将 deep-research-workspace.test.js 一个正例的 Date.now() 固定为原fixture的2026-11-26盘中时点；产品运行代码字节未变，原15000/15001和全部负例保留。北京时间午夜开始后的15秒内回看15秒报价跨日，是d1唯一push原生失败的原因，原生产同日守门正确。

当前仅有午夜修前9/10、修后10/10，关联33/33、真实边界9/9以及静态/正常隔离启动/禁网启动三门禁exit0同源。**当前cf7完整native与UI等待新精确提交自己的原六CI**；本文件为提交前冻结记录，精确提交及原六工作流/47入口UI最终回执在原PR #641正文与最终可复制交接，不留空占位、不挪用父结果。

d1历史六run为5 success / 1 failure：PR原生10777/10777，push原生10776/10777且1失败；两套UI各47入口均成功。7758历史本地全量10777/10773/4原环境skip单独保留。原36项编号和业务范围未变，既有工程进展及H01/三审核TTL适配/全历史更正/真实期限与成熟效果/正式主机私有卷手机依赖完整保留。当前验收状态见[原36矩阵](../fayo-assistant-continuation-20261130/ACCEPTANCE_MATRIX.md)。

[最新接续](ci-midnight-followup/README.md) · [当前验证](ci-midnight-followup/VALIDATION.json) · [当前源清单](ci-midnight-followup/SOURCE_MANIFEST.json) · [全部证据清单](ci-midnight-followup/EVIDENCE_MANIFEST.json) · [d1六运行](ci-midnight-followup/first-candidate/first-candidate-runs.json)。174原字节清单及副本不改；未合dev、未部署、未真实外发。

## 以下保留 d1b78cf 及更早的历史工程详情

下文的“当前/本轮”、7758指纹、10777项本地完整回归及提交前远端待验叙述均属于d1保存时的历史上下文；其后真实远端5/6结果和当前cf7范围以上方接续为准。完整36业务范围继续有效，不能把历史门禁改写成cf7全通过。

## 版本与范围

- 仓库：https://github.com/solviq87-cpu/v6-stock-system
- 原分支：work/fayo-assistant-closeout-20261130；原 PR：https://github.com/solviq87-cpu/v6-stock-system/pull/641
- 父提交：3eb96d9a3e055deaf7b224cd3afa825f64fb1aab；本轮活动源码指纹：7758c1c24e2df205bfe639690b2bafe8d99b34fca3a3ac73c8b12196b8991c7b，2988个代码、配置及测试文件。
- 本目录是提交前冻结证据。最终精确提交 SHA、六工作流及完整浏览器回执必须在同一 PR 正文和最终可复制交接中记录，不用父提交的绿灯代替。
- 此前174个未提交/已暂存/未跟踪文件逐项校验后完整继承；原工作区保持，原字节按 recovery/PRESERVATION.json 可从当前树或originals压缩副本恢复。
- 只继续第二份推送任务；第一份规则保持原交付字节，其他并行任务和整体界面改版保持各自范围。

## 已纳入本次保存的全部工程组

1. 继承原周期与个人范围消费、周日原资料摘要、稳定principal/system和私密归属、普通运维与源码包持久预留、设备通知生命周期和历史更正展示，未用旧版本覆盖。
2. 原字节安装规则2026-11-30.2（源提交8a54454bb86aa60c4bcf77c4a4dca9ca9ceb30fb）。目录加载、输入适配、最终审核、用途有效期和H01分别显示实际缺口，模块加载不等于消息批准。
3. 六中心继续接原盘面、学习完成记录和模拟账户原风险观察，保持原日期、来源时点、账户时期及权限。最终可见正文决定实际来源依赖；发送前重读。
4. 两项独立反例已修：收盘原档案每次只读重读、删除/损坏/同revision替换不由缓存兜底；同源同时间的独立风险需要逐份来源凭据。原peek和盘中合法内存用途保留。
5. 手动备注绑定原编辑者、私密路由、配置修订和主实例权限代次，入队及出队复核。明确queued/accepted/rejected/unknown；requestId关联实际原回执，unknown不自动重发，不把网关受理写成手机收到。原pushLog仍是有界尽力记录。
6. 助理已保存且启用但缺审批时，页面准确显示摘要受阻及具体原因；异步视图防混合配置修订，完整档案读不到即非就绪。同次档案读取决定覆盖，不借另一次新读取拼接结果。
7. 新增原已保存档案只读查询：GET /api/investment-assistant/history，编辑者权限前后复核/no-store。每页最多100条但查询整个已捕获区间；cursor绑定归档和查询，改变409、损坏503；只返回白名单元数据，早期完整性仍未知。
8. 双端增加阻断状态、查询/下一页和旧unknown筛选；原浏览器脚本增加1440/390两宽120条分页断言。三份旧脚本改为执行真实参数、队列和时间窗口行为，旧失败和负对照保留。

## 实际验证

- 最终本地全量：10777项，10773通过，0失败，0取消，4原环境条件跳过；450.182秒，运行前后指纹完全相同。
- 静态检查、完整服务隔离启动、正常初始化禁网启动均退出0，同一源码指纹。
- 手动备注关联94/94；六中心来源关联133/133（其中来源专项24）；独立实际消费者6/6；历史/就绪/实际HTTP/UI/规则关联45/45；规则安装关联314/314及原示例24/24。专项相互重叠，不能相加为全量。
- 原参数边界64/64、回滚68/68、窗口33/33，现成关联59/59；手动旧脚本13/13、隐私22/22。
- 首轮固定源码10774项的完整记录另存；两项后发现问题的修前失败、修后正反例和全部实际日志保留。
- 提交前清理一处新单测末尾多余空行，并按最终字节重跑全部四门禁；此前130ef243版本的10777项完整结果保存在attempts/before-final-format。
- 本地浏览器两次都在场景前失败：系统包装器缺实际二进制；现有Chromium受宿主socket EPERM。没有把HTTP检查称为浏览器通过。远端原六工作流/47入口UI须对本轮精确SHA取得实际回执。
- 4项本地跳过的具体原因见VALIDATION.json；没有计为通过。

## 原36项状态及全部未闭环依赖

完整逐项表：../fayo-assistant-continuation-20261130/ACCEPTANCE_MATRIX.md（JSON同名）。原编号保持，第36源码工程按真实门禁判断；所有现场列独立，不用complete=false抹去已验证工程，也不报猜测完成率。

- 正式最终正文/最终事件绑定的来源、策略和独立风险三份审核及批准用途有效期仍缺原可信写者/读取者，不从预览、回调存在或测试夹具签发批准。
- 正式 buildRuleInput、同步 resolveEvidence、已批准 timingPolicies 尚未完整接线。稳定身份和私密通道新绑定已补，不回填历史归属。
- 原规则 2026-11-30.2 对本次已落盘 queued 活动预留仍判同版本重复，须由原规则专项协同完成合法续接合同；不删除历史、不伪造失败、不提高事件版本。
- 五类摘要原 archive/index 支持已捕获区间完整分页；更早历史、所有其他生产者的可靠档案及全部更正/撤回/恢复仍未闭环。手动备注原 pushLog 仍为有界尽力记录。
- 原可信 intraday/unspecified 与周日原资料消费已补；真实短/中/长期策略期限合同、完整周覆盖仍缺原证据。
- 须关联同一消息的成熟、取消、失败和未知结果，按原费用、T+1、停牌/涨跌停与可成交性统计；现有日报不当作推送后收益。
- 尚缺可操作的正式完整 Node/管理入口与管理会话；唯一主实例、最新代次依据、全私有卷、重启/容器回收/升级需现场证据。WorkBuddy 只有静态页面。
- 用户已有一次私密自检授权且报告现有手机可收。本轮没有发送关联测试；取得原正式入口后调用原自检一次，分别记录网关结果与同条手机确认，unknown 不自动重发。

## 文件和证据导航

- 主接线：V6_BO/server.js；规则桥：src/server/investment-assistant-policy.js；实际规则：src/core/push-rules和config/push-rules。
- 来源：src/server/assistant-snapshot-sources.js、src/research/dabanke-review.js、src/server/risk-workbench-runtime.js、src/core/investment-assistant-center.js。
- 手动备注：src/server/manual-note-request.js、public/nova/operations.js、_test_push_note.js和四组manual-note测试。
- 就绪/历史：src/server/assistant-delivery-readiness.js、src/server/assistant-history-query.js、public/nova/investment-assistant-view.mjs、assistant-history/readiness相关测试。
- 双端脚本：scripts/fayo-assistant-browser-check.js；遗留维护：_test_param_boundary.js、_test_rollback.js、_test_push_window.js。
- 继承工程：../fayo-assistant-business-integration-20261130/README.md、VALIDATION.json及全部原证据。
- 本轮：VALIDATION.json、SOURCE_MANIFEST.json、EVIDENCE_MANIFEST.json、SNAPSHOT_EVIDENCE_MANIFEST.json、recovery/PRESERVATION.json；evidence保留全部前后结果。

## 可复制的接手与验证步骤

在现有仓库先查看状态，任何未提交工作先独立保全；不要reset --hard或clean。然后读根AGENTS.md、V6_BO/AGENTS.md、DEPLOYMENT.md和HANDOFF.md，在原分支核对PR当前精确头，若已移动则先审查并发差异。

    git status --short
    git fetch origin work/fayo-assistant-closeout-20261130
    git log -1 --format=fuller origin/work/fayo-assistant-closeout-20261130
    npm run context:resume
    cd V6_BO
    TZ=Asia/Shanghai V6_TEST_CONCURRENCY=2 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1 npm test
    npm run check
    node tests/full-server-isolated-smoke.js
    node tests/full-server-isolated-smoke.js --offline-normal-boot

模型完整测试按原tools/requirements-models-optional.txt安装所需环境，并使用原V6_MODEL_PYTHON；缺环境如实保留skip。浏览器沿原工作流的Playwright/Chromium/字体和47脚本入口执行，不能只跑助理页代替完整UI。

## 接续顺序

1. 先核对本轮精确SHA和源指纹、四本地门禁及原六工作流实际结果；当前分支被并发更新时先审阅新头再续接。
2. 与第一份规则专项完成H01活动预留合同，同时从原正式写者取得最终正文绑定的来源/策略/独立风险审核及用途TTL，接生产适配。保留真实初次允许→queued→发送前再核验正反例。
3. 沿原生产者补齐可靠全历史、更正/撤回/恢复，继续真实短中长期/周覆盖及同消息成熟效果；不得以列表分页或局部时间范围冒充已完成。
4. 取得原正式Node/管理会话后核对唯一主实例及所有私有持久状态，再按已有授权执行一次原私密自检并核对同条手机消息；unknown不自动重发。
5. 在实际正式节点逐项验证电脑/手机同步、验证码输入、设备撤权、断网、后台重启、容器回收和升级保留。全部业务条件具备后再做正式发布决策。

## 发布边界与恢复

当前PR保留草稿，本轮未合dev、未部署、未真实外发。WorkBuddy目标https://af3c7822e6aafc135.app.workbuddy.host只提供原单文件静态前端，不是完整Node后台。原唯一发布者、owner和私有sharecode规则保持，凭据不进入Git或交接文本。正式版本未由隔离测试认证。

回退先停止新准入/写入，保全私有配置、principal/通道归属、授权和设备、全部账户/订单/研究/新闻、data/durable以及同版pushgov archive/index。unknown和已受理占位保持；先验证旧writer兼容再切代码，不以旧卷覆盖新记录，不删除历史、修改批准或重复发送来掩盖问题。
