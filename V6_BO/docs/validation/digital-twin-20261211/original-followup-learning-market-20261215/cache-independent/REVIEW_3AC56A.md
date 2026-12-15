# PR1118单位/复权修复有限独审

准确修复头`3ac56a150c7308241e24d4b307ea366be713037d`，相对`d2d1b27fdd179be6da7c2ecc0591d50e7c3d38ce`仅3文件改动。通过`git show`读取该头准确源码，使用原`daily-turnover-sanity`依赖，不切换/修改主工作区。

原9例中与本修复有关的4个成交算术输入，直接从旧审查JSON复用。1个raw shares/CNY正例保持in-range；原来被误列错量的lots、CNY10000和qfq三例现在全部列入`uncomparable`、不列suspect，原价格/量/额和全部显式单位、复权及每手股数保留。没有用推测换算伪造可比值。

额外14个紧邻本修复的显式元数据纯控制，与4个原输入合计18/18通过，输入均未改写：无声明时沿原raw CNY/shares归一合同；真实算术越界仍suspect；raw别名、quoteUnits、CNY单股价格别名一致可比；wrapped bar、entry和export层一致可比；任意层单位或basis冲突均uncomparable；unknown/null单位或basis、嵌套vendor与mode冲突、fqt/adjustflag调整、异常quoteUnits、调整成交量/成交额均不进入VWAP。详细输入/结果见`REVIEW_3AC56A_CASES.json`。

**本修复范围通过。** 原单位/复权误判及相关元数据遗漏已解除。边界仍是原归一合同：缺省元数据不是供应商单位真实性认证。CLI退出0表示没有可比suspect，必须同时读取`summary.uncomparable`，不能表示所有缓存正确。脚本已补这一解释，外层元数据也实际传入。没有真实生产缓存输入。

旧9例中另5例SSOT未因本提交重跑：quote-ssot-diagnostic、quote-ssot-audit与daily-turnover-sanity均与旧PR头blob一致；原SSOT两控制和三处basis/无效日期问题沿旧审查继承，不能谎称本修复全9例都通过。ROOT已有quote-ssot-audit修复在整合时仍须保留，本提交只解成交单位/复权主题。

原ID映射和范围保持旧报告：成交主题服务原53.d/74.d，单位/basis依赖64.b/c/g；没有新增验收分母。不进行全量测试、浏览器/生产扫描、市场实验，不改源码/台账或生产。
