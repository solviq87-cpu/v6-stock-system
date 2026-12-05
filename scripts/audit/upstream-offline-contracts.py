#!/usr/bin/env python3
"""Run reviewed pinned upstream test classes with Python socket egress denied.

Use an isolated audit venv, never the production environment. This is a Python
socket audit guard, not a kernel sandbox or approval for live data collection.
"""
import argparse
import json
import subprocess
import sys
import unittest
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('--zzshare', type=Path, required=True)
parser.add_argument('--astock', type=Path, required=True)
args = parser.parse_args()
for root, expected in [(args.zzshare, 'a2afbcc1bda72d96cf4526d52a68a3dd50d01ca4'),
                       (args.astock, '0121f1ed0fa44025c13f96cb8b03062b31fc3938')]:
    sha = subprocess.check_output(['git', '-C', str(root), 'rev-parse', 'HEAD'], text=True).strip()
    dirty = subprocess.check_output(['git', '-C', str(root), 'status', '--porcelain', '--untracked-files=no'], text=True)
    if sha != expected or dirty:
        parser.error('upstream must be the clean reviewed pinned revision')
blocked = []
def audit(event, values):
    if event in {'socket.connect', 'socket.getaddrinfo', 'socket.sendto', 'subprocess.Popen', 'os.system'}:
        blocked.append(event)
        raise RuntimeError('offline audit forbids network or child execution')
sys.addaudithook(audit)
sys.path[:0] = [str(args.zzshare.resolve()), str((args.zzshare / 'test').resolve()),
                str((args.astock / 'tests').resolve())]
names = ['test_transport_offline.TransportTests', 'test_official_data.OfficialDataTests',
         'test_v37_adjust_factor.SinaAdjustTests', 'test_v310_sources.TickTests']
suite = unittest.TestSuite(unittest.defaultTestLoader.loadTestsFromName(name) for name in names)
result = unittest.TextTestRunner(verbosity=2).run(suite)
print(json.dumps({'classes': names, 'tests': result.testsRun, 'failures': len(result.failures),
                  'errors': len(result.errors), 'skipped': len(result.skipped),
                  'blockedOperations': blocked, 'liveDataVerified': False}))
sys.exit(0 if result.wasSuccessful() and not blocked else 1)
