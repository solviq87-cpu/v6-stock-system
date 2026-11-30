# K线浏览器隔离研究归档时钟修复

基于候选 `6adb3736107c0121cd4eae46e4b8d21030bcf6f0`。PR与push真实浏览器均通过settings/assistant 1440/390，后续K线第185行在“冻结一条建议”的shares输入处30000ms超时；完整日志和流程回执见 `candidate2-browser.json`。

## 根因与修复

隔离后台固定为北京时间2026-11-27 18:00，而父进程调用原saveObservation以宿主机11月30日保存recordedAt。原readEvents正确拒绝未来归档，manual-loop捕获后返回HTTP200但research unavailable/rows=[]，页面不生成表单。

仅将同一个合成saveObservation调用移入已有隔离server seed，使写档与读取共享后台时钟；移除父进程调用。新增真实manual-loop HTTP前置核对available、total=1、原证券与recordedAt。生产档案、时间过滤、界面、发送和权限代码未改，没有增加生产clock覆盖参数。

## 实际验证

- `kline-clock-before-after.json`：修前HTTP200、unavailable、0行；修后HTTP200、available、1行。recordedAt与后台均为1795773600000，原分析时间1775723400000保持。
- 自动研究HTTP仍为200、canTrade=false、history=null，全部bar knownAt等于原接收时点；未伪装为历史时点可用。
- `node scripts/fayo-kline-learning-browser-check.js --preflight-only`通过，见`kline-preflight-after.log`。此项是HTTP验证，不是浏览器通过。
- `kline-body-comparison.json`：原Chromium启动到EOF及geometry逐字节一致；原26断言、9个waitFor、320/390/1366视口、超时不变。两位独立只读复核一致。
- `npm run check`通过；`node --check`通过。

脚本SHA256：`2893bf804733c13530ec969d5477671a8ad34da99c709a763803eff84b0c0f3d`。本机Chromium仍被平台socket权限阻断；新候选必须重新取得原完整远端浏览器门禁。没有生产部署或真实外发。
