#!/usr/bin/env python3
"""One-time setup on Linux/WSL. Run as the same user as the FAYO service."""
import getpass
import os
from pathlib import Path
import re
import secrets
import stat
import sys
import warnings

NAME = 'credentials.env'


def private_directory():
    root = Path(os.getenv('XDG_CONFIG_HOME') or Path.home() / '.config')
    if root.anchor != '/' or any(x.lower() in ('..', 'public', 'www', 'htdocs') for x in root.parts):
        raise ValueError
    app = Path(__file__).resolve().parents[1]
    project = app.parent if (app.parent / '.git').exists() else app
    if root.is_relative_to(project):
        raise ValueError
    # Walk from / with directory descriptors. Never create through a symlink.
    flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
    fd = os.open('/', flags)
    try:
        for name in (*root.parts[1:], 'hithink-finance'):
            try:
                os.mkdir(name, 0o700, dir_fd=fd)
            except FileExistsError:
                pass
            child = os.open(name, flags, dir_fd=fd)
            os.close(fd)
            fd = child
            info = os.fstat(fd)
            if info.st_uid not in (0, os.geteuid()):
                raise ValueError
            if info.st_mode & 0o022 and not (info.st_uid == 0 and info.st_mode & stat.S_ISVTX):
                raise ValueError
        if info.st_uid != os.geteuid() or stat.S_IMODE(info.st_mode) != 0o700:
            raise ValueError
        return fd
    except BaseException:
        os.close(fd)
        raise


def configure():
    if sys.platform != 'linux' or len(sys.argv) != 1 or not sys.stdin.isatty():
        sys.exit('请在 Linux 或 WSL 私有交互终端运行，不要通过参数或管道传入密钥。')
    if 'HITHINK_FINANCE_API_KEY' in os.environ:
        sys.exit('已有环境变量绑定，请使用原有凭据管理方式。')
    os.umask(0o077)
    fd = private_directory()
    try:
        try:
            os.stat(NAME, dir_fd=fd, follow_symlinks=False)
        except FileNotFoundError:
            pass
        else:
            sys.exit('已有凭据文件，未覆盖。')
        warnings.simplefilter('error', getpass.GetPassWarning)
        key = getpass.getpass('同花顺 Financial-API Key（不回显）：')
        if not re.fullmatch(r'[!-~]{1,1024}', key):
            sys.exit('密钥格式无效，未保存。')
        tmp = '.new-' + secrets.token_hex(16)
        handle = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600, dir_fd=fd)
        try:
            with os.fdopen(handle, 'wb') as stream:
                stream.write(('HITHINK_FINANCE_API_KEY=' + key + '\n').encode('ascii'))
                stream.flush()
                os.fsync(stream.fileno())
            # Atomic publish without replacing an existing file, even in a race.
            os.link(tmp, NAME, src_dir_fd=fd, dst_dir_fd=fd, follow_symlinks=False)
        finally:
            os.unlink(tmp, dir_fd=fd)
        os.fsync(fd)
        print('已保存到当前用户私有凭据文件。未联网，未开启自动采集。')
    finally:
        os.close(fd)


if __name__ == '__main__':
    try:
        configure()
    except (Exception, KeyboardInterrupt):
        sys.exit('配置未完成，请检查用户目录权限、凭据文件和终端设置。')
