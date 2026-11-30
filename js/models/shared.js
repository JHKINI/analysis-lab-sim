// 장비 종류(HPLC/GC)와 상관없이 쓰는 계산 함수 모음 (DOM을 쓰지 않는 순수 함수라 Node에서 테스트할 수 있어요)

// 평균 0, 표준편차 1에 가까운 난수 (균일 난수 3개를 더해서 만든 근사)
export const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 0.5;

// 가우시안 모양의 흡수 곡선 (파장에 따른 감도 계산에 사용)
export const bell = (x, center, width) => Math.exp(-Math.pow((x - center) / width, 2));

// 꼬리 끌림(T)이 있는 피크 모양: 왼쪽/오른쪽 폭을 다르게 둔 가우시안
export function peakShape(t, center, sigma, tailing, height) {
  const d = t - center;
  const left = (2 * sigma) / (1 + tailing);
  const right = (2 * tailing * sigma) / (1 + tailing);
  return height * Math.exp(-0.5 * Math.pow(d / (d < 0 ? left : right), 2));
}

// 면적 반복 주입 재현성: 상대표준편차(%). 3회 미만이면 판정하지 않아요.
export function rsd(values) {
  if (values.length < 3) return null;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((a, b) => a + (b - mean) * (b - mean), 0) / (values.length - 1);
  return (Math.sqrt(variance) / mean) * 100;
}

// 분리도 Rs: 인접한 두 피크 (a가 먼저 나옴), 반높이 폭 기준
export function resolution(a, b) {
  const wa = 2.355 * a.sg;
  const wb = 2.355 * b.sg;
  return (1.18 * (b.tR - a.tR)) / (wa + wb);
}

// S/N: 피크 높이 대비 노이즈 (peak-to-peak 노이즈 ≈ 5 × 표준편차로 가정)
export const signalToNoise = (height, noiseSd) => (2 * height) / (5 * noiseSd);

// 한 번 주입했을 때의 크로마토그램(신호 배열)을 만들어요
// options: { peaks, devs, kind('std'|'blank'), tEnd, front:{t,sg,H}, noiseSd, drift(0|1), driftAmp, spikes(bool), points }
export function buildTrace(options) {
  const { peaks, devs, kind, tEnd, front, noiseSd, drift, driftAmp, spikes } = options;
  const n = options.points || 700;
  const points = [];
  for (let i = 0; i < n; i++) {
    const t = (i / (n - 1)) * tEnd;
    let y = 0.5;
    if (drift) y += driftAmp * Math.exp(-t / 3.5) + (driftAmp / 10) * Math.sin(t * 1.3); // 평형 안 됐을 때 흘러내리는 베이스라인
    y += peakShape(t, front.t, front.sg, 1.1, front.H); // 용매 front (주입 직후 작은 피크)
    if (kind === 'std') peaks.forEach((p, j) => { y += peakShape(t, p.tR, p.sg, p.T, p.H * (1 + devs[j])); });
    y += noiseSd * gauss();
    points.push(y);
  }
  if (spikes) { // 기포·누출이 있으면 뾰족한 스파이크가 생겨요
    for (let k = 0; k < 4; k++) {
      points[Math.floor(Math.random() * n)] += (Math.random() < 0.5 ? -1 : 1) * (10 + Math.random() * 20) * (noiseSd > 1 ? 1 : 0.5);
    }
  }
  return points;
}

// 주입 순서에 따른 면적 편차: 부호를 번갈아 줘서 3회만으로도 RSD가 안정적으로 계산되게 해요
export function areaDeviations(count, sigma, injectionIndex) {
  const sign = [1, -1, 0.6][injectionIndex % 3];
  return Array.from({ length: count }, () => sigma * sign * (0.8 + 0.4 * Math.random()));
}

// 시스템 적합성(SST) 판정
// injections: [{ areas:[], peaks:[...] }], crit: { rsMin, tMax, nMin?, snMin, rsdMax, runMax? }
export function evaluateSST(injections, crit, noiseSd, runtime) {
  const last = injections[injections.length - 1];
  const sorted = last.peaks.slice().sort((a, b) => a.tR - b.tR);
  const rows = sorted.map((p, r) => ({
    rank: r + 1,
    index: p.i,
    name: p.n,
    tR: p.tR,
    area: last.areas[p.i],
    N: p.N,
    T: p.T,
    rs: r ? resolution(sorted[r - 1], p) : null,
    sn: signalToNoise(p.H, noiseSd),
  }));
  const rsdByCompound = last.peaks.map((_, i) => rsd(injections.map((x) => x.areas[i])));
  const have = injections.length >= 3;
  const rsValues = rows.filter((r) => r.rs !== null).map((r) => r.rs);
  const checks = [
    { key: 'rs', label: `Rs ≥ ${crit.rsMin.toFixed(1)}`, ok: Math.min(...rsValues) >= crit.rsMin, hint: '분리가 부족해요. 선택성(컬럼 종류)이나 온도·이동상 조건을 바꿔 보세요.' },
    { key: 't', label: `T ≤ ${crit.tMax.toFixed(1)}`, ok: Math.max(...rows.map((r) => r.T)) <= crit.tMax, hint: '피크 꼬리가 커요. 컬럼과 주입 조건을 확인해요.' },
    { key: 'sn', label: `S/N ≥ ${crit.snMin}`, ok: Math.min(...rows.map((r) => r.sn)) >= crit.snMin, hint: '감도가 부족해요. 주입량이나 검출 조건을 확인해요.' },
  ];
  if (crit.nMin) checks.splice(1, 0, { key: 'n', label: `N ≥ ${crit.nMin}`, ok: Math.min(...rows.map((r) => r.N)) >= crit.nMin, hint: '이론단수가 낮아요. 컬럼 종류와 유속을 확인해요.' });
  if (crit.runMax) checks.push({ key: 'run', label: `분석시간 ≤ ${crit.runMax}분`, ok: runtime <= crit.runMax, hint: '분석 시간이 너무 길어요. 구배(승온) 속도나 초기 조건을 조정해요.' });
  if (have) checks.push({ key: 'rsd', label: `RSD ≤ ${crit.rsdMax.toFixed(1)}%`, ok: Math.max(...rsdByCompound) <= crit.rsdMax, hint: '면적 재현성이 나빠요. 준비 단계(퍼지·누출 점검·평형)를 건너뛰지 않았는지 확인해요.' });
  return { rows, rsdByCompound, have, checks, allPass: have && checks.every((c) => c.ok) };
}
