// Run with the existing sklearn research interpreter in V6_MODEL_PYTHON.
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const {researchScorecard} = require('../../../V6_BO/src/core/fayo-model-evidence-audit');
const {register,freezePrediction,evaluate} = require('../../../V6_BO/src/core/probability-reliability');
const day='2026-01-06', targetDate='2026-01-07';
const clock=(date,time)=>Date.parse(date+'T'+time+':00+08:00');
const calendar={schemaVersion:1,exchange:'SSE',source:'test-fixture',from:day,to:targetDate,sessions:[day,targetDate].map(date=>({date,open:true}))};
const meta={scope:'test',source:'test-fixture',target:'ztNext',modelVersion:'oracle-test',modelFingerprint:'a'.repeat(64)};
const plan=register({...meta,trainingEndedAt:clock('2026-01-02','15:00'),calibrationStartAt:clock('2026-01-03','09:30'),validationStartAt:clock(day,'09:30'),validationEndAt:clock(targetDate,'16:00'),horizonTradingDays:1},{now:clock('2026-01-02','16:00')});
const scores=[.9,.9,.7,.5,.2,.2],observed=[];
const python=process.env.V6_MODEL_PYTHON||'python3';
// All mixed binary outcome vectors for the same six frozen, tied scores.
for(let mask=1;mask<63;mask++){
 const labels=scores.map((_,i)=>(mask>>i)&1);
 const rows=scores.map((p,i)=>({symbol:String(600000+i),values:{x:100*p},returnPct:labels[i]?1:-1,targetDate}));
 const ranking=researchScorecard([{day,targetDate,rows}],[{}],['x'],[{x:1},{x:1},{x:1}]).ranking.rows[0].alertBudgets[1].variants.original;
 const predictions=scores.map((value,i)=>freezePrediction(plan,{...meta,id:String(i),code:rows[i].symbol,sourceFingerprint:'b'.repeat(64),value,predictedAt:clock(day,'10:30'),observedAt:clock(day,'10:30')},calendar,{now:clock(day,'10:30')}));
 const outcomes=predictions.map((f,i)=>({...meta,sourceFingerprint:'c'.repeat(64),predictionId:f.id,predictionFingerprint:f.fingerprint,targetDay:targetDate,availableAt:clock(targetDate,'15:10'),quality:'standard',value:!!labels[i]}));
 const p=evaluate(plan,predictions,outcomes,calendar,{now:clock(targetDate,'17:00')});
 observed.push({labels,ap:p.validationRaw.classification.averagePrecision,ndcg:ranking.ndcg});
}
const py=spawnSync(python,['-c',`
import sys,json,sklearn
from sklearn.metrics import average_precision_score,ndcg_score
z=json.load(sys.stdin)
result=[(float(average_precision_score(x['labels'],z['scores'])),float(ndcg_score([x['labels']],[z['scores']],k=3))) for x in z['observed']]
print(json.dumps({'version':sklearn.__version__,'result':result}))
`],{input:JSON.stringify({scores,observed}),encoding:'utf8'});
assert.equal(py.status,0,py.stderr);
const expected=JSON.parse(py.stdout);
const error=(field,j)=>Math.max(...observed.map((v,i)=>Math.abs(v[field]-expected.result[i][j])));
const apError=error('ap',0),ndcgError=error('ndcg',1);
assert.ok(apError<=1e-12&&ndcgError<=.00000051);
console.log(JSON.stringify({scope:'synthetic-six-stock-binary-targets',vectors:observed.length,scoreTies:2,node:process.version,sklearn:expected.version,maxAbsoluteApError:apError,maxAbsoluteNdcgAtThreeError:ndcgError,ndcgDecimalPlaces:6,sourceReference:'scikit-learn/scikit-learn@646da0f072a8afef6a980aa427a710311e67eb9d:sklearn/metrics/_ranking.py',license:'BSD-3-Clause; COPYING blob e1cd01d5845788ea1db826d10d37bb24e71d1bbb; independent mathematical comparison only',financialEffectVerified:false},null,2));
