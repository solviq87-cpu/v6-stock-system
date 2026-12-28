"""Build a disposable pre-scan research model. Never modify the installed model."""
import os,shutil,subprocess,sys,tempfile
from pathlib import Path

with tempfile.TemporaryDirectory() as tmp:
    for name in ('learnall.js','analysis.js'):
        shutil.copy2(Path(__file__).resolve().parents[1]/name,tmp)
    subprocess.run(['node','-e',r"""
const fs=require('fs'),L=require('./learnall'),A=require('./analysis');
const root=process.env.FAYO_DATA_ROOT;
const stocks=JSON.parse(fs.readFileSync(root+'/fayo-history/2026-12-18.json')).snapshot.stocks;
const inputs={};
for(const {code} of stocks){
 const k=JSON.parse(fs.readFileSync(root+'/ths1149/'+code+'.json'));
 if(k.code!==code||k.src!=='ths'||k.frequency!=='1d'||k.adjust!=='qfq')throw Error(code);
 const rows=k.rows.filter(r=>r.date<'2026-12-18');
 if(rows.length<25||A.isJunkName(k.name))continue;
 if(!rows.every((r,i)=>/^2026-\d\d-\d\d$/.test(r.date)&&r.volume>0&&r.high>=r.close&&r.low<=r.close&&r.low>0&&
   (!i||rows[i-1].date<r.date&&Number.isFinite(r.pct))))continue;
 inputs[code]={rows,name:k.name,limitPct:A.limitPctOf(code,k.name)};
}
const result=L.ingestAll(inputs);
console.log(Object.keys(inputs).length,result.total,result.modelFingerprint);
"""],cwd=tmp,check=True)
    with Path(sys.argv[1]).open('xb') as dest:
        dest.write((Path(tmp)/'learnall.json').read_bytes())
