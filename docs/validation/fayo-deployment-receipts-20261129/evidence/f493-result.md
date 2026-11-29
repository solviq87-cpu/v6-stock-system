# F49.3 原自选/账户私密通知源码收口

基线 `61995b396008cf5303f0b2a45845fe1fca08281d`，当前分支 `fix/fayo-deployment-receipts-20261129`。未提交PR/commit，未真实外发。

完成两条已有天然scope链：

1. 原编辑者私有自选→原合格信息新闻播报→同事件多自选合并区→原pushAll私密参数→原feishuq。真实server懒工厂及refreshNews函数已在隔离原源码中执行，非只检查字符串。发送前重读来源修订/撤回、源有效窗、私有自选、主副epoch与私密授权。原goodPushed/频率/来源refs保持，不创建新通知系统。
2. 原明确accountId/accountEpoch的持仓风险→原两持仓共同总敞口事件→原lifecycle同根因一次私密通知→原queue/onReceipt。pool/pre独立，源风险15秒/当前账户复核保持。修复原主→副→主后旧持仓队列可复活的1个epoch缺陷；可选新闻不附到核心风险消息。

源权限保持：直接canNotify=false研究行、unknown/partial风险不能升级外发；全局新闻不选择或混合paper账户，自选不是持仓认证。不同根因风险不为去重而合并。

测试：持仓2项修前1过1败→修后2过；自选固定旧源码接线8项3过5败（5条缺接线路径，非5独立漏洞）。一次14文件关联163/163（153原+10新）。最终10新项在真实懒工厂/原队列回执强化后重验10/10，不与163相加。首次新接线8/10的两个失败为VM固定时间早于真实新闻入档时间，已校正新夹具时钟并保留日志；未放宽生产时效门禁。

现场仍待：真实私密通道未配、真实持仓为空及合法实时来源/设备/接收回执。合成网关accepted不等于真实送达；源码可执行链不能据此标完整业务签收。

独占文件与当前SHA256：
- `V6_BO/src/core/private-news-relevance.js` — `6b03bc4a281599cb0651a906fc94742d188e24a1b6ec16e681c0b41026a3bf3d`
- `V6_BO/src/server/risk-workbench-runtime.js` — `999ff07d450a6e9fa35011d9100b71f9efe3a176253d39ab7b3fbacb097daec2`
- `V6_BO/tests/fayo-f493-private-news-context.test.js` — `d4a7d10c1fa0b340146a493ffd6ecebad3e148c537e2368bf3b7cad32a0c5640`
- `V6_BO/tests/fayo-f493-risk-notice-authority.test.js` — `afa75976e0b7f5f2572cdaf1d11679a29a34115be6aa19eead6c7602b2f22627`

根负责server接线、部署/HANDOFF/台账和最终冻结完整回归/CI。完整结构化证据、反例日志、源片段指纹及剩余条件见receipt.json。
