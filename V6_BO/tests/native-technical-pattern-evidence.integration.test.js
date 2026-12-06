'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {compareRuleSystems}=require('../src/strategy/rule-comparison');
const {projectNativeTechnicalPatterns}=require('../src/core/native-technical-pattern-evidence');
test('native research comparison carries separate technical evidence without adding score rules',()=>{
 const input={stock:{code:'600001',name:'样本股份',price:10,limitUpCount:0},rows:[]};
 const result=compareRuleSystems({pack:[],myrulesInput:input});
 a.equal(result.rankingModified,false);a.equal(result.systems.fourteen.rules.length,14);
 a.deepEqual(result.systems.fourteen.technicalPatternEvidence,projectNativeTechnicalPatterns(input));
 a.equal(result.systems.fourteen.technicalPatternEvidence.canTrade,false);
});
