// 진입점: 장비(HPLC/GC)와 브랜드를 고르는 버튼을 연결하고 Lab을 만들어요.
import { Lab } from './core/lab.js';
import { hplcDef } from './instruments/hplc.js';
import { gcDef } from './instruments/gc.js';
import { BRANDS, DEFAULT_BRAND } from './data.js';

const DEFS = { hplc: hplcDef, gc: gcDef };

// 주소의 #gc-shimadzu 같은 해시로 처음 상태를 정해요 (링크로 공유하기 쉬워요)
function readHash() {
  const [instrument, brand] = location.hash.replace('#', '').split('-');
  return {
    instrument: DEFS[instrument] ? instrument : 'hplc',
    brand: BRANDS[brand] ? brand : DEFAULT_BRAND,
  };
}

let { instrument, brand } = readHash();
let lab = null;

function mountLab() {
  if (lab) lab.destroy(); // 이전 장비의 이벤트·타이머 정리
  lab = new Lab(document.getElementById('lab'), DEFS[instrument], BRANDS[brand]);
  window.__lab = lab; // 디버깅용: 콘솔에서 window.__lab.S 로 상태를 볼 수 있어요
}

function syncPickers() {
  document.querySelectorAll('[data-instrument]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.instrument === instrument)));
  document.querySelectorAll('[data-brand]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.brand === brand)));
  history.replaceState(null, '', `#${instrument}-${brand}`);
}

document.querySelectorAll('[data-instrument]').forEach((button) => {
  button.addEventListener('click', () => {
    if (button.dataset.instrument === instrument) return;
    instrument = button.dataset.instrument;
    mountLab(); // 장비를 바꾸면 처음부터 시작해요
    syncPickers();
  });
});

document.querySelectorAll('[data-brand]').forEach((button) => {
  button.addEventListener('click', () => {
    brand = button.dataset.brand;
    lab.setBrand(BRANDS[brand]); // 브랜드는 진행 상황을 유지한 채 바꿔요
    syncPickers();
  });
});

window.addEventListener('hashchange', () => {
  const next = readHash();
  if (next.instrument !== instrument) { instrument = next.instrument; brand = next.brand; mountLab(); }
  else if (next.brand !== brand) { brand = next.brand; lab.setBrand(BRANDS[brand]); }
  syncPickers();
});

mountLab();
syncPickers();
