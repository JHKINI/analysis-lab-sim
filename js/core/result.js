// 주입 결과 표와 시스템 적합성(SST) 판정, 탈출 성공 카드를 HTML로 만들어 줘요
import { evaluateSST } from '../models/shared.js';
import { fmtTime } from './game.js';

const colorClass = (ok) => (ok ? 'good' : 'bad');
const fmt = (v, digits) => v.toFixed(digits);

// 현재 주입 결과로 SST를 계산해요 (주입이 없으면 null)
export function getSST(L) {
  const S = L.S;
  if (!S.inj.length) return null;
  const noiseSd = L.def.noiseSd(S);
  const last = S.inj[S.inj.length - 1];
  const runtime = Math.max(...last.peaks.map((p) => p.tR)) + 1.5;
  return evaluateSST(S.inj, L.def.criteria, noiseSd, runtime);
}

export function victoryCard(L) {
  const f = L.game.final;
  const best = L.bestInfo;
  const rows = [
    ['단계 해제', `+${f.stepPoints}`],
    ['시스템 적합성 통과', `+${f.bonus}`],
    [`시간 보너스 (${fmtTime(f.seconds)})`, `+${f.timeBonus}`],
    [`실수 ${f.mistakes}회 · 힌트 ${f.hints}회`, f.penalty ? `−${f.penalty}` : '0'],
  ].map(([k, v]) => `<li><span>${k}</span><b>${v}</b></li>`).join('');
  const badges = f.badges.length
    ? f.badges.map((b) => `<span class="badge" title="${b.desc}">${b.icon} ${b.name}</span>`).join('')
    : '<span class="muted">이번엔 업적이 없어요. 실수·힌트를 줄이면 얻을 수 있어요</span>';
  const blankNote = L.S.blank ? '' : '<p class="muted">블랭크 주입은 하지 않았어요. 실무에서는 간섭 피크 확인이 기본이에요.</p>';
  return `<div class="victory">
    <div class="rank r-${f.rank}"><small>RANK</small>${f.rank}</div>
    <div class="v-body">
      <strong>탈출 성공! 시스템 적합성 통과</strong>
      <div class="score-total">총점 <b>${f.total}</b>${best.isNew ? ' <span class="new">신기록</span>' : best.value ? ` <span class="muted">최고 ${best.value}</span>` : ''}</div>
      <ul class="breakdown">${rows}</ul>
      <div class="badges">${badges}</div>
      ${blankNote}
      <div class="row"><button type="button" class="primary" data-next>다음 방: 정량 분석 →</button><button type="button" data-reset>다시 도전</button><button type="button" data-copy>학습 요약 복사</button></div>
    </div>
  </div>`;
}

export function renderResult(L, sst) {
  const S = L.S;
  const def = L.def;
  if (!sst) return '';
  const showN = Boolean(def.criteria.nMin);

  let html = '<table class="result-table"><thead><tr><th class="first">피크</th><th>tR (min)</th><th>면적</th>';
  if (showN) html += '<th>N</th>';
  html += '<th>T</th><th>Rs</th><th>S/N</th><th>RSD %</th></tr></thead><tbody>';
  const crit = def.criteria;
  sst.rows.forEach((r) => {
    const rsdValue = sst.rsdByCompound[r.index];
    html += `<tr><td class="first">${r.rank} ${r.name}</td><td>${fmt(r.tR, 2)}</td><td>${fmt(r.area, 1)}</td>`;
    if (showN) html += `<td>${Math.round(r.N)}</td>`;
    html += `<td>${fmt(r.T, 2)}</td>`;
    html += `<td class="${r.rs === null ? '' : colorClass(r.rs >= crit.rsMin)}">${r.rs === null ? '-' : fmt(r.rs, 1)}</td>`;
    html += `<td class="${colorClass(r.sn >= crit.snMin)}">${Math.round(r.sn)}</td>`;
    html += `<td class="${rsdValue === null ? '' : colorClass(rsdValue <= crit.rsdMax)}">${rsdValue === null ? '-' : fmt(rsdValue, 1)}</td></tr>`;
  });
  html += '</tbody></table>';

  html += '<div class="row">' + sst.checks.map((c) => `<span class="pill ${c.ok ? 'ok' : 'no'}">${c.ok ? '✔' : '✖'} ${c.label}</span>`).join('');
  if (!sst.have) html += '<span class="pill wn">RSD는 표준 3회부터 판정</span>';
  html += '</div>';

  if (L.game.won) {
    html += victoryCard(L);
  } else if (!sst.have) {
    html += `<p class="muted">표준을 ${S.inj.length}회 주입했어요. 3회 이상이면 RSD까지 판정해요.</p>`;
  } else if (!sst.allPass) {
    const hints = sst.checks.filter((c) => !c.ok).map((c) => c.hint);
    html += `<p class="bad-text">${hints.join(' ')}</p>`;
  }
  return html;
}

// 면접·지원서에 쓸 수 있는 학습 요약 문장 (실기기 경험이 아니라 시뮬레이션 학습임을 분명히 적어요)
export function summaryText(L) {
  const name = L.def.label;
  const quant = L.game.quantDone ? ' 이어서 검량선 작성, 희석 배수 결정, 시료 함량 계산과 규격 판정까지 연습했습니다.' : '';
  return `${name} 시뮬레이터로 준비(여과·퍼지·평형)부터 주입, 시스템 적합성(Rs, T, S/N, RSD) 판정까지 학습했습니다. 실수 ${L.mis}회, 힌트 ${L.game.hints}회를 거쳐 기준을 통과했고,${quant} 실기기 경험이 아닌 시뮬레이션 학습입니다.`;
}
