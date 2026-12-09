#!/usr/bin/env python3
"""Run the four reviewed upstream test classes in the existing Linux sandbox.

Use an isolated audit venv, never the production environment. No unsandboxed
fallback: a missing runtime or a failed sandbox is a blocked audit, not a pass.
"""
import argparse
import hashlib
import subprocess
import sys
import sysconfig
import tempfile
from pathlib import Path

PINS = [('zzshare', 'a2afbcc1bda72d96cf4526d52a68a3dd50d01ca4'),
        ('astock', '0121f1ed0fa44025c13f96cb8b03062b31fc3938')]
WORKER = r'''
import json
import sys
import unittest
blocked = []
def audit(event, values):
    if event in {'socket.connect', 'socket.getaddrinfo', 'socket.sendto', 'subprocess.Popen', 'os.system'}:
        blocked.append(event)
        raise RuntimeError('offline audit forbids network or child execution')
sys.addaudithook(audit)
sys.path[:0] = ['/audit/zzshare', '/audit/zzshare/test', '/audit/astock/tests', *sys.argv[1:]]
names = ['test_transport_offline.TransportTests', 'test_official_data.OfficialDataTests',
         'test_v37_adjust_factor.SinaAdjustTests', 'test_v310_sources.TickTests']
suite = unittest.TestSuite(unittest.defaultTestLoader.loadTestsFromName(name) for name in names)
result = unittest.TextTestRunner(verbosity=2).run(suite)
print(json.dumps({'classes': names, 'tests': result.testsRun, 'failures': len(result.failures),
                  'errors': len(result.errors), 'skipped': len(result.skipped),
                  'blockedOperations': blocked, 'liveDataVerified': False,
                  'executionBoundary': 'bubblewrap-readonly-offline-audit'}))
sys.exit(0 if result.wasSuccessful() and not blocked and result.testsRun > 0 and not result.skipped else 1)
'''
SAFE_ENV = {'PATH': '/usr/bin:/bin', 'LANG': 'C.UTF-8', 'HOME': '/nonexistent',
            'GIT_CONFIG_NOSYSTEM': '1', 'GIT_CONFIG_GLOBAL': '/dev/null',
            'GIT_TERMINAL_PROMPT': '0', 'GIT_NO_REPLACE_OBJECTS': '1',
            'GIT_NO_LAZY_FETCH': '1', 'GIT_ALLOW_PROTOCOL': ''}


def git(root, *args, **kwargs):
    return subprocess.run(['/usr/bin/git', '-c', 'core.fsmonitor=false', '-c',
                           'core.hooksPath=/dev/null', '-C', str(root), *args],
                          env=SAFE_ENV, check=True, timeout=30, **kwargs)


def export_reviewed(root, expected, target):
    sha = git(root, 'rev-parse', 'HEAD', capture_output=True, text=True).stdout.strip()
    if sha != expected:
        raise ValueError('upstream must be at the reviewed pinned revision')
    # git archive can omit or rewrite pinned blobs via export-ignore/export-subst,
    # including local attributes. Read the Git tree and raw blobs directly instead.
    raw = git(root, 'ls-tree', '-r', '-z', '-l', '--full-tree', expected,
              capture_output=True).stdout
    entries = []
    seen = set()
    if not raw or not raw.endswith(b'\0'):
        raise ValueError('invalid upstream tree')
    for row in raw[:-1].split(b'\0'):
        metadata, name = row.split(b'\t', 1)
        mode, kind, oid, size = metadata.split()
        parts = name.decode('utf-8').split('/')
        if (mode not in {b'100644', b'100755'} or kind != b'blob' or
                len(oid) != 40 or any(c not in b'0123456789abcdef' for c in oid) or
                not size.isdigit() or name in seen or b'\\' in name or
                any(not p or p in {'.', '..'} or p.lower() == '.git' for p in parts)):
            raise ValueError('unsupported upstream tree entry')
        seen.add(name)
        entries.append((parts, mode, oid, int(size)))
    # Keep bulk Git output on disk, never execute filters or checkout hooks, and
    # verify every blob's identity before any of this tree can enter the sandbox.
    with tempfile.TemporaryFile() as stream:
        git(root, 'cat-file', '--batch',
            input=b''.join(oid + b'\n' for _, _, oid, _ in entries), stdout=stream)
        stream.seek(0)
        target.mkdir()
        for parts, mode, oid, size in entries:
            if stream.readline(200) != oid + b' blob ' + str(size).encode('ascii') + b'\n':
                raise ValueError('unexpected upstream blob header')
            destination = target.joinpath(*parts)
            destination.parent.mkdir(parents=True, exist_ok=True)
            digest = hashlib.sha1(b'blob ' + str(size).encode('ascii') + b'\0')
            remaining = size
            with destination.open('xb') as out:
                while remaining:
                    chunk = stream.read(min(remaining, 1024 * 1024))
                    if not chunk:
                        raise ValueError('truncated upstream blob')
                    digest.update(chunk)
                    out.write(chunk)
                    remaining -= len(chunk)
            if digest.hexdigest().encode('ascii') != oid or stream.read(1) != b'\n':
                raise ValueError('upstream blob identity mismatch')
            destination.chmod(0o755 if mode == b'100755' else 0o644)
        if stream.read(1):
            raise ValueError('unexpected trailing upstream blob data')

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--zzshare', type=Path, required=True)
    parser.add_argument('--astock', type=Path, required=True)
    args = parser.parse_args()
    interpreter = Path(sys.executable).resolve()
    if (sys.platform != 'linux' or not Path('/usr/bin/bwrap').is_file() or
            not Path('/usr/bin/prlimit').is_file() or
            sys.prefix == sys.base_prefix or interpreter.parent not in {Path('/usr/bin'), Path('/usr/local/bin')}):
        parser.error('isolated Linux audit venv and existing bubblewrap/prlimit runtime required')
    # Mount the venv dependency directories only, not the venv root, project,
    # production paths, home, .git metadata, or host environment variables.
    venv = Path(sys.prefix).resolve()
    deps = sorted({Path(sysconfig.get_path(k)).resolve() for k in ('purelib', 'platlib')})
    if not deps or any(not d.is_dir() or not d.is_relative_to(venv) for d in deps):
        parser.error('audit dependencies must belong to the isolated venv')
    with tempfile.TemporaryDirectory(prefix='fayo-upstream-audit-') as tmp:
        base = Path(tmp)
        for name, expected in PINS:
            export_reviewed(getattr(args, name), expected, base / name)
        cmd = ['/usr/bin/bwrap', '--unshare-all', '--die-with-parent', '--new-session',
               '--cap-drop', 'ALL', '--clearenv', '--setenv', 'PATH', '/usr/bin:/bin',
               '--setenv', 'LANG', 'C.UTF-8', '--setenv', 'HOME', '/tmp',
               '--setenv', 'TMPDIR', '/tmp', '--setenv', 'OMP_NUM_THREADS', '1',
               '--setenv', 'OPENBLAS_NUM_THREADS', '1', '--setenv', 'MKL_NUM_THREADS', '1',
               '--dir', '/usr', '--dir', '/usr/bin', '--dir', '/usr/local', '--dir', '/usr/local/bin',
               '--ro-bind', str(interpreter), str(interpreter),
               '--ro-bind', '/usr/bin/prlimit', '/usr/bin/prlimit',
               '--ro-bind', '/usr/lib', '/usr/lib', '--ro-bind-try', '/usr/local/lib', '/usr/local/lib',
               '--ro-bind-try', '/lib', '/lib', '--ro-bind-try', '/lib64', '/lib64',
               '--ro-bind-try', '/usr/share/zoneinfo', '/usr/share/zoneinfo',
               '--ro-bind-try', '/etc/ld.so.cache', '/etc/ld.so.cache',
               '--tmpfs', '/tmp', '--dev', '/dev', '--proc', '/proc', '--dir', '/audit',
               '--ro-bind', str(base / 'zzshare'), '/audit/zzshare',
               '--ro-bind', str(base / 'astock'), '/audit/astock', '--dir', '/audit-deps']
        dep_paths = []
        for i, dep in enumerate(deps):
            path = '/audit-deps/' + str(i)
            cmd += ['--ro-bind', str(dep), path]
            dep_paths.append(path)
        cmd += ['--chdir', '/tmp', '--', '/usr/bin/prlimit', '--as=2147483648',
                '--cpu=120', '--nofile=128', '--', str(interpreter), '-I', '-S', '-B',
                '-c', WORKER, *dep_paths]
        result = subprocess.run(cmd, env=SAFE_ENV, stdin=subprocess.DEVNULL, timeout=180)
        return result.returncode if result.returncode >= 0 else 1


if __name__ == '__main__':
    try:
        sys.exit(main())
    except (OSError, ValueError, subprocess.SubprocessError):
        print('offline audit blocked: pinned export or sandbox failed', file=sys.stderr)
        sys.exit(1)
