// GC(FID) 장비 정의: 잔류 용매 5종 분석 시나리오예요.
import { buildTrace, areaDeviations } from '../models/shared.js';
import { GC_COLUMNS, GC_CARRIERS, GC_CRITERIA, gcPeaks, gcNoise, gcAreaSigma, gcFront, gcAxisEnd } from '../models/gc-model.js';
import { gcScene } from '../scenes/gc-scene.js';
import { buildQuantStep, quantOnParam } from '../core/quant.js';
import { gcQuant } from '../models/quant-config.js';

// 오븐·가스 조건이 바뀌면 이전 결과는 무효, 오븐/유량/주입구 조건이 바뀌면 다시 Ready를 기다려야 해요
function onParam(L, key) {
  if (key.startsWith('q')) { quantOnParam(L, key); return; } // 정량 단계 옵션은 SST 결과를 건드리지 않아요
  L.invalidateResults();
  if (['init', 'hold', 'ramp', 'final', 'detT', 'col', 'carrier', 'flow', 'split', 'inletT'].includes(key)) L.S.ready = false;
}

// FID 점화 전·후 상태를 만들어 Ready로 가는 평형
function waitForReady(L) {
  const S = L.S;
  if (!S.ignited) { L.bad('FID 불꽃이 꺼져 있어요. H2·공기를 설정하고 점화해야 Ready가 돼요.'); return; }
  if (L.timers.ready) return;
  S.heating = true;
  S.ready = false;
  S.progress.ready = 0;
  L.say('오븐과 검출기가 설정 온도에 도달하길 기다리는 중이에요.', 'info');
  L.startProgress('ready', 3000, () => {
    S.ready = true;
    L.invalidateResults();
    L.say('Ready. 베이스라인이 안정됐어요.', 'ok');
    L.refresh({ controls: true });
  }, (frac) => L.showBaseline(frac));
}

export const gcDef = {
  id: 'gc',
  label: 'GC',
  unit: 'pA',
  driftAmp: 15,
  criteria: GC_CRITERIA,
  mission: {
    title: '긴급 의뢰 · 잔류용매 5성분 확인',
    brief: '메탄올·아세톤·에탄올·아세트산에틸·톨루엔을 분석하기 전에, 이 GC(FID)가 믿을 만한지 시스템 적합성으로 증명하세요. 방을 차례로 열어 시스템 적합성을 통과하면 탈출 성공, 이어서 정량 분석까지 마치면 완주예요.',
  },
  intro: '1단계: 캐리어 가스부터 준비해요. 번호 버튼이나 그림 위 번호를 눌러 조작해요.',

  initState: () => ({
    carrier: 'He', cylOpen: false, reg: 2, leakOk: false, leakSkipped: false,
    col: null, inletT: 250, split: 20, flow: 1.2, septumOk: false, colPurged: false,
    init: 40, hold: 3, ramp: 10, final: 200, detT: 250, gasFid: false, ignited: false, heating: false, ready: false,
    vol: 1, vial: false, internalStd: 0,
    inj: [], blank: false, running: false,
    qRange: null, qDil: null, qCal: null, qSample: null,
  }),

  steps: [
    {
      id: 'gas', short: '가스', title: '캐리어 가스 준비', modules: ['gas'],
      why: '캐리어 가스가 컬럼 안에서 성분을 밀어 줘요. 가스가 새면 노이즈가 늘고, 산소가 섞이면 컬럼이 상해요.',
      todo: ['가스 종류를 고르고 실린더 밸브를 열어요', '레귤레이터를 4~6 bar로 맞춰요', '접속부 누출을 점검해요'],
      tip: '컬럼을 가열하기 전에는 반드시 캐리어 가스가 흐르고 있어야 해요. 산소가 있는 채로 가열하면 고정상이 산화돼요.',
      controls: [
        { t: 'choice', key: 'carrier', label: '캐리어 가스', options: Object.entries(GC_CARRIERS).map(([v, c]) => ({ v, label: c.label, desc: c.note })) },
        { t: 'action', id: 'cyl', label: '실린더 밸브 열기', hot: [22, 84], done: (S) => S.cylOpen, run: (L) => { L.S.cylOpen = true; L.say('실린더 밸브를 열었어요. 압력 게이지를 확인해요.', 'info'); } },
        { t: 'slider', key: 'reg', label: '레귤레이터', min: 1, max: 8, step: 0.5, fmt: (v) => `${v.toFixed(1)} bar` },
        {
          t: 'action', id: 'leak', label: '누출 점검', hot: [110, 216], done: (S) => S.leakOk,
          run: (L) => {
            const S = L.S;
            if (!S.cylOpen) { L.bad('가스가 흐르지 않는데 누출을 점검할 수는 없어요. 실린더 밸브부터 열어요.'); return; }
            if (S.reg < 4 || S.reg > 6) { L.bad('공급 압력이 4~6 bar 범위를 벗어났어요. 레귤레이터를 조정한 뒤 점검해요.'); return; }
            S.leakOk = true;
            L.say('접속부 누출이 없어요. 점검 완료.', 'ok');
          },
        },
      ],
      gate: (L) => (L.S.leakOk ? null : '밸브를 열고 압력을 맞춘 뒤 누출 점검을 통과해야 열려요.'),
      skip: { label: '누출 점검 건너뛰기 (권장 안 함)', run: (L) => { const S = L.S; S.cylOpen = true; S.leakOk = false; S.leakSkipped = true; L.bad('누출 점검을 건너뛰었어요. 미세 누출은 노이즈와 면적 재현성을 나쁘게 해요.'); L.go(1); } },
    },
    {
      id: 'column', short: '컬럼·주입구', title: '컬럼과 주입구 설정', modules: ['inlet', 'oven'],
      why: '고정상의 극성에 따라 성분이 나오는 순서가 달라져요. 스플릿 비는 감도와 피크 모양을 함께 좌우해요.',
      todo: ['분석 대상(잔류 용매)에 맞는 컬럼을 골라요', '주입구 온도·스플릿 비·유량을 정해요', '격막과 라이너를 점검하고 컬럼을 가스로 씻어요'],
      tip: '잔류 용매 분석에는 중극성(624 계열) 컬럼을 많이 써요. 스플릿 비가 너무 높으면 작은 성분이 안 보여요.',
      controls: [
        { t: 'choice', key: 'col', label: '컬럼', options: Object.entries(GC_COLUMNS).map(([v, c]) => ({ v, label: c.label, desc: c.desc })) },
        { t: 'slider', key: 'inletT', label: '주입구 온도', min: 200, max: 300, step: 10, unit: '°C' },
        { t: 'choice', key: 'split', label: '스플릿 비', options: [10, 20, 50, 100].map((v) => ({ v, label: `${v}:1` })) },
        { t: 'slider', key: 'flow', label: '유량', min: 0.5, max: 3, step: 0.1, fmt: (v) => `${v.toFixed(1)} mL/min` },
        { t: 'action', id: 'septum', label: '격막·라이너 점검', hot: [216, 66], done: (S) => S.septumOk, run: (L) => { L.S.septumOk = true; L.say('격막과 라이너 상태 양호. 오염이나 누출 흔적이 없어요.', 'ok'); } },
        {
          t: 'action', id: 'purgeCol', label: '컬럼 퍼지 5분', hot: [466, 190], progress: 'colPurge', done: (S) => S.colPurged,
          run: (L) => {
            const S = L.S;
            if (!S.col) { L.bad('컬럼부터 선택해 장착해야 해요.'); return; }
            S.progress.colPurge = 0;
            L.say('컬럼에 캐리어 가스를 흘려 공기를 내보내는 중이에요.', 'info');
            L.startProgress('colPurge', 2500, () => { S.colPurged = true; L.say('컬럼 퍼지 완료. 이제 가열해도 안전해요.', 'ok'); L.refresh({ controls: true }); });
          },
        },
      ],
      gate: (L) => (L.S.col && L.S.septumOk && L.S.colPurged ? null : '컬럼 선택, 격막·라이너 점검, 컬럼 퍼지를 모두 마쳐야 열려요.'),
      skip: { label: '컬럼 퍼지 건너뛰기 (권장 안 함)', run: (L) => { const S = L.S; if (!S.col) { L.bad('컬럼부터 선택해야 해요.'); return; } S.septumOk = true; S.colPurged = false; L.bad('컬럼 퍼지를 건너뛰었어요. 남은 산소는 고정상 손상과 베이스라인 노이즈의 원인이에요.'); L.go(2); } },
    },
    {
      id: 'oven', short: '오븐·검출기', title: '오븐 승온과 FID 점화', modules: ['oven', 'fid'],
      why: '승온 프로그램으로 끓는점이 다른 성분을 한 번에 분리해요. FID는 수소 불꽃이라 순서를 지켜 점화해야 해요.',
      todo: ['초기 온도·유지 시간·승온 속도·최종 온도를 정해요', 'FID 온도를 정하고 H2·공기 유량을 설정해요', '점화한 뒤 Ready까지 기다려요'],
      tip: 'FID는 150 °C 이상으로 달군 뒤 점화해야 해요. 차가우면 응축수 때문에 불꽃이 꺼져요. 승온이 느리면 분리는 좋아지지만 분석 시간이 길어져요.',
      controls: [
        { t: 'slider', key: 'init', label: '초기 온도', min: 30, max: 100, step: 5, unit: '°C' },
        { t: 'slider', key: 'hold', label: '초기 유지', min: 0, max: 5, step: 1, unit: '분' },
        { t: 'slider', key: 'ramp', label: '승온 속도', min: 2, max: 40, step: 1, unit: '°C/min' },
        { t: 'slider', key: 'final', label: '최종 온도', min: 150, max: 260, step: 10, unit: '°C' },
        { t: 'slider', key: 'detT', label: 'FID 온도', min: 100, max: 300, step: 10, unit: '°C' },
        { t: 'action', id: 'gasFid', label: 'H2·공기 유량 설정', hot: [503, 172], done: (S) => S.gasFid, run: (L) => { L.S.gasFid = true; L.say('H2 약 30 mL/min, 공기 약 300 mL/min으로 설정했어요.', 'ok'); } },
        {
          t: 'action', id: 'ignite', label: 'FID 점화', hot: [572, 66], done: (S) => S.ignited,
          run: (L) => {
            const S = L.S;
            if (!S.gasFid) { L.bad('H2와 공기 유량을 먼저 설정해야 해요.'); return; }
            if (S.detT < 150) { L.bad('FID 온도가 낮아요(150 °C 미만). 응축수 때문에 불꽃이 꺼져요. 온도를 올린 뒤 점화해요.'); return; }
            S.ignited = true;
            L.say('FID 점화 확인. 불꽃이 켜졌어요.', 'ok');
          },
        },
        { t: 'action', id: 'ready', label: 'Ready 대기', hot: [428, 61], progress: 'ready', done: (S) => S.ready, run: waitForReady },
      ],
      gate: (L) => (L.S.ready ? null : 'Ready가 되어야 열려요. 점화하고 Ready를 기다려요.'),
    },
    {
      id: 'sample', short: '시료', title: '시료와 주입량', modules: ['inlet'],
      why: '주입량이 많으면 컬럼이 과부하가 걸려 피크가 퍼지고, 적으면 감도가 부족해요. 내부표준은 주입 편차를 줄여 줘요.',
      todo: ['주입량을 정해요', '내부표준 사용 여부를 정해요', '표준 용액 바이알을 트레이에 장착해요'],
      tip: 'GC 액체 주입은 시린지 편차가 커서, 실무에서는 내부표준법으로 재현성을 확보하는 경우가 많아요.',
      controls: [
        { t: 'slider', key: 'vol', label: '주입량', min: 0.5, max: 2, step: 0.5, fmt: (v) => `${v.toFixed(1)} µL` },
        { t: 'choice', key: 'internalStd', label: '내부표준', options: [{ v: 0, label: '사용 안 함' }, { v: 1, label: '사용', desc: '주입 편차 보정' }] },
        { t: 'action', id: 'vial', label: '표준 용액 바이알 장착', hot: [260, 16], done: (S) => S.vial, run: (L) => { L.S.vial = true; L.say('바이알을 오토샘플러에 장착했어요.', 'ok'); } },
      ],
      gate: (L) => (L.S.vial ? null : '바이알을 장착해야 열려요.'),
    },
    {
      id: 'run', kind: 'sst', short: '주입·판정', title: '주입과 시스템 적합성 판정', modules: ['fid'],
      why: '분석 전에 장비가 믿을 만한지 확인해요. 표준을 3회 이상 주입해서 기준을 통과해야 해요.',
      todo: ['(선택) 블랭크를 먼저 주입해 간섭 피크를 확인해요', '표준을 3회 이상 주입해요', '기준에 못 미치면 승온·유량·스플릿 비를 조정해요'],
      tip: '분리가 부족하면 초기 온도를 낮추거나 승온을 늦춰요. 분석 시간이 길면 반대로 해요. 스플릿 비가 높으면 감도가 떨어져요.',
      controls: [
        { t: 'custom', html: (L) => `<div class="row"><span class="pill ${L.S.leakOk ? 'ok' : 'no'}">누출 점검 ${L.S.leakOk ? '완료' : '생략'}</span><span class="pill ${L.S.colPurged ? 'ok' : 'no'}">컬럼 퍼지 ${L.S.colPurged ? '완료' : '생략'}</span><span class="pill ${L.S.ready ? 'ok' : 'wn'}">${L.S.ready ? 'Ready' : '재평형 필요'}</span><span class="pill">표준 ${L.S.inj.length}회 / 3회 이상</span></div>` },
        { t: 'slider', key: 'init', label: '초기 온도', min: 30, max: 100, step: 5, unit: '°C' },
        { t: 'slider', key: 'ramp', label: '승온 속도', min: 2, max: 40, step: 1, unit: '°C/min' },
        { t: 'slider', key: 'flow', label: '유량', min: 0.5, max: 3, step: 0.1, fmt: (v) => `${v.toFixed(1)} mL/min` },
        { t: 'choice', key: 'split', label: '스플릿 비', options: [10, 20, 50, 100].map((v) => ({ v, label: `${v}:1` })) },
        { t: 'action', id: 'reready', label: '재평형', hot: [428, 61], progress: 'ready', done: (S) => S.ready, run: waitForReady },
        { t: 'action', id: 'blank', label: '블랭크 주입', hot: [172, 64], run: (L) => L.inject('blank') },
        { t: 'action', id: 'std', label: '표준 주입', hot: [220, 64], run: (L) => L.inject('std') },
      ],
      gate: (L) => (L.game.won ? null : '먼저 시스템 적합성을 통과해야 열려요.'),
    },
    buildQuantStep(gcQuant, { modules: ['inlet', 'fid'], hotCal: [172, 64], hotSample: [220, 64] }),
  ],

  onParam,

  beforeInject(L) {
    if (!L.S.ready) L.bad('Ready 전에 주입했어요. 베이스라인이 안정되지 않아 면적이 흔들려요.');
  },

  noiseSd: (S) => gcNoise(S),

  prepare(L, kind) {
    const S = L.S;
    const peaks = gcPeaks(S);
    const devs = areaDeviations(peaks.length, gcAreaSigma(S), S.inj.length);
    const tEnd = gcAxisEnd(peaks);
    const noiseSd = gcNoise(S);
    const points = buildTrace({
      peaks, devs, kind, tEnd, front: gcFront(S),
      noiseSd, drift: S.ready ? 0 : 1, driftAmp: 15, spikes: !S.leakOk || !S.colPurged,
    });
    const areas = peaks.map((p, j) => p.A * (1 + devs[j]));
    const labels = peaks.slice().sort((a, b) => a.tR - b.tR).map((p, r) => ({ t: p.tR, y: p.H * (1 + devs[p.i]) + 1, text: String(r + 1) }));
    return { peaks, areas, points, tEnd, labels };
  },

  scene: gcScene,

  cds(L) {
    const S = L.S;
    let state = 'off';
    let statusText = 'Not Ready';
    if (S.running) { state = 'run'; statusText = 'Running'; }
    else if (S.ready) { state = 'ready'; statusText = 'Ready'; }
    else if (S.heating) { state = 'wait'; statusText = 'Heating'; }
    const column = GC_COLUMNS[S.col];
    return {
      state, statusText,
      rows: [
        ['캐리어', S.cylOpen ? `${GC_CARRIERS[S.carrier].label.split(' ')[0]} · ${S.reg.toFixed(1)} bar` : '밸브 닫힘'],
        ['컬럼', column ? `${column.label} · ${S.flow.toFixed(1)} mL/min` : '미장착'],
        ['주입구', `${S.inletT} °C · ${S.split}:1`],
        ['오븐', `${S.init}°C ${S.hold}분 → ${S.ramp}°C/min → ${S.final}°C`],
        ['FID', S.ignited ? `${S.detT} °C · 점화됨` : `${S.detT} °C · 꺼짐`],
        [L.brand.gc.sequenceTerm.split('(')[0], `${S.inj.length}회 주입`],
      ],
    };
  },
};
