"""Skip files supplied since 19739e0a, keeping the guard checks intact."""
from pathlib import Path
import sys,re,hashlib
base,view,dest=map(Path,sys.argv[1:])
chunks=re.split(r'(?=^--- a/)',base.read_text(),flags=re.M)
wanted=['muse-116-fn072-fn048-wiring','muse-candidate-gen-h345','muse-candidate-f1-401-deeplink']
kept=[x for x in chunks if any(x.startswith('--- a/V6_BO/test/'+p+'.test.mjs\n') for p in wanted)]
assert len(kept)==3
(dest/'remaining.diff').write_text(''.join(kept))
before=view.read_text()
old='- if(reply?.ok===false||r?.canTrain!==false||!Array.isArray(r?.rows)||'
new='- if(r?.canTrain!==false||!Array.isArray(r?.rows)||'
assert before.count(old)==1 and before.count('index 986352aa..d75e11f1 100644')==1
# phoenix-card-readouts already imports receiptOk in the current candidate.
phoenix=before.index('diff --git a/V6_BO/public/nova/phoenix-card-readouts.mjs ')
start=before.index('@@ -1,3 +1,4 @@',phoenix)
end=before.index('@@ -368,7 +369,7 @@',start)
assert "+import {receiptOk} from './muse-wiring-state.mjs';" in before[start:end]
before=(before[:start]+before[end:].replace('@@ -368,7 +369,7 @@','@@ -379,7 +379,7 @@',1)).replace('index 4a48f782..67b63ad6 100644\n','')
(dest/'views.diff').write_text(before.replace(old,new).replace('index 986352aa..','index 47660c7a..'))
for name in ['remaining.diff','views.diff']:print(name,hashlib.sha256((dest/name).read_bytes()).hexdigest())
