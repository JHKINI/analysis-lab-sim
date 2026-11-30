// 정량 단계 설정: 장비마다 분석 대상, 검량선 범위, 시료 정보, 규격이 달라요.
import { hplcAreaSigma } from './hplc-model.js';
import { gcAreaSigma } from './gc-model.js';

// HPLC: 아세트아미노펜 정 (표시량 500 mg), 시료 1정을 전량 100 mL로 녹임 → 약 5000 µg/mL
export const hplcQuant = {
  analyte: '아세트아미노펜',
  unit: 'µg/mL',
  k: 26, c0: 900, absNoise: 1.0,          // k: 감도, c0: 포화 농도(클수록 직선 구간이 넓음)
  r2Min: 0.999, rsdMax: 2.0,
  sigma: (S) => hplcAreaSigma(S),
  ranges: {
    low: { label: '낮은 범위', desc: '2–20 µg/mL', levels: [2, 5, 10, 15, 20],
      failHint: () => '농도가 너무 낮으면 잡음 비중이 커져 직선성이 나빠져요.' },
    mid: { label: '중간 범위', desc: '20–100 µg/mL', levels: [20, 40, 60, 80, 100],
      failHint: () => '준비 단계(퍼지·평형)를 건너뛰어 면적이 흔들렸을 수 있어요.' },
    high: { label: '높은 범위', desc: '100–500 µg/mL', levels: [100, 200, 300, 400, 500],
      failHint: () => '농도가 높으면 검출기가 포화돼 직선에서 벗어나요 (곡선 모양).' },
  },
  dilutions: [10, 50, 100, 500],
  sample: {
    stockConc: 4880, // 실제 함량 97.6 % (학생에게는 알려 주지 않아요)
    desc: '아세트아미노펜 500 mg 정제 (표시량 500 mg/정)',
    prep: '정제 1정의 분말 전량을 100 mL로 녹인 시료 원액을 희석해서 주입해요.',
    expectText: '약 5000 µg/mL (표시량 기준). 검량선 범위에 맞게 희석 배수를 정해 보세요.',
  },
  result: {
    label: '함량', unit: '% (표시량)', digits: 1,
    calc: (stockConc) => (stockConc / 5000) * 100,   // 100 mL 중 stock µg/mL → mg/정 → 표시량 대비 %
    spec: { min: 95, max: 105 }, specText: '기준 95.0–105.0%',
  },
};

// GC: 원료의약품의 잔류 용매(에탄올) — ICH Q3C 클래스 3, 한도 5000 ppm
export const gcQuant = {
  analyte: '에탄올',
  unit: 'µg/mL',
  k: 6, c0: 1e7, absNoise: 1.0,
  r2Min: 0.999, rsdMax: 2.0,
  sigma: (S) => gcAreaSigma(S),
  ranges: {
    low: { label: '낮은 범위', desc: '5–80 µg/mL', levels: [5, 10, 20, 40, 80],
      failHint: () => '농도가 너무 낮으면 잡음 비중이 커져 직선성이 나빠져요.' },
    mid: { label: '중간 범위', desc: '100–500 µg/mL', levels: [100, 200, 300, 400, 500],
      failHint: () => '준비 단계(누출 점검·퍼지·Ready)를 건너뛰어 면적이 흔들렸을 수 있어요.' },
    high: { label: '높은 범위', desc: '1000–5000 µg/mL', levels: [1000, 2000, 3000, 4000, 5000],
      failHint: () => '준비 단계를 건너뛰어 면적이 흔들렸을 수 있어요.' },
  },
  dilutions: [1, 2, 10, 50],
  sample: {
    stockConc: 320, // 실제 3200 ppm
    desc: '원료의약품 1.00 g을 용매 10 mL에 녹인 시료 (잔류 에탄올 한도 5000 ppm)',
    prep: '시료 원액을 희석해서 주입해요. 결과는 원료 1 g당 에탄올 µg(ppm)으로 계산해요.',
    expectText: '농도를 알 수 없어요. 검량선 범위를 먼저 정하고, 시료가 범위 안에 들어오도록 희석해요.',
  },
  result: {
    label: '잔류 에탄올', unit: 'ppm', digits: 0,
    calc: (stockConc) => stockConc * 10,   // µg/mL × 10 mL ÷ 1.00 g
    spec: { max: 5000 }, specText: '한도 ≤ 5000 ppm',
  },
};
