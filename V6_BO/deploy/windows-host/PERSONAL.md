# 绯曜 · 个人日线工作台

仅供本人在 Linux 或 WSL 的独立私有目录试用，需要 Node 22.6 以上、Python 3、curl 和 util-linux flock。不需要 npm 安装、行情密钥或付费服务。以下命令在解压后的 tian-shu-windows-host 内运行，使用全新目录，保留原安装原卷。

```sh
umask 077
sha256sum -c SHA256SUMS.txt
home="$HOME/.fayo-personal"
sh init.sh --home "$home" --bundle "$PWD"
sh start.sh --home "$home"
sh check.sh --home "$home" --entry
cat "$home/run/owner-setup-token"
```

确认校验全部成功后再初始化。打开 http://127.0.0.1:8787/ ，首次输入终端显示的本机初始化密钥并自行设定密码。密钥不可分享。已经初始化后只使用 start、check。需要重设密码时，在本人交互终端执行 `node "$home/app/scripts/issue-owner-recovery.js" reset-password`，仅在本机找回页输入一次性密钥。

## 如何使用

初始为历史观察，核对交易日、样本数、入选依据和风险。点击代码复制，在同花顺打开。重点跟踪与复盘保存在本机。未复权变化未扣除公司行动，缺额、缺风险证据的样本不能用于正式推荐。未开放实时、交易、正式选股通知和自动调权。

“导入日线”接受本人的通达信 sh600007.day 等文件或 UTF-8 CSV，表头为 `code,date,open,high,low,close,volumeShares`，可追加 `,amountCNY`。日期为 YYYY-MM-DD。使用已收盘、未复权、成交量股、成交额元。单批最多 5 MiB。勾选授权后可在“自动读取本机日线”启用固定收件目录。把合规文件输出到 `$home/app/data/personal-inbox`，以 0600 权限写入临时名后改为 .csv 或 .day。目录仅本人可访问。仅接受英文字母、数字、点、下划线、短横线文件名。保留原件，内容冲突不覆盖。目录变动即触发检查，并每 15 秒补查。新导入的行会与原始文件逐项核对，原件不可删除。服务重启保留有效授权。设备被撤销或密码登录换发设备凭据时，原授权失效，需本人确认后重新启用。关浏览器后服务仍工作，主机停机或退出 WSL 后需重新启动。本机没有自动下载行情的权限。

## 停止、备份与恢复

先执行 `sh stop.sh --home "$home"`，确认停止并保持停写。仅对这套独立安装操作，完整复制目录到私有空位置，包含隐藏文件和账户、设备记录，不能上传或发送备份。

```sh
backup="$HOME/fayo-backup-$(date +%s)"
test ! -e "$backup" && cp -a "$home" "$backup" && diff -qr "$home" "$backup"
```

恢复时先停写，保留原现场。选用与备份相同版本的启动工具，复制备份到新的私有目录，核对后启动并确认身份、跟踪和日线。不得用旧副本覆盖新增记录。跨版本更新须另验发布授权、备份、程序身份及数据兼容。

```sh
restore="$HOME/fayo-restore-$(date +%s)"
test ! -e "$restore" && cp -a "$backup" "$restore" && diff -qr "$backup" "$restore" &&
  sh start.sh --home "$restore" && sh check.sh --home "$restore" --entry
```
