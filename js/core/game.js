// 게임 요소: 점수·등급·업적, 힌트, 효과음, 꽃가루(컨페티), 토스트, 최고 기록.
// 장비/화면과 상관없는 순수한 규칙이라서 Node에서도 테스트할 수 있어요 (DOM을 쓰는 함수는 아래쪽에 따로 모았어요).

export const RULES = {
  quant: 300,          // 정량 분석 완료 보너스 (등급과는 별개)
  stepClear: 200,      // 단계 하나를 해제할 때마다
  sstPass: 400,        // 시스템 적합성 통과
  mistake: 40,         // 실수 1회당 감점
  hint: 30,            // 힌트 1회당 감점
  timeMax: 300,        // 시간 보너스 최대
  timeFull: 180,       // 이 시간(초) 이내면 보너스 만점
  timeZero: 600,       // 이 시간(초) 이상이면 보너스 0
  ranks: { S: 1350, A: 1100, B: 800 },
};

export function newGame() {
  return { startedAt: null, elapsed: 0, hints: 0, skips: 0, clears: 0, cleared: [], won: false, final: null, quantDone: false, quantBonus: 0, quantMis: 0 };
}

// 지금까지의 점수 (시간 보너스·통과 점수는 탈출한 뒤에 더해져요)
export function liveScore(game, mistakes) {
  if (game.final) return game.final.total + game.quantBonus; // 탈출 뒤에는 SST 점수가 고정돼요
  const base = game.clears * RULES.stepClear - mistakes * RULES.mistake - game.hints * RULES.hint;
  return Math.max(0, base + (game.final ? game.final.bonus + game.final.timeBonus : 0));
}

export function timeBonus(seconds) {
  if (seconds <= RULES.timeFull) return RULES.timeMax;
  if (seconds >= RULES.timeZero) return 0;
  return Math.round(RULES.timeMax * (RULES.timeZero - seconds) / (RULES.timeZero - RULES.timeFull));
}

export function rankOf(score) {
  const { S, A, B } = RULES.ranks;
  if (score >= S) return 'S';
  if (score >= A) return 'A';
  if (score >= B) return 'B';
  return 'C';
}

export const STARS = { S: 3, A: 2, B: 1, C: 1 };

// 탈출 성공 시 계산: 점수 내역, 등급, 업적
export function settle({ game, mistakes, injections, blankDone }) {
  const tb = timeBonus(game.elapsed);
  const stepPoints = game.clears * RULES.stepClear;
  const penalty = mistakes * RULES.mistake + game.hints * RULES.hint;
  const total = Math.max(0, stepPoints + RULES.sstPass + tb - penalty);
  const badges = [];
  if (mistakes === 0) badges.push({ icon: '🏅', name: '무결점', desc: '실수 0회' });
  if (game.hints === 0) badges.push({ icon: '🏅', name: '노힌트', desc: '힌트 없이 해결' });
  if (game.elapsed <= 240) badges.push({ icon: '🏅', name: '스피드런', desc: '4분 이내' });
  if (game.skips === 0 && blankDone) badges.push({ icon: '🏅', name: '정석 루틴', desc: '건너뛰기 없이 블랭크까지' });
  if (injections === 3) badges.push({ icon: '🏅', name: '한 방에', desc: '표준 3회로 통과' });
  return {
    bonus: RULES.sstPass, timeBonus: tb, stepPoints, penalty, total,
    rank: rankOf(total), badges, seconds: game.elapsed, mistakes, hints: game.hints,
  };
}

export const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// 최고 기록 (브라우저 저장소가 막혀 있어도 오류 없이 넘어가요)
export function loadBest(key) {
  try { const v = Number(localStorage.getItem(key)); return Number.isFinite(v) && v > 0 ? v : 0; } catch (err) { return 0; }
}
export function saveBest(key, value) {
  try { localStorage.setItem(key, String(value)); } catch (err) { /* 저장소를 못 쓰면 이번 기록만 보여줘요 */ }
}

// ---------- 효과음 (기본은 꺼짐, 버튼으로 켜요) ----------
let audio = null;
let soundOn = false;
try { soundOn = localStorage.getItem('lab-sound') === '1'; } catch (err) { soundOn = false; }

export const isSoundOn = () => soundOn;
export function setSound(on) {
  soundOn = on;
  try { localStorage.setItem('lab-sound', on ? '1' : '0'); } catch (err) { /* 무시 */ }
}

const SOUNDS = {
  ok: { notes: [660], type: 'sine', len: 0.12 },
  bad: { notes: [220, 160], type: 'sawtooth', len: 0.14 },
  unlock: { notes: [523, 659, 784], type: 'triangle', len: 0.11 },
  win: { notes: [523, 659, 784, 1047, 1319], type: 'triangle', len: 0.14 },
  hint: { notes: [880, 740], type: 'sine', len: 0.1 },
};

export function sfx(name) {
  if (!soundOn) return;
  const def = SOUNDS[name];
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
    def.notes.forEach((freq, i) => {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      const t0 = audio.currentTime + i * def.len;
      osc.type = def.type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.12, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + def.len);
      osc.connect(gain).connect(audio.destination);
      osc.start(t0);
      osc.stop(t0 + def.len + 0.02);
    });
  } catch (err) { /* 소리를 못 내도 게임은 계속돼요 */ }
}

// ---------- 컨페티 ----------
const COLORS = ['#0a6cff', '#12b76a', '#ffb020', '#ff5c8a', '#7c5cff', '#17c3d6'];
export function confetti(count = 36) {
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const layer = document.createElement('div');
  layer.className = 'confetti';
  for (let i = 0; i < count; i++) {
    const piece = document.createElement('i');
    piece.style.left = `${Math.random() * 100}%`;
    piece.style.background = COLORS[i % COLORS.length];
    piece.style.animationDelay = `${(Math.random() * 0.4).toFixed(2)}s`;
    piece.style.animationDuration = `${(1.6 + Math.random() * 1.2).toFixed(2)}s`;
    piece.style.setProperty('--dx', `${Math.round(Math.random() * 160 - 80)}px`);
    piece.style.transform = `rotate(${Math.round(Math.random() * 360)}deg)`;
    layer.appendChild(piece);
  }
  document.body.appendChild(layer);
  setTimeout(() => layer.remove(), 3200);
}

// ---------- 토스트 ----------
export function toast(html, kind = 'info') {
  let host = document.getElementById('toast-host');
  if (!host) {
    host = document.createElement('div');
    host.id = 'toast-host';
    host.setAttribute('aria-live', 'polite');
    document.body.appendChild(host);
  }
  const node = document.createElement('div');
  node.className = `toast ${kind}`;
  node.innerHTML = html;
  host.appendChild(node);
  while (host.children.length > 3) host.firstChild.remove();
  setTimeout(() => node.classList.add('out'), 1900);
  setTimeout(() => node.remove(), 2300);
}
