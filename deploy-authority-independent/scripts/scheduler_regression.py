"""Replay the repository's own scheduler and receipt checks without outbound sockets."""
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
from offline_drill import CANDIDATE, NODE, WORK, deny_egress, env, git, require, source_tree

CASES = [
    'fayo-scheduler-liveness', 'feishu-transport-scheduler', 'shortline-notice-scheduler',
    'shortline-notice-faults', 'fayo-a-notification-receipt-integrity',
    'notification-reservation-persistence', 'notification-dedup-audit',
    'feishu-unknown-no-retry', 'notification-identity-reconciliation', 'risk-alert-lifecycle',
    'function-integration-notification-recovery', 'notification-delivery-view'
]


def run(directory):
    root = directory/'V6_BO'
    source_tree(root, CANDIDATE)
    (root/'tests').mkdir()
    tests = ['tests/'+case+'.test.js' for case in CASES]
    for test in tests:
        (root/test).write_bytes(git('show', CANDIDATE+':V6_BO/'+test))
    proc = subprocess.run([NODE,'--test','--test-concurrency=1',*tests],cwd=root,
                          env=env(directory),preexec_fn=deny_egress,timeout=180,
                          stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
    counts = {key:int(n) for key,n in re.findall(r'^# (tests|pass|fail|skipped|cancelled|todo) (\d+)$',
                                                  proc.stdout,re.MULTILINE)}
    if proc.returncode:
        print('\n'.join(line[:200] for line in proc.stdout.splitlines() if
                        line.startswith('not ok') or 'Error:' in line or 'error: ' in line))
    require(proc.returncode==0 and counts['tests']==counts['pass'] and counts['pass']>=len(CASES),
            'offline scheduler or receipt regressions failed')
    return dict(revision=CANDIDATE,scope='repository tests only, outbound calls denied, no live delivery',tests=tests,counts=counts)


if __name__=='__main__':
    os.umask(0o077)
    with tempfile.TemporaryDirectory(dir=WORK) as folder:
        print(json.dumps(run(Path(folder)),indent=2))
