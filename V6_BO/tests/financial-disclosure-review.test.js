'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const F=require('../src/core/fayo-e3-financial-table');
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const at=Date.parse('2026-11-10T12:00:00+08:00');
function evidence(body){return {source:'cninfo-operator-pdf',bodyScope:'pdf-text-layer',kind:'original',
 securities:['600001'],url:'https://static.cninfo.com.cn/finalpage/2026-11-10/1234.PDF',
 sourceRevisionId:sha('%PDF-disclosure-fixture'),title:'示例公司2026年年度报告',body,
 publishedAt:at-1,receivedAt:at,attachment:{pages:body.split('\f').filter(s=>s.trim()).length}};}
const text='证券代码：600001\n示例公司2026年年度报告\n审计意见\n会计师对本公司财务报表出具了标准无保留意见的审计报告。\n持续经营\n本公司持续经营情况需要结合审计报告原文核验。\n业绩预告修正\n本次业绩预告修正了前次预计范围，不是正式财务报表。\n分行业、分产品、分地区情况\n分部收入存在内部抵销，尚未核对。\n主要客户及供应商情况\n前五名客户销售额占年度销售总额的比例需要核对原表。\n利润分配方案\n公司拟派发现金红利，尚未实施。\n重大合同\n本公司与示例客户签订合同，目前尚未确认收入，现金尚未收回。\n附件：审计报告及财务报表\f证券代码：600001\n子公司情况\n控股子公司签订合同，不是本公司已实现收入。\f';
const review=body=>F.reviewArchivedFinancialReport(evidence(body),{knownAt:at,asOf:at});
test('original archived text exposes bounded C01-C05/C07 excerpts with exact page provenance, never financial facts',()=>{
 const d=review(text).disclosureReview;assert.equal(d.status,'source-excerpts');
 assert.deepEqual(d.sections.map(s=>s.taskId).sort(),['C01','C02','C03','C04','C05','C07']);
 const pages=text.split('\f');
 for(const section of d.sections){assert.equal(section.status,'source-excerpt-unverified');assert.equal(section.value,null);
  for(const ref of [section.heading,...section.excerpts]){assert.equal(ref.pageTextHash,sha(pages[ref.page-1]));assert.equal(pages[ref.page-1].slice(ref.start,ref.end),ref.excerpt);}}
 assert.equal(d.knownAt,at);assert.equal(d.symbol,'600001');assert.equal(d.sourceRevisionId,evidence(text).sourceRevisionId);
 assert.equal(d.canTrade,false);assert.equal(d.canNotify,false);assert.equal(d.claimVerified,false);
 assert.equal(d.sections.find(s=>s.taskId==='C05').statements[0].stage,'plan');
 assert.equal(d.sections.find(s=>s.taskId==='C07').statements[0].stage,'contract-signed');
 assert.equal(d.sections.find(s=>s.taskId==='C07').statements[0].revenueConfirmed,false);
});
test('attachment references and text-layer boundaries cannot become complete report, OCR or no-disclosure claims',()=>{
 const d=review(text).disclosureReview;
 assert.equal(d.coverage.importedPdfPages,2);assert.equal(d.coverage.attachments,'referenced-not-resolved');
 assert.equal(d.coverage.visualCompleteness,'unknown');assert.equal(d.coverage.ocrPerformed,false);
 assert.equal(d.coverage.completeSourceCoverage,false);assert.equal(d.coverage.absenceClaim,null);
 assert.equal(d.attachmentReferences.length,1);
 const empty=review('证券代码：600001\n示例公司2026年年度报告\n公司正常经营。本文件没有受支持的对应章节，不据此推断任何事项未披露。').disclosureReview;
 assert.equal(empty.status,'no-supported-section');assert.equal(empty.coverage.absenceClaim,null);
 assert.equal(empty.coverage.attachments,'unknown');assert.equal(empty.sections.length,0);
});
test('related-party statements remain related-party and plan/cash/revenue stages do not substitute each other',()=>{
 const body='证券代码：600001\n示例公司2026年年度报告\n重大合同\n控股子公司拟签订订单，尚未签署合同。\n本公司已确认收入，但尚未回款。\n本公司已收到合同回款。';
 const statements=review(body).disclosureReview.sections[0].statements;
 assert.equal(statements[0].subjectRole,'related-party');assert.equal(statements[0].stage,'intention');
 assert.equal(statements[0].revenueConfirmed,null);assert.equal(statements[1].stage,'revenue-recognized');
 assert.equal(statements[1].cashReceived,false);assert.equal(statements[2].stage,'cash-received');
 assert.ok(statements.every(s=>s.verified===false&&s.amountCny===null));
});
test('time, issuer, body-scope and revision boundaries fail closed and do not revive removed disclosure facts',()=>{
 for(const change of [e=>e.body=e.body.replace('600001','600002'),e=>e.bodyScope='provider-summary',e=>e.kind='revised',
  e=>e.sourceRevisionId='invalid',e=>e.url='https://evil.test/1234.PDF',e=>e.attachment.pages=3,
  e=>e.body=e.body.replace('证券代码：600001','证券代码：600001\n证券代码：600002')]){
  const e=evidence(text);change(e);const result=F.reviewArchivedFinancialReport(e,{knownAt:at,asOf:at});
  assert.ok(!result.disclosureReview||result.disclosureReview.status==='unbound-document');
 }
 const result=F.reviewArchivedFinancialReport(evidence(text),{knownAt:at+1,asOf:at});
 assert.ok(!result.disclosureReview||result.disclosureReview.status==='unbound-document');
});
test('section excerpts are bounded and an unsupported heading ends earlier section context',()=>{
 const body='证券代码：600001\n示例公司2026年年度报告\n审计意见\n本公司审计意见待核。\n其他重要事项\n子公司持续经营风险无法直接归属本公司。\n重大合同\n本公司拟签订合同。';
 const d=review(body).disclosureReview;
 assert.equal(d.sections.find(s=>s.taskId==='C01').excerpts.some(e=>e.excerpt.includes('子公司')),false);
 const huge=review('证券代码：600001\n示例公司2026年年度报告\n重大合同\n'+Array.from({length:100},(_,i)=>'本公司拟签订合同第'+i+'项。').join('\n')).disclosureReview;
 assert.equal(huge.sections[0].excerpts.length,8);assert.equal(huge.coverage.excerptsTruncated,true);
});

test('issuer contracting with a supplier is not the supplier actor, and un-terminated contracts are not cancelled',()=>{
 const body='证券代码：600001\n示例公司2026年年度报告\n重大合同\n本公司与供应商签订合同，该合同尚未终止。\n本公司控股子公司签订合同。';
 const rows=review(body).disclosureReview.sections[0].statements;
 assert.equal(rows[0].subjectRole,'issuer-declared');assert.equal(rows[0].stage,'contract-signed');
 assert.equal(rows[1].subjectRole,'related-party');
});

test('C05/C07 unknown progress remains null, and planned cancellation is not actual cancellation',()=>{
 const d=review('证券代码：600001\n示例公司2026年年度报告\n重大合同\n本公司与客户尚未签订合同。\n本公司拟终止合同。\n利润分配方案\n公司回购方案尚未实施完毕。').disclosureReview;
 const contract=d.sections.find(s=>s.taskId==='C07').statements;
 assert.equal(contract[0].contractSigned,false);assert.equal(contract[0].revenueConfirmed,null);assert.equal(contract[0].cashReceived,null);
 assert.equal(contract[1].stage,'intention');
 const capital=d.sections.find(s=>s.taskId==='C05').statements[0];assert.equal(capital.stage,'in-progress');assert.equal(capital.executionReported,null);
});
test('C07 contradictory positive and negative progress in one excerpt cannot become one certain result',()=>{
 const s=review('证券代码：600001\n示例公司2026年年度报告\n重大合同\n本公司已确认收入，但本公司未确认收入。').disclosureReview.sections[0].statements[0];
 assert.equal(s.stage,'conflicting-source-words');assert.equal(s.revenueConfirmed,null);
});

test('C05 plan as a noun does not erase a source-declared completed execution or terminal state',()=>{
 const rows=review('证券代码：600001\n示例公司2026年年度报告\n股份回购情况\n公司已终止回购计划。\n公司拟终止回购计划。\n公司回购计划已实施完毕。').disclosureReview.sections[0].statements;
 assert.equal(rows[0].stage,'cancelled');assert.equal(rows[1].stage,'plan');assert.equal(rows[2].stage,'reported-execution');
});

test('H06 a company-prefixed controlling shareholder remains a related-party actor',()=>{
 const rows=review('证券代码：600001\n示例公司2026年年度报告\n重大合同\n公司控股股东签订合同。\n本公司实际控制人已收到合同回款。\n本公司与供应商签订合同。').disclosureReview.sections[0].statements;
 assert.equal(rows[0].subjectRole,'related-party');assert.equal(rows[1].subjectRole,'related-party');assert.equal(rows[2].subjectRole,'issuer-declared');
});

function auditReview(line){
 const body='证券代码：600001\n示例公司2025年年度报告\n审计意见\n'+line+'\f',e=evidence(body);e.title='示例公司2025年年度报告';
 return F.reviewArchivedFinancialReport(e,{knownAt:at,asOf:at}).disclosureReview.sections[0].statements[0];
}
test('C01 typed original audit declaration retains fiscal period and remains uncertified',()=>{
 const s=auditReview('会计师对本公司2025年度合并财务报表出具了标准无保留意见的审计报告。');
 assert.equal(s.stage,'reported-audit-opinion');assert.equal(s.auditOpinionType,'unqualified');
 assert.deepEqual(s.auditPeriod,{kind:'declared-fiscal-year',year:'2025'});
 assert.equal(s.goingConcernUncertainty,null);assert.equal(s.emphasisMatter,null);
 assert.equal(s.auditConclusion,null);assert.equal(s.verified,false);assert.equal(s.auditorFirmChange,null);
});
test('C01 typed qualified/adverse/disclaimer opinions do not collapse into ordinary unqualified',()=>{
 for(const [text,type]of [['保留意见','qualified'],['否定意见','adverse'],['无法表示意见','disclaimer']]){
  const s=auditReview('会计师对本公司2025年度合并财务报表出具了'+text+'的审计报告。');
  assert.equal(s.auditOpinionType,type);assert.equal(s.auditConclusion,null);
 }
});
test('C01 negative, prospective, related-party, missing and future periods stay unknown',()=>{
 for(const line of ['会计师尚未对本公司2025年度合并财务报表出具标准无保留意见的审计报告。',
  '会计师拟对本公司2025年度合并财务报表出具标准无保留意见的审计报告。',
  '会计师对本公司控股子公司2025年度合并财务报表出具标准无保留意见的审计报告。',
  '会计师对本公司财务报表出具标准无保留意见的审计报告。',
  '会计师对本公司2027年度合并财务报表出具标准无保留意见的审计报告。']){
  const s=auditReview(line);assert.equal(s.auditOpinionType,null,line);assert.equal(s.auditConclusion,null,line);
 }
});
test('C01 going-concern and emphasis source statements preserve explicit no, unknown and conflicts',()=>{
 const yes=auditReview('本公司2025年度审计报告指出，存在与持续经营相关的重大不确定性。');
 assert.equal(yes.goingConcernUncertainty,true);assert.equal(yes.auditOpinionType,null);assert.equal(yes.auditConclusion,null);
 assert.equal(auditReview('本公司2025年度审计报告指出，不存在与持续经营相关的重大不确定性。').goingConcernUncertainty,false);
 assert.equal(auditReview('本公司2025年度审计报告包含强调事项段。').emphasisMatter,true);
 assert.equal(auditReview('本公司2025年度审计报告不包含强调事项段。').emphasisMatter,false);
 const conflict=auditReview('本公司2025年度审计报告指出，存在与持续经营相关的重大不确定性，但不存在与持续经营相关的重大不确定性。');
 assert.equal(conflict.goingConcernUncertainty,null);assert.equal(conflict.stage,'conflicting-source-words');
});

function concentrationReview(line){
 const body='证券代码：600001\n示例公司2025年年度报告\n主要客户及供应商情况\n'+line+'\f';
 return review(body).disclosureReview.sections[0].statements[0];
}
test('C04 exact declared annual top-five ratios retain the correct sales or procurement denominator',()=>{
 const customer=concentrationReview('本公司2025年度前五名客户合计销售金额占年度销售总额的比例为12.3400%。');
 assert.equal(customer.stage,'reported-concentration-ratio');
 assert.deepEqual(customer.concentrationStatement,{kind:'top-five-customer-sales',period:{kind:'declared-fiscal-year',year:'2025'},
  numerator:'前五名客户合计销售金额',denominator:'年度销售总额',ratioPctDecimal:'12.34',unit:'percent',amountCnyDecimal:null,
  accountingScope:null,relatedPartyRatioPctDecimal:null,identitiesVerified:false,statementCertification:'source-text-only'});
 assert.equal(customer.verified,false);assert.equal(customer.amountCny,null);
 const supplier=concentrationReview('本公司2025年度前五名供应商合计采购金额占年度采购总额比例为0%。');
 assert.equal(supplier.concentrationStatement?.kind,'top-five-supplier-procurement');
 assert.equal(supplier.concentrationStatement?.ratioPctDecimal,'0');assert.equal(supplier.concentrationStatement?.denominator,'年度采购总额');
});
test('C04 percentage endpoints preserve explicit zero and100 without inferring money or related-party disclosure',()=>{
 for(const value of ['0','100','100.00000000']){
  const row=concentrationReview('公司2025年度前五名客户合计销售金额占年度销售总额比例为'+value+'％。');
  assert.equal(row.concentrationStatement?.ratioPctDecimal,value.startsWith('100')?'100':'0');
  assert.equal(row.concentrationStatement?.relatedPartyRatioPctDecimal,null);assert.equal(row.concentrationStatement?.amountCnyDecimal,null);
 }
});
test('C04 missing, negative, excessive, mixed-denominator and monetary quantities are not concentration percentages',()=>{
 for(const line of ['本公司2025年度前五名客户合计销售金额占年度销售总额比例为-1%。',
  '本公司2025年度前五名客户合计销售金额占年度销售总额比例为100.00000001%。',
  '本公司2025年度前五名客户合计销售金额占年度销售总额比例未披露。',
  '本公司2025年度前五名客户合计销售金额占年度销售总额比例为0万元。',
  '本公司2025年度前五名客户合计销售金额占年度采购总额比例为10%。',
  '本公司2025年度前五名供应商合计采购金额占年度销售总额比例为10%。',
  '本公司2025年度前五名客户合计销售金额占年度销售总额比例为10。']){
  assert.equal(concentrationReview(line).concentrationStatement??null,null,line);
 }
});
test('C04 future, unspecified, multi-period, subsidiary, quoted, prospective or negated declarations remain unknown',()=>{
 for(const line of ['本公司2027年度前五名客户合计销售金额占年度销售总额比例为10%。',
  '本公司前五名客户合计销售金额占年度销售总额比例为10%。',
  '本公司2024年度和2025年度前五名客户合计销售金额占年度销售总额比例分别为10%和20%。',
  '本公司控股子公司2025年度前五名客户合计销售金额占年度销售总额比例为10%。',
  '本公司2025年度前五名客户合计销售金额占年度销售总额比例为10%，子公司同期比例为20%。',
  '转载称本公司2025年度前五名客户合计销售金额占年度销售总额比例为10%。',
  '本公司预计2025年度前五名客户合计销售金额占年度销售总额比例为10%。',
  '本公司2025年度前五名客户合计销售金额占年度销售总额比例并非10%。',
  '本公司2025年度前五名客户合计销售金额占年度销售总额比例为10%，但该比例已撤回。']){
  assert.equal(concentrationReview(line).concentrationStatement??null,null,line);
 }
});
test('C04 incompatible same-period source declarations and section corrections quarantine the typed ratio',()=>{
 const base='本公司2025年度前五名客户合计销售金额占年度销售总额比例为';
 for(const suffix of ['20%。','10%。\n上述比例披露有误，已撤回。']){
  const body='证券代码：600001\n示例公司2025年年度报告\n主要客户及供应商情况\n'+base+'10%。\n'+(suffix.startsWith('20')?base:'')+suffix;
  const rows=review(body).disclosureReview.sections[0].statements;
  assert.equal(rows[0].concentrationStatement??null,null);
 }
 const limited='本公司2025年度前五名客户合计销售金额占年度销售总额比例为10%。\n'+Array(8).fill('其他原文信息，无法据此排除未取得的更正。').join('\n');
 assert.equal(concentrationReview(limited).concentrationStatement??null,null,'truncated source scope cannot supply a definite typed ratio');
});

const segmentText='证券代码：600001\n示例公司2025年年度报告\n分部信息\n编制单位：示例公司（证券代码：600001）\n2025年度 合并口径\n单位：万元 币种：人民币\n业务    营业收入    营业成本\n产品甲    120.50    80.25\n内部抵销    (20.50)    (10.25)\n合计    100.00    70.00';
const segmentReview=body=>review(body).disclosureReview.sections.find(s=>s.taskId==='C03')?.segmentTable;
test('C03 same-page explicitly bound segment amounts keep eliminations and reported totals separate',()=>{
 const table=segmentReview(segmentText);assert.equal(table?.status,'reported-table-clues');
 assert.equal(table.unit,'CNY');assert.equal(table.reportedUnit,'万元');assert.equal(table.scope,'consolidated');
 assert.deepEqual(table.period,{kind:'declared-fiscal-year',year:'2025'});
 assert.deepEqual(table.rows.map(r=>r.role),['segment','elimination','reported-total']);
 assert.equal(table.rows[0].revenueCnyDecimal,'1205000');assert.equal(table.rows[0].costCnyDecimal,'802500');
 assert.equal(table.rows[0].computedGrossProfit.valueCnyDecimal,'402500');
 assert.equal(table.rows[1].revenueCnyDecimal,'-205000');assert.equal(table.rows[1].computedGrossProfit.valueCnyDecimal,'-102500');
 assert.equal(table.sumOfSegments,null);assert.equal(table.growth,null);assert.equal(table.canTrade,false);assert.equal(table.claimVerified,false);
 for(const row of table.rows)for(const ref of Object.values(row.locations)){
  assert.equal(segmentText.slice(ref.start,ref.end),ref.excerpt);assert.equal(ref.pageTextHash,sha(segmentText));
 }
 assert.deepEqual(table.rows[0].computedGrossProfit.inputLocations,[table.rows[0].locations.revenue,table.rows[0].locations.cost]);
 assert.equal(segmentReview(segmentText.replace('内部抵销','抵销调整')).rows[1].role,'unclassified-source-row');
 assert.equal(segmentReview(segmentText.replace('2025年度 合并口径','2025年度 母公司口径')).scope,'parent-only');
 assert.equal(segmentReview(segmentText.replace('(20.50)    (10.25)','（20.50）    （10.25）')).rows[1].computedGrossProfit.valueCnyDecimal,'-102500');
});
test('C03 exact source zeros, missing values and accounting negatives do not become fake net profit',()=>{
 const table=segmentReview(segmentText.replace('120.50    80.25','0    —'));
 assert.equal(table?.rows[0].revenueCnyDecimal,'0');assert.equal(table?.rows[0].costCnyDecimal,null);
 assert.equal(table?.rows[0].computedGrossProfit,null);assert.equal(table?.rows[0].netProfitCnyDecimal,null);
 const bothZero=segmentReview(segmentText.replace('120.50    80.25','0    0')).rows[0];
 assert.equal(bothZero.computedGrossProfit.valueCnyDecimal,'0');assert.equal(bothZero.marginPct,null);
});
test('C03 unknown table identity, future year, currency, column or subsidiary scope never borrow other report headers',()=>{
 for(const [from,to]of [['编制单位：示例公司（证券代码：600001）','编制单位：示例公司'],
  ['编制单位：示例公司（证券代码：600001）','编制单位：示例子公司（证券代码：600001）'],
  ['2025年度 合并口径','2027年度 合并口径'],['2025年度 合并口径','2025年度'],
  ['单位：万元 币种：人民币','单位：万元'],['币种：人民币','币种：美元'],
  ['业务    营业收入    营业成本','业务    营业成本    营业收入'],['120.50    80.25','120.50    80.25    99'],
  ['120.50    80.25','120.50'],['120.50    80.25','120.50x    80.25']]){
  const table=segmentReview(segmentText.replace(from,to));assert.notEqual(table?.status,'reported-table-clues',from);assert.deepEqual(table?.rows??[],[],from);
 }
});
test('C03 cross-page continuation without repeated bound headers and conflicting duplicate rows stay unknown',()=>{
 for(const body of [segmentText.replace('产品甲','\f产品甲'),segmentText.replace('内部抵销    (20.50)    (10.25)','产品甲    1.00    1.00'),segmentText+'\n另有分部行但阅读范围不足。\n其他行']){
  const table=segmentReview(body);assert.notEqual(table?.status,'reported-table-clues');assert.deepEqual(table?.rows??[],[]);
 }
});

function impairmentReview(line){
 const body='证券代码：600001\n示例公司2025年年度报告\n商誉及减值\n'+line;
 return review(body).disclosureReview.sections.find(s=>s.taskId==='C06')?.statements??[];
}
test('C06 explicit zero recognition and no-recognition statements have different amount semantics',()=>{
 const zero=impairmentReview('本公司2025年度计提商誉减值损失人民币0万元。')[0];
 assert.equal(zero?.impairmentStatement?.metric,'goodwill-impairment');assert.equal(zero?.impairmentStatement?.amountCnyDecimal,'0');
 assert.equal(zero?.impairmentStatement?.operation,'recognition-declared');assert.equal(zero?.impairmentStatement?.pnlImpactCnyDecimal,null);
 const no=impairmentReview('本公司2025年度未计提商誉减值损失。')[0];
 assert.equal(no?.impairmentStatement?.operation,'nonrecognition-declared');assert.equal(no?.impairmentStatement?.amountCnyDecimal,null);
 assert.equal(no?.verified,false);assert.equal(no?.amountCny,null);
});
test('C06 source sign, loss type and explicit asset reversal stay separate without netting',()=>{
 const lines=['本公司2025年度计提商誉减值损失人民币（12.50）万元。','本公司2025年度计提资产减值损失人民币20万元。','本公司2025年度转回资产减值损失人民币3万元。','本公司2025年度计提信用减值损失人民币1万元。'];
 const rows=impairmentReview(lines.join('\n'));
 assert.deepEqual(rows.map(r=>r.impairmentStatement?.metric),['goodwill-impairment','asset-impairment','asset-impairment','credit-impairment']);
 assert.equal(rows[0].impairmentStatement.amountCnyDecimal,'-125000');assert.equal(rows[0].impairmentStatement.operation,'recognition-declared');
 assert.equal(rows[2].impairmentStatement.amountCnyDecimal,'30000');assert.equal(rows[2].impairmentStatement.operation,'reversal-declared');
 for(const row of rows){assert.equal(row.impairmentStatement.netImpairmentCnyDecimal,null);assert.equal(row.impairmentStatement.pnlImpactCnyDecimal,null);assert.equal(row.verified,false);}
});
test('C06 performance commitment and accounting estimate output only explicit source enums',()=>{
 const rows=impairmentReview('本公司2025年度业绩承诺未完成。\n本公司2025年度未发生重大会计估计变更。');
 assert.equal(rows[0]?.commitmentStatement?.status,'not-completed-declared');assert.equal(rows[0]?.commitmentStatement?.contractId,null);assert.equal(rows[0]?.commitmentStatement?.auditedConclusion,null);
 assert.equal(rows[1]?.estimateChangeStatement?.occurred,false);assert.equal(rows[1]?.estimateChangeStatement?.pnlImpactCnyDecimal,null);
 assert.equal(impairmentReview('本公司2025年度业绩承诺已完成。')[0]?.commitmentStatement?.status,'completed-declared');
 assert.equal(impairmentReview('本公司2025年度发生重大会计估计变更。')[0]?.estimateChangeStatement?.occurred,true);
});
test('C06 unknown currency, units, period, subsidiaries, reported allegations or negated numbers do not make typed facts',()=>{
 for(const line of ['本公司2025年度计提商誉减值损失0万元。','本公司2025年度计提商誉减值损失人民币0。',
  '本公司2027年度计提商誉减值损失人民币0万元。','本公司计提商誉减值损失人民币0万元。',
  '本公司控股子公司2025年度计提商誉减值损失人民币0万元。','据报道，本公司2025年度计提商誉减值损失人民币0万元。',
  '本公司2025年度预计计提商誉减值损失人民币0万元。','本公司2025年度并非计提商誉减值损失人民币0万元。',
  '本公司2025年度计提商誉减值损失人民币(-1)万元。','本公司2025年度冲回商誉减值损失人民币1万元。',
  '本公司2025年度未计提商誉减值损失人民币0万元。']){
  const row=impairmentReview(line)[0];assert.ok(row,'source excerpt remains visible: '+line);assert.equal(row.impairmentStatement??null,null,line);
 }
});
test('C06 same-field contradictions, correction statements and incomplete reading scopes cannot certify source amounts',()=>{
 for(const lines of [['本公司2025年度计提商誉减值损失人民币1万元。','本公司2025年度未计提商誉减值损失。'],
  ['本公司2025年度计提资产减值损失人民币1万元。','本公司2025年度计提资产减值损失人民币2万元。'],
  ['本公司2025年度业绩承诺已完成。','本公司2025年度业绩承诺未完成。'],
  ['本公司2025年度发生重大会计估计变更。','本公司2025年度未发生重大会计估计变更。'],
  ['本公司2025年度计提商誉减值损失人民币1万元。','上述计提金额有误，已撤回。'],
  ['本公司2025年度计提商誉减值损失人民币1万元。',...Array(8).fill('其他原文信息。')]]){
  const rows=impairmentReview(lines.join('\n'));assert.equal(rows.length,Math.min(lines.length,8),'bounded raw excerpts must actually execute');
  for(const row of rows){assert.equal(row.impairmentStatement??null,null);assert.equal(row.commitmentStatement??null,null);assert.equal(row.estimateChangeStatement??null,null);}
 }
});


test('A21 audit statement cannot assign an opinion to an ambiguous fiscal year',()=>{
 const row=auditReview('会计师对本公司2024年度和2025年度合并财务报表出具了标准无保留意见的审计报告。');
 assert.equal(row.auditPeriod,null);
 assert.equal(row.auditOpinionType,null);
 assert.equal(row.stage,'context-only');
 assert.equal(auditReview('会计师对本公司2025年度合并财务报表出具了标准无保留意见的审计报告。').auditOpinionType,'unqualified');
});

test('A21 separate contradictory audit statements quarantine only disputed fields for the same fiscal year',()=>{
 const lines=['会计师对本公司2025年度合并财务报表出具了标准无保留意见的审计报告。',
  '会计师对本公司2025年度合并财务报表出具了保留意见的审计报告。',
  '本公司2025年度审计报告指出，不存在与持续经营相关的重大不确定性。',
  '本公司2025年度审计报告指出，存在与持续经营相关的重大不确定性。',
  '本公司2025年度审计报告包含强调事项段。',
  '会计师对本公司2024年度合并财务报表出具了标准无保留意见的审计报告。'];
 const base='证券代码：600001\n示例公司2025年年度报告\n审计意见\n';
 const d=review(base+lines.join('\n')+'\f').disclosureReview.sections[0];
 assert.equal(d.excerpts.length,6);assert.equal(d.statements.length,6);
 assert.equal(d.statements[0].auditOpinionType,null);assert.equal(d.statements[1].auditOpinionType,null);
 assert.equal(d.statements[2].goingConcernUncertainty,null);assert.equal(d.statements[3].goingConcernUncertainty,null);
 assert.ok(d.statements.slice(0,4).every(s=>s.stage==='conflicting-source-words'));
 assert.equal(d.statements[4].emphasisMatter,true);
 assert.equal(d.statements[5].auditOpinionType,'unqualified');
 assert.deepEqual(d.excerpts.map(r=>r.excerpt),lines);
});

test('A21 withdrawal or incomplete audit section preserves raw excerpts without typed conclusions',()=>{
 const opinion='会计师对本公司2025年度合并财务报表出具了标准无保留意见的审计报告。';
 const base='证券代码：600001\n示例公司2025年年度报告\n审计意见\n';
 for(const suffix of ['上述审计意见披露有误，已撤回。',Array(8).fill('其他原文内容。').join('\n')]){
  const d=review(base+opinion+'\n'+suffix+'\f').disclosureReview.sections[0];
  assert.equal(d.statements[0].auditOpinionType,null);
  assert.equal(d.statements[0].auditConclusion,null);
  assert.equal(d.excerpts[0].excerpt,opinion);
 }
});
