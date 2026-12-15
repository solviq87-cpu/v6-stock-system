#!/usr/bin/env python3
"""Reconstruct reviewed candidates outside production. Never deploy or restart."""
import hashlib,json,pathlib,shutil,subprocess,sys
assert len(sys.argv)==3, 'usage: prepare-candidates.py ORIGINAL_GUARDIAN OUTPUT_DIRECTORY'
here=pathlib.Path(__file__).resolve().parent
original=pathlib.Path(sys.argv[1]).resolve(strict=True)
out=pathlib.Path(sys.argv[2]).resolve()
assert not out.is_relative_to(pathlib.Path('/workspace/v6-fayo')), 'output must be outside production'
sha=lambda b:hashlib.sha256(b).hexdigest()
old=original.read_bytes()
assert sha(old)=='966c5375fad98ea862c13a7344e1b35f9ff5796a87c930840cac53eb1e0fc75f','original Guardian changed'
source_engine=(original.parent/'self-upgrade.js').read_bytes()
assert sha(source_engine)=='458163ce34e87fc763e1653fbc5a693bd28583dba989b94399385c177e60c125','original upgrade engine changed'
out.mkdir(mode=0o700)
(out/'guardian.js').write_bytes(old)
subprocess.run(['patch','--batch','--forward','-p2','--directory',str(out),'--input',str(here/'guardian.patch')],check=True,stdout=subprocess.DEVNULL)
assert sha((out/'guardian.js').read_bytes())=='005cf7ed6dabf834eb6e038885c2d21ed8625d28f66140d79063fe0e08a7f1bb','Guardian candidate mismatch'
agent=(here/'server-mount.js').read_bytes()
assert sha(agent)=='bc45b47118942d009fa84270d549eaf462d2835837967b5b7d61c796a8a51dc8','preload candidate changed'
(out/'server-mount.js').write_bytes(agent)
compat=source_engine.replace(b"const SUPPORTED_FROM = ['1.6.7',",b"const SUPPORTED_FROM = ['1.6.8', '1.6.7',",1)
assert sha(compat)=='e4f42cf7ef7f57531f824fd20100aafe6891e0869e4b6a25bd1f2456fdf9ad7d','compatibility candidate mismatch'
(out/'self-upgrade-compatibility.js').write_bytes(compat)
for file in out.iterdir(): file.chmod(0o600)
print(json.dumps({'status':'isolated_candidates_only','productionMutated':False,'files':[{ 'name':p.name,'sha256':sha(p.read_bytes()),'bytes':p.stat().st_size} for p in sorted(out.iterdir())]},indent=2))
