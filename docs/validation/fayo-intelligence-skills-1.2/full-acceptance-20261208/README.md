# 原141项验收证据包

入口为 [完整验收报告](ACCEPTANCE_141.md)、[可复制TXT](ACCEPTANCE_141.txt)、[141行CSV](ACCEPTANCE_141.csv) 和 [结构化长表](ACCEPTANCE_141.json)。

141项全部审查，76项继承原范围验收、2项历史绿复审、4项已有失败、27项缺证、32项原外部条件待核。历史主线登记78/141与本轮有效继承76/141分开；没有新增结案或生产验收。

准确源码基线826e3aaf58915040982df5762f65d0d2b45b61f1。最终测试完整树相同；14864原生及69原浏览器的完整原始证据封存，本轮未重新运行整套测试。

本目录为原LINKAGE矩阵的验收证据附件。产品源码、测试和配置无变更；原41/Radar独立计数。原任务书保存的是Library完整阅读返回的解析文本，来源及哈希见TASKBOOK_PROVENANCE.json，不冒称上传文件原始字节。

JSON.GZ/TAP.GZ/LOG.GZ为标准gzip，使用gzip或Python gzip即可读取。SOURCE_TREE.csv.gz是准确源Git树的路径分类清单，不把文件数当功能数。MANIFEST.json核验包内每个文件的字节身份。
