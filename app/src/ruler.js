// A swipeable ruler for picking a number, as health apps do for weight and blood sugar:
// the member slides the scale under a fixed centre line, the value snaps to the nearest step, and
// − / + nudge it by one step. The chosen value is kept in a hidden <input id="…"> so forms read it as before.

const PX = 10;          // pixels between two small ticks
const MAJOR = 10;       // a long tick and a number every 10 steps

const dec = step => (String(step).split('.')[1] || '').length;
const fmtV = (v, step) => (+v).toFixed(dec(step));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// opts: { min, max, step, value, unit, label }
export function ruler(id, o) {
  const v = clamp(o.value ?? o.min, o.min, o.max), n = Math.round((o.max - o.min) / o.step);
  const labels = [];
  for (let i = 0; i <= n; i += MAJOR) labels.push(`<span style="left:${i * PX}px">${+(o.min + i * o.step).toFixed(dec(o.step))}</span>`);
  return `<div class="rl" data-ruler="${id}" data-min="${o.min}" data-max="${o.max}" data-step="${o.step}">
    ${o.label ? `<div class="rll">${o.label}</div>` : ''}
    <div class="rlv"><button type="button" class="rlb" data-rnudge="-1" aria-label="Less">−</button>
      <span><b id="${id}-v">${fmtV(v, o.step)}</b> <small>${o.unit || ''}</small></span>
      <button type="button" class="rlb" data-rnudge="1" aria-label="More">+</button></div>
    <div class="rlc"><div class="rlw" tabindex="0" role="slider" aria-label="${o.label || id}" aria-valuemin="${o.min}" aria-valuemax="${o.max}" aria-valuenow="${v}">
      <div class="rls" style="width:${n * PX + 2}px">${labels.join('')}</div></div></div>
    <input type="hidden" id="${id}" value="${fmtV(v, o.step)}"></div>`;
}

// Wire every ruler inside root (call after the HTML is on the page).
export function initRulers(root) {
  root.querySelectorAll('.rl').forEach(el => {
    if (el.dataset.ready) return;
    el.dataset.ready = '1';
    const min = +el.dataset.min, max = +el.dataset.max, step = +el.dataset.step, id = el.dataset.ruler;
    const w = el.querySelector('.rlw'), out = el.querySelector(`#${CSS.escape(id)}-v`), inp = el.querySelector(`#${CSS.escape(id)}`);
    const set = (v, move) => {
      v = clamp(Math.round((v - min) / step) * step + min, min, max);
      const s = fmtV(v, step);
      if (inp.value !== s) { inp.value = s; out.textContent = s; w.setAttribute('aria-valuenow', s); inp.dispatchEvent(new Event('change', { bubbles: true })); }
      if (move) w.scrollTo({ left: (v - min) / step * PX, behavior: move === 'smooth' ? 'smooth' : 'auto' });
    };
    let timer = 0, raf = 0;
    w.addEventListener('scroll', () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => set(min + Math.round(w.scrollLeft / PX) * step));
      clearTimeout(timer);
      timer = setTimeout(() => set(+inp.value, 'smooth'), 140);   // settle exactly on a tick
    }, { passive: true });
    w.addEventListener('keydown', e => {
      const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
      if (d) { e.preventDefault(); set(+inp.value + d * step, 'smooth'); }
    });
    el.querySelectorAll('[data-rnudge]').forEach(b => b.addEventListener('click', e => {
      e.preventDefault(); e.stopPropagation();
      set(+inp.value + +b.dataset.rnudge * step, 'smooth');
    }));
    el.rulerSet = v => set(v, true);
    requestAnimationFrame(() => set(+inp.value, true));
  });
}
