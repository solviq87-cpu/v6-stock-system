#!/usr/bin/env python3
"""Build only the commit/path-tree/blob closure actually read by saved checks.
Input is local GIT_TRACE2_EVENT from existing read-only checkers. No fetch, parent
walk, full-repository archive, business execution or package installation.
"""
import argparse,hashlib,json,re,subprocess
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
def git(*args,input=None):return subprocess.check_output(['git',*args],cwd=ROOT,input=input)
def build(traces,output):
    assert output.is_dir();refs=set();trace_bindings=[];command_count=0
    for path in traces:
        raw=path.read_bytes();trace_bindings.append({'sha256':hashlib.sha256(raw).hexdigest(),'bytes':len(raw)})
        for row in map(json.loads,raw.decode().splitlines()):
            if row.get('event')!='start':continue
            argv=row['argv'];command_count+=1
            if argv[1:] == ['hash-object','--stdin']:continue
            if len(argv)!=3 or argv[1] not in ['show','rev-parse']:raise ValueError('unrecognized original Git read command: '+repr(argv))
            refs.add(argv[2])
    objects=set();trees={};resolved=[]
    def tree(oid):
        if oid not in trees:
            entries={}
            for entry in git('ls-tree','-z',oid).split(b'\0'):
                if entry:
                    info,name=entry.split(b'\t',1);mode,kind,child=info.decode().split();entries[name.decode()]=(kind,child.decode() if isinstance(child,bytes) else child)
            trees[oid]=entries
        return trees[oid]
    for ref in sorted(refs):
        match=re.fullmatch(r'([a-f0-9]{7,40})(?::(.+)|\^\{tree\})?',ref)
        if not match:raise ValueError('non-fixed historical ref: '+ref)
        commit=git('rev-parse','--verify',match[1]+'^{commit}').decode().strip();objects.add(commit)
        oid=git('rev-parse',commit+'^{tree}').decode().strip();objects.add(oid)
        parts=match[2].split('/') if match[2] else []
        if any(not p or p in ['.','..'] or '\0' in p for p in parts):raise ValueError('unsafe Git path')
        for part in parts:
            kind,oid=tree(oid)[part];objects.add(oid)
        if parts and kind!='blob':raise ValueError('expected original file blob')
        resolved.append({'requested':ref,'resolvedCommit':commit,'path':match[2],'objectId':oid})
    required=sorted(objects)
    lines=git('cat-file','--batch-check',input=('\n'.join(required)+'\n').encode()).decode().splitlines();inventory=[]
    for oid,line in zip(required,lines):
        value,kind,size=line.split();assert value==oid and kind in ['commit','tree','blob'];inventory.append({'oid':oid,'type':kind,'bytes':int(size)})
    assert len(lines)==len(required)
    # Explicit IDs only: --revs would follow parents and is deliberately absent.
    packed=git('pack-objects','--stdout',input=('\n'.join(required)+'\n').encode())
    manifest={'schemaVersion':1,'classification':'self-contained-fixed-Git-read-set-not-history-completion','requiredReadReferences':resolved,'requiredObjects':inventory,'packedObjectIds':required,
        'packSha256':hashlib.sha256(packed).hexdigest(),'packBytes':len(packed),'sourceTraceBindings':trace_bindings,'observedGitReadCommands':command_count,
        'parentTraversal':False,'recursiveWholeRepositoryIncluded':False,'privateEnvironmentOrRuntimeFilesCollected':False,
        'scope':'only fixed commit/path reads observed in the bound canonical checks; future consumers must retain or explicitly extend this set'}
    with (output/'ci-evidence-history.pack').open('xb') as f:f.write(packed)
    with (output/'ci-evidence-history.json').open('x',encoding='utf8') as f:json.dump(manifest,f,ensure_ascii=False,indent=2);f.write('\n')
    print(json.dumps({'objects':len(inventory),'commits':sum(x['type']=='commit' for x in inventory),'packBytes':len(packed),'packSha256':manifest['packSha256'],'newBusinessRuns':0}))
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--trace',type=Path,action='append',required=True);p.add_argument('--output',type=Path,required=True);a=p.parse_args();build(a.trace,a.output)
