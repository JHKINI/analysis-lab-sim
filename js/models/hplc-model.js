// HPLC 크로마토그래피 모델 (원리를 보여 주기 위해 단순화한 계산식이에요)
import { bell } from './shared.js';

// 컬럼 종류: kf는 체류 강도 배율, N은 기준 이론단수, P는 압력 배율
export const HPLC_COLUMNS = {
  c18: { label: 'C18', desc: '비극성 역상 컬럼. 150×4.6 mm, 5 µm', kf: 1, N: 5000, P: 1 },
  c8: { label: 'C8', desc: 'C18보다 덜 붙잡는 역상 컬럼', kf: 0.55, N: 4000, P: 0.9 },
  silica: { label: '실리카', desc: '극성 순상용 컬럼 (역상 시료에는 부적합)', kf: 0.04, N: 800, P: 0.7 },
};

// 분석 성분: k는 30% ACN, 25 °C, C18에서의 체류 인자, resp는 파장별 흡수 감도(0~1)
export const HPLC_ANALYTES = [
  { n: '아세트아미노펜', k: 0.8, tail: 1.15, rf: 1.0, resp: (wl) => bell(wl, 243, 28) },
  { n: '카페인', k: 1.15, tail: 1.1, rf: 1.1, resp: (wl) => bell(wl, 273, 22) },
  { n: '아세틸살리실산', k: 3.0, tail: 1.25, rf: 1.0, resp: (wl) => 0.9 * bell(wl, 226, 22) + 0.25 * bell(wl, 277, 15) },
];

export const HPLC_CRITERIA = { rsMin: 2.0, tMax: 2.0, nMin: 2000, snMin: 10, rsdMax: 2.0 };

// 시스템 압력(bar)
export function hplcPressure(p) {
  const column = HPLC_COLUMNS[p.col] || HPLC_COLUMNS.c18;
  return p.flow * (150 - 1.2 * p.acn) * (1 - 0.01 * (p.temp - 25)) * column.P;
}

// 조건(p)에 따른 각 성분의 체류시간·피크 폭·면적·높이
// p: { col, acn, flow, temp, wl, vol }
export function hplcPeaks(p) {
  const column = HPLC_COLUMNS[p.col] || HPLC_COLUMNS.c18;
  const t0 = 1.5 / p.flow; // 컬럼 dead time
  const plates = column.N * (1 - 0.25 * Math.pow(p.flow - 1, 2)) * (1 + 0.004 * (p.temp - 30));
  return HPLC_ANALYTES.map((a, i) => {
    const k = a.k * column.kf * Math.exp(-0.04 * (p.acn - 30)) * Math.exp(-0.012 * (p.temp - 25));
    const tR = t0 * (1 + k);
    const sg = tR / Math.sqrt(plates);
    const A = (25 * (p.vol / 10) * a.resp(p.wl) * a.rf) / p.flow; // 농도 감응형 검출기라 면적은 유속에 반비례
    return { i, n: a.n, tR, sg, N: plates, T: a.tail, A, H: A / (sg * 2.5066) };
  });
}

// 준비 상태에 따른 노이즈·재현성 (퍼지/평형을 건너뛰면 나빠져요)
export const hplcNoise = (purged) => (purged ? 0.3 : 1.2);
export const hplcAreaSigma = ({ equil, purged }) => 0.004 + (equil ? 0 : 0.02) + (purged ? 0 : 0.02);

export function hplcFront(p) {
  const t0 = 1.5 / p.flow;
  return { t: t0, sg: t0 / 30, H: 15 };
}

// 분석 시간 축 길이
export const hplcAxisEnd = (peaks) => Math.max(6, Math.ceil(Math.max(...peaks.map((p) => p.tR)) * 1.2 + 1));
