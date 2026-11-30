// HPLC 장비 그림(SVG). 특정 제품의 외관을 그대로 옮기지 않고, 구조를 보여 주는 일반적인 모듈 배치도예요.
// 상태(S)에 따라 용매 수위, 퍼지 밸브 회전, 기포, 유량 흐름, 컬럼 장착, 램프 점등이 바뀌어요.
import { HPLC_COLUMNS, hplcPressure } from '../models/hplc-model.js';

// 활성 단계에 해당하는 모듈 테두리 (점선 강조)
const HIGHLIGHT = {
  bottles: [12, 34, 112, 156],
  pump: [124, 54, 132, 128],
  sampler: [264, 54, 122, 128],
  oven: [394, 54, 122, 128],
  detector: [524, 54, 112, 128],
};

function bubbles(count) {
  // 라인 창(142~238, y 102~120) 안에서 흘러가는 기포
  let out = '';
  for (let i = 0; i < count; i++) {
    const x = 150 + ((i * 23) % 84);
    const y = 108 + ((i * 7) % 8);
    out += `<circle class="bubble" cx="${x}" cy="${y}" r="${2 + (i % 3)}" style="animation-delay:${(i * 0.17).toFixed(2)}s"/>`;
  }
  return out;
}

export function hplcScene(L, active) {
  const S = L.S;
  const names = L.brand.hplc.modules;
  const flowing = S.flowing || S.purging;
  const column = HPLC_COLUMNS[S.col];
  const pressure = S.purging ? 10 : S.flowing ? Math.round(hplcPressure(S)) : 0;
  const bubbleCount = Math.ceil(S.bub / 12);
  const flowClass = flowing ? 'tube flow' : 'tube';

  let svg = '';

  // 활성 단계 강조
  active.forEach((key) => {
    const h = HIGHLIGHT[key];
    if (h) svg += `<rect class="hl" x="${h[0]}" y="${h[1]}" width="${h[2]}" height="${h[3]}" rx="10"/>`;
  });

  // 배관: 이동상 병 → 펌프 → 오토샘플러 → 컬럼 → 검출기 → 폐액
  svg += `<path class="${flowClass}" d="M42 44 V38 H112 V100 H130"/>`;
  svg += `<path class="${flowClass}" d="M86 44 V38"/>`;
  svg += `<path class="${flowClass}" d="M250 128 H270"/><path class="${flowClass}" d="M380 128 H400"/>`;
  svg += `<path class="${flowClass}" d="M510 128 H530"/><path class="${flowClass}" d="M630 150 H668 V122"/>`;

  // 이동상 병 두 개 (A: 물, B: 아세토니트릴)
  const bLevel = 14 + (S.acn / 100) * 50;
  svg += `<rect class="glass" x="24" y="44" width="36" height="76" rx="6"/><rect class="liquid-a" x="26" y="${120 - 50}" width="32" height="48" rx="4"/>`;
  svg += `<rect class="glass" x="68" y="44" width="36" height="76" rx="6"/><rect class="liquid-b" x="70" y="${118 - bLevel}" width="32" height="${bLevel}" rx="4"/>`;
  svg += `<text class="ts" x="42" y="82" text-anchor="middle">A 물</text><text class="ts" x="86" y="82" text-anchor="middle">B ${S.acn}%</text>`;
  svg += `<line class="shelf" x1="16" y1="122" x2="114" y2="122"/>`;
  // 여과·탈기 상태: 번호 버튼(왼쪽)과 글씨(오른쪽)가 겹치지 않게 한 줄씩 배치
  svg += `<text class="${S.filt ? 'ok-t' : 'ts'}" x="48" y="156" text-anchor="start">여과 ${S.filt ? '✓ 완료' : '전'}</text>`;
  svg += `<text class="${S.deg ? 'ok-t' : 'ts'}" x="48" y="180" text-anchor="start">탈기 ${S.deg ? '✓ 완료' : '전'}</text>`;
  svg += `<text class="t" x="64" y="212" text-anchor="middle">이동상</text>`;

  // 펌프
  svg += `<rect class="body m-pump" x="130" y="60" width="120" height="120" rx="8"/>`;
  svg += `<rect class="screen" x="142" y="68" width="96" height="28" rx="4"/>`;
  svg += `<text class="mono" x="190" y="79" text-anchor="middle">${flowing ? (S.purging ? '5.0' : S.flow.toFixed(1)) : '0.0'} mL/min</text>`;
  svg += `<text class="mono" x="190" y="91" text-anchor="middle">${pressure} bar</text>`;
  svg += `<rect class="window" x="142" y="102" width="96" height="18" rx="3"/>${bubbles(bubbleCount)}`;
  svg += `<text class="ts" x="190" y="134" text-anchor="middle">라인 창</text>`;
  svg += `<circle class="${S.pump || S.flowing ? 'btn on' : 'btn'}" cx="160" cy="148" r="9"/><text class="ts" x="160" y="170" text-anchor="middle">펌프</text>`;
  svg += `<circle class="knob" cx="232" cy="148" r="10"/><line class="knob-line" x1="232" y1="148" x2="232" y2="140" transform="rotate(${S.valve ? 90 : 0} 232 148)"/>`;
  svg += `<text class="ts" x="232" y="170" text-anchor="middle">퍼지</text>`;
  svg += `<text class="t" x="190" y="198" text-anchor="middle">${names.pump}</text>`;

  // 오토샘플러
  svg += `<rect class="body m-sampler" x="270" y="60" width="110" height="120" rx="8"/>`;
  svg += `<rect class="tray" x="282" y="102" width="86" height="58" rx="4"/>`;
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 3; c++) {
      const loaded = S.vial && r === 0 && c === 1;
      svg += `<circle class="${loaded ? 'vial on' : 'vial'}" cx="${297 + c * 28}" cy="${118 + r * 26}" r="9"/>`;
    }
  }
  const needleEnd = S.running ? 116 : 92;
  svg += `<rect class="body-dark" x="314" y="66" width="22" height="10" rx="2"/><line class="needle" x1="325" y1="76" x2="325" y2="${needleEnd}"/>`;
  svg += `<text class="t" x="325" y="198" text-anchor="middle">${names.sampler}</text>`;

  // 컬럼 오븐
  svg += `<rect class="body m-oven" x="400" y="60" width="110" height="120" rx="8"/>`;
  svg += `<rect class="${flowing ? 'oven-in warm' : 'oven-in'}" x="410" y="70" width="90" height="82" rx="4"/>`;
  if (column) {
    svg += `<path class="coil" d="M418 122 C418 90 492 90 492 116 C492 142 428 142 428 118 C428 100 484 100 484 116 C484 132 436 132 436 118"/>`;
    svg += `<text class="mono" x="455" y="148" text-anchor="middle">${column.label} · ${S.temp}°C</text>`;
  } else {
    svg += `<path class="coil dashed" d="M418 122 C418 90 492 90 492 116 C492 142 428 142 428 118"/><text class="ts" x="455" y="146" text-anchor="middle">컬럼 미장착</text>`;
  }
  svg += `<text class="t" x="455" y="198" text-anchor="middle">${names.oven}</text>`;

  // 검출기
  svg += `<rect class="body m-detector" x="530" y="60" width="100" height="120" rx="8"/>`;
  svg += `<circle class="${S.running ? 'led run' : S.equil ? 'led on' : 'led'}" cx="580" cy="92" r="10"/>`;
  svg += `<text class="ts" x="580" y="116" text-anchor="middle">램프</text>`;
  svg += `<rect class="window" x="556" y="124" width="48" height="16" rx="3"/>`;
  svg += `<text class="mono" x="580" y="160" text-anchor="middle">${S.wl} nm</text>`;
  svg += `<text class="t" x="580" y="198" text-anchor="middle">${names.detector}</text>`;

  // 폐액 병
  svg += `<rect class="glass" x="652" y="122" width="32" height="54" rx="5"/><rect class="liquid-w" x="654" y="${flowing ? 146 : 168}" width="28" height="${flowing ? 28 : 6}" rx="3"/>`;
  svg += `<text class="t" x="668" y="198" text-anchor="middle">폐액</text>`;

  svg += `<text class="ts" x="360" y="236" text-anchor="middle">일반적인 구조 그림이에요 (${L.brand.name} ${L.brand.hplc.series})</text>`;
  return svg;
}
