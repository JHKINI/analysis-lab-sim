// 시뮬레이터 엔진: 장비 정의(def)와 브랜드 정보(brand)를 받아서 화면을 만들고 상태를 관리해요.
// 장비마다 달라지는 부분(단계 내용, 계산, 그림)은 def에 들어 있고, 이 파일은 공통 동작만 담당해요.
import { drawChromatogram, baselineTrace } from './chart.js';
import { renderResult, summaryText, getSST } from './result.js';
import { quantResultHtml, evalQuant, quantHint } from './quant.js';
import { gauss } from '../models/shared.js';
import { RULES, newGame, liveScore, settle, fmtTime, loadBest, saveBest, sfx, isSoundOn, setSound, confetti, toast } from './game.js';

const SHELL = `
  <section class="mission" data-r="mission"></section>
  <div class="hud" data-r="hud">
    <span class="chip score">점수 <b data-h="score">0</b></span>
    <span class="chip">시간 <b data-h="time">0:00</b></span>
    <span class="chip">실수 <b data-h="mis">0</b></span>
    <span class="chip">💡 힌트 <b data-h="hints">0</b></span>
    <span class="chip best" data-h-wrap="best" hidden>최고 <b data-h="best">0</b></span>
    <span class="spacer"></span>
    <button type="button" class="hint-btn" data-hint>💡 힌트 <small data-hint-cost>−${RULES.hint}점</small></button>
    <button type="button" class="icon-btn" data-sound aria-label="효과음 켜기/끄기" title="효과음"></button>
  </div>
  <ol class="stepper" data-r="stepper"></ol>
  <div class="stage">
    <div class="scene" data-r="scene"></div>
    <div class="cds" data-r="cds"></div>
  </div>
  <section class="coach" data-r="coach"></section>
  <section class="card controls" data-r="controls"></section>
  <div class="msg" data-r="msg" role="status"></div>
  <canvas class="chart" width="1280" height="380" data-r="chart"></canvas>
  <div data-r="result"></div>
  <div class="footer-row"><div class="log" data-r="log"></div><button type="button" data-reset>처음부터</button></div>
`;

const unwrap = (value, lab) => (typeof value === 'function' ? value(lab) : value);

export class Lab {
  constructor(root, def, brand) {
    this.root = root;
    this.def = def;
    this.brand = brand;
    this.timers = {};
    this.abort = new AbortController(); // destroy() 때 이벤트를 한 번에 해제해요
    this.bestKey = `lab-best-${def.id}`;
    root.innerHTML = SHELL;
    this.el = {};
    root.querySelectorAll('[data-r]').forEach((node) => { this.el[node.dataset.r] = node; });
    this.bindEvents();
    this.reset();
  }

  // ---------- 상태 ----------
  reset() {
    Object.values(this.timers).forEach((id) => clearInterval(id));
    this.timers = {};
    this.S = this.def.initState();
    this.S.progress = {};
    this.step = 0;
    this.mis = 0;
    this.game = newGame();
    this.undoStack = [];
    this.runId = (this.runId || 0) + 1; // 진행 중이던 주입 애니메이션을 무효로 만들어요
    this.bestInfo = { value: loadBest(this.bestKey), isNew: false };
    this.logLines = [];
    this.running = false;
    this.view = { points: null, tEnd: 8, labels: [] };
    this.el.msg.innerHTML = '';
    this.renderMission();
    this.refresh({ controls: true });
    this.say(this.def.intro, 'info');
  }

  // 장비를 바꿔 새 Lab을 만들기 전에 호출: 타이머와 이벤트를 정리해요
  destroy() {
    Object.values(this.timers).forEach((id) => clearInterval(id));
    this.timers = {};
    this.abort.abort();
    this.destroyed = true;
  }

  setBrand(brand) {
    this.brand = brand;
    this.refresh({ controls: false });
  }

  currentStep() { return this.def.steps[Math.min(this.step, this.def.steps.length - 1)]; }

  // ---------- 메시지 ----------
  say(text, kind) {
    const color = kind === 'ok' ? 'var(--text-success)' : kind === 'warn' ? 'var(--text-danger)' : 'var(--text-secondary)';
    this.el.msg.innerHTML = `<span style="color:${color}">${text}</span>`;
    this.logLines.unshift({ text, kind });
    this.logLines = this.logLines.slice(0, 5);
    this.el.log.innerHTML = this.logLines
      .map((l) => `<div class="${l.kind === 'warn' ? 'bad-text' : ''}">· ${l.text}</div>`).join('');
  }

  bad(text) {
    if (this.game.won) { // 정량 단계: 점수는 고정, 실수만 기록
      this.game.quantMis += 1;
      this.say(text, 'warn');
      this.el.msg.classList.remove('shake');
      void this.el.msg.offsetWidth;
      this.el.msg.classList.add('shake');
      return;
    }
    this.mis += 1;
    this.say(text, 'warn');
    if (!this.game.won) {
      toast(`실수 <b>−${RULES.mistake}</b>`, 'bad');
      sfx('bad');
      this.el.msg.classList.remove('shake');
      void this.el.msg.offsetWidth; // 애니메이션을 다시 시작
      this.el.msg.classList.add('shake');
      this.renderHud();
    }
  }

  // ---------- 게임: 시계, 점수판, 힌트, 탈출 ----------
  startClock() {
    if (this.game.startedAt || this.game.won) return;
    this.game.startedAt = performance.now();
    this.timers.clock = setInterval(() => {
      this.game.elapsed = (performance.now() - this.game.startedAt) / 1000;
      this.renderHud();
    }, 1000);
  }

  renderHud() {
    const g = this.game;
    const set = (key, value) => { const n = this.el.hud.querySelector(`[data-h="${key}"]`); if (n) n.textContent = value; };
    set('score', liveScore(g, this.mis));
    set('time', fmtTime(g.elapsed));
    set('mis', this.mis);
    set('hints', g.hints);
    const wrap = this.el.hud.querySelector('[data-h-wrap="best"]');
    if (wrap) { wrap.hidden = !this.bestInfo.value; set('best', this.bestInfo.value); }
    const cost = this.el.hud.querySelector('[data-hint-cost]');
    if (cost) cost.textContent = g.won ? '무료' : `−${RULES.hint}점`;
    const sound = this.el.hud.querySelector('[data-sound]');
    if (sound) sound.textContent = isSoundOn() ? '소리 켬' : '소리 끔';
  }

  renderMission() {
    const m = this.def.mission;
    const c = this.def.criteria;
    const chips = [`Rs ≥ ${c.rsMin.toFixed(1)}`, `T ≤ ${c.tMax.toFixed(1)}`, c.nMin ? `N ≥ ${c.nMin}` : null, `S/N ≥ ${c.snMin}`, `RSD ≤ ${c.rsdMax.toFixed(1)}%`, c.runMax ? `분석 ${c.runMax}분 이내` : null]
      .filter(Boolean).map((t) => `<span class="mchip">${t}</span>`).join('');
    this.el.mission.innerHTML = `<div class="m-tag">미션</div><div class="m-body"><b>${m.title}</b><p>${m.brief}</p><div class="mchips"><span class="mlabel">탈출 조건</span>${chips}</div></div>`;
  }

  hint() {
    const step = this.currentStep();
    let text = null;
    if (step.kind === 'quant') {
      text = quantHint(this, step.cfg);
    } else if (step.kind === 'sst') {
      if (this.game.won) text = '이미 시스템 적합성을 통과했어요. 오른쪽 아래 "잠금 해제 확인"으로 정량 단계로 넘어가요.';
      else {
      const sst = getSST(this);
      if (!sst) text = '먼저 표준을 주입해 보세요. 블랭크 주입은 선택이지만 정석이에요.';
      else if (!sst.have) text = '표준을 3회 이상 주입해야 RSD까지 판정해요.';
      else { const f = sst.checks.find((c) => !c.ok); text = f ? f.hint : null; }
      }
    } else {
      const numbers = this.actionNumbers();
      const todo = step.controls.find((c) => c.t === 'action' && c.done && !c.done(this.S));
      if (todo) text = `${numbers[todo.id]}번 "${unwrap(todo.label, this)}"을(를) 해 보세요.`;
      else { const gate = step.gate && step.gate(this); text = gate || '조건이 모두 갖춰졌어요. "잠금 해제 확인"을 눌러요.'; }
    }
    if (!text) text = '조건을 다시 확인해 보세요.';
    const free = this.game.won; // 탈출 뒤 정량 단계에서는 점수 감점 없이 힌트를 볼 수 있어요
    if (!free) this.game.hints += 1;
    this.say(`💡 ${text}`, 'info');
    toast(free ? '💡 힌트' : `💡 힌트 <b>−${RULES.hint}</b>`, 'hint');
    sfx('hint');
    this.renderHud();
  }

  // 시스템 적합성을 처음 통과한 순간: 점수 정산, 등급, 업적, 기록
  win(sst) {
    const g = this.game;
    this.stop('clock');
    if (g.startedAt) g.elapsed = (performance.now() - g.startedAt) / 1000;
    g.won = true;
    g.final = settle({ game: g, mistakes: this.mis, injections: this.S.inj.length, blankDone: this.S.blank });
    const previous = this.bestInfo.value;
    const isNew = g.final.total > previous;
    if (isNew) saveBest(this.bestKey, g.final.total);
    this.bestInfo = { value: isNew ? g.final.total : previous, isNew };
    sfx('win');
    confetti(70);
    toast(`탈출 성공! <b>${g.final.rank}등급</b> · ${g.final.total}점`, 'win');
    this.undoStack = []; // 확정된 점수가 바뀌지 않도록, 탈출 이전 조작은 더 이상 되돌릴 수 없어요
    this.renderHud();
    this.renderControls(); // '잠금 해제 확인' 버튼 표시
    this.syncUndo();
  }

  quantWin() {
    this.game.quantDone = true;
    this.game.quantBonus = RULES.quant;
    sfx('win');
    confetti(40);
    toast(`정량 분석 완료 <b>+${RULES.quant}</b>`, 'win');
    this.renderHud();
  }

  // ---------- 타이머 도우미 ----------
  // 일정 시간 동안 진행바를 채우고, 끝나면 onDone 실행
  startProgress(name, ms, onDone, onTick) {
    if (this.timers[name]) return;
    const started = performance.now();
    this.timers[name] = setInterval(() => {
      const frac = Math.min(1, (performance.now() - started) / ms);
      this.S.progress[name] = frac;
      this.el.controls.querySelectorAll(`[data-progress="${name}"]`).forEach((bar) => { bar.style.width = `${Math.round(frac * 100)}%`; });
      if (onTick) onTick(frac);
      if (frac >= 1) {
        clearInterval(this.timers[name]);
        delete this.timers[name];
        if (onDone) onDone();
      }
    }, 100);
  }

  // 일정 간격으로 fn 실행, fn이 true를 돌려주면 멈춰요
  every(name, ms, fn) {
    clearInterval(this.timers[name]);
    this.timers[name] = setInterval(() => {
      if (fn()) { clearInterval(this.timers[name]); delete this.timers[name]; }
    }, ms);
  }

  stop(name) { clearInterval(this.timers[name]); delete this.timers[name]; }

  // ---------- 되돌리기 / 이전 단계 ----------
  snapshot() {
    return {
      step: this.step,
      S: structuredClone(this.S),
      view: { ...this.view },
      cleared: this.game.cleared.slice(),
      clears: this.game.clears,
    };
  }

  pushUndo(snap) {
    this.undoStack.push(snap || this.snapshot());
    if (this.undoStack.length > 40) this.undoStack.shift();
    this.syncUndo();
  }

  // clock을 뺀 모든 타이머(퍼지, 평형, 점화 대기 등)를 멈춰요
  stopProcesses() {
    Object.keys(this.timers).forEach((name) => { if (name !== 'clock') this.stop(name); });
    this.runId += 1;
    this.running = false;
  }

  undo() {
    if (!this.undoStack.length) return;
    const snap = this.undoStack.pop();
    this.stopProcesses();
    this.S = snap.S;
    this.S.running = false;
    this.step = snap.step;
    this.view = snap.view;
    this.game.cleared = snap.cleared;
    this.game.clears = snap.clears;
    this.say('↩ 마지막 조작을 취소했어요.', 'info');
    sfx('ok');
    this.refresh({ controls: true });
  }

  back() {
    if (this.backLocked()) return;
    this.pushUndo();
    this.stopProcesses();
    this.S.running = false;
    this.say(`← ${this.step}단계로 돌아왔어요. 진행한 설정은 그대로 남아 있어요.`, 'info');
    this.go(this.step - 1);
  }

  // 시스템 적합성을 통과한 뒤에는 그 이전 방으로 돌아갈 수 없어요 (점수가 이미 확정됐어요)
  backLocked() {
    const sst = this.def.steps.findIndex((s) => s.kind === 'sst');
    return this.step <= 0 || (this.game.won && this.step <= sst);
  }

  syncUndo() {
    const btn = this.root.querySelector('[data-undo]');
    if (btn) btn.disabled = !this.undoStack.length;
  }

  // ---------- 단계 이동 ----------
  go(index) {
    this.step = index;
    this.refresh({ controls: true });
  }

  next() {
    if (this.step >= this.def.steps.length - 1) return; // 마지막 단계에서는 더 갈 곳이 없어요
    const step = this.currentStep();
    const blocked = step.gate ? step.gate(this) : null;
    if (blocked) { this.bad(blocked); return; }
    this.pushUndo();
    this.say(`${this.step + 1}단계 해제.`, 'ok');
    if (step.kind === 'sst') {
      toast('🔓 정량 단계 해제', 'ok');
    } else if (!this.game.cleared[this.step]) { // 이미 해제한 방을 다시 지나갈 때는 점수를 또 주지 않아요
      this.game.cleared[this.step] = true;
      this.game.clears += 1;
      toast(`🔓 ${this.step + 1}단계 해제! <b>+${RULES.stepClear}</b>`, 'ok');
      confetti(16);
    } else {
      toast(`🔓 ${this.step + 1}단계 통과`, 'ok');
    }
    sfx('unlock');
    this.go(this.step + 1);
    const cur = this.el.stepper.querySelector('.st.cur');
    if (cur) cur.classList.add('pop');
  }

  runAction(id) {
    const control = this.currentStep().controls.find((c) => c.t === 'action' && c.id === id);
    if (!control) return;
    const before = this.snapshot();
    const beforeJson = JSON.stringify(before.S);
    control.run(this);
    // 상태가 실제로 바뀐 조작만 되돌리기 목록에 넣어요 (실패한 시도나 중복 클릭은 제외)
    if (this.step !== before.step || JSON.stringify(this.S) !== beforeJson) this.pushUndo(before);
    this.refresh({ controls: true });
  }

  // 장비 조건(슬라이더/선택)이 바뀌었을 때: 이전 결과는 무효가 돼요
  invalidateResults() {
    this.S.inj = [];
    this.view = { points: null, tEnd: this.view.tEnd, labels: [] };
  }

  // ---------- 화면 그리기 ----------
  refresh(options) {
    this.renderHud();
    this.syncUndo();
    this.renderStepper();
    this.renderScene();
    this.renderCds();
    this.renderCoach();
    if (options && options.controls) this.renderControls();
    this.updateCustoms();
    this.renderResultSection();
    this.renderChart();
  }

  renderStepper() {
    this.el.stepper.innerHTML = this.def.steps.map((s, i) => {
      const state = i < this.step ? 'done' : i === this.step ? 'cur' : 'locked';
      const icon = i < this.step ? '✓' : i === this.step ? '🔓' : '🔒';
      return `<li class="st ${state}"><span class="ic">${icon}</span><span class="tx">${i + 1} ${s.short}</span></li>`;
    }).join('');
  }

  actionNumbers() {
    const map = {};
    let n = 0;
    this.currentStep().controls.forEach((c) => { if (c.t === 'action') { n += 1; map[c.id] = n; } });
    return map;
  }

  renderScene() {
    const step = this.currentStep();
    const numbers = this.actionNumbers();
    const inner = this.def.scene(this, step.modules || []);
    // 번호가 붙은 동그라미: 그림 위에서 직접 눌러도 같은 동작이 실행돼요
    const hotspots = step.controls
      .filter((c) => c.t === 'action' && c.hot)
      .map((c) => `<g class="hot" data-act="${c.id}" transform="translate(${c.hot[0]} ${c.hot[1]})"><circle r="10"/><text y="3.5" text-anchor="middle">${numbers[c.id]}</text><title>${unwrap(c.label, this)}</title></g>`)
      .join('');
    this.el.scene.innerHTML = `<svg viewBox="0 0 720 268" role="img" aria-label="${this.def.label} 장비 그림">${inner}${hotspots}</svg>`;
  }

  renderCds() {
    const info = this.def.cds(this);
    const software = this.brand[this.def.id].software;
    this.el.cds.innerHTML = `<div class="cds-head"><span class="lamp ${info.state}"></span><b>${software}</b><span class="cds-state">${info.statusText}</span></div>`
      + `<dl>${info.rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
  }

  renderCoach() {
    const step = this.currentStep();
    const brandTip = this.brand[this.def.id].tips[step.id];
    this.el.coach.innerHTML = `<div class="room-tag">ROOM ${this.step + 1} / ${this.def.steps.length}</div><h3>${step.title}</h3>`
      + `<p class="why">${step.why}</p>`
      + `<ul class="todo">${step.todo.map((t) => `<li>${t}</li>`).join('')}</ul>`
      + `<p class="tip"><b>실무 팁</b> ${step.tip}</p>`
      + `<p class="tip brand-tip"><b>${this.brand.name} · ${this.brand[this.def.id].software}</b> ${brandTip}</p>`;
  }

  renderControls() {
    const step = this.currentStep();
    const numbers = this.actionNumbers();
    // 이어지는 action 버튼들은 한 줄(.actions)로 묶어서 보여줘요
    const parts = step.controls.map((c, index) => {
      if (c.t === 'action') {
        const done = c.done ? c.done(this.S) : false;
        const bar = c.progress && !done ? `<div class="bar"><div data-progress="${c.progress}" style="width:${Math.round((this.S.progress[c.progress] || 0) * 100)}%"></div></div>` : '';
        return { kind: 'action', html: `<div class="ctl"><button type="button" data-act="${c.id}"><span class="num">${numbers[c.id]}</span>${unwrap(c.label, this)}</button>${c.done ? `<span class="pill ${done ? 'ok' : ''}">${done ? '완료' : '대기'}</span>` : ''}${bar}</div>` };
      }
      if (c.t === 'slider') {
        const value = this.S[c.key];
        return { kind: 'other', html: `<div class="ctl"><span class="lab">${c.label}</span><input type="range" data-key="${c.key}" min="${c.min}" max="${c.max}" step="${c.step}" value="${value}"><output data-out="${c.key}">${c.fmt ? c.fmt(value) : `${value} ${c.unit || ''}`}</output></div>` };
      }
      if (c.t === 'choice') {
        const opts = c.options.map((o) => `<button type="button" class="opt ${this.S[c.key] === o.v ? 'sel' : ''}" data-key="${c.key}" data-v="${o.v}"><b>${o.label}</b>${o.desc ? `<span>${o.desc}</span>` : ''}</button>`).join('');
        return { kind: 'other', html: `<div class="ctl choice"><span class="lab">${c.label}</span><div class="opts">${opts}</div></div>` };
      }
      if (c.t === 'custom') return { kind: 'other', html: `<div class="ctl custom" data-custom="${index}"></div>` };
      return { kind: 'other', html: '' };
    });
    let html = '';
    let group = '';
    parts.forEach((p) => {
      if (p.kind === 'action') { group += p.html; return; }
      if (group) { html += `<div class="actions">${group}</div>`; group = ''; }
      html += p.html;
    });
    if (group) html += `<div class="actions">${group}</div>`;
    const isLast = this.step === this.def.steps.length - 1;
    const hideNext = isLast || (step.kind === 'sst' && !this.game.won); // 판정 통과 전에는 다음 방 버튼을 숨겨요
    const footer = `<div class="ctl footer"><button type="button" class="ghost" data-back${this.backLocked() ? ' disabled' : ''}>← 이전 단계</button><button type="button" class="ghost" data-undo${this.undoStack.length ? '' : ' disabled'} title="마지막 조작을 취소해요">↩ 되돌리기</button>${hideNext ? '' : '<button type="button" class="primary" data-next>잠금 해제 확인</button>'}${step.skip ? `<button type="button" data-skip>${step.skip.label}</button>` : ''}</div>`;
    this.el.controls.innerHTML = html + footer;
  }

  // 'custom' 컨트롤은 상태가 바뀔 때마다 다시 그려요 (예: 파장별 감도 막대, 상태 칩)
  updateCustoms() {
    this.currentStep().controls.forEach((c, index) => {
      if (c.t !== 'custom') return;
      const node = this.el.controls.querySelector(`[data-custom="${index}"]`);
      if (node) node.innerHTML = c.html(this);
    });
  }

  renderResultSection() {
    const step = this.currentStep();
    if (step.kind === 'quant') {
      const ev = evalQuant(this.S, step.cfg);
      if (ev.pass && !this.game.quantDone) this.quantWin();
      this.el.result.innerHTML = quantResultHtml(this, step.cfg);
      return;
    }
    if (step.kind !== 'sst') { this.el.result.innerHTML = ''; return; }
    const sst = getSST(this);
    if (sst && sst.have && sst.allPass && !this.game.won) this.win(sst);
    this.el.result.innerHTML = renderResult(this, sst);
  }

  renderChart() {
    const quant = this.currentStep().kind === 'quant';
    this.el.chart.style.display = quant ? 'none' : '';
    if (quant) return;
    drawChromatogram(this.el.chart, { points: this.view.points, tEnd: this.view.tEnd, labels: this.view.labels, unit: this.def.unit });
  }

  // 평형 중 베이스라인 미리 보기
  showBaseline(progress) {
    this.view = { points: baselineTrace(progress, this.def.driftAmp, gauss), tEnd: 6, labels: [] };
    this.renderChart();
  }

  // ---------- 주입 ----------
  inject(kind) {
    if (this.running) return;
    if (this.def.beforeInject) this.def.beforeInject(this, kind);
    const run = this.def.prepare(this, kind); // { peaks, areas, points, tEnd, labels }
    const token = ++this.runId;
    this.running = true;
    this.S.running = true;
    this.view = { points: run.points, tEnd: run.tEnd, labels: [] };
    this.refresh({ controls: false });
    const started = performance.now();
    const duration = 3500;
    const tick = (now) => {
      if (token !== this.runId) return; // 되돌리기·이전 단계·처음부터로 취소된 주입
      const frac = Math.min(1, (now - started) / duration);
      drawChromatogram(this.el.chart, { points: run.points, tEnd: run.tEnd, frac, unit: this.def.unit });
      if (frac < 1) { requestAnimationFrame(tick); return; }
      this.running = false;
      this.S.running = false;
      if (kind === 'std') {
        this.S.inj.push({ areas: run.areas, peaks: run.peaks });
        this.view.labels = run.labels;
        this.say(`표준 주입 ${this.S.inj.length}회 완료.`, 'info');
      } else {
        this.S.blank = true;
        this.say('블랭크 확인. 분석 구간에 간섭 피크가 없어요.', 'ok');
      }
      this.refresh({ controls: true });
    };
    requestAnimationFrame(tick);
  }

  // ---------- 이벤트 ----------
  bindEvents() {
    const { signal } = this.abort;
    this.root.addEventListener('click', (e) => {
      const target = e.target.closest('[data-act],[data-next],[data-skip],[data-reset],[data-copy],[data-hint],[data-sound],[data-back],[data-undo],.opt[data-key]');
      if (!target || !this.root.contains(target)) return;
      if (target.hasAttribute('data-sound')) { setSound(!isSoundOn()); sfx('ok'); this.renderHud(); return; }
      if (!target.hasAttribute('data-reset')) this.startClock(); // 첫 조작부터 시간이 흘러요
      if (target.hasAttribute('data-hint')) { this.hint(); return; }
      if (target.hasAttribute('data-back')) { this.back(); return; }
      if (target.hasAttribute('data-undo')) { this.undo(); return; }
      if (target.dataset.act) { this.runAction(target.dataset.act); return; }
      if (target.hasAttribute('data-next')) { this.next(); return; }
      if (target.hasAttribute('data-skip')) { const skip = this.currentStep().skip; if (skip) { const snap = this.snapshot(); this.game.skips += 1; skip.run(this); this.pushUndo(snap); } this.refresh({ controls: true }); return; }
      if (target.hasAttribute('data-reset')) { this.reset(); return; }
      if (target.hasAttribute('data-copy')) { this.copySummary(target); return; }
      if (target.classList.contains('opt')) {
        const key = target.dataset.key;
        const raw = target.dataset.v;
        const next = Number.isNaN(Number(raw)) ? raw : Number(raw);
        if (this.S[key] === next) return;
        this.pushUndo();
        this.S[key] = next;
        if (this.def.onParam) this.def.onParam(this, key);
        this.refresh({ controls: true });
      }
    }, { signal });
    this.root.addEventListener('change', () => { this.sliderTouched = false; }, { signal });
    this.root.addEventListener('input', (e) => {
      const input = e.target;
      if (!(input instanceof HTMLInputElement) || input.type !== 'range') return;
      const key = input.dataset.key;
      if (!this.sliderTouched) { this.pushUndo(); this.sliderTouched = true; } // 슬라이더를 한 번 움직이는 동안은 한 번만 기록
      this.S[key] = Number(input.value);
      const control = this.currentStep().controls.find((c) => c.t === 'slider' && c.key === key);
      const out = this.el.controls.querySelector(`[data-out="${key}"]`);
      if (out && control) out.textContent = control.fmt ? control.fmt(this.S[key]) : `${this.S[key]} ${control.unit || ''}`;
      if (this.def.onParam) this.def.onParam(this, key);
      this.refresh({ controls: false }); // 슬라이더를 잡고 있는 동안에는 컨트롤을 다시 그리지 않아요
    }, { signal });
  }

  copySummary(button) {
    const text = summaryText(this);
    const done = () => { button.textContent = '복사됨'; };
    try { navigator.clipboard.writeText(text).then(done, () => { button.textContent = text; }); } catch (err) { button.textContent = text; }
  }
}
