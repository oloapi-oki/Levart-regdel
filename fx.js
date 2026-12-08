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
    scam: () => { tone(220, 0, 0.14, 'triangle', 0.14); tone(165, 0.12, 0.2, 'triangle', 0.14); },
    sync: () => { tone(784, 0, 0.1, 'sine', 0.35); tone(1175, 0.09, 0.3, 'sine', 0.35); },
    fail: () => tone(196, 0, 0.3, 'sine', 0.5, 110),
    copy: () => { tone(660, 0, 0.14, 'triangle', 0.4); tone(880, 0.06, 0.12, 'triangle', 0.3); },
    country: () => { whoosh(); tone(880, 0.2, 0.15, 'sine', 0.2); }
  };
  function play(name, flag) {
    if (!soundOn || !ctx || ctx.state !== 'running' || !ENABLE[flag]) return;
    try { SND[name](); } catch (e) {}
  }

  /* ---------- Injected CSS: spring release & larger hit area for top-row icon toggles ---------- */
  const st = document.createElement('style');
  st.textContent =
    '#fx-sound-toggle::before,#theme-toggle::before{content:"";position:absolute;inset:-10px -3px}' +
    '@media (prefers-reduced-motion:no-preference){' +
      'button.cursor-pointer{transition-timing-function:' + SPRING + ';transition-duration:.28s}' +
    '}';
  document.head.appendChild(st);

  /* ---------- Sound on/off icon toggle (header top row) ---------- */
  const soundBtn = $('fx-sound-toggle');
  if (soundBtn) {
    const iconOn = soundBtn.querySelector('.sound-icon-on');
    const iconOff = soundBtn.querySelector('.sound-icon-off');
    const wave1 = soundBtn.querySelector('.sound-wave-1');
    const wave2 = soundBtn.querySelector('.sound-wave-2');

    const paint = () => {
      if (iconOn) iconOn.classList.toggle('hidden', !soundOn);
      if (iconOff) iconOff.classList.toggle('hidden', soundOn);
      soundBtn.setAttribute('aria-pressed', String(soundOn));
      soundBtn.setAttribute('aria-label', soundOn ? 'Turn sound off' : 'Turn sound on');
      soundBtn.title = soundOn ? 'Sound on (tap to mute)' : 'Sound off (tap for sound)';
    };

    soundBtn.addEventListener('click', () => {
      soundOn = !soundOn;
      try { localStorage.setItem(KEY, soundOn ? 'on' : 'off'); } catch (e) {}
      paint();
      anim(
        soundBtn,
        [{ transform: 'scale(1)' }, { transform: 'scale(0.84)', offset: 0.28 }, { transform: 'scale(1.12)', offset: 0.65 }, { transform: 'scale(1)' }],
        { duration: 340, easing: SPRING }
      );
      if (soundOn) {
        anim(iconOn, [{ transform: 'scale(0.75)' }, { transform: 'scale(1.15)', offset: 0.5 }, { transform: 'scale(1)' }], { duration: 320, easing: SPRING });
        anim(wave1, [{ opacity: 0.15, transform: 'translateX(-2px) scale(0.85)' }, { opacity: 1, transform: 'translateX(1px) scale(1.06)', offset: 0.55 }, { opacity: 1, transform: 'none' }], { duration: 320, delay: 40, easing: SMOOTH });
        anim(wave2, [{ opacity: 0.15, transform: 'translateX(-2px) scale(0.85)' }, { opacity: 1, transform: 'translateX(1px) scale(1.06)', offset: 0.55 }, { opacity: 1, transform: 'none' }], { duration: 320, delay: 110, easing: SMOOTH });
        if (unlock()) SND.tick();
      } else {
        anim(iconOff, [{ transform: 'translateX(0) scale(0.9)' }, { transform: 'translateX(-2.5px)', offset: 0.25 }, { transform: 'translateX(2.5px)', offset: 0.55 }, { transform: 'translateX(-1px)', offset: 0.8 }, { transform: 'none' }], { duration: 300, easing: SMOOTH });
      }
    });
    paint();
  }

  /* ---------- Dark / Light mode icon press animation (header top row) ---------- */
  const themeBtn = $('theme-toggle');
  if (themeBtn) {
    const sunIcon = themeBtn.querySelector('.theme-icon-sun');
    const moonIcon = themeBtn.querySelector('.theme-icon-moon');
    themeBtn.addEventListener('click', () => {
      const isDark = document.documentElement.classList.contains('dark');
      anim(
        themeBtn,
        [{ transform: 'scale(1)' }, { transform: 'scale(0.84)', offset: 0.28 }, { transform: 'scale(1.12)', offset: 0.65 }, { transform: 'scale(1)' }],
        { duration: 340, easing: SPRING }
      );
      if (isDark) {
        anim(
          moonIcon,
          [{ opacity: 0.35, transform: 'rotate(-40deg) scale(0.6)' }, { opacity: 1, transform: 'rotate(10deg) scale(1.15)', offset: 0.6 }, { opacity: 1, transform: 'rotate(0deg) scale(1)' }],
          { duration: 380, easing: SPRING }
        );
      } else {
        anim(
          sunIcon,
          [{ opacity: 0.35, transform: 'rotate(-55deg) scale(0.6)' }, { opacity: 1, transform: 'rotate(18deg) scale(1.15)', offset: 0.6 }, { opacity: 1, transform: 'rotate(0deg) scale(1)' }],
          { duration: 380, easing: SPRING }
        );
      }
    });
  }

  /* ---------- Number roll on the converted amount (locale-safe via data-raw-value) ---------- */
  const amt = $('converted-amount');
  if (amt) {
    let cur = null, raf = 0;
    const num = (t) => parseFloat(String(t).replace(/,/g, ''));
    const fmt = (v, d) => v.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
    const obs = new MutationObserver(() => {
      const t = amt.textContent.trim();
      const rawAttr = amt.dataset ? parseFloat(amt.dataset.rawValue) : NaN;
      const decAttr = amt.dataset && amt.dataset.decimals !== undefined ? parseInt(amt.dataset.decimals, 10) : NaN;
      const to = Number.isFinite(rawAttr) ? rawAttr : num(t);
      if (!isFinite(to)) return;
      const dec = Number.isFinite(decAttr) ? decAttr : (t.split('.')[1] || '').length;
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

    // Double-tap / double-click converted amount to copy
    amt.title = 'Double-tap to copy conversion';
    amt.addEventListener('dblclick', () => {
      const copyBtn = $('copy-result-btn');
      if (copyBtn) copyBtn.click();
      anim(amt, [{ transform: 'scale(1)' }, { transform: 'scale(0.96)', offset: 0.35 }, { transform: 'scale(1)' }], { duration: 240, easing: SPRING });
    });
  }

  /* ---------- Verdict badge pop (+ Scam Alert sound & haptic) ---------- */
  const vb = $('verdict-badge');
  if (vb) {
    let lastV = vb.textContent.trim();
    new MutationObserver(() => {
      const v = vb.textContent.trim();
      if (v === lastV) return;
      lastV = v;
      anim(vb, [{ transform: 'scale(1)' }, { transform: 'scale(1.3)', offset: 0.4 }, { transform: 'scale(1)' }], { duration: 380, easing: SPRING });
      if (v === 'Scam Alert' && recent()) {
        play('scam', 'scam');
        if (typeof navigator.vibrate === 'function') navigator.vibrate([18, 40, 18]);
      }
    }).observe(vb, { childList: true, characterData: true, subtree: true });
  }

  /* ---------- Log button: check morph, coin chime, tally pulse, row slide-in ---------- */
  const logBtn = $('log-spend-btn');
  if (logBtn) {
    let timer = 0;
    window.addEventListener('travel-ledger:logged', (e) => {
      play('log', 'log');
      if (typeof navigator.vibrate === 'function') navigator.vibrate(12);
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
      const splitCount = e && e.detail && Number(e.detail.splitCount) > 1 ? Number(e.detail.splitCount) : 1;
      if (splitCount > 1) {
        const cards = $('traveler-tally-grid') ? $('traveler-tally-grid').querySelectorAll('button') : [];
        cards.forEach((c, idx) => {
          anim(c, [{ transform: 'scale(1)' }, { transform: 'scale(1.06)', offset: 0.35 }, { transform: 'scale(1)' }], { duration: 480, delay: idx * 55, easing: 'ease-out' });
        });
        const list = $('ledger-entries-list');
        if (list) {
          Array.from(list.children).slice(0, splitCount).forEach((r, idx) => {
            anim(r, [{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: idx * 45, easing: SMOOTH });
          });
        }
      } else {
        const card = $('traveler-tally-grid') && $('traveler-tally-grid').querySelector('[aria-pressed="true"]');
        anim(card, [{ transform: 'scale(1)' }, { transform: 'scale(1.06)', offset: 0.35 }, { transform: 'scale(1)' }], { duration: 480, easing: 'ease-out' });
        const row = $('ledger-entries-list') && $('ledger-entries-list').firstElementChild;
        anim(row, [{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: SMOOTH });
      }
    });
  }

  const splitBtn = $('split-toggle-btn');
  if (splitBtn) {
    splitBtn.addEventListener('click', () => {
      if (typeof navigator.vibrate === 'function') navigator.vibrate(8);
      anim(splitBtn, [{ transform: 'scale(1)' }, { transform: 'scale(1.08)', offset: 0.4 }, { transform: 'scale(1)' }], { duration: 260, easing: SPRING });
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

  /* ---------- Drawers fade/slide open with staggered card reveal ---------- */
  ['ledger-panel', 'cheatsheet-panel'].forEach((id) => {
    const p = $(id);
    if (!p) return;
    let hid = p.classList.contains('hidden');
    new MutationObserver(() => {
      const h = p.classList.contains('hidden');
      if (hid && !h) {
        anim(p, [{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }], { duration: 280, easing: SMOOTH });
        const items = id === 'ledger-panel'
          ? p.querySelectorAll('#traveler-tally-grid > button')
          : p.querySelectorAll(':scope > button');
        items.forEach((child, idx) => {
          anim(child, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 240, delay: idx * 28, easing: SMOOTH });
        });
      }
      hid = h;
    }).observe(p, { attributes: true, attributeFilter: ['class'] });
  });

  /* ---------- Live rate sync pulse + inline rate-delta badge ---------- */
  let deltaTimer = 0;
  window.addEventListener('travel-ledger:rates-updated', (e) => {
    const unitChip = $('unit-rate-display');
    anim(unitChip, [{ transform: 'scale(1)' }, { transform: 'scale(1.06)', offset: 0.4 }, { transform: 'scale(1)' }], { duration: 360, easing: SPRING });
    const badge = $('rate-delta-badge');
    const detail = e && e.detail;
    if (!badge || !detail || !window.TravelLedgerMath) return;
    const pct = window.TravelLedgerMath.computeRateDeltaPct(
      detail.prevRatesUSD,
      detail.nextRatesUSD,
      detail.countryCurrency,
      detail.homeCurrency
    );
    if (pct === null) {
      badge.classList.add('hidden');
      return;
    }
    const up = pct > 0;
    badge.textContent = `${up ? '↗ +' : '↘ '}${pct.toFixed(2)}%`;
    badge.className = up
      ? 'font-mono tabular-nums text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800'
      : 'font-mono tabular-nums text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-rose-100 text-rose-800';
    anim(badge, [{ opacity: 0, transform: 'scale(0.85)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 260, easing: SPRING });
    clearTimeout(deltaTimer);
    deltaTimer = setTimeout(() => {
      badge.classList.add('hidden');
    }, 8000);
  });

  /* ---------- Quick-add pills & cheat-sheet floating feedback ---------- */
  const inputBox = $('input-box');
  function spawnInputPulse(labelText) {
    if (!inputBox || RM.matches) return;
    anim(inputBox, [{ transform: 'scale(1)' }, { transform: 'scale(1.012)', offset: 0.4 }, { transform: 'scale(1)' }], { duration: 220, easing: SPRING });
    const amtEl = $('amount-input');
    if (!amtEl) return;
    const parent = amtEl.parentElement;
    if (!parent) return;
    if (getComputedStyle(parent).position === 'static') parent.style.position = 'relative';
    const tag = document.createElement('span');
    tag.setAttribute('aria-hidden', 'true');
    tag.textContent = labelText;
    tag.className = 'pointer-events-none absolute right-2 top-0 text-xs font-extrabold font-mono text-emerald-600 dark:text-emerald-400';
    parent.appendChild(tag);
    const a = tag.animate(
      [{ opacity: 0.95, transform: 'translateY(4px)' }, { opacity: 0, transform: 'translateY(-14px)' }],
      { duration: 480, easing: SMOOTH }
    );
    a.onfinish = () => tag.remove();
  }
  const qp = $('quick-pills');
  if (qp) {
    qp.addEventListener('click', (e) => {
      const btn = e.target && e.target.closest('button');
      if (btn) spawnInputPulse(btn.textContent.trim());
    });
  }
  const csp = $('cheatsheet-panel');
  if (csp) {
    csp.addEventListener('click', (e) => {
      const btn = e.target && e.target.closest('button');
      if (btn) {
        const priceEl = btn.querySelector('.font-mono');
        if (priceEl) spawnInputPulse(priceEl.textContent.trim());
      }
    });
  }

  /* ---------- Country change: header gradient cross-fade, symbol slide & horizontal swipe ---------- */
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

    // Horizontal swipe on header banner cycles destinations
    let sx = 0, sy = 0, swiping = false;
    hb.addEventListener('touchstart', (e) => {
      if (!e.touches || e.touches.length !== 1) return;
      const t = e.target;
      if (t && t.closest('button, select, input, a')) return;
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
      swiping = true;
    }, { passive: true });
    hb.addEventListener('touchend', (e) => {
      if (!swiping || !e.changedTouches || !e.changedTouches.length) return;
      swiping = false;
      const dx = e.changedTouches[0].clientX - sx;
      const dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) < 52 || Math.abs(dy) > 36) return;
      const sel = $('country-select');
      if (!sel || !sel.options.length) return;
      const dir = dx < 0 ? 1 : -1;
      const nextIdx = (sel.selectedIndex + dir + sel.options.length) % sel.options.length;
      sel.selectedIndex = nextIdx;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      anim(sel, [{ transform: `translateX(${dir * 16}px)`, opacity: 0.7 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: SMOOTH });
    }, { passive: true });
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

  /* ---------- Swap currency cross-slide ---------- */
  const swapBtn = $('swap-btn');
  if (swapBtn) {
    swapBtn.addEventListener('click', () => {
      if (typeof navigator.vibrate === 'function') navigator.vibrate(8);
      const lbl = $('local-currency-label');
      const lSym = $('local-symbol');
      const hSym = $('home-symbol');
      const svg = swapBtn.querySelector('svg');
      anim(lbl, [{ opacity: 0.35, transform: 'translateX(10px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: SMOOTH });
      anim(lSym, [{ opacity: 0, transform: 'translateX(-10px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: SMOOTH });
      anim(hSym, [{ opacity: 0, transform: 'translateX(10px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: SMOOTH });
      anim(svg, [{ transform: 'rotate(0deg) scale(1)' }, { transform: 'rotate(180deg) scale(1.15)', offset: 0.5 }, { transform: 'rotate(180deg) scale(1)' }], { duration: 280, easing: SPRING });
    });
  }

  /* ---------- Tax-Free toggle & adjustment pills pop ---------- */
  const tfBtn = $('tax-free-toggle');
  if (tfBtn) {
    tfBtn.addEventListener('click', () => {
      anim(tfBtn, [{ transform: 'scale(1)' }, { transform: 'scale(1.08)', offset: 0.4 }, { transform: 'scale(1)' }], { duration: 260, easing: SPRING });
    });
  }
  const adj = $('adjustment-summary');
  if (adj) {
    let lastAdj = '';
    new MutationObserver(() => {
      const curAdj = adj.classList.contains('hidden') ? '' : adj.textContent.trim();
      if (!curAdj || curAdj === lastAdj) { lastAdj = curAdj; return; }
      lastAdj = curAdj;
      Array.from(adj.children).forEach((pill, i) => {
        anim(pill, [{ opacity: 0.4, transform: 'scale(0.92)' }, { opacity: 1, transform: 'scale(1.04)', offset: 0.5 }, { opacity: 1, transform: 'scale(1)' }], { duration: 280, delay: i * 35, easing: SPRING });
      });
    }).observe(adj, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  }

  /* ---------- Category Verdict & PH Price Check smooth reveal + diff badge pop ---------- */
  ['verdict-container', 'ph-compare-panel'].forEach((id) => {
    const el = $(id);
    if (!el) return;
    let hid = el.classList.contains('hidden');
    new MutationObserver(() => {
      const h = el.classList.contains('hidden');
      if (hid && !h) anim(el, [{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: SMOOTH });
      hid = h;
    }).observe(el, { attributes: true, attributeFilter: ['class'] });
  });
  const phBadge = $('ph-diff-badge');
  if (phBadge) {
    let lastPh = '';
    new MutationObserver(() => {
      const curPh = phBadge.classList.contains('hidden') ? '' : phBadge.textContent.trim();
      if (!curPh || curPh === lastPh) { lastPh = curPh; return; }
      lastPh = curPh;
      anim(phBadge, [{ transform: 'scale(0.9)' }, { transform: 'scale(1.12)', offset: 0.45 }, { transform: 'scale(1)' }], { duration: 300, easing: SPRING });
    }).observe(phBadge, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  }

  /* ---------- Traveler pill pop & toast slide-in ---------- */
  const tp = $('traveler-pills');
  if (tp) {
    tp.addEventListener('click', (e) => {
      const pill = e.target && e.target.closest('.traveler-pill');
      if (pill) anim(pill, [{ transform: 'scale(0.92)' }, { transform: 'scale(1.08)', offset: 0.45 }, { transform: 'scale(1)' }], { duration: 260, easing: SPRING });
    });
  }
  const tb = $('toast-banner');
  if (tb) {
    let hid = tb.classList.contains('hidden');
    new MutationObserver(() => {
      const h = tb.classList.contains('hidden');
      if (hid && !h) anim(tb, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: SMOOTH });
      hid = h;
    }).observe(tb, { attributes: true, attributeFilter: ['class'] });
  }
})();
