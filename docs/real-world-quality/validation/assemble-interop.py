"""Assemble the real-world and peer changes in an isolated detached worktree."""
from argparse import ArgumentParser
from collections import Counter
from difflib import SequenceMatcher
from pathlib import Path
import json
import subprocess

parser = ArgumentParser(description=__doc__)
parser.add_argument('worktree', type=Path)
parser.add_argument('--base', default='2f07d70dcbd153dbacdbeb6911e6ec217c3dc586')
parser.add_argument('--topic', default='a8befbc36da0e3c933d249d38b799ec9204a6779')
args = parser.parse_args()
trial = args.worktree.absolute()
if trial.exists():
    parser.error('workspace already exists')
repo = Path.cwd()
base, topic = args.base, args.topic
peers = {
    '660': '01139661ff36d6ebfcc9fef5102bf4df293801e6',
    '661': '79ae5ef8aab70fc03787c92be786a2da06e833b4',
    '662': '717788bb67b850d8cd284f845c0d64d1e30ba155',
    '663': '521d1ddd384fe43411b582cc7299eb6f19c09790',
    '664': '07989c41bb44aa50fb226aa35c49522a41e88951',
}

def git(*args, cwd=trial, data=None):
    return subprocess.run(['git', *args], cwd=cwd, input=data, stdout=subprocess.PIPE, check=True).stdout

def text(*args):
    return git(*args).decode().strip()

def insert_sections(previous, fork, peer):
    """Map peer-only insertions to their original unchanged lines in the accumulated file."""
    output = previous.copy()
    slots = {}
    for tag, x, y, z, w in SequenceMatcher(None, fork, previous, autojunk=False).get_opcodes():
        if tag == 'equal':
            for i in range(x, y):
                slots[i] = z + i - x
    slots[len(fork)] = len(previous)
    growth = 0
    for tag, x, y, z, w in SequenceMatcher(None, fork, peer, autojunk=False).get_opcodes():
        if tag == 'equal':
            continue
        if tag != 'insert':
            raise ValueError('peer root document no longer contains only insertions')
        if x not in slots and (x == 0 or x-1 not in slots):
            raise ValueError('unresolved document line boundary')
        pos = slots[x] if x in slots else slots[x-1] + 1
        pos += growth
        output[pos:pos] = peer[z:w]
        growth += w-z
    assert Counter(output) == Counter(previous)+(Counter(peer)-Counter(fork))
    return output

git('worktree','add','--quiet','--detach',str(trial),topic,cwd=repo)
assert text('merge-base',base,topic) == base
refs = {'topic':topic, **peers}
forks = {n:text('merge-base',base,r) for n,r in refs.items()}
paths = {n:set(text('diff','--name-only',forks[n],r).splitlines()) for n,r in refs.items()}
overlaps = {f'{a}+{b}': sorted(paths[a]&paths[b]) for i,a in enumerate(refs)
            for b in list(refs)[i+1:] if paths[a]&paths[b]}
root_docs = ('DEPLOYMENT.md','HANDOFF.md')
already_present = []
for n,r in peers.items():
    if text('merge-base',topic,r) == r:
        already_present.append(n)
        continue
    ancestor = forks[n]
    delta = git('diff','--binary',ancestor,r,'--','.',*[':(exclude)'+p for p in root_docs])
    git('apply','--3way','--index','-',data=delta)
    for p in root_docs:
        if p not in paths[n]:
            continue
        before = (trial/p).read_bytes().splitlines(keepends=True)
        fork = git('show',ancestor+':'+p).splitlines(keepends=True)
        peer = git('show',r+':'+p).splitlines(keepends=True)
        (trial/p).write_bytes(b''.join(insert_sections(before, fork, peer)))
        git('add','--',p)

tree = text('write-tree')
print(json.dumps({'base':base,'topic':topic,'peers':peers,'forks':forks,'overlaps':overlaps,
    'alreadyPresent':already_present,'paths':{n:sorted(ps) for n,ps in paths.items()},'rawTree':tree,'rawV6Tree':text('rev-parse',tree+':V6_BO')},indent=2))
