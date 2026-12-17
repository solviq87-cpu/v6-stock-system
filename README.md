# FAYO #168 · #1147 历史及 #1148 归并证明

原 PR 头 13873c3 保持不动。archive/fayo-1147-20261218-276d6cb 指向原 97 个提交的末端。交付分支 integration/fayo-1147-delivery-20261218-276d6cb 从 dev e59f7a0 直接归并，交付头 c192c1c。两边均为树 66aafb5dce03541f90826bc196abfc7a3dafbdc9。

在具备上述两版本的仓库执行 python manifest.py 276d6cb 及 python manifest.py c192c1c，各自重定向至文件，逐字节对照 new.tsv。收录 12318 个跟踪文件，含路径、模式、长度及 SHA256。commits.tsv 保留原 SHA、树和父提交。

加密部分仅供所有者恢复。包含原工程测试、已有证据包、逐项表、回归日志及进度快照。归档时在途回归的输出不视为最终结果。重复可生成的运行包及 Git bundle 保留本地和哈希清单，代码和历史由原生 Git 分支保留。仓库公开，密钥单独交付。用 Python cryptography 执行 python restore.py /私有目录/密钥文件 /私有目录/tests.tar.zst 后，在空私有目录用 tar --zstd -xf 解开。请勿公开解密结果。未授权合并、部署、外发或交易。
