import test from 'node:test';
import assert from 'node:assert/strict';
import learnall from '../learnall.js';
import { learningDailyRows } from '../public/nova/phoenix-business-readouts.mjs';

function readRules(learnall) {
  return learningDailyRows({learnall}).find(([name]) => name.startsWith('学习日报 · 当前规律'))[1];
}

test('C23 preserves the two percentages emitted by mineRules, including rates below 1%', () => {
  // The same 500-observation condition had 300 up3 hits and three near-limit hits.
  // Use the same producer as /api/learnall-status, with thresholds left at defaults.
  const db = {n:10000, hits:2000, hitsZt:10, stat:{'S:0:4':[500,300,3]}};
  const rulesUp3 = learnall.mineRules(db,{target:'up3'});
  const rulesZt = learnall.mineRules(db,{target:'zt'});
  assert.equal(rulesUp3.single[0].rate, 60);
  assert.equal(rulesZt.single[0].rate, 0.6);
  const text = readRules({rulesUp3, rulesZt, labelThr:learnall.LABEL_THR});
  assert.match(text,/次日涨幅≥3%[^；]+样本 500 · 命中率 60\.0%[^；]+3 倍/);
  assert.match(text,/次日近涨停[^；]+样本 500 · 命中率 0\.6%[^；]+6 倍/);
  assert.doesNotMatch(text,/6000|收盘封板|胜率/);
});

test('C23 distinguishes a valid 0% from missing, invalid and denominator-free rates', () => {
  const rule = {txt:'量比', n:200, rate:0, lift:0};
  const display = row => readRules({rulesUp3:{single:[row]}});
  assert.match(display(rule),/命中率 0\.0%/);
  assert.match(display({...rule,rate:100}),/命中率 100\.0%/);
  for (const rate of [null,undefined,'0',NaN,Infinity,-0.1,100.1]) {
    assert.match(display({...rule,rate}),/命中率 未判定/);
  }
  for (const n of [0,-1,1.5,null,undefined,'2']) {
    assert.match(display({...rule,n,rate:88}),/命中率 未判定/);
  }
  assert.match(display(null),/未判定/);
});

test('C23 keeps both historical targets visible in the five-rule summary', () => {
  const up = Array.from({length:6}, (_,i) => ({txt:'条件'+i,n:200,rate:11,lift:2}));
  const text = readRules({labelThr:4, rulesUp3:{single:up}, rulesZt:{single:[up[0]]}});
  assert.equal(text.split('；').length,5);
  assert.match(text,/次日涨幅≥4%/);
  assert.match(text,/次日近涨停（含盘中）/);
  assert.doesNotMatch(text,/条件4/);
});
