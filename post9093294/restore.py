from pathlib import Path
import sys,hashlib
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
root=Path(__file__).resolve().parent
cipher=AESGCM(Path(sys.argv[1]).read_bytes())
with Path(sys.argv[2]).open('xb') as out:
 for line in (root/'parts.sha256').read_text().splitlines():
  digest,part=line.split()
  b=(root/part).read_bytes()
  if hashlib.sha256(b).hexdigest()!=digest:raise ValueError(part)
  out.write(cipher.decrypt(b[:12],b[12:],part.encode()))
if hashlib.sha256(Path(sys.argv[2]).read_bytes()).hexdigest()!=(root/'archive.sha256').read_text().strip():raise ValueError('archive')
