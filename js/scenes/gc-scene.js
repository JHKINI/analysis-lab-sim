// GC(FID) 장비 그림(SVG). 특정 제품의 외관을 그대로 옮기지 않은 일반적인 구조 그림이에요.
// 상태(S)에 따라 실린더 밸브, 게이지 바늘, 컬럼 장착, 오븐 가열, FID 불꽃, 시린지 움직임이 바뀌어요.
import { GC_CARRIERS } from '../models/gc-model.js';

const HIGHLIGHT = {
  gas: [14, 66, 120, 166],
  inlet: [162, 0, 64, 128],
  oven: [236, 90, 258, 118],
  fid: [502, 52, 70, 166],
};

export function gcScene(L, active) {
  const S = L.S;
  const names = L.brand.gc.modules;
  let svg = '';

  active.forEach((key) => {
    const h = HIGHLIGHT[key];
    if (h) svg += `<rect class="hl" x="${h[0]}" y="${h[1]}" width="${h[2]}" height="${h[3]}" rx="10"/>`;
  });

  // 가스 실린더 + 레귤레이터 게이지
  const gaugeAngle = S.cylOpen ? -120 + (S.reg / 8) * 240 : -120; // 바늘 각도 (압력에 비례)
  svg += `<rect class="body m-gas" x="30" y="106" width="36" height="124" rx="10"/>`;
  svg += `<rect class="body-dark" x="42" y="98" width="12" height="10" rx="2"/>`;
  svg += `<circle class="knob" cx="48" cy="92" r="8"/><line class="knob-line" x1="48" y1="92" x2="48" y2="85" transform="rotate(${S.cylOpen ? 90 : 0} 48 92)"/>`;
  svg += `<text class="ts" x="48" y="150" text-anchor="middle">${S.carrier}</text>`;
  svg += `<circle class="gauge" cx="104" cy="130" r="22"/>`;
  svg += `<line class="needle-g" x1="104" y1="130" x2="104" y2="114" transform="rotate(${gaugeAngle} 104 130)"/>`;
  svg += `<text class="mono" x="104" y="166" text-anchor="middle">${S.cylOpen ? S.reg.toFixed(1) : '0.0'} bar</text>`;
  svg += `<path class="${S.cylOpen ? 'tube flow' : 'tube'}" d="M66 130 H82"/><path class="${S.cylOpen ? 'tube flow' : 'tube'}" d="M126 130 H140 V104 H160"/>`;
  svg += `<circle class="${S.leakOk ? 'fit ok' : 'fit'}" cx="110" cy="176" r="5"/><text class="ts" x="110" y="194" text-anchor="middle">${S.leakOk ? '누출 없음' : '접속부'}</text>`;
  svg += `<text class="t" x="70" y="244" text-anchor="middle">${names.gas}</text>`;

  // GC 본체
  svg += `<rect class="body m-gc" x="140" y="30" width="440" height="190" rx="10"/>`;
  svg += `<rect class="screen" x="240" y="44" width="130" height="34" rx="4"/>`;
  svg += `<text class="mono" x="305" y="58" text-anchor="middle">오븐 ${S.heating ? (S.ready ? S.init : '가열') : '-'}${S.heating && S.ready ? ' °C' : ''}</text>`;
  svg += `<text class="mono" x="305" y="72" text-anchor="middle">${S.ready ? 'READY' : S.running ? 'RUN' : 'NOT READY'}</text>`;
  svg += `<circle class="${S.running ? 'led run' : S.ready ? 'led on' : 'led'}" cx="395" cy="61" r="7"/>`;

  // 오토샘플러 + 주입구
  const syringeEnd = S.running ? 88 : 52;
  svg += `<rect class="body-dark" x="168" y="2" width="56" height="28" rx="4"/>`;
  svg += `<line class="needle" x1="196" y1="30" x2="196" y2="${syringeEnd}"/>`;
  svg += `<circle class="${S.vial ? 'vial on' : 'vial'}" cx="236" cy="16" r="8"/>`;
  svg += `<rect class="body-dark m-inlet" x="170" y="84" width="50" height="36" rx="4"/><rect class="septum" x="188" y="80" width="16" height="6" rx="2"/>`;
  svg += `<text class="mono" x="195" y="112" text-anchor="middle">${S.inletT}°C</text>`;
  svg += `<text class="ts" x="195" y="136" text-anchor="middle">${S.split}:1</text>`;
  svg += `<text class="t" x="195" y="244" text-anchor="middle">${names.inlet}</text>`;

  // 컬럼 오븐
  svg += `<rect class="${S.heating ? 'oven-in warm' : 'oven-in'}" x="240" y="95" width="250" height="112" rx="6"/>`;
  if (S.col) {
    svg += `<ellipse class="coil" cx="365" cy="152" rx="82" ry="46"/><ellipse class="coil" cx="365" cy="152" rx="62" ry="34"/><ellipse class="coil" cx="365" cy="152" rx="42" ry="22"/>`;
    svg += `<text class="mono" x="365" y="156" text-anchor="middle">${S.col === 'nonpolar' ? '비극성' : S.col === 'mid' ? '중극성' : '극성'} 컬럼</text>`;
  } else {
    svg += `<ellipse class="coil dashed" cx="365" cy="152" rx="62" ry="34"/><text class="ts" x="365" y="156" text-anchor="middle">컬럼 미장착</text>`;
  }
  svg += `<path class="${S.col && S.cylOpen ? 'tube flow' : 'tube'}" d="M220 102 H240 V120"/><path class="${S.col && S.cylOpen ? 'tube flow' : 'tube'}" d="M490 120 H510"/>`;
  svg += `<text class="t" x="365" y="244" text-anchor="middle">${names.oven}</text>`;

  // FID와 불꽃
  svg += `<rect class="body-dark m-fid" x="510" y="84" width="50" height="36" rx="4"/>`;
  if (S.ignited) svg += `<path class="flame" d="M535 84 C527 72 533 66 535 58 C539 66 545 72 535 84 Z"/>`;
  svg += `<text class="mono" x="535" y="106" text-anchor="middle">${S.detT}°C</text>`;
  svg += `<line class="${S.gasFid ? 'tube flow' : 'tube'}" x1="525" y1="120" x2="525" y2="206"/><line class="${S.gasFid ? 'tube flow' : 'tube'}" x1="547" y1="120" x2="547" y2="206"/>`;
  svg += `<text class="ts" x="525" y="216" text-anchor="middle">H2</text><text class="ts" x="547" y="216" text-anchor="middle">공기</text>`;
  svg += `<text class="t" x="535" y="244" text-anchor="middle">${names.fid}</text>`;

  // 데이터 시스템(PC)
  svg += `<rect class="body m-pc" x="606" y="96" width="84" height="60" rx="4"/><rect class="screen" x="612" y="102" width="72" height="42" rx="2"/>`;
  svg += `<polyline class="mini-trace" points="614,138 630,138 636,116 642,138 656,138 662,124 668,138 682,138"/>`;
  svg += `<rect class="body-dark" x="636" y="156" width="24" height="8" rx="2"/>`;
  svg += `<path class="tube" d="M560 102 H606"/>`;
  svg += `<text class="t" x="648" y="184" text-anchor="middle">데이터 시스템</text>`;

  svg += `<text class="ts" x="360" y="258" text-anchor="middle">일반적인 구조 그림이에요 (${L.brand.name} ${L.brand.gc.series})</text>`;
  return svg;
}
