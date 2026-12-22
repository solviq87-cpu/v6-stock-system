"""Exercise the actual export verifier with disposable, in-memory copies only."""
import csv
import hashlib
import io
import json
from pathlib import Path
import runpy
import sys
import warnings
import zipfile


def check(package, commit):
    verify = runpy.run_path(str(Path(__file__).with_name('verify-1149-export.py')))['verify']
    original = Path(package).read_bytes()
    result = verify(io.BytesIO(original),commit)
    rejected = []
    def reject(case, candidate, pin, reason):
        try:
            verify(candidate,pin)
        except ValueError as error:
            if reason not in str(error):
                raise
            rejected.append(case)
        else:
            raise AssertionError(case)
    reject('wrongCommit',io.BytesIO(original),'0'*40,'受测提交不匹配')
    with zipfile.ZipFile(io.BytesIO(original)) as archive:
        def alter(name, mutate=None, duplicate=False):
            copy=io.BytesIO()
            with zipfile.ZipFile(copy,'w') as output:
                for member in archive.namelist():
                    if member!=name or duplicate:
                        output.writestr(member,archive.read(member))
                if mutate:
                    rows=list(csv.reader(io.StringIO(archive.read(name).decode('utf-8-sig'))))
                    mutate(rows)
                    buf=io.StringIO()
                    csv.writer(buf).writerows(rows)
                    with warnings.catch_warnings():
                        warnings.simplefilter('ignore',UserWarning)
                        output.writestr(name,buf.getvalue().encode('utf-8-sig'))
            return copy
        def swap(rows):
            a=rows[1]
            b=next(r for r in rows[2:] if r[3]!=a[3])
            a[3],b[3]=b[3],a[3]
        reject('sameTotals',alter('FAYO-1149.csv',swap),commit,'不符 FAYO-1149.csv')
        def change(rows):
            rows[1][5]='isolated negative control'
        reject('signoffFinding',alter('formal-signoffs.csv',change),commit,'不符 formal-signoffs.csv')
        reject('duplicate',alter('formal-signoffs.csv',change,True),commit,'重名')
        reject('missing',alter('64-external.csv'),commit,'缺失')
    return dict(result,packageSHA256=hashlib.sha256(original).hexdigest(),rejected=rejected)


if __name__=='__main__':
    print(json.dumps(check(*sys.argv[1:]),ensure_ascii=False,indent=2))
