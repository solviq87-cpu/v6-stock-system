"""Assemble the pinned PRs in a fresh detached worktree for review and testing."""
import argparse
from collections import defaultdict
import json
from pathlib import Path
import re
import subprocess


here = Path(__file__).resolve().parent
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('worktree', type=Path, help='destination path that does not exist')
args = parser.parse_args()
trial = args.worktree.absolute()
if trial.exists():
    parser.error('destination already exists')
receipt = json.loads((here.parent / 'receipt.json').read_text())
base, refs = receipt['base'], receipt['refs']
repo = Path.cwd()


def git(*args, cwd=trial, data=None, check=True):
    return subprocess.run(['git', *args], cwd=cwd, input=data, check=check,
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE)


def original(ref, path):
    return git('show', ref + ':' + path, cwd=repo).stdout


git('worktree', 'add', '--quiet', '--detach', str(trial), refs['topic'], cwd=repo)
for number, ref in refs.items():
    if number == 'topic':
        continue
    assert git('merge-base', base, ref).stdout.decode().strip() == base
    delta = git('diff', '--binary', base + '...' + ref, '--', 'V6_BO', 'V6_WEB', 'docs').stdout
    apply = git('apply', '--3way', '--index', '-', data=delta, check=False)
    if apply.returncode:
        path = 'V6_BO/tests/evolution-statistics.test.js'
        conflicts = git('diff', '--name-only', '--diff-filter=U').stdout.decode().splitlines()
        if number != '660' or conflicts != [path]:
            raise RuntimeError(apply.stderr.decode())
        (trial / path).write_bytes(original(refs['topic'], path))
        git('add', '--', path)
        git('apply', '--index', str(here / 'interop-evolution-test.patch'))

fixture = 'docs/evidence-acquisition/validation/e1-history-fixture.patch'
git('apply', '--check', fixture)
git('apply', '--index', fixture)

# Each peer only added root-document paragraphs. Keep every original line and
# every insertion at its dev line boundary, in PR-number order for shared slots.
for path in ('DEPLOYMENT.md', 'HANDOFF.md'):
    baseline = original(base, path).splitlines(keepends=True)
    insertions = defaultdict(list)
    for ref in refs.values():
        peer = original(ref, path)
        diff = git('diff', '-U0', base, ref, '--', path).stdout.splitlines(keepends=True)
        added = defaultdict(list)
        point = None
        for line in diff:
            if line.startswith(b'@@ '):
                hunk = re.match(rb'@@ -(\d+),0 \+\d+(?:,\d+)? @@', line)
                if not hunk:
                    raise ValueError('root handoff includes changes beyond insertions: ' + path)
                point = int(hunk[1])
            elif point is not None and line.startswith(b'+'):
                added[point].append(line[1:])
        def compose(extra):
            return b''.join(part for index in range(len(baseline) + 1)
                            for part in [*extra.get(index, []), *baseline[index:index+1]])
        assert compose(added) == peer, 'individual contribution could not be reproduced'
        for at, lines in added.items():
            insertions[at].extend(lines)
    (trial / path).write_bytes(compose(insertions))
    git('add', '--', path)

tree = git('write-tree').stdout.decode().strip()
assert tree == receipt['assembledTree'], tree
print(tree)
print(git('rev-parse', tree + ':V6_BO').stdout.decode().strip())
