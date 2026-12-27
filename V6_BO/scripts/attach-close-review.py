"""Attach only a reviewed, private, read-only market archive to an existing Windows package."""
from pathlib import Path
import hashlib,json,sys,zipfile

def attach(bundle,directory,output):
    prefix='tian-shu-windows-host/'
    with zipfile.ZipFile(bundle) as source:
        records=json.loads(source.read(prefix+'payload/src/core/close-membership-receipts.json'))
        added={}
        for day,record in records.items():
            files={'close/'+day+'.json':record['archiveSha256'],**{'kline/'+symbol+'.json':sha for symbol,sha in record['history'].items()}}
            for name,sha in files.items():
                if '..' in name or not name.isascii() or name.count('/')!=1 or '\\' in name:
                    raise ValueError('invalid path')
                file=directory/name
                if file.is_symlink() or not file.resolve().is_relative_to(directory.resolve()) or file.stat().st_size>12*1024**2:
                    raise ValueError(name)
                raw=file.read_bytes()
                if hashlib.sha256(raw).hexdigest()!=sha:
                    raise ValueError(name)
                added['review/'+name]=raw
        checks=source.read(prefix+'SHA256SUMS.txt').decode().splitlines()
        for line in checks:
            sha,name=line.split('  ',1)
            if name.startswith('review/') or hashlib.sha256(source.read(prefix+name)).hexdigest()!=sha:
                raise ValueError('bundle mismatch')
        if len(checks)+1!=len(source.namelist()):
            raise ValueError('unexpected entries')
        with zipfile.ZipFile(output,'x',zipfile.ZIP_DEFLATED) as dest:
            for line in checks:
                name=prefix+line.split('  ',1)[1]
                dest.writestr(source.getinfo(name),source.read(name))
            for name,raw in sorted(added.items()):
                dest.writestr(prefix+name,raw)
                checks.append(hashlib.sha256(raw).hexdigest()+'  '+name)
            dest.writestr(prefix+'SHA256SUMS.txt','\n'.join(checks)+'\n')
if __name__=='__main__':
    attach(*map(Path,sys.argv[1:]))
