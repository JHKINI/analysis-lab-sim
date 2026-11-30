// 실행: node tests/models.test.mjs
import assert from 'node:assert/strict';
import { hplcPeaks, HPLC_CRITERIA, hplcNoise } from '../js/models/hplc-model.js';
import { gcPeaks, GC_CRITERIA, gcNoise, GC_ANALYTES } from '../js/models/gc-model.js';
import { resolution, signalToNoise, rsd } from '../js/models/shared.js';

function summarize(peaks, noise) {
  const s = peaks.slice().sort((a, b) => a.tR - b.tR);
  return s.map((p, i) => ({
    name: p.n, tR: +p.tR.toFixed(2), sg: +p.sg.toFixed(3), H: Math.round(p.H),
    rs: i ? +resolution(s[i - 1], p).toFixed(2) : null, sn: Math.round(signalToNoise(p.H, noise)),
  }));
}

// HPLC 기본 조건은 통과해야 해요
const hplcBase = { col: 'c18', acn: 30, flow: 1, temp: 30, wl: 254, vol: 10 };
const h = summarize(hplcPeaks(hplcBase), hplcNoise(true));
console.log('HPLC 기본', JSON.stringify(h));
assert.ok(h.filter((x) => x.rs !== null).every((x) => x.rs >= HPLC_CRITERIA.rsMin), 'HPLC 기본 조건은 Rs를 통과해야 해요');
assert.ok(h.every((x) => x.sn >= HPLC_CRITERIA.snMin), 'HPLC 기본 조건은 S/N을 통과해야 해요');
// ACN을 너무 높이면 분리가 무너져야 해요
const hHigh = summarize(hplcPeaks({ ...hplcBase, acn: 60 }), hplcNoise(true));
assert.ok(hHigh.some((x) => x.rs !== null && x.rs < HPLC_CRITERIA.rsMin), 'ACN 60%에서는 Rs가 부족해야 해요');
// 실리카 컬럼은 분리가 안 돼야 해요
const hSi = summarize(hplcPeaks({ ...hplcBase, col: 'silica' }), hplcNoise(true));
assert.ok(hSi.some((x) => x.rs !== null && x.rs < 1), '실리카 컬럼에서는 분리가 안 돼야 해요');

// GC: 후보 조건 격자를 훑어서 통과하는 조합과 실패하는 조합이 모두 있는지 확인
const gcBase = { col: 'mid', carrier: 'He', flow: 1.2, init: 40, hold: 3, ramp: 10, final: 200, split: 20, vol: 1 };
const g = summarize(gcPeaks(gcBase), gcNoise({ leakOk: true, colPurged: true }));
console.log('GC 기본', JSON.stringify(g));
const pass = (p) => {
  const peaks = gcPeaks(p);
  const s = summarize(peaks, gcNoise({ leakOk: true, colPurged: true }));
  const run = Math.max(...peaks.map((x) => x.tR)) + 1.5;
  return s.filter((x) => x.rs !== null).every((x) => x.rs >= GC_CRITERIA.rsMin) && s.every((x) => x.sn >= GC_CRITERIA.snMin) && run <= GC_CRITERIA.runMax;
};
assert.ok(pass(gcBase), 'GC 기본(중극성, 40°C 3분, 10°C/min)은 통과해야 해요');
assert.ok(!pass({ ...gcBase, col: 'nonpolar' }), '비극성 컬럼에서는 메탄올·에탄올·아세톤이 겹쳐서 실패해야 해요');
assert.ok(!pass({ ...gcBase, ramp: 40, hold: 0, init: 100 }), '너무 빠르고 뜨거운 시작은 실패해야 해요');
assert.ok(!pass({ ...gcBase, split: 100 }), '스플릿 100:1이면 메탄올 S/N이 부족해야 해요');
assert.ok(!pass({ ...gcBase, ramp: 4 }), '승온이 너무 느리면 분석 시간(12분) 초과로 실패해야 해요');
assert.ok(!pass({ ...gcBase, ramp: 30, hold: 0 }), '승온이 너무 빠르면 분리가 무너져야 해요');
assert.equal(GC_ANALYTES.length, 5);

// RSD는 3회 미만이면 판정하지 않아요
assert.equal(rsd([1, 2]), null);
assert.ok(Math.abs(rsd([100, 101, 99]) - 1) < 0.01);
console.log('모든 모델 테스트 통과');

// ---------- 게임 규칙 ----------
import { RULES, newGame, timeBonus, rankOf, settle, liveScore } from '../js/core/game.js';
assert.equal(timeBonus(100), RULES.timeMax, '3분 이내면 시간 보너스 만점');
assert.equal(timeBonus(700), 0, '10분 넘으면 보너스 0');
assert.ok(timeBonus(390) > 0 && timeBonus(390) < RULES.timeMax, '중간 시간은 비례');
assert.equal(rankOf(1400), 'S'); assert.equal(rankOf(1200), 'A'); assert.equal(rankOf(900), 'B'); assert.equal(rankOf(300), 'C');
{
  const g = newGame(); g.clears = 4; g.elapsed = 200;
  const perfect = settle({ game: g, mistakes: 0, injections: 3, blankDone: true });
  assert.equal(perfect.rank, 'S');
  assert.ok(['무결점', '노힌트', '스피드런', '정석 루틴', '한 방에'].every((n) => perfect.badges.some((b) => b.name === n)), '완벽 플레이 업적 5개');
  const messy = settle({ game: { ...g, hints: 4, skips: 1, elapsed: 800 }, mistakes: 6, injections: 5, blankDone: false });
  assert.ok(messy.total < perfect.total && messy.badges.length === 0, '실수·힌트가 많으면 점수와 업적이 줄어요');
  assert.equal(liveScore({ ...newGame(), clears: 1 }, 10), 0, '점수는 0 아래로 내려가지 않아요');
}
console.log('게임 규칙 테스트 통과');

// ---------- 정량 분석 ----------
import { linearFit, buildCalibration, buildSample, evalQuant } from '../js/core/quant.js';
import { hplcQuant, gcQuant } from '../js/models/quant-config.js';
{
  const fit = linearFit([1, 2, 3, 4], [2, 4, 6, 8]);
  assert.ok(Math.abs(fit.slope - 2) < 1e-9 && Math.abs(fit.intercept) < 1e-9 && Math.abs(fit.r2 - 1) < 1e-9, '직선 회귀');
  const good = { equil: true, purged: true };
  const bad = { equil: false, purged: false };
  const run = (cfg, range, dil, s) => {
    const S = { qCal: buildCalibration(cfg.ranges[range].levels, cfg, cfg.sigma(s)), qSample: null };
    S.qSample = buildSample(dil, cfg, cfg.sigma(s));
    return evalQuant(S, cfg);
  };
  assert.ok(run(hplcQuant, 'mid', 100, good).pass, 'HPLC 중간 범위 ×100은 통과');
  assert.ok(run(hplcQuant, 'low', 500, good).pass, 'HPLC 낮은 범위 ×500은 통과');
  assert.ok(!run(hplcQuant, 'high', 10, good).cal.ok, 'HPLC 높은 범위는 포화로 r² 실패');
  assert.ok(!run(hplcQuant, 'mid', 500, good).sample.inRange, '너무 묽으면 검량 범위 밖');
  assert.ok(!run(hplcQuant, 'mid', 100, bad).cal.ok, '준비 단계를 건너뛰면 검량선 r² 실패');
  const g = { ready: true, leakOk: true, colPurged: true, internalStd: 0 };
  assert.ok(run(gcQuant, 'mid', 1, g).pass && run(gcQuant, 'low', 10, g).pass, 'GC 정상 조합 통과');
  assert.ok(!run(gcQuant, 'mid', 10, g).sample.inRange, 'GC 범위 밖');
  assert.ok(!run(gcQuant, 'high', 1, g).pass, 'GC 높은 범위는 시료가 범위 밖');
}
console.log('정량 분석 테스트 통과');
