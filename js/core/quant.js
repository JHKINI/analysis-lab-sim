// 정량 분석(검량선 → 시료 측정 → 함량 계산) 규칙과 화면 조각.
// 수학 부분은 순수 함수라서 Node에서 테스트할 수 있어요.

// ---------- 수학 ----------
export function linearFit(xs, ys) {
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0, sxy = 0, syy = 0;
  xs.forEach((x, i) => { sxx += (x - mx) ** 2; sxy += (x - mx) * (ys[i] - my); syy += (ys[i] - my) ** 2; });
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  const r2 = syy === 0 ? 0 : (sxy * sxy) / (sxx * syy);
  return { slope, intercept, r2 };
}

// 검출기 반응: 농도가 높아지면 조금씩 포화돼요 (c0가 클수록 직선 구간이 넓어요)
export const response = (c, cfg) => (cfg.k * c) / (1 + c / cfg.c0);

// 주입마다 조금씩 다른 오차 (감도 편차와 기준선 잡음). 준비 단계를 건너뛰면 sigma가 커져요.
const PATTERN = [0.8, -0.6, 0.5, -0.9, 0.7];
export function noisyArea(c, cfg, sigma, i) {
  const rel = sigma * PATTERN[i % PATTERN.length] * (0.9 + 0.2 * Math.random());
  const abs = cfg.absNoise * PATTERN[(i + 2) % PATTERN.length];
  return response(c, cfg) * (1 + rel) + abs;
}

export function buildCalibration(levels, cfg, sigma) {
  const areas = levels.map((c, i) => noisyArea(c, cfg, sigma, i));
  return { levels, areas, fit: linearFit(levels, areas) };
}

export function buildSample(dilution, cfg, sigma) {
  const stock = cfg.sample.stockConc;
  const c = stock / dilution;
  const areas = [0, 1, 2].map((i) => noisyArea(c, cfg, sigma, i + 1));
  return { dilution, areas };
}

export const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
export function rsdPct(a) {
  if (a.length < 2) return null;
  const m = mean(a);
  const sd = Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1));
  return (sd / m) * 100;
}

// 판정: 검량선 r², 시료가 검량 범위 안인지, 반복 RSD, 규격(함량/한도)
export function evalQuant(S, cfg) {
  const cal = S.qCal;
  if (!cal) return { cal: null, sample: null, pass: false };
  const calOk = cal.fit.r2 >= cfg.r2Min;
  const out = { cal: { r2: cal.fit.r2, ok: calOk }, sample: null, pass: false };
  const smp = S.qSample;
  if (!smp) return out;
  const concs = smp.areas.map((a) => (a - cal.fit.intercept) / cal.fit.slope);
  const lo = Math.min(...cal.levels);
  const hi = Math.max(...cal.levels);
  const inRange = concs.every((c) => c >= lo && c <= hi);
  const values = concs.map((c) => cfg.result.calc(c * smp.dilution));
  const avg = mean(values);
  const rsd = rsdPct(values);
  const spec = cfg.result.spec;
  const specOk = (spec.min === undefined || avg >= spec.min) && (spec.max === undefined || avg <= spec.max);
  const rsdOk = rsd !== null && rsd <= cfg.rsdMax;
  out.sample = { concs, values, avg, rsd, inRange, rsdOk, specOk, lo, hi, dilution: smp.dilution };
  out.pass = calOk && inRange && rsdOk && specOk;
  return out;
}

// ---------- 화면 조각 ----------
const nf = (v, d) => Number(v).toFixed(d);

// 검량선 그래프(SVG 문자열): 점, 회귀선, 시료 측정값 위치
export function calibrationSvg(S, cfg) {
  const cal = S.qCal;
  const W = 560, H = 220, L = 54, R = 14, T = 14, B = 34;
  if (!cal) return `<div class="qplot empty">표준 5점을 주입하면 검량선이 여기에 그려져요</div>`;
  const xs = cal.levels;
  const xMax = Math.max(...xs) * 1.12;
  const yMax = Math.max(...cal.areas) * 1.12;
  const X = (x) => L + (x / xMax) * (W - L - R);
  const Y = (y) => H - B - (y / yMax) * (H - T - B);
  const { slope, intercept } = cal.fit;
  let svg = `<svg viewBox="0 0 ${W} ${H}" class="qplot" role="img" aria-label="검량선 그래프">`;
  svg += `<line class="ax" x1="${L}" y1="${T}" x2="${L}" y2="${H - B}"/><line class="ax" x1="${L}" y1="${H - B}" x2="${W - R}" y2="${H - B}"/>`;
  for (let i = 0; i <= 4; i++) {
    const xv = (xMax / 4) * i;
    const yv = (yMax / 4) * i;
    svg += `<text class="tk" x="${X(xv)}" y="${H - B + 16}" text-anchor="middle">${nf(xv, xMax < 30 ? 1 : 0)}</text>`;
    svg += `<text class="tk" x="${L - 6}" y="${Y(yv) + 4}" text-anchor="end">${Math.round(yv)}</text>`;
  }
  svg += `<text class="tk" x="${W - R}" y="${H - 4}" text-anchor="end">농도 (${cfg.unit})</text><text class="tk" x="${L + 4}" y="${T + 6}">면적</text>`;
  svg += `<rect class="rng" x="${X(Math.min(...xs))}" y="${T}" width="${X(Math.max(...xs)) - X(Math.min(...xs))}" height="${H - B - T}"/>`;
  svg += `<line class="fit" x1="${X(0)}" y1="${Y(intercept)}" x2="${X(xMax)}" y2="${Y(slope * xMax + intercept)}"/>`;
  xs.forEach((x, i) => { svg += `<circle class="pt" cx="${X(x)}" cy="${Y(cal.areas[i])}" r="4.5"/>`; });
  const e = S.qSample && evalQuant(S, cfg).sample;
  if (e) {
    e.concs.forEach((c, i) => {
      const a = S.qSample.areas[i];
      svg += `<circle class="sp ${e.inRange ? '' : 'out'}" cx="${X(Math.max(0, c))}" cy="${Y(a)}" r="5" />`;
    });
  }
  svg += '</svg>';
  return svg;
}

export function calibrationInfo(S, cfg) {
  const cal = S.qCal;
  if (!cal) return '';
  const f = cal.fit;
  const rows = cal.levels.map((c, i) => `<tr><td>${nf(c, c < 10 ? 1 : 0)}</td><td>${nf(cal.areas[i], 1)}</td></tr>`).join('');
  return `<div class="qside"><table class="qtable"><thead><tr><th>농도 (${cfg.unit})</th><th>면적</th></tr></thead><tbody>${rows}</tbody></table>`
    + `<p class="qeq">y = ${nf(f.slope, 3)}x ${f.intercept < 0 ? '−' : '+'} ${nf(Math.abs(f.intercept), 2)}</p>`
    + `<p><span class="pill ${f.r2 >= cfg.r2Min ? 'ok' : 'no'}">${f.r2 >= cfg.r2Min ? '✔' : '✖'} r² = ${nf(f.r2, 4)} (기준 ≥ ${cfg.r2Min})</span></p></div>`;
}

export function quantCustom(S, cfg) {
  return `<div class="qwrap">${calibrationSvg(S, cfg)}${calibrationInfo(S, cfg)}</div>`;
}

export function sampleInfoHtml(cfg) {
  const s = cfg.sample;
  return `<div class="qinfo"><b>시료</b> ${s.desc}<br><span class="muted">${s.prep}</span><br><b>예상 농도</b> ${s.expectText}</div>`;
}

// 시료 측정 결과 + 판정 카드 (결과 영역에 그려요)
export function quantResultHtml(L, cfg) {
  const S = L.S;
  const ev = evalQuant(S, cfg);
  if (!ev.sample) return '';
  const e = ev.sample;
  const unit = cfg.result.unit;
  const d = cfg.result.digits;
  const rows = e.values.map((v, i) => `<tr><td class="first">${i + 1}회</td><td>${nf(S.qSample.areas[i], 1)}</td><td>${nf(e.concs[i], 1)}</td><td class="${e.inRange ? '' : 'bad'}">${nf(v, d)}</td></tr>`).join('');
  let html = `<h4 class="qh">시료 정량 결과 <span class="muted">(희석 ×${e.dilution})</span></h4>`
    + `<table class="result-table"><thead><tr><th class="first">주입</th><th>면적</th><th>측정 농도 (${cfg.unit})</th><th>${cfg.result.label} (${unit})</th></tr></thead><tbody>${rows}</tbody></table>`;
  const pill = (ok, text) => `<span class="pill ${ok ? 'ok' : 'no'}">${ok ? '✔' : '✖'} ${text}</span>`;
  html += `<div class="row">${pill(ev.cal.ok, `검량선 r² ≥ ${cfg.r2Min}`)}${pill(e.inRange, `측정 농도가 검량 범위(${nf(e.lo, e.lo < 10 ? 1 : 0)}–${nf(e.hi, 0)}) 안`)}`
    + `${pill(e.rsdOk, `반복 RSD ${nf(e.rsd, 1)}% (≤ ${cfg.rsdMax.toFixed(1)}%)`)}${pill(e.specOk, `${cfg.result.label} ${nf(e.avg, d)} ${unit} (${cfg.result.specText})`)}</div>`;
  if (!e.inRange) {
    html += `<p class="bad-text">시료 농도가 검량 범위를 벗어났어요. 범위 밖 값은 외삽하지 않고, 희석 배수를 바꿔 범위 안에 들어오게 다시 측정해요.</p>`;
  } else if (!e.rsdOk) {
    html += `<p class="bad-text">반복 재현성이 나빠요. 준비 단계(퍼지·평형·누출 점검)를 건너뛰지 않았는지 확인해요.</p>`;
  } else if (!e.specOk) {
    html += `<p class="bad-text">규격을 벗어났어요. 실무에서는 바로 결론 내지 않고 재시험 절차와 기준 이탈(OOS) 조사를 따라요.</p>`;
  }
  if (L.game.quantDone) {
    html += `<div class="victory quant-done"><div class="v-body"><strong>정량 분석 완료</strong>`
      + `<div class="score-total">${cfg.result.label} <b>${nf(e.avg, d)}</b> ${unit}</div>`
      + `<p class="muted">검량선, 범위 확인, 반복 재현성, 규격 판정을 모두 통과했어요. 정량 보너스 +${L.game.quantBonus}점</p>`
      + `<div class="row"><button type="button" class="primary" data-reset>다시 도전</button><button type="button" data-copy>학습 요약 복사</button></div></div></div>`;
  }
  return html;
}

export function quantHint(L, cfg) {
  const S = L.S;
  if (!S.qRange) return '시료 예상 농도가 들어갈 검량선 범위를 고르세요. 시료는 희석해서 주입하니, 희석 후 농도가 범위 안에 들어와야 해요.';
  if (!S.qCal) return '"검량선 표준 5점 주입"을 눌러 검량선을 만들어요.';
  if (S.qCal.fit.r2 < cfg.r2Min) return cfg.ranges[S.qRange].failHint(S.qCal.fit.r2) + ' 범위를 바꾸거나 준비 단계를 점검한 뒤 검량선을 다시 만들어요.';
  if (!S.qDil) return `희석 배수를 골라요. 시료 원액 농도를 배수로 나눈 값이 검량 범위(${Math.min(...S.qCal.levels)}–${Math.max(...S.qCal.levels)} ${cfg.unit}) 안에 들어와야 해요.`;
  if (!S.qSample) return '"시료 3회 주입"을 눌러요.';
  const e = evalQuant(S, cfg).sample;
  if (!e.inRange) return '측정 농도가 검량 범위를 벗어났어요. 희석 배수를 바꿔 다시 주입해요.';
  if (!e.rsdOk) return '반복 재현성이 나빠요. 낮은 농도 끝에 가까우면 잡음 비중이 커져요. 범위 중간쯤에 오도록 희석하거나 준비 단계를 점검해요.';
  if (!e.specOk) return '규격을 벗어났어요. 계산 과정과 희석 배수를 다시 확인해요.';
  return '모든 조건을 충족했어요.';
}

// ---------- 정량 단계(step) 만들기: HPLC·GC가 같은 구조를 써요 ----------
export function buildQuantStep(cfg, opts) {
  const rangeOptions = Object.entries(cfg.ranges).map(([v, r]) => ({ v, label: r.label, desc: r.desc }));
  const dilOptions = cfg.dilutions.map((v) => ({ v, label: `×${v}`, desc: v === 1 ? '희석 안 함' : `${v}배 희석` }));
  return {
    id: 'quant', kind: 'quant', cfg, short: '정량', title: '검량선 작성과 시료 정량', modules: opts.modules,
    why: '정량은 농도를 아는 표준으로 검량선을 만들고, 그 범위 안에서 시료를 측정해 농도를 계산하는 일이에요. QC에서 가장 많이 하는 일이에요.',
    todo: ['검량선 농도 범위를 고르고 표준 5점을 주입해요', 'r²가 기준을 넘는지 확인해요', '시료가 검량 범위 안에 들어오도록 희석 배수를 정하고 3회 주입해요', '함량(또는 잔류량)이 규격 안인지 판정해요'],
    tip: '검량 범위 밖의 값은 외삽하지 않아요. 시료가 너무 진하면 희석하고, 너무 묽으면 농축하거나 낮은 범위의 검량선을 써요.',
    controls: [
      { t: 'custom', html: () => sampleInfoHtml(cfg) },
      { t: 'choice', key: 'qRange', label: '검량선 범위', options: rangeOptions },
      { t: 'action', id: 'qcal', label: '검량선 표준 5점 주입', hot: opts.hotCal, progress: 'qcal', done: (S) => Boolean(S.qCal), run: (L) => runCalibration(L, cfg) },
      { t: 'custom', html: (L) => quantCustom(L.S, cfg) },
      { t: 'choice', key: 'qDil', label: '시료 희석 배수', options: dilOptions },
      { t: 'action', id: 'qsample', label: '시료 3회 주입', hot: opts.hotSample, progress: 'qsample', done: (S) => Boolean(S.qSample), run: (L) => runSample(L, cfg) },
    ],
    gate: () => null,
  };
}

function runCalibration(L, cfg) {
  const S = L.S;
  if (!S.qRange) { L.bad('검량선 농도 범위를 먼저 골라요.'); return; }
  if (L.timers.qcal) return;
  S.progress.qcal = 0;
  S.qCal = null;
  S.qSample = null;
  L.say('검량선 표준 5점을 주입하고 있어요.', 'info');
  L.startProgress('qcal', 2200, () => {
    const sigma = cfg.sigma(S);
    S.qCal = buildCalibration(cfg.ranges[S.qRange].levels, cfg, sigma);
    const ok = S.qCal.fit.r2 >= cfg.r2Min;
    L.say(ok ? `검량선 완성. r² = ${S.qCal.fit.r2.toFixed(4)}, 기준을 통과했어요.` : `검량선이 기준(r² ≥ ${cfg.r2Min})에 못 미쳐요. ${cfg.ranges[S.qRange].failHint(S.qCal.fit.r2)}`, ok ? 'ok' : 'warn');
    L.refresh({ controls: true });
  });
}

function runSample(L, cfg) {
  const S = L.S;
  if (!S.qCal) { L.bad('검량선부터 만들어야 시료를 계산할 수 있어요.'); return; }
  if (S.qCal.fit.r2 < cfg.r2Min) { L.bad(`검량선이 기준(r² ≥ ${cfg.r2Min})을 못 넘었어요. 범위를 바꿔 검량선을 다시 만들어요.`); return; }
  if (!S.qDil) { L.bad('시료 희석 배수를 먼저 골라요.'); return; }
  if (L.timers.qsample) return;
  S.progress.qsample = 0;
  S.qSample = null;
  L.say('시료를 3회 주입하고 있어요.', 'info');
  L.startProgress('qsample', 2000, () => {
    S.qSample = buildSample(S.qDil, cfg, cfg.sigma(S));
    L.say('시료 측정 완료. 결과를 확인해요.', 'info');
    L.refresh({ controls: true });
  });
}

// 정량 관련 옵션이 바뀌면 이전 결과는 무효예요 (SST 결과는 건드리지 않아요)
export function quantOnParam(L, key) {
  if (key === 'qRange') { L.S.qCal = null; L.S.qSample = null; L.stop('qcal'); L.stop('qsample'); }
  if (key === 'qDil') { L.S.qSample = null; L.stop('qsample'); }
}
