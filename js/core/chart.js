// 크로마토그램을 canvas에 그리는 함수
// 색상은 CSS 변수에서 읽어서 라이트/다크 모드를 자동으로 따라가요.

export function drawChromatogram(canvas, view) {
  const { points, tEnd, frac = 1, labels = [], unit = 'mAU', emptyText } = view;
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const css = getComputedStyle(canvas);
  const read = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
  const textColor = read('--text-secondary', '#888');
  const axisColor = read('--border-strong', '#bbb');
  const lineColor = read('--text-accent', '#185FA5');

  ctx.clearRect(0, 0, W, H);
  const left = 64, right = 16, top = 16, bottom = 58;
  const plotW = W - left - right;
  const plotH = H - top - bottom;

  // y축 범위: 데이터가 없으면 기본 범위, 있으면 최소/최대에 여백
  let yMin = -5;
  let yMax = 40;
  if (points) {
    let min = Infinity, max = -Infinity;
    for (const v of points) { if (v < min) min = v; if (v > max) max = v; }
    yMin = Math.min(-3, min - 2);
    yMax = Math.max(40, max * 1.15);
  }
  const X = (t) => left + (t / tEnd) * plotW;
  const Y = (v) => top + plotH - ((v - yMin) / (yMax - yMin)) * plotH;

  // 축
  ctx.font = '22px sans-serif';
  ctx.fillStyle = textColor;
  ctx.strokeStyle = axisColor;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(left, top); ctx.lineTo(left, top + plotH); ctx.lineTo(left + plotW, top + plotH);
  ctx.stroke();

  const step = tEnd > 16 ? 4 : tEnd > 8 ? 2 : 1;
  ctx.textAlign = 'center';
  for (let t = 0; t <= tEnd; t += step) ctx.fillText(String(t), X(t), top + plotH + 26);
  ctx.textAlign = 'right';
  ctx.fillText('시간 (min)', left + plotW, top + plotH + 52);
  ctx.textAlign = 'center';
  ctx.textAlign = 'right';
  for (let i = 0; i <= 4; i++) {
    const v = yMin + ((yMax - yMin) * i) / 4;
    ctx.fillText(String(Math.round(v)), left - 8, Y(v) + 7);
  }
  ctx.textAlign = 'left';
  ctx.fillText(unit, left + 8, top + 14);

  if (!points) {
    ctx.textAlign = 'center';
    ctx.fillText(emptyText || '주입하면 크로마토그램이 여기에 그려져요', left + plotW / 2, top + plotH / 2);
    return;
  }

  // 신호선 (frac 비율까지만 그려서 애니메이션)
  const last = Math.floor(frac * (points.length - 1));
  ctx.strokeStyle = lineColor;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (let i = 0; i <= last; i++) {
    const px = X((i / (points.length - 1)) * tEnd);
    const py = Y(points[i]);
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.stroke();

  // 피크 번호 (완성된 뒤에만)
  if (frac >= 1) {
    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    labels.forEach((l) => ctx.fillText(l.text, X(l.t), Y(l.y) - 10));
  }
}

// 평형 중 보여 줄 베이스라인 (진행도 prog가 1에 가까울수록 평평해져요)
export function baselineTrace(prog, driftAmp, gaussFn) {
  const out = [];
  for (let i = 0; i < 300; i++) {
    const t = (i / 299) * 6;
    out.push(0.5 + (1 - prog) * driftAmp * Math.exp(-t / 3) + 0.3 * gaussFn());
  }
  return out;
}
