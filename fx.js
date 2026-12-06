/* fx.js: motion + sound add-on for Travel Ledger.
   Changes nothing in index.html logic; hooks existing element IDs only.
   Sound is OFF by default (toggle sits on the traveler row). Respects Reduced Motion. */
(() => {
  'use strict';

  const KEY = 'asia_travel_fx_sound_v1';
  // Flip any of these to true/false to choose which sounds play.
  const ENABLE = { log: true, scam: true, sync: true, copy: false, country: false };

  const RM = matchMedia('(prefers-reduced-motion: reduce)');
  const $ = (id) => document.getElementById(id);
  const anim = (el, kf, o) => { if (el && !RM.matches && el.animate) el.animate(kf, o); };
  const SPRING = 'cubic-bezier(.34,1.56,.64,1)';
  const SMOOTH = 'cubic-bezier(.16,1,.3,1)';

  let soundOn = false;
  try { soundOn = localStorage.getItem(KEY) === 'on'; } catch (e) {}

  let lastAct = 0;
  ['pointerdown', 'keydown', 'input', 'change'].forEach((t) =>
    document.addEventListener(t, () => { lastAct = performance.now(); }, { capture: true, passive: true }));
  const recent = (ms = 1000) => performance.now() - lastAct < ms;

  /* ---------- Audio (unlocked only inside a user gesture) ---------- */
  let ctx, master;
  function unlock() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      const comp = ctx.createDynamicsCompressor();
      master = ctx.createGain();
      master.gain.value = 0.35;
      master.connect(comp);
      comp.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return true;
  }
  ['touchend', 'click'].forEach((t) =>
    document.addEventListener(t, () => { if (soundOn) unlock(); }, { passive: true }));

  function tone(f, t, d, type = 'sine', v = 0.4, f2) {
    const o = ctx.createOscillator(), g = ctx.createGain(), s = ctx.currentTime + t;
    o.type = type;
    o.frequency.setValueAtTime(f, s);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, s + d);
    g.gain.setValueAtTime(0.0001, s);
    g.gain.exponentialRampToValueAtTime(v, s + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, s + d);
    o.connect(g); g.connect(master);
    o.start(s); o.stop(s + d + 0.02);
  }
  function whoosh() {
    const len = ctx.sampleRate * 0.35, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const n = ctx.createBufferSource(); n.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 3;
    const t = ctx.currentTime;
    f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(3000, t + 0.3);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.1); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    n.connect(f); f.connect(g); g.connect(master); n.start(t);
  }
  const SND = {
    tick: () => tone(1800, 0, 0.04, 'sine', 0.22),
    log: () => { tone(988, 0, 0.12, 'triangle', 0.45); tone(1319, 0.09, 0.35, 'triangle', 0.45); },
    scam: () => { for (let i = 0; i < 3; i++) { tone(150, i * 0.16, 0.12, 'sawtooth', 0.3); tone(158, i * 0.16, 0.12, 'sawtooth', 0.2); } },
    sync: () => { tone(784, 0, 0.1, 'sine', 0.35); tone(1175, 0.09, 0.3, 'sine', 0.35); },
    fail: () => tone(196, 0, 0.3, 'sine', 0.5, 110),
    copy: () => { tone(660, 0, 0.14, 'triangle', 0.4); tone(880, 0.06, 0.12, 'triangle', 0.3); },
    country: () => { whoosh(); tone(880, 0.2, 0.15, 'sine', 0.2); }
  };
  function play(name, flag) {
    if (!soundOn || !ctx || ctx.state !== 'running' || !ENABLE[flag]) return;
    try { SND[name](); } catch (e) {}
  }

  /* ---------- Injected CSS: spring release + larger hit area for the sound toggle ---------- */
  const st = document.createElement('style');
  st.textContent =
    '#fx-sound-toggle::before{content:"";position:absolute;inset:-10px}' +
    '@media (prefers-reduced-motion:no-preference){button.cursor-pointer{transition-timing-function:' + SPRING + ';transition-duration:.28s}}';
  document.head.appendChild(st);

  /* ---------- Sound on/off toggle (traveler row, right side) ---------- */
  const pillsRow = $('traveler-pills') && $('traveler-pills').parentElement;
  if (pillsRow) {
    const b = document.createElement('button');
    b.id = 'fx-sound-toggle';
    b.type = 'button';
    b.className = 'relative ml-auto inline-flex items-center justify-center h-6 px-2.5 rounded-full text-[10px] leading-none font-bold bg-black/30 backdrop-blur-md border border-white/15 text-white/95 hover:bg-black/40 active:scale-95 transition cursor-pointer';
    const paint = () => {
      b.textContent = soundOn ? '🔊 Sound on' : '🔇 Sound off';
      b.setAttribute('aria-pressed', String(soundOn));
      b.setAttribute('aria-label', soundOn ? 'Turn sound off' : 'Turn sound on');
    };
    b.addEventListener('click', () => {
      soundOn = !soundOn;
      try { localStorage.setItem(KEY, soundOn ? 'on' : 'off'); } catch (e) {}
      paint();
      if (soundOn && unlock()) SND.tick();
    });
    paint();
    pillsRow.appendChild(b);
  }

  /* ---------- Number roll on the converted amount ---------- */
  const amt = $('converted-amount');
  if (amt) {
    let cur = null, raf = 0;
    const num = (t) => parseFloat(String(t).replace(/,/g, ''));
    const fmt = (v, d) => v.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
    const obs = new MutationObserver(() => {
      const t = amt.textContent.trim(), to = num(t);
      if (!isFinite(to)) return;
      const dec = (t.split('.')[1] || '').length;
      cancelAnimationFrame(raf);
      if (cur === null || RM.matches || Math.abs(to - cur) < 0.005) { cur = to; return; }
      const from = cur, t0 = performance.now();
      const step = (now) => {
        const p = Math.min(1, (now - t0) / 250), e = 1 - Math.pow(1 - p, 3);
        cur = p < 1 ? from + (to - from) * e : to;
        amt.textContent = fmt(cur, dec);
        obs.takeRecords(); // ignore our own writes
        if (p < 1) raf = requestAnimationFrame(step);
      };
      step(t0);
    });
    obs.observe(amt, { childList: true, characterData: true, subtree: true });
  }

  /* ---------- Verdict badge pop (+ Scam Alert sound) ---------- */
  const vb = $('verdict-badge');
  if (vb) {
    let lastV = vb.textContent.trim();
    new MutationObserver(() => {
      const v = vb.textContent.trim();
      if (v === lastV) return;
      lastV = v;
      anim(vb, [{ transform: 'scale(1)' }, { transform: 'scale(1.3)', offset: 0.4 }, { transform: 'scale(1)' }], { duration: 380, easing: SPRING });
      if (v === 'Scam Alert' && recent()) play('scam', 'scam');
    }).observe(vb, { childList: true, characterData: true, subtree: true });
  }

  /* ---------- Log button: check morph, coin chime, tally pulse, row slide-in ---------- */
  const logBtn = $('log-spend-btn'), title = $('ledger-summary-title');
  if (logBtn && title) {
    const count = () => { const m = /\((\d+)\)/.exec(title.textContent); return m ? +m[1] : 0; };
    let prev = count(), timer = 0;
    new MutationObserver(() => {
      if (count() < prev || !recent(1500)) prev = count(); // deletes, resets, initial load
    }).observe(title, { childList: true, characterData: true, subtree: true });

    logBtn.addEventListener('click', () => {
      const n = count();
      if (n <= prev) { prev = n; return; }
      prev = n;
      play('log', 'log');
      anim(logBtn, [{ transform: 'scale(1)' }, { transform: 'scale(1.12)', offset: 0.4 }, { transform: 'scale(1)' }], { duration: 320, easing: SPRING });
      const path = logBtn.querySelector('svg path');
      const orig = path ? path.getAttribute('d') : null;
      if (path) path.setAttribute('d', 'M5 13l4 4L19 7');
      logBtn.style.backgroundColor = '#10b981';
      logBtn.style.color = '#fff';
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (path && orig) path.setAttribute('d', orig);
        logBtn.style.backgroundColor = '';
        logBtn.style.color = '';
      }, 1200);
      const card = $('traveler-tally-grid') && $('traveler-tally-grid').querySelector('.border-2');
      anim(card, [{ transform: 'scale(1)' }, { transform: 'scale(1.08)', offset: 0.35 }, { transform: 'scale(1)' }], { duration: 500, easing: 'ease-out' });
      const row = $('ledger-entries-list') && $('ledger-entries-list').firstElementChild;
      anim(row, [{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: SMOOTH });
    });
  }

  /* ---------- Rates sync result sounds ---------- */
  const tm = $('toast-message');
  if (tm) {
    new MutationObserver(() => {
      const t = tm.textContent;
      if (t.startsWith('Live exchange rates')) play('sync', 'sync');
      else if (t.startsWith('Could not reach')) play('fail', 'sync');
    }).observe(tm, { childList: true, characterData: true, subtree: true });
  }

  /* ---------- Drawers fade/slide open (tally + cheat sheet) ---------- */
  ['ledger-panel', 'cheatsheet-panel'].forEach((id) => {
    const p = $(id);
    if (!p) return;
    let hid = p.classList.contains('hidden');
    new MutationObserver(() => {
      const h = p.classList.contains('hidden');
      if (hid && !h) anim(p, [{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: SMOOTH });
      hid = h;
    }).observe(p, { attributes: true, attributeFilter: ['class'] });
  });

  /* ---------- Country change: header gradient cross-fade + symbol slide ---------- */
  const hb = $('header-banner');
  if (hb) {
    let lastBg = getComputedStyle(hb).backgroundImage;
    new MutationObserver(() => {
      const nb = getComputedStyle(hb).backgroundImage;
      if (nb === lastBg) return;
      const old = lastBg;
      lastBg = nb;
      if (RM.matches) return;
      const o = document.createElement('div');
      o.setAttribute('aria-hidden', 'true');
      o.style.cssText = 'position:absolute;inset:0;pointer-events:none;background:' + old;
      hb.insertBefore(o, hb.firstChild);
      o.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 450, easing: 'ease-out' }).onfinish = () => o.remove();
    }).observe(hb, { attributes: true, attributeFilter: ['style'] });
  }
  const sym = $('local-symbol');
  if (sym) {
    let lastSym = sym.textContent;
    new MutationObserver(() => {
      if (sym.textContent === lastSym) return;
      lastSym = sym.textContent;
      anim(sym, [{ transform: 'translateX(-10px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 300, easing: SMOOTH });
    }).observe(sym, { childList: true, characterData: true, subtree: true });
  }
  const cs = $('country-select');
  if (cs) cs.addEventListener('change', () => play('country', 'country'));

  /* ---------- Copy buttons (sound off by default in ENABLE) ---------- */
  ['copy-result-btn', 'copy-ledger-btn'].forEach((id) => {
    const el = $(id);
    if (el) el.addEventListener('click', () => play('copy', 'copy'));
  });
})();

