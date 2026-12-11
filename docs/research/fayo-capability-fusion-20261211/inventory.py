#!/usr/bin/env python3
"""Offline, fixed-Git-tree lexical inventory; never imports business code or reads private data."""
import argparse, csv, gzip, hashlib, json, posixpath, re, subprocess
from pathlib import Path
BASE = '2c9fdbb07a84915b387294cca44d5bb848c5f73e'
ROOT = Path(__file__).resolve().parents[3]
HERE = Path(__file__).resolve().parent
EXT = ('.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx')
# Lexical candidates only: comments/strings may match, computed references may be missed.
REF = re.compile(r'''(?:require\s*\(\s*|import\s*\(\s*|\bfrom\s*|\bimport\s*)['"]([^'"\n]+)['"]''')
def git(*args):
    return subprocess.check_output(['git', '-C', str(ROOT), *args])
def resolve(source, spec, paths):
    if not spec.startswith('.'):
        return '', 'external-or-alias'
    p = posixpath.normpath(posixpath.join(posixpath.dirname(source), spec))
    for candidate in [p, *(p+x for x in ('.js','.mjs','.cjs','.ts','.json')), *(p+'/index'+x for x in ('.js','.mjs','.cjs','.ts'))]:
        if candidate in paths:
            return candidate, 'literal-resolved'
    return '', 'relative-unresolved'
def category(p):
    if '/tests/' in p or '/fixtures/' in p: return 'test-or-fixture'
    if p.startswith(('docs/', 'V6_BO/docs/')): return 'research-document-or-evidence'
    if '/config/' in p: return 'configuration-or-catalogue'
    if '/public/' in p: return 'client-or-static'
    if '/src/' in p or p in ('V6_BO/server.js','V6_BO/em.js'): return 'implementation'
    if '/scripts/' in p or p.startswith('.github/'): return 'tool-or-task-definition'
    return 'other-tracked-asset'
def write_tsv(out, name, fields, rows):
    with (out/name).open('w', encoding='utf-8', newline='') as f:
        w=csv.writer(f,delimiter='\t',lineterminator='\n'); w.writerow(fields); w.writerows(rows)
    if name in ('assets.tsv','references.tsv','consumer-gaps.tsv','declarations.tsv'):
        f=out/name; (out/(name+'.gz')).write_bytes(gzip.compress(f.read_bytes(),mtime=0)); f.unlink()
def build(out):
    # Read committed objects, including binary artifacts; no dependency on working tree or runtime files.
    listing=git('ls-tree','-r','-z',BASE).split(b'\0')
    entries=[]
    for line in listing:
        if not line: continue
        meta,path=line.split(b'\t',1); mode,kind,blob=meta.decode().split()
        if kind=='blob': entries.append((path.decode(),blob))
    paths={p for p,_ in entries}; out.mkdir(parents=True,exist_ok=True)
    proc=subprocess.Popen(['git','-C',str(ROOT),'cat-file','--batch'],stdin=subprocess.PIPE,stdout=subprocess.PIPE)
    assets=[]; edges=[]; texts={}; hashes={}
    for p,blob in entries:
        proc.stdin.write((blob+'\n').encode());proc.stdin.flush()
        header=proc.stdout.readline().split(); size=int(header[2]); data=proc.stdout.read(size); assert proc.stdout.read(1)==b'\n'
        digest=hashlib.sha256(data).hexdigest(); hashes[p]=digest
        assets.append((p,category(p),blob,digest,size,'exists-in-git','unknown','unknown'))
        if p.endswith(EXT) and size<=2*1024*1024:
            t=data.decode('utf-8',errors='replace');texts[p]=t
            for m in REF.finditer(t):
                target,status=resolve(p,m.group(1),paths)
                edges.append((p,t.count('\n',0,m.start())+1,m.group(1),target,status,category(p)))
    proc.stdin.close(); assert proc.wait()==0; proc.stdout.close()
    write_tsv(out,'assets.tsv',['path','class','git_blob','sha256','bytes','existence','runtime','actual_value'],assets)
    write_tsv(out,'declarations.tsv',['path','line','declaration_candidate','kind','scope'],[
        (p,t.count('\n',0,m.start())+1,m.group(2),m.group(1),'lexical-not-export-or-execution-proof')
        for p,t in sorted(texts.items()) for m in re.finditer(r'\b(function|class)\s+([A-Za-z_$][\w$]*)',t)])
    write_tsv(out,'references.tsv',['consumer_candidate','line','specifier','producer_candidate','resolution','consumer_class'],edges)
    inbound={p:[] for p in texts}
    for source,line,spec,target,status,cat in edges:
        if target in inbound: inbound[target].append((source,line,cat))
    write_tsv(out,'consumer-gaps.tsv',['producer','literal_consumers','non_test_literal_consumers','interpretation'],[
        (p,len(v),sum(c not in ('test-or-fixture','research-document-or-evidence') for _,_,c in v),'no-literal-consumer-not-proof-of-unused')
        for p,v in sorted(inbound.items()) if not any(c not in ('test-or-fixture','research-document-or-evidence') for _,_,c in v)])
    duplicates={}
    for p,d in hashes.items(): duplicates.setdefault(d,[]).append(p)
    write_tsv(out,'byte-duplicates.tsv',['sha256','paths','interpretation'],[(d,' | '.join(ps),'same-bytes-not-proof-of-redundant-business') for d,ps in sorted(duplicates.items()) if len(ps)>1])
    caps=json.loads((HERE/'capabilities.json').read_text())
    rows=[]
    for c in caps:
        for p in c['files']:
            assert p in paths, p
            consumers=inbound.get(p,[])
            rows.append((c['id'],c['name'],p,hashes[p],c['input'],c['output'],c['consumer'],c['owner'],len(consumers),
                ' | '.join(f'{s}:{line}' for s,line,_ in consumers),'unknown','unknown',c['gap']))
    write_tsv(out,'capability-relations.tsv',['id','capability','producer','sha256','inputs','outputs','intended_consumer','integration_owner','lexical_references','reference_anchors','runtime','actual_value','gap'],rows)
    summary={'baseline':BASE,'scope':'all committed blobs, lexical JS/TS references; semantic groups are reviewed entry points, not exhaustive function certification',
        'tracked_blobs':len(assets),'source_text_files':len(texts),'lexical_references':len(edges),
        'resolved':sum(x[4]=='literal-resolved' for x in edges),'relative_unresolved':sum(x[4]=='relative-unresolved' for x in edges),
        'no_non_test_literal_consumer':sum(not any(c not in ('test-or-fixture','research-document-or-evidence') for _,_,c in v) for v in inbound.values()),
        'reviewed_capability_groups':len(caps),'runtime_certified':False,'business_value_certified':False,
        'limitations':['lexical parser may match comments and misses computed loaders, file I/O, API/SSE/event data flow',
            'same-byte files may be compatibility copies; zero inbound is not unused proof',
            'tracked archives are inventoried by hash only; no private or production archive inspected',
            'historical API/UI matrices retained as historical evidence, not rerun or upgraded to current production proof']}
    (out/'summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps(summary,ensure_ascii=False))
if __name__=='__main__':
    a=argparse.ArgumentParser();a.add_argument('--output',type=Path,default=HERE/'evidence');build(a.parse_args().output)
