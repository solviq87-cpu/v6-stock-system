# C03、FD176、FD179 的全部命中读取

基准 362a0802b64468a437e8b1f29bafefee45adb5f1。在原 22 池实点时，桌面和手机宽度均将未发布显示为请核对查询条件，原档损坏也返回相同提示。第 2 页的同类失败仍显示第 1 页的 50 只和继续加载。影响第 05、07、20、21、30、31 包。未新增验收项。

原生产者是 V6_BO/src/core/v6-matches-snapshot.js 第 200 行，GET /api/v6/matches 经 server.js 第 31624 行原样返回。HTTP 200 的否定回执没有 completeForScope。原 public/nova/tianshu.html 第 2477 行未区分该结构，第 7051 行仅在首页失败时清空。现按该路由、扫描范围和状态核对，原档异常与未发布均不输出命中数。翻页时明确撤销失效结果，普通网络失败仍可重试。不改变任何访问权限、扫描条件或历史档案。

在 V6_BO 下用 Node 22、Python 3、Playwright 与 Chromium 运行。命令生成全新文件，保留 red 和 green 两组记录。原始和修正的 meta.sha 都是开工基准，meta.ui 分别是当次实测页面文件的 SHA256。对照在未改动的基准运行，修正后在本次改动的工作树运行。

    D=../docs/validation/fayo-unified-20261226/proof/matches
    node --test tests/fayo-read-failure.test.mjs tests/v6-matches-snapshot.test.js
    bash "$D/run.sh" current
    python3 "$D/verify.py" current

clean 和 corrupt 使用原两种身份、原入口和实际 HTTP 回包，分别缺档和临时写入不完整的隔离文件。restore 用原快照库生成 51 只双条件合成资料并实际读出历史首页，第二页故障注入只重放同身份的 clean 或 corrupt 回包，未证明上游实际故障率。前后端均未调用真实账户、通知或资金。原有效零命中和未完成分母另见 ../forward-60/quant。若需回退，按本次单独提交反向应用并同步恢复缓存版本。
