# D4同截点公开两融投影 f940 独立差量审查

准确head `f9402709607a548d6fa6d7a44ceb0e5c1ac0a31c`，tree `523e72833a9cb49f66bd76723339d6085e4e9f75`，父35c8dd21110338fb003421c4fa09337e5a6a9440，基线c160。工作树干净。原7边界＋分所error唯一新增反例8/8通过，17项静态身份核对通过，无剩余独立源审阻断。可由ROOT准确继承此6文件到最终组合，不以35或原46结果覆盖本次修后身份。

| 原路径 | SHA-256 |
|---|---|
| `V6_BO/external_data.js` | `8af5182438932c67d1c31adb8aa9cfc6dacdf7e8bbe63dba6a3537d043b4fa74` |
| `V6_BO/public/assets/app.js` | `f4efdbb54b15325747e8924aa3ce4f37dd17aa642ca756d51c8c1c57e7fc5097` |
| `V6_BO/public/nova/market.js` | `83ea92d8bfdb5e094138784a68d23f805268125bd0d094bada329b0f15d4f101` |
| `V6_BO/public/sw.js` | `c6eff32a511dd550e8991541b0c92a8d1dc637c06ae39676314cfd056faf53c1` |
| `V6_BO/server.js` | `7306c76958ba876b888fa05c859ea78f32af5035176b5a5b3cbd1324ae3827b2` |
| `V6_BO/tests/data-d4-margin-exchange.test.js` | `5e3dfd0c2f1f587c217921d8c3f19bb67184afec756fe0d950929c5394c27431` |

## 已保留失败及本次实际执行

仓外 ../d4-wip-snapshot 保存原未冻结源码1671a91a…、7个固定输入及4过3失败输出。三红为：旧行显式MAX_SAFE_INTEGER钟被擦成缺省；合法数值但2099未来收件；分所日期12/16晚于其总收件12/15仍公开分所金额。35用同次capture asOf和父子日期/时钟绑定修补。首冻35仍有分所error遗漏：原normalize/combine完整结果只给SSE分所追加error，转换却抹掉error并返回partial=false、完整2e12合计。../d4-35-nested-error保存准确35输入和失败输出，未改成绿。

最终f940相对35仅在publicExchangeMargin增加与top一致的row.error veto，并增加13行必要回归；没有继续扩大穷举。独立重放保原夹具/断言，仅指定新准确源码、为新prepare/display合同显式传同一次NOW，以及更新最终provenance元信息。7/7通过，再用准确35原分所error输入复原1/1通过：SSE退出，SZSE原金额及原日保留，主合计null、partial与不可用error；输入对象未改。脚本、输入来源及全部原输出见probe-original7.cjs/probe-result.json、probe-nested-error.cjs/result.json与replay-summary.json。

原合法complete、真实rqBalance=0、top明确error、未知源私字段及旧被裁金额unknown的4个正/负控继续通过。没有重跑作者46专项、原交易所normalizer引擎组或真实HTTP。已读取并绑定35的46项记录和f940新增1项记录，各结果分别继承，不相加作新的整组执行数。

## 组合安全及语义

原closing-card-snapshot.js和market-display-snapshot.js全字节与c160相同，没有放宽全局balance/account/cash/holding过滤。新金额只从同一次shared.external.items.margin按明确两融/交易所/schema/单位/日期及数值列允许表投影成内部amounts数组，再交原closingCardSnapshots封存；未知来源不准借别名穿过。原receivedAt显式非法或晚于capture截止即不可用，分所日期/已声明收到钟再受总收件约束；旧合法缺省钟不补造。0与缺失分开，不把单所或异日合计成总额，旧history不代当次分项或净额。

server.js相对c160唯一变化在marketCardState：一次Date.now asOf、prepareExternalSnapshot(shared.external,asOf)、原snapshot.project、displayExternalSnapshot(state.external,asOf)。最后只解封该state自身公开投影，内部publicMarginReceiptV1在响应前拆除；没有在最终read阶段取最新S/D.external、loadExt或磁盘重新补数，privateFastStockMoves仍在共享缓存外。新转换函数不采集、不发通知、不写账户。现有所有外部采集、normalize、mergeExt、缓存及限流函数原字节未改。

旧被balance过滤裁掉的快照原金额已不存在，仍是null/unknown，不能从当前S或新披露回填。partial旧历史只作为自身previousSummary展示。原旧快照没有新别名也不会被造出一套数值。负责人既有隔离/api/state证据已核：开市捕获后休市，同次金额/日期/收到钟深等；同日后来新额不能覆盖，账户字段/positions/receiver/token和内部别名未出响应，0仍可见。f940只给明确错误分所新增否决，该原HTTP场景未触新增error路径，行为证据准确继承，未称本次重跑。

Nova在已有“全球与资金”卡中分开显示同日沪深（不含北交所）、单所/异日partial和历史未核值，引用同一API投影，缺失显示暂缺。原legacy app.js已全文恢复锁定SHA f4efdbb54…，不再改变保护断言；通过原API给partial/unknown加不可用error，使原legacy renderer先显示解释，不把null经除法画成0亿。三份原主页字节不变。SW保持原94项清单，按原自动算法实际重算bd24e7fa6dcc，与嵌入值一致。

本维护服务原05.i/j数据身份、64.e及71.c不退化的必要接线，不创建新的两融验收条件，不以余额当49.b资金净流或策略收益。displayOnly/canTrade/canNotify/canTrain/decisionEligible均不授予权限；未认证供应商原始披露、访问许可或真实生产效果。

## 门禁边界

17静态检查具体在identity-review.py/result，8必要重放在replay-summary.json。本源台账与c160原字节相同，新增验收0。ROOT另行30.e候选登记及其48/399统计不属于本源的签认。

c160本地16472通过/2失败/5跳过与远端16477通过/2失败/0跳过均保留FAIL；board VM依赖修复另归960及ROOT准确组合，不在本D4源中重复开发。原行为/研究/43旧源审、全量、大包、浏览器/生产/通知/账户均未执行，未部署、未新增费用。ROOT更新准确manifest形成最终组合后，以该唯一新head原全部门禁真实终态裁定。
