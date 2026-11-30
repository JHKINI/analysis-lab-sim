// GC(FID) 모델: 잔류 용매 5종을 승온 프로그램으로 분리하는 상황이에요
// 원리 단순화: 컬럼 안에서 성분이 이동하는 속도를 오븐 온도에 따라 계산해(수치 적분) 용출 시간을 구해요

// 잔류 용매 성분: C는 FID 감도에 비례하는 유효 탄소 수, bp는 끓는점(°C)
export const GC_ANALYTES = [
  { id: 'ace', n: '아세톤', C: 3, bp: 56, tail: 1.1 },
  { id: 'met', n: '메탄올', C: 1, bp: 65, tail: 1.15 },
  { id: 'eth', n: '에탄올', C: 2, bp: 78, tail: 1.15 },
  { id: 'eac', n: '아세트산에틸', C: 4, bp: 77, tail: 1.1 },
  { id: 'tol', n: '톨루엔', C: 7, bp: 111, tail: 1.05 },
];

// 컬럼 고정상별, 40 °C에서의 체류 인자 k40 (극성에 따라 용출 순서가 달라져요)
export const GC_COLUMNS = {
  nonpolar: { label: '비극성', desc: 'DB-1 계열. 끓는점 순서로 나와요', k40: { ace: 0.9, met: 0.5, eth: 0.8, eac: 1.7, tol: 9 } },
  mid: { label: '중극성', desc: '624 계열. 잔류 용매 분석의 기본 선택', k40: { met: 1.4, ace: 2.2, eth: 3.0, eac: 4.2, tol: 14 } },
  polar: { label: '극성', desc: 'WAX 계열. 알코올이 늦게 나와요', k40: { ace: 2.0, eac: 3.2, tol: 5.5, met: 9, eth: 12 } },
};

// 캐리어 가스별 최적 유량(mL/min)과 유량 변화에 대한 민감도 (van Deemter 곡선을 단순화)
export const GC_CARRIERS = {
  N2: { label: '질소 (N2)', optimum: 0.6, sensitivity: 2.0, note: '안전하고 저렴하지만 최적 유량 범위가 좁아요' },
  He: { label: '헬륨 (He)', optimum: 1.2, sensitivity: 1.0, note: '가장 널리 쓰는 균형형 캐리어' },
  H2: { label: '수소 (H2)', optimum: 1.8, sensitivity: 0.5, note: '빠르고 효율이 평평하지만 가연성이라 안전 주의' },
};

export const GC_CRITERIA = { rsMin: 1.5, tMax: 2.0, snMin: 10, rsdMax: 2.0, runMax: 12 };

// 실제 모세관 컬럼의 피크 폭에 가깝게 맞추는 배율, 그리고 신호 크기 배율
const WIDTH_SCALE = 2.2;
const SIGNAL_SCALE = 216;

// 시간 t(분)에서의 오븐 온도: 초기온도 유지(hold) → 직선 승온(ramp) → 최종온도 유지
export function ovenTemperature(t, p) {
  if (t <= p.hold) return p.init;
  return Math.min(p.final, p.init + (t - p.hold) * p.ramp);
}

// 용출 시간 계산: 컬럼 위치 z가 1이 될 때까지 짧은 시간 간격으로 적분
export function elutionTime(k40, p, t0) {
  let t = 0;
  let z = 0;
  const dt = 0.01;
  while (z < 1 && t < 60) {
    const k = k40 * Math.exp(-0.045 * (ovenTemperature(t, p) - 40));
    z += dt / (t0 * (1 + k));
    t += dt;
  }
  return t;
}

// 유량이 최적에서 벗어날수록 피크가 넓어져요
export function carrierWidthFactor(carrier, flow) {
  const c = GC_CARRIERS[carrier];
  return Math.sqrt(1 + c.sensitivity * Math.pow(Math.log(flow / c.optimum), 2));
}

// p: { col, carrier, flow, init, hold, ramp, final, split, vol }
export function gcPeaks(p) {
  const column = GC_COLUMNS[p.col];
  const t0 = 1.8 / p.flow;
  const widthGas = carrierWidthFactor(p.carrier, p.flow);
  const widthSplit = 1 + 2 / p.split; // 스플릿 비가 낮으면 시료 도입이 느려 피크가 넓어져요
  const widthLoad = 1 + 0.15 * (p.vol - 1); // 주입량이 많으면 과부하로 넓어져요
  return GC_ANALYTES.map((a, i) => {
    const tR = elutionTime(column.k40[a.id], p, t0);
    const sg = WIDTH_SCALE * (0.012 + 0.0045 * tR) * widthGas * widthSplit * widthLoad;
    const A = (SIGNAL_SCALE * p.vol * a.C) / (1 + p.split); // 스플릿 비가 높을수록 컬럼에 들어가는 양이 줄어요
    return { i, n: a.n, tR, sg, N: Math.pow(tR / sg, 2), T: a.tail + (p.col === 'polar' && (a.id === 'met' || a.id === 'eth') ? 0.15 : 0), A, H: A / (sg * 2.5066) };
  });
}

// 누출 점검·컬럼 퍼지를 건너뛰면 노이즈와 재현성이 나빠져요
export const gcNoise = ({ leakOk, colPurged }) => 1.5 * (leakOk ? 1 : 2.2) * (colPurged ? 1 : 1.8);
export const gcAreaSigma = ({ ready, leakOk, colPurged, internalStd }) =>
  (internalStd ? 0.003 : 0.008) + (ready ? 0 : 0.02) + (leakOk ? 0 : 0.015) + (colPurged ? 0 : 0.015);

export function gcFront(p) {
  const t0 = 1.8 / p.flow;
  return { t: t0, sg: t0 / 25, H: 40 };
}

export const gcAxisEnd = (peaks) => Math.max(6, Math.ceil(Math.max(...peaks.map((p) => p.tR)) * 1.15 + 1));
