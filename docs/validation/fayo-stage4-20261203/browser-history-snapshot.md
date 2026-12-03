# 原通知历史截图的节点生命周期适配

基线 `b78af47d432ee90b1b42f4a373d4ca5b86f737d2` 全浏览器65命令真实63通过/2失败；原28在最后截图阶段因动态`.fy-push-history`被替换而报Element not attached，所有事实及本次非零GET完成断言已执行，不据此把整套签为通过。原结果保留 `integrated/b78af47d/browser-full/28-*`。

已用原按钮普通重新读取，在两个真实视口确定性复现：截图操作先选中的旧history节点被原loadHistory替换，旧节点截图报同一not attached；新原HTTP200/body原值、北京时间筛选2026-03-02、代码000001、非法日期不入筛选与未知设备送达均继续符合，未见串股/日期/权限改变。该反例模拟截图内部先选节点再等字体/滚动时发生正常刷新，未人工删除DOM或伪造响应。回执 `browser-failure-repro/reload-node/ordinary-reload-node-{1440,390}.json` 与 `browser-failure-repro-reload-node.log`。

本批只将两张截图目标改为原稳定“投递追踪”panel，不屏蔽异常、不增加重试或timeout、不改事实/权限/时点/本次requestId→GET完成断言，不改运行程序。原脚本新目标1440/390真实HTTP重跑通过，原字段与计数断言全部保留，图片含真实当前记录，日志 `browser-failure-repro-stable-original-history-panel.log`。此通过不回写成旧b78全套通过。

另一原30导出失败已另以受控真实export响应+正常auto-read复现为records代次程序缺陷，由crossasset唯一修复；本批不接管records或把五次偶然通过作为关闭依据。所有日志根 `/workspace/fayo-resume-evidence/integrated/b78af47d/`。CPU固定2,3，仅隔离夹具，实际手机/自然交易/外发/部署未验。回滚本批测试截图选择即可，不回滚运行数据。
