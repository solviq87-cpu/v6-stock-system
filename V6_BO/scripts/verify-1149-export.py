"""Reconcile a candidate ZIP with original field positions and the Git objects it cites."""
import collections
import csv
import hashlib
import io
import json
from pathlib import Path
import re
import subprocess
import sys
import runpy
import tempfile
import zipfile


def compare_snapshot(candidate, expected):
    # ZIP timestamps and compression are irrelevant, member names and contents are not.
    names = candidate.namelist()
    if len(set(names))!=len(names) or set(names)!=set(expected.namelist()):
        raise ValueError('证据包有重名、缺失或额外文件')
    for member in expected.infolist():
        name = member.filename
        if candidate.getinfo(name).file_size!=member.file_size or candidate.read(name)!=expected.read(name):
            raise ValueError('受测提交与包内文件不符 '+name)


def verify(package, expected_commit=None):
    if not __debug__:
        raise ValueError('Run without -O')
    with zipfile.ZipFile(package) as z:
        def table(name):
            return list(csv.reader(io.StringIO(z.read(name+'.csv').decode('utf-8-sig'))))[1:]
        def proof(name):
            return json.loads(z.read('evidence/'+name))
        tasks=table('FAYO-1149')
        sha=tasks[0][12]
        if not re.fullmatch('[a-f0-9]{40}',sha) or expected_commit is not None and sha!=expected_commit:
            raise ValueError('受测提交不匹配')
        # Use only the local exporter. Never run code supplied by the archive.
        exporter=runpy.run_path(str(Path(__file__).with_name('export-1149.py')))
        if exporter['git']('rev-parse','--verify',sha+'^{commit}').decode().strip()!=sha:
            raise ValueError('受测提交无效')
        with tempfile.TemporaryDirectory() as staging:
            exporter['export'](Path(staging),sha)
            with zipfile.ZipFile(Path(staging)/'FAYO-1149-evidence.zip') as expected:
                compare_snapshot(z,expected)
        by_id={r[0]:r for r in tasks}
        ledger=proof('fayo-1149-development.json')
        assert len(tasks)==len(by_id)==1229 and collections.Counter(r[3] for r in tasks)==ledger['exclusiveCounts']
        originals={r[0]:r[3] for r in table('original/items')}
        assert originals.keys()==by_id.keys()
        if ledger.get('candidateReview'):
            reviewed=table('candidate-review-84')
            remaining=table('closure-remaining')
            assert len(reviewed)==len({r[0] for r in reviewed})==151
            assert len(remaining)==len(tasks)-ledger['signed']
            assert {r[0] for r in remaining}=={t['id'] for t in ledger['tasks'] if not t['signed']}
            assert all(r[2]==by_id[r[0]][3] and r[6] and r[7] for r in remaining)
            if any(t.get('reviewWindow') for t in ledger['tasks']):
                open_rows={r[0]:r for r in remaining}
                for t in ledger['tasks']:
                    if t['signed']:continue
                    r=open_rows[t['id']]
                    assert r[5].strip() and r[8].strip() and r[5]!='原代码完整待集成'
                    assert r[6]!='按该项原标准取得独立证据、实操并复查'
                    if t.get('reviewWindow'):assert r[7]==t['reviewWindow']
                    if t.get('remainingCondition') and t['state'] not in (3,5):
                        assert r[6]==t['remainingCondition']
            if 'evidence/fayo-1149-closure-actions.json' in z.namelist():
                actions=table('closure-actions')
                sources=set(exporter['git']('ls-tree','-r','--name-only',sha).decode().splitlines())
                assert len(actions)==len(remaining)==len({a[0] for a in actions})
                rules=proof('fayo-1149-closure-actions.json')
                planned={k:(g['mode'],g['action']) for g in rules for k in g['ids']}
                for k,title,state,mode,action,basis,need,when,source,version in actions:
                    r=open_rows[k]
                    assert version==sha and title==originals[k] and state==by_id[k][3]
                    assert [basis,need,when,source]==r[5:9] and mode and action
                    if state=='外部条件阻断':assert mode=='原外部阻断'
                    elif state=='已完成开发、等待交易时段验证':assert mode=='原盘中待验'
                    else:assert planned[k]==(mode,action)
                    if source.startswith('fayo-1149-'):
                        for path in source.split('、'):assert 'evidence/'+path in z.NameToInfo,(k,path)
                    else:
                        path=re.split(r'[: （]',source)[0]
                        assert path in sources or 'V6_BO/'+path in sources,(k,path)
                if 'ready-review.csv' in z.namelist():
                    ready=table('ready-review')
                    assert len(ready)==len({r[0] for r in ready})
                    assert ready==[[k,by_id[k][1],title,action,basis,need,source,version]
                                   for k,title,state,mode,action,basis,need,when,source,version in actions
                                   if mode=='提交复核' and state=='候选完成']
                    assert all('evidence/'+p in z.NameToInfo for r in ready for p in r[6].split('、'))
        if 'intradayReview' in ledger:
            original_window=table('intraday-11')
            pending_window=table('current-intraday')
            expected_ids={'MD14','MD15','MD16','MD24','MD36','ACT13','FD182','FD191','FD200','FD209','FD229'}
            assert len(original_window)==11 and {r[0] for r in original_window}==expected_ids
            indexed={t['id']:t for t in ledger['tasks']}
            pending={k for k,v in indexed.items() if v['state']==3}
            assert len(pending_window)==len(pending) and {r[0] for r in pending_window}==pending
            for k,title,_,state,basis,links,signoff in original_window+pending_window:
                assert title==originals[k] and state==by_id[k][3] and basis and links
                assert signoff==indexed[k].get('signoff','')
            external_rows=table('64-external')
            assert len(external_rows)==len({r[0] for r in external_rows})==64
            for k,_,state,_,_,action,need,_ in external_rows:
                assert state==by_id[k][3]
                if indexed[k]['signed']:
                    findings=proof(indexed[k]['signoff'])['items']
                    assert not need and action==next(item['finding'] for item in findings if item['id']==k)
        cards=table('40-cards')
        reads=table('297-fields')
        writes=table('post-fields')
        routes=table('68-routes')
        archive=proof(ledger['latestArchivePass']['proof'])
        assert len(cards)==len({r[0] for r in cards})==40
        assert len(routes)==len({r[0] for r in routes})==68
        assert {r[1].split()[0]:r[6] for r in routes}==archive['routes']
        assert len(reads)==297 and len(writes)==118
        assert sorted([[r[0],*r[2].split()[2:],r[7]] for r in reads])==sorted(archive['fields'])
        for method,rows in [('GET',reads),('POST',writes)]:
            expected=[(card,k,title) for k,title in originals.items() if k.startswith('FD') and title.split()[1]==method
                      for card in title.split()[0].split('、')]
            assert sorted(expected)==sorted(tuple(r[:3]) for r in rows)
        if 'post-open.csv' in z.namelist():
            outstanding=table('post-open')
            positions=collections.defaultdict(list)
            for card,key,_,state,*_ in writes:
                assert state==by_id[key][3]
                positions[key].append(card)
            assert len(positions)==87
            assert len(outstanding)==len({r[0] for r in outstanding})
            assert {r[0] for r in outstanding}==set(positions)&set(open_rows)
            assigned={r[0]:r for r in actions}
            for key,card_locations,url,title,state,mode,*rest in outstanding:
                assert sorted(card_locations.split('、'))==sorted(positions[key])
                assert title==originals[key] and url==title.split()[2]
                assert [state,mode]==assigned[key][2:4] and rest==assigned[key][5:]
        repairs=next(t for t in ledger['tasks'] if t['id']=='REPORT12').get('repairProof')
        if repairs:
            report=proof(repairs)
            rows=table('repairs')
            assert len(rows)==len(report['rows'])==len({r[5] for r in rows})
            runtime=('V6_BO/scripts/prepare-scan-history.js','V6_BO/server.js','V6_BO/public/','V6_BO/src/','V6_WEB/src/')
            recorded=set()
            for ids,issue,cause,repair,result,commit,files,refs,base,end in rows:
                assert set(ids.split())<=set(originals) and all([issue,cause,repair,result,files,refs])
                assert base==report['base'] and end==report['through']
                assert all('evidence/'+name in z.namelist() for name in refs.split())
                recorded.add(commit)
            assert recorded=={r['commit'] for r in report['rows']}
            assert all(len(v)==40 and all(c in '0123456789abcdef' for c in v) for v in recorded|{base,end})
            # A shallow clone can still verify the pinned files and CSV. When
            # the base is available, also verify the actual first-parent diff.
            commits=exporter['git']('rev-list','--first-parent',sha).decode().splitlines()
            if base in commits:
                assert commits.index(end)<commits.index(base)
                covered=set(commits[commits.index(end):commits.index(base)])
                assert recorded<=covered
                changed=set(exporter['git']('log','--first-parent','--format=%H',base+'..'+end,'--',*runtime).decode().split())
                assert changed<=recorded
                for row in rows:
                    paths=exporter['git']('diff','--name-only',row[5]+'^',row[5]).decode().splitlines()
                    assert row[6].split()==[p for p in paths if p.startswith(runtime+('V6_BO/scripts/verify',))]
        page_report=next(t for t in ledger['tasks'] if t['id']=='REPORT03').get('pageChecklistProof')
        if page_report:
            pages=proof(page_report)['cards']
            assert len(pages)==40 and {r[0] for r in cards}=={f'C{i:02d}' for i in range(1,41)}
        for row in cards:
            k=row[0]
            a=[r for r in reads if r[0]==k]
            b=[r for r in writes if r[0]==k]
            if page_report:
                page=pages[int(k[1:])-1]
                assert row[1]==originals[k] and row[14]==page_report and page[0].split()[0]==k
                assert [row[15],*json.loads(row[16])]==page and len(page)>1
                assert row[18]==(ledger['latestArchivePass']['proof'] if a else '未纳入') and row[19]==sha
                assert sorted(filter(None,row[17].split('、')))==sorted(r[1] for r in a if r[3]=='ok' and r[7]!='ok')
            assert row[2]==by_id[k][3] and row[7]==by_id[k][4] and row[6]
            assert len(a)==int(row[4]) and len(b)==int(row[10])
            for source,total,gaps in [(3,3,5),(7,8,9)]:
                failed=[r[1]+' '+r[source] for r in a if r[source]!='ok']
                assert row[total]==(str(len(a)-len(failed)) if a else '未纳入')
                assert sorted(filter(None,row[gaps].split('、')))==sorted(failed)
            assert sorted(filter(None,row[11].split('、')))==sorted(r[1] for r in b if by_id[r[1]][4]=='否')
        index=table('evidence-index')
        names={r[0] for r in index}
        assert len(names)==len(index) and names=={n[9:] for n in z.namelist() if n.startswith('evidence/')}
        for rows,col in [(cards,6),(reads,10),(writes,5),(routes,8)]:
            assert all(set(r[col].split('、'))<=names for r in rows)
        for name,digest,commit,_ in index:
            assert re.fullmatch(r'fayo-1149-[\w.-]+\.json',name) and re.fullmatch('[a-f0-9]{40}',commit)
            assert hashlib.sha256(z.read('evidence/'+name)).hexdigest()==digest
        refs=''.join(commit+':docs/validation/'+name+'\n' for name,_,commit,_ in index)
        data=subprocess.check_output(['git','cat-file','--batch'],input=refs.encode(),cwd=Path(__file__).resolve().parents[2])
        stream=io.BytesIO(data)
        for name,digest,_,_ in index:
            _,kind,size=stream.readline().split()
            assert kind==b'blob' and hashlib.sha256(stream.read(int(size))).hexdigest()==digest,name
            assert stream.read(1)==b'\n'
        result=dict(commit=tasks[0][12],cards=len(cards),routes=len(routes),reads=len(reads),writes=len(writes),
                    writeTasks=len({r[1] for r in writes}),indexed=len(index),
                    cumulative=sum(r[3]=='ok' for r in reads),single=sum(r[7]=='ok' for r in reads),
                    gaps=dict(collections.Counter(r[0] for r in reads if r[3]=='ok' and r[7]!='ok')),
                    routeGaps=[r[0] for r in routes if r[2]=='已读取' and r[6]!='已读取'])
        if 'closure-actions.csv' in z.namelist():
            result['closureActions']=dict(collections.Counter(r[3] for r in table('closure-actions')))
        assert {r[12] for r in tasks}=={result['commit']}
        return result


if __name__=='__main__':
    if not __debug__:
        raise SystemExit('Run without -O')
    print(json.dumps(verify(*sys.argv[1:]),ensure_ascii=False,indent=2))
