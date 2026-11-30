// HPLC 장비 정의: 5단계 내용, 상태, 계산 연결(prepare), 소프트웨어 화면(cds)이 들어 있어요.
import { buildTrace, areaDeviations } from '../models/shared.js';
import { HPLC_COLUMNS, HPLC_ANALYTES, HPLC_CRITERIA, hplcPeaks, hplcPressure, hplcNoise, hplcAreaSigma, hplcFront, hplcAxisEnd } from '../models/hplc-model.js';
import { hplcScene } from '../scenes/hplc-scene.js';
import { buildQuantStep, quantOnParam } from '../core/quant.js';
import { hplcQuant } from '../models/quant-config.js';

// 장비 조건이 바뀌었을 때: 결과는 무효, 유량·온도·이동상·컬럼이 바뀌면 평형도 다시 필요해요
function onParam(L, key) {
  if (key.startsWith('q')) { quantOnParam(L, key); return; } // 정량 단계 옵션은 SST 결과를 건드리지 않아요
  L.invalidateResults();
  if (['acn', 'flow', 'temp', 'col'].includes(key)) L.S.equil = false;
}

function startEquilibration(L) {
  const S = L.S;
  if (!S.col) { L.bad('컬럼부터 장착해야 해요.'); return; }
  if (L.timers.equil) return;
  S.flowing = true;
  S.equil = false;
  S.progress.equil = 0;
  L.say('평형 중. 압력과 베이스라인이 안정될 때까지 기다려요.', 'info');
  L.startProgress('equil', 3000, () => {
    S.equil = true;
    L.invalidateResults();
    L.say('베이스라인이 안정됐어요. 평형 완료.', 'ok');
    L.refresh({ controls: true });
  }, (frac) => L.showBaseline(frac));
}

const paramSliders = [
  { t: 'slider', key: 'acn', label: 'ACN', min: 10, max: 80, step: 5, unit: '%' },
  { t: 'slider', key: 'flow', label: '유속', min: 0.5, max: 2, step: 0.1, fmt: (v) => `${v.toFixed(1)} mL/min` },
  { t: 'slider', key: 'temp', label: '온도', min: 25, max: 40, step: 1, unit: '°C' },
  { t: 'slider', key: 'wl', label: '파장', min: 200, max: 320, step: 1, unit: 'nm' },
  { t: 'slider', key: 'vol', label: '주입량', min: 5, max: 20, step: 5, unit: 'µL' },
];

export const hplcDef = {
  id: 'hplc',
  label: 'HPLC',
  unit: 'mAU',
  driftAmp: 30,
  criteria: HPLC_CRITERIA,
  mission: {
    title: '긴급 의뢰 · 해열진통제 3성분 혼합 표준',
    brief: '아세트아미노펜·카페인·아세틸살리실산을 분석하기 전에, 이 HPLC가 믿을 만한지 시스템 적합성으로 증명하세요. 방을 차례로 열어 시스템 적합성을 통과하면 탈출 성공, 이어서 정량 분석까지 마치면 완주예요.',
  },
  intro: '1단계: 이동상을 준비해야 문이 열려요. 번호 버튼이나 그림 위 번호를 눌러 조작해요.',

  initState: () => ({
    filt: false, deg: false, acn: 30,
    valve: false, pump: false, bub: 100, purged: false, purging: false,
    col: null, flow: 1, temp: 30, flowing: false, equil: false,
    wl: 254, vol: 10, vial: false,
    inj: [], blank: false, running: false,
    qRange: null, qDil: null, qCal: null, qSample: null,
  }),

  steps: [
    {
      id: 'mobile', short: '이동상', title: '이동상 준비', modules: ['bottles'],
      why: '이동상에 입자나 녹은 기체가 있으면 펌프·컬럼이 막히고 베이스라인이 흔들려요.',
      todo: ['필터로 입자를 걸러요', '초음파로 녹은 기체를 빼요', '물 : 아세토니트릴 비율을 정해요'],
      tip: '비율과 용매 로트는 실험 노트에 꼭 기록해요. 재현성의 출발점이에요.',
      controls: [
        { t: 'action', id: 'filt', label: '0.45 µm 필터로 여과', hot: [30, 152], done: (S) => S.filt, run: (L) => { L.S.filt = true; L.say('여과 완료. 입자를 걸러 펌프와 컬럼을 보호해요.', 'ok'); } },
        { t: 'action', id: 'deg', label: '초음파 탈기 10분', hot: [30, 176], done: (S) => S.deg, run: (L) => { L.S.deg = true; L.say('탈기 완료. 녹아 있던 기체를 빼서 기포 노이즈를 막아요.', 'ok'); } },
        { t: 'slider', key: 'acn', label: '아세토니트릴(B)', min: 10, max: 80, step: 5, fmt: (v) => `${v}% (물 ${100 - v}%)` },
      ],
      gate: (L) => (L.S.filt && L.S.deg ? null : '여과와 탈기를 모두 해야 열려요. 입자와 기포는 압력 이상과 노이즈의 원인이에요.'),
    },
    {
      id: 'purge', short: '퍼지', title: '펌프 퍼지', modules: ['pump'],
      why: '라인에 남은 기포는 유량을 흔들어서 면적 재현성을 떨어뜨려요. 퍼지로 새 용매로 바꾸면서 기포를 내보내요.',
      todo: ['퍼지 밸브를 열어요 (컬럼을 거치지 않게)', '펌프를 켜서 높은 유량으로 흘려요', '기포가 사라지면 밸브를 닫아요'],
      tip: '밸브를 열기 전에 펌프를 켜면 안 돼요. 닫힌 상태에서 높은 유량을 올리면 압력이 급상승해요.',
      controls: [
        { t: 'action', id: 'v1', label: '퍼지 밸브 열기', hot: [210, 146], done: (S) => S.valve || S.purged, run: (L) => { L.S.valve = true; L.say('퍼지 밸브 열림. 컬럼을 거치지 않고 폐액으로 바로 빠져요.', 'info'); } },
        {
          t: 'action', id: 'v2', label: '펌프 켜기 5 mL/min', hot: [184, 146], done: (S) => S.purged || S.pump,
          run: (L) => {
            const S = L.S;
            if (!S.valve) { L.bad('밸브가 닫힌 채 5 mL/min을 올리면 압력이 급상승해요. 펌프를 정지했어요.'); return; }
            if (S.pump) return;
            S.pump = true;
            S.purging = true;
            L.say('펌프 가동. 라인의 기포가 빠지는 중이에요.', 'info');
            L.every('bubbles', 200, () => {
              S.bub = Math.max(0, S.bub - 6);
              if (S.bub === 0) L.say('기포가 더 이상 보이지 않아요. 밸브를 닫아도 돼요.', 'ok');
              L.refresh({ controls: false });
              return S.bub === 0;
            });
          },
        },
        {
          t: 'action', id: 'v3', label: '퍼지 밸브 닫기', hot: [210, 168], done: (S) => S.purged,
          run: (L) => {
            const S = L.S;
            if (!S.valve) { L.say('밸브는 이미 닫혀 있어요.', 'info'); return; }
            if (S.bub > 0) { L.bad('아직 기포가 남아 있어요. 비워질 때까지 기다려요.'); return; }
            S.valve = false; S.pump = false; S.purging = false; S.purged = true;
            L.say('밸브 닫음, 펌프 정지. 퍼지 완료.', 'ok');
          },
        },
        { t: 'custom', html: (L) => `<div class="bar-row"><span class="lab">라인 기포 잔량</span><div class="bar"><div style="width:${L.S.bub}%"></div></div><span class="val">${L.S.bub}%</span></div>` },
      ],
      gate: (L) => (L.S.purged ? null : '퍼지가 끝나야 열려요.'),
      skip: { label: '퍼지 건너뛰기 (권장 안 함)', run: (L) => { const S = L.S; L.stop('bubbles'); S.valve = false; S.pump = false; S.purging = false; S.purged = false; L.bad('퍼지를 건너뛰었어요. 남은 기포는 노이즈와 면적 재현성에 영향을 줘요.'); L.go(2); } },
    },
    {
      id: 'column', short: '컬럼·평형', title: '컬럼 장착과 평형', modules: ['oven', 'pump'],
      why: '컬럼은 성분을 분리하는 핵심 부품이에요. 평형이 끝나기 전에 주입하면 베이스라인이 흘러서 면적이 흔들려요.',
      todo: ['분석 대상에 맞는 컬럼을 골라 장착해요', '유속과 컬럼 온도를 정해요', '평형을 시작하고 안정될 때까지 기다려요'],
      tip: '역상 분석에는 C18이 기본이에요. 컬럼을 바꾸거나 조건을 바꾸면 다시 평형이 필요해요.',
      controls: [
        { t: 'choice', key: 'col', label: '컬럼', options: Object.entries(HPLC_COLUMNS).map(([v, c]) => ({ v, label: c.label, desc: c.desc })) },
        { t: 'slider', key: 'flow', label: '유속', min: 0.5, max: 2, step: 0.1, fmt: (v) => `${v.toFixed(1)} mL/min` },
        { t: 'slider', key: 'temp', label: '컬럼 온도', min: 25, max: 40, step: 1, unit: '°C' },
        { t: 'action', id: 'equil', label: '평형 시작', hot: [455, 168], progress: 'equil', done: (S) => S.equil, run: startEquilibration },
      ],
      gate: (L) => (L.S.equil ? null : '평형이 끝나야 열려요. 안정되기 전 주입하면 베이스라인이 흘러요.'),
    },
    {
      id: 'detector', short: '검출기·시료', title: '검출기와 시료 설정', modules: ['detector', 'sampler'],
      why: '성분마다 잘 흡수하는 파장이 달라요. 파장을 잘못 고르면 작은 피크가 노이즈에 묻혀요.',
      todo: ['파장을 정하고 성분별 감도를 확인해요', '주입량을 정해요', '표준혼합액 바이알을 트레이에 장착해요'],
      tip: '여러 성분을 한 번에 볼 때는 모든 성분이 어느 정도 감도를 가지는 파장을 타협해서 골라요.',
      controls: [
        { t: 'slider', key: 'wl', label: '파장', min: 200, max: 320, step: 1, unit: 'nm' },
        { t: 'custom', html: (L) => HPLC_ANALYTES.map((a) => { const r = Math.round(a.resp(L.S.wl) * 100); return `<div class="bar-row"><span class="lab wide">${a.n}</span><div class="bar"><div style="width:${r}%"></div></div><span class="val">${r}%</span></div>`; }).join('') },
        { t: 'slider', key: 'vol', label: '주입량', min: 5, max: 20, step: 5, unit: 'µL' },
        { t: 'action', id: 'vial', label: '표준혼합액 바이알 장착', hot: [325, 170], done: (S) => S.vial, run: (L) => { L.S.vial = true; L.say('바이알을 트레이에 장착했어요.', 'ok'); } },
      ],
      gate: (L) => (L.S.vial ? null : '바이알을 장착해야 열려요.'),
    },
    {
      id: 'run', kind: 'sst', short: '주입·판정', title: '주입과 시스템 적합성 판정', modules: ['detector'],
      why: '실제 분석 전에 장비가 믿을 만한지 확인하는 단계예요. 표준을 3회 이상 주입해서 기준을 통과해야 해요.',
      todo: ['(선택) 블랭크를 먼저 주입해 간섭 피크를 확인해요', '표준을 3회 이상 주입해요', '기준에 못 미치면 조건을 조정하고 재평형해요'],
      tip: 'Rs는 피크가 얼마나 떨어졌는지, N은 컬럼 효율, T는 꼬리 끌림, S/N은 감도, RSD는 반복 재현성을 봐요.',
      controls: [
        { t: 'custom', html: (L) => `<div class="row"><span class="pill ${L.S.purged ? 'ok' : 'no'}">퍼지 ${L.S.purged ? '완료' : '생략'}</span><span class="pill ${L.S.equil ? 'ok' : 'wn'}">${L.S.equil ? '평형 안정' : '재평형 필요'}</span><span class="pill">표준 ${L.S.inj.length}회 / 3회 이상</span></div>` },
        ...paramSliders,
        { t: 'action', id: 'reeq', label: '재평형', hot: [455, 168], progress: 'equil', done: (S) => S.equil, run: startEquilibration },
        { t: 'action', id: 'blank', label: '블랭크 주입', hot: [298, 86], run: (L) => L.inject('blank') },
        { t: 'action', id: 'std', label: '표준 주입', hot: [352, 86], run: (L) => L.inject('std') },
      ],
      gate: (L) => (L.game.won ? null : '먼저 시스템 적합성을 통과해야 열려요.'),
    },
    buildQuantStep(hplcQuant, { modules: ['sampler', 'detector'], hotCal: [298, 86], hotSample: [352, 86] }),
  ],

  onParam,

  beforeInject(L) {
    if (!L.S.equil) L.bad('평형 전에 주입했어요. 베이스라인 드리프트가 면적에 섞여요.');
  },

  noiseSd: (S) => hplcNoise(S.purged),

  // 주입 한 번 분량의 크로마토그램과 측정 면적을 만들어요
  prepare(L, kind) {
    const S = L.S;
    const peaks = hplcPeaks(S);
    const sigma = hplcAreaSigma(S);
    const devs = areaDeviations(peaks.length, sigma, S.inj.length);
    const tEnd = hplcAxisEnd(peaks);
    const points = buildTrace({
      peaks, devs, kind, tEnd, front: hplcFront(S),
      noiseSd: hplcNoise(S.purged), drift: S.equil ? 0 : 1, driftAmp: 30, spikes: !S.purged,
    });
    const areas = peaks.map((p, j) => p.A * (1 + devs[j]));
    const labels = peaks.slice().sort((a, b) => a.tR - b.tR).map((p, r) => ({ t: p.tR, y: p.H * (1 + devs[p.i]) + 1, text: String(r + 1) }));
    return { peaks, areas, points, tEnd, labels };
  },

  scene: hplcScene,

  // 소프트웨어 화면(CDS) 요약
  cds(L) {
    const S = L.S;
    const p = hplcPressure(S);
    let state = 'off';
    let statusText = 'Not Ready';
    if (S.running) { state = 'run'; statusText = 'Running'; }
    else if (S.equil) { state = 'ready'; statusText = 'Ready'; }
    else if (S.flowing || S.purging) { state = 'wait'; statusText = 'Equilibrating'; }
    const column = HPLC_COLUMNS[S.col];
    return {
      state, statusText,
      rows: [
        ['유속', S.purging ? '5.0 mL/min (퍼지)' : S.flowing ? `${S.flow.toFixed(1)} mL/min` : 'OFF'],
        ['압력', S.purging ? '약 10 bar' : S.flowing ? `${Math.round(p)} bar` : '-'],
        ['컬럼', column ? `${column.label} · ${S.temp} °C` : '미장착'],
        ['파장', `${S.wl} nm`],
        ['주입', S.vial ? `${S.vol} µL · 표준혼합액` : '바이알 없음'],
        [L.brand.hplc.sequenceTerm.split('(')[0], `${S.inj.length}회 주입`],
      ],
    };
  },
};
