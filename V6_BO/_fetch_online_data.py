# -*- coding: utf-8 -*-
"""
从「线上实例」把业务数据拉回本地（换电脑 / 本机数据丢了 用这个）。

拉回什么：
  holdings.json  持仓（成本·股数·金额）
  配置与登录资料由节点私有卷及其冷备份管理。
  paper.json     模拟盘
  stats.json     命中率统计
  news.json      利好利空归档
  learnall.json  全 A 股学习库（很宝贵，重建要很久）
  pushlog.json   推送流水
  .holdings_ops.json 持仓变更流水

怎么用：
  python _fetch_online_data.py --out D:\tmp
  交互输入已登记恢复令牌，或由安全部署环境提供 QD_RESTORE_TOKEN。
  仅从指定 HTTPS 站点读取导出数据，不创建新账户或设备。
"""
import argparse
import getpass
import json
import os
import urllib.parse
import stat
import tempfile
import sys
import urllib.request

HOST = os.environ.get("QD_HOST", "https://quant-dashboard-77614.app.workbuddy.host").rstrip("/")


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def read_sync_export(host, token):
    u = urllib.parse.urlsplit(host)
    if (u.scheme != "https" or not u.hostname or u.username is not None or
            u.password is not None or u.query or u.fragment or u.path not in ("", "/")):
        raise ValueError("业务导出必须使用可信 HTTPS 站点")
    if not isinstance(token, str) or not token or not token.isascii() or not token.isprintable() or " " in token:
        raise ValueError("需要已登记的恢复或同步凭据")
    req = urllib.request.Request(host.rstrip("/") + "/api/sync/export",
                                 headers={"Connection": "close"})
    req.add_unredirected_header("X-QD-Token", token)
    with urllib.request.build_opener(_NoRedirect()).open(req, timeout=60) as r:
        return json.load(r)


def write_news_projection(path, incoming):
    # Keep only this host's pending checkpoint. Install the projection atomically
    # so an interrupted import cannot erase a pending retry.
    if not isinstance(incoming, dict):
        raise ValueError("新闻投影格式异常")
    key = "pendingLocalJournalTip"
    news = {k: v for k, v in incoming.items() if k != key}

    def identity():
        try:
            info = os.lstat(path)
        except FileNotFoundError:
            return None
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
            raise ValueError("本机新闻投影路径异常")
        return info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns

    def install(target, data):
        fd, stage = tempfile.mkstemp(dir=os.path.dirname(path), prefix=".news.json-", suffix=".tmp")
        try:
            with os.fdopen(fd, "wb") as stream:
                stream.write(data)
                stream.flush()
                os.fsync(stream.fileno())
            if identity() != before:
                raise RuntimeError("本机新闻投影已更新，请重新同步")
            os.replace(stage, target)
        finally:
            if os.path.exists(stage):
                os.unlink(stage)

    before = identity()
    if before is not None:
        with open(path, "rb") as src:
            raw = src.read()
        try:
            current = json.loads(raw)
        except (ValueError, UnicodeError):
            current = None
        if isinstance(current, dict) and key in current:
            news[key] = current[key]
        install(path + ".bak", raw)
    install(path, json.dumps(news, ensure_ascii=False, indent=2).encode("utf-8"))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=".", help="写到哪个目录，默认当前目录")
    ap.add_argument("--replica", action="store_true",
                    help="显示副本部署提醒，导入保留节点本机配置")
    ap.add_argument("--host", default=HOST, help="线上域名，默认已填好")
    a = ap.parse_args()
    host = a.host.rstrip("/")

    if os.environ.get("QD_RESTORE_TOKEN") and host != HOST:
        raise SystemExit("禁止向其他站点转发预置恢复令牌")
    tok = os.environ.get("QD_RESTORE_TOKEN") or getpass.getpass("已登记的恢复令牌：")
    print("正在从已指定站点读取业务数据 ...")
    d = read_sync_export(host, tok)
    if not d.get("ok"):
        raise SystemExit("导出失败，请核对已登记的恢复凭据")

    out = os.path.abspath(a.out)
    os.makedirs(out, exist_ok=True)
    files = d.get("files") or {}
    n = 0
    for name, val in files.items():
        if name not in {"holdings.json", "paper.json", "stats.json", "news.json",
                        "learnall.json", "pushlog.json", ".holdings_ops.json"}:
            continue
        if val is None:
            print("  跳过 %s（线上也没有）" % name)
            continue
        p = os.path.join(out, name)
        if name == "news.json":
            write_news_projection(p, val)
            n += 1
            print("  %s" % name)
            continue
        if os.path.exists(p):
            try:
                os.replace(p, p + ".bak")
            except Exception:
                pass
        with open(p, "w", encoding="utf-8") as f:
            json.dump(val, f, ensure_ascii=False, indent=2)
        n += 1
        print("  %s" % name)

    if a.replica:
        print("  请通过节点的私有部署配置确认副本角色。导入业务文件保留节点原有设置。")

    print()
    print("完成：%d 个文件 → %s" % (n, out))
    print("线上版本：%s" % d.get("appVer", "?"))
    print()
    print("恢复仅更新业务文件，不更改本机凭据和原有设备授权。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
