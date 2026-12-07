/* Wecco Hunt — a modern duck-shooting gallery. Plain canvas, no dependencies. */
{
  'use strict';

  // ---------------------------------------------------------------- constants
  const W = 1280, H = 720, TAU = Math.PI * 2;
  const FLY_TOP = 60, FLY_BOTTOM = 470;     // band ducks roam in
  const SPAWN_Y = 690, GROUND_Y = 626;      // ducks rise from / fall back into the reeds
  const STORE = 'weccohunt.v1';

  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const fmt = n => Math.round(n).toLocaleString('en-US');

  // ---------------------------------------------------------------- storage
  const saved = (() => {
    try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; }
  })();
  saved.best = saved.best || { classic: 0, attack: 0 };
  const persist = () => { try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch { /* private mode */ } };

  // ---------------------------------------------------------------- duck species
  const DUCKS = {
    green: { name: 'Mallard', body: '#8b6d55', belly: '#dccbad', head: '#1f8f5c', wing: '#6c5442', accent: '#3a6fe0', beak: '#f2b631', speed: 230, points: 500, size: 1, collar: true },
    blue:  { name: 'Teal',    body: '#5b6e8f', belly: '#e4e9f1', head: '#2f57b3', wing: '#47556f', accent: '#2ec4b6', beak: '#f0c24a', speed: 300, points: 1000, size: 0.95 },
    red:   { name: 'Redhead', body: '#6f4538', belly: '#ecd2c2', head: '#d6432f', wing: '#553328', accent: '#ffd166', beak: '#8494aa', speed: 360, points: 1500, size: 0.92, zig: true },
    gold:  { name: 'Golden',  body: '#eab526', belly: '#fff2bd', head: '#ffd84f', wing: '#c99318', accent: '#ffffff', beak: '#ff8a3d', speed: 430, points: 3000, size: 0.86, zig: true, gold: true },
  };

  // ---------------------------------------------------------------- palettes (time of day)
  const PALETTES = [
    { skyTop: '#2f80ed', skyMid: '#7cc1ff', skyLow: '#e2f4ff', sun: '#fff6d5', far: '#93b4da', hill: '#4f9d69', tree: '#3a7f52', groundTop: '#5aa553', groundBot: '#22502c', grass: '#3f8a3f', grassTip: '#a4d86e', cloud: '#ffffff', stars: 0, sunY: 170 },
    { skyTop: '#3866b8', skyMid: '#f2b48a', skyLow: '#ffe3a8', sun: '#fff0c0', far: '#b590a8', hill: '#5f8a4c', tree: '#46703a', groundTop: '#6d9a43', groundBot: '#2c4a23', grass: '#557f33', grassTip: '#ddd56c', cloud: '#fff1e0', stars: 0, sunY: 300 },
    { skyTop: '#2a2366', skyMid: '#d9577a', skyLow: '#ffb26b', sun: '#ffd38a', far: '#7b4d7f', hill: '#3e5c47', tree: '#2f4a3a', groundTop: '#4b7340', groundBot: '#1c3322', grass: '#3d6236', grassTip: '#e3a35f', cloud: '#ffc8c8', stars: 0.25, sunY: 400 },
    { skyTop: '#0e1433', skyMid: '#3a2e6a', skyLow: '#c46a8c', sun: '#ffe9c8', far: '#3a305c', hill: '#253c3a', tree: '#1b2e2c', groundTop: '#2e4c39', groundBot: '#0f1d15', grass: '#2a4836', grassTip: '#9a8cc4', cloud: '#b9b0ff', stars: 1, sunY: 150 },
  ];
  const hexRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const PALS = PALETTES.map(p => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === 'string' ? hexRgb(v) : v])));
  const pal = JSON.parse(JSON.stringify(PALS[0]));
  let palTarget = 0;
  const C = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  const shade = (hex, f) => { const c = hexRgb(hex); return `rgb(${c.map(v => clamp(v * f, 0, 255) | 0).join(',')})`; };

  // ---------------------------------------------------------------- canvas & view
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  let dpr = 1, scale = 1, offX = 0, offY = 0, viewL = 0, viewR = W, viewT = 0, viewB = H;
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = window.innerWidth, ch = window.innerHeight;
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    scale = Math.min(cw / W, ch / H);
    offX = (cw - W * scale) / 2;
    offY = (ch - H * scale) / 2;
    viewL = -offX / scale; viewR = W + offX / scale;
    viewT = -offY / scale; viewB = H + offY / scale;
  }
  window.addEventListener('resize', resize);
  resize();

  // ---------------------------------------------------------------- audio (synthesised, no files)
  const Sfx = (() => {
    let ac = null, master = null, noise = null;
    const vol = () => (saved.muted ? 0 : 0.5);
    function init() {
      if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        ac = new AC();
        master = ac.createGain();
        master.gain.value = vol();
        master.connect(ac.destination);
        noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
        const d = noise.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      } catch { ac = null; }
    }
    const env = (g, t, a, peak, dec) => {
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + a);
      g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
    };
    function tone(type, f0, f1, t, a, peak, dec, dest = master) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f0, t);
      if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + a + dec);
      env(g, t, a, peak, dec);
      o.connect(g).connect(dest);
      o.start(t); o.stop(t + a + dec + 0.05);
    }
    function burst(t, ftype, f0, f1, q, a, peak, dec) {
      const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
      s.buffer = noise;
      f.type = ftype; f.Q.value = q;
      f.frequency.setValueAtTime(f0, t);
      f.frequency.exponentialRampToValueAtTime(f1, t + a + dec);
      env(g, t, a, peak, dec);
      s.connect(f).connect(g).connect(master);
      s.start(t, Math.random() * 0.5); s.stop(t + a + dec + 0.05);
    }
    const play = fn => () => { if (ac && master) fn(ac.currentTime); };
    const notes = (type, list, gap, peak, dec) => t => list.forEach((f, i) => tone(type, f, f, t + i * gap, 0.01, peak, dec));
    return {
      init,
      setMuted(m) { saved.muted = m; persist(); if (master) master.gain.value = vol(); },
      shot: play(t => {
        burst(t, 'lowpass', 6000, 260, 0.7, 0.002, 0.9, 0.32);
        tone('sine', 160, 38, t, 0.002, 0.9, 0.2);
      }),
      quack: play(t => {
        [0, 0.17].forEach(dt => {
          const f = ac.createBiquadFilter();
          f.type = 'bandpass'; f.frequency.value = 1150; f.Q.value = 3.5;
          f.connect(master);
          tone('sawtooth', 470, 320, t + dt, 0.012, 0.5, 0.12, f);
          tone('square', 235, 170, t + dt, 0.012, 0.18, 0.11, f);
        });
      }),
      hit: play(t => { tone('triangle', 660, 1050, t, 0.005, 0.3, 0.14); burst(t, 'highpass', 3000, 3000, 0.5, 0.002, 0.15, 0.06); }),
      empty: play(t => tone('square', 2100, 1800, t, 0.001, 0.12, 0.03)),
      reload: play(t => { burst(t, 'bandpass', 2600, 1800, 2, 0.002, 0.4, 0.05); burst(t + 0.32, 'bandpass', 1900, 1400, 2, 0.002, 0.5, 0.07); }),
      golden: play(notes('sine', [880, 1108.7, 1318.5, 1760], 0.07, 0.22, 0.3)),
      clear: play(notes('triangle', [523.25, 659.25, 783.99, 1046.5], 0.11, 0.25, 0.35)),
      perfect: play(notes('triangle', [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568], 0.08, 0.25, 0.35)),
      over: play(notes('triangle', [392, 329.6, 261.6, 196], 0.2, 0.25, 0.45)),
      escape: play(t => burst(t, 'bandpass', 400, 2200, 1.5, 0.05, 0.25, 0.45)),
      tick: play(t => tone('sine', 1250, 1250, t, 0.002, 0.18, 0.08)),
    };
  })();

  // ---------------------------------------------------------------- game state
  const g = {
    state: 'menu',          // menu | playing | paused | gameover
    mode: 'classic',
    phase: '',
    phaseT: 0,
    time: 0,
    ducks: [], particles: [], popups: [],
    banner: null,
    score: 0, combo: 0, bestCombo: 0, shots: 0, hits: 0, golden: 0,
    // classic
    wave: 1, p: null, tally: [], flightIndex: 0, shells: 0, flightT: 0, flightMax: 1, fled: false,
    // time attack
    timeLeft: 0, elapsed: 0, mag: 6, reloadT: 0, spawnT: 0, lastTick: 0,
    // attract
    attractT: 0,
  };
  const fx = { shake: 0, recoil: 0, hitMarker: 0, flash: 0 };
  const pointer = { x: W / 2, y: H / 2, seen: false };
  const MAG_SIZE = 6, RELOAD_TIME = 0.95;

  const comboMult = () => Math.min(5, 1 + Math.floor((g.combo - 1) / 3));

  // ---------------------------------------------------------------- ducks
  function pickType(level) {
    if (level >= 2 && Math.random() < 0.05) return 'gold';
    const r = Math.random();
    const pRed = level >= 4 ? Math.min(0.35, 0.1 + (level - 4) * 0.04) : 0;
    const pBlue = level >= 2 ? Math.min(0.4, 0.22 + (level - 2) * 0.03) : 0;
    if (r < pRed) return 'red';
    if (r < pRed + pBlue) return 'blue';
    return 'green';
  }

  class Duck {
    constructor(type, opts = {}) {
      const t = DUCKS[type];
      this.type = type; this.t = t; this.s = t.size;
      this.x = opts.x ?? rand(180, W - 180);
      this.y = SPAWN_Y;
      this.speed = t.speed * (opts.speedMul || 1);
      const a = rand(-Math.PI * 0.72, -Math.PI * 0.28);
      this.vx = Math.cos(a) * this.speed;
      this.vy = Math.sin(a) * this.speed;
      this.tvx = this.vx; this.tvy = this.vy;
      this.state = 'fly'; this.risen = false; this.turn = 1;
      this.flap = rand(0, TAU);
      this.facing = this.vx >= 0 ? 1 : -1; this.face = this.facing;
      this.life = opts.life ?? Infinity;
      this.idx = opts.idx ?? -1;
      this.rot = 0; this.timer = 0; this.dead = false; this.escaped = false;
      this.quackT = rand(1.5, 4);
      this.sparkT = 0;
    }
    get alive() { return this.state === 'fly' || this.state === 'flee'; }
    pickHeading() {
      let a;
      if (this.y > FLY_BOTTOM - 70) a = rand(-Math.PI * 0.85, -Math.PI * 0.15);
      else if (this.y < FLY_TOP + 70) a = rand(Math.PI * 0.15, Math.PI * 0.85);
      else a = rand(0, TAU);
      this.tvx = Math.cos(a) * this.speed;
      this.tvy = Math.sin(a) * this.speed * 0.8;
      const minX = this.speed * 0.4;
      if (Math.abs(this.tvx) < minX) this.tvx = (this.tvx < 0 ? -1 : 1) * minX;
      this.turn = this.t.zig ? rand(0.3, 0.75) : rand(0.8, 1.8);
    }
    flee() { if (this.state === 'fly') this.state = 'flee'; }
    shot() {
      this.state = 'hit'; this.timer = 0.42;
      this.vx = 0; this.vy = 0;
    }
    hits(x, y) {
      const dx = x - this.x, dy = y - this.y;
      if (dx * dx + dy * dy < (36 * this.s) ** 2) return true;
      const hx = x - (this.x + 27 * this.s * this.facing), hy = y - (this.y - 19 * this.s);
      return hx * hx + hy * hy < (18 * this.s) ** 2;
    }
    update(dt) {
      this.flap += dt * (this.state === 'flee' ? 24 : 15);
      if (this.state === 'fly') {
        this.life -= dt;
        if (this.life <= 0) this.flee();
        if (!this.risen) {
          if (this.y < FLY_BOTTOM - 10) { this.risen = true; this.pickHeading(); }
        } else {
          this.turn -= dt;
          if (this.turn <= 0) this.pickHeading();
          const k = Math.min(1, dt * (this.t.zig ? 6 : 3));
          this.vx += (this.tvx - this.vx) * k;
          this.vy += (this.tvy - this.vy) * k;
        }
        this.x += this.vx * dt; this.y += this.vy * dt;
        if (this.x < 50) { this.x = 50; this.vx = Math.abs(this.vx); this.tvx = Math.abs(this.tvx); }
        if (this.x > W - 50) { this.x = W - 50; this.vx = -Math.abs(this.vx); this.tvx = -Math.abs(this.tvx); }
        if (this.risen) {
          if (this.y < FLY_TOP) { this.y = FLY_TOP; this.vy = Math.abs(this.vy); this.tvy = Math.abs(this.tvy); }
          if (this.y > FLY_BOTTOM) { this.y = FLY_BOTTOM; this.vy = -Math.abs(this.vy); this.tvy = -Math.abs(this.tvy); }
        }
        this.quackT -= dt;
        if (this.quackT <= 0) { this.quackT = rand(3, 6); if (g.state === 'playing' && Math.random() < 0.5) Sfx.quack(); }
      } else if (this.state === 'flee') {
        this.vx *= 1 - Math.min(1, dt * 1.5);
        this.vy += (-this.speed * 1.5 - this.vy) * Math.min(1, dt * 3);
        this.x += this.vx * dt; this.y += this.vy * dt;
        if (this.y < -90) { this.dead = true; this.escaped = true; }
      } else if (this.state === 'hit') {
        this.timer -= dt;
        if (this.timer <= 0) { this.state = 'fall'; this.vy = 80; }
      } else if (this.state === 'fall') {
        this.vy = Math.min(this.vy + 1500 * dt, 950);
        this.y += this.vy * dt;
        this.rot += dt * 9 * this.facing;
        if (this.y > SPAWN_Y) { this.dead = true; grassPuff(this.x); }
      }
      if (this.alive && Math.abs(this.vx) > 25) this.facing = this.vx > 0 ? 1 : -1;
      this.face += (this.facing - this.face) * Math.min(1, dt * 12);
      if (this.t.gold && this.state !== 'fall') {
        this.sparkT -= dt;
        if (this.sparkT <= 0) { this.sparkT = 0.06; spark(this.x + rand(-30, 30), this.y + rand(-22, 22), '#ffe58a', 0.5); }
      }
    }
  }

  // ---------------------------------------------------------------- particles & popups
  function feathers(d) {
    const cols = [d.t.body, d.t.belly, d.t.wing, d.t.head];
    for (let i = 0; i < 14; i++) {
      const a = rand(0, TAU), sp = rand(60, 260);
      g.particles.push({ k: 'feather', x: d.x, y: d.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, rot: rand(0, TAU), vr: rand(-6, 6), life: rand(1.1, 1.9), max: 1.9, size: rand(5, 10), color: cols[i % cols.length], ph: rand(0, TAU) });
    }
  }
  function spark(x, y, color, life = 0.6) {
    const a = rand(0, TAU), sp = rand(20, 120);
    g.particles.push({ k: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life, max: life, color, size: rand(2, 4.5) });
  }
  function ring(x, y, color = 'rgba(255,255,255,0.9)', max = 0.35, r0 = 8, r1 = 46) {
    g.particles.push({ k: 'ring', x, y, life: max, max, color, r0, r1 });
  }
  function grassPuff(x) {
    for (let i = 0; i < 10; i++) {
      g.particles.push({ k: 'blade', x: x + rand(-25, 25), y: GROUND_Y - 6, vx: rand(-90, 90), vy: rand(-260, -120), rot: rand(0, TAU), vr: rand(-10, 10), life: 0.8, max: 0.8, size: rand(5, 9) });
    }
  }
  function popup(x, y, text, color = '#ffffff', size = 28, life = 1.1) {
    g.popups.push({ x, y, text, color, size, life, max: life });
  }
  function banner(title, sub = '', life = 2, color = '#ffffff') {
    g.banner = { title, sub, life, max: life, color };
  }

  function updateParticles(dt) {
    for (const p of g.particles) {
      p.life -= dt;
      if (p.k === 'feather') {
        p.vx *= 1 - Math.min(1, dt * 2.2);
        p.vy = Math.min(p.vy + 260 * dt, 70);
        p.x += (p.vx + Math.sin(p.life * 5 + p.ph) * 35) * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
      } else if (p.k === 'spark') {
        p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 60 * dt;
      } else if (p.k === 'blade') {
        p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 900 * dt; p.rot += p.vr * dt;
      }
    }
    g.particles = g.particles.filter(p => p.life > 0);
    for (const p of g.popups) { p.life -= dt; p.y -= 46 * dt; }
    g.popups = g.popups.filter(p => p.life > 0);
    if (g.banner) { g.banner.life -= dt; if (g.banner.life <= 0) g.banner = null; }
  }

  // ---------------------------------------------------------------- classic mode
  function classicParams(w) {
    const flightSize = w >= 5 ? 3 : 2, total = 12;
    return {
      flightSize, total,
      flights: total / flightSize,
      quota: Math.min(10, 7 + Math.floor((w - 1) / 3)),
      flightTime: Math.max(4.2, 8.5 - w * 0.4),
      speedMul: Math.min(2.1, 1 + (w - 1) * 0.08),
    };
  }
  function resetRun(mode) {
    Object.assign(g, {
      mode, state: 'playing', score: 0, combo: 0, bestCombo: 0, shots: 0, hits: 0, golden: 0,
      ducks: [], particles: [], popups: [], banner: null,
    });
  }
  function startClassic() {
    resetRun('classic');
    g.wave = 1;
    startWave();
  }
  function startWave() {
    g.p = classicParams(g.wave);
    g.tally = Array(g.p.total).fill('pending');
    g.flightIndex = 0; g.shells = 0;
    g.phase = 'intro'; g.phaseT = 2.2;
    palTarget = Math.floor((g.wave - 1) / 2) % PALS.length;
    banner(`Wave ${g.wave}`, `Hit ${g.p.quota} of ${g.p.total}`, 2.2);
  }
  function launchFlight() {
    const p = g.p;
    g.shells = p.flightSize + 1;
    g.flightT = g.flightMax = p.flightTime;
    g.fled = false;
    g.phase = 'flight';
    const lane = (W - 300) / p.flightSize;
    for (let i = 0; i < p.flightSize; i++) {
      g.ducks.push(new Duck(pickType(g.wave), {
        idx: g.flightIndex * p.flightSize + i,
        speedMul: p.speedMul,
        x: 150 + lane * i + rand(20, lane - 20),
      }));
    }
    Sfx.quack();
  }
  function updateClassic(dt) {
    if (g.phase === 'intro' || g.phase === 'between') {
      g.phaseT -= dt;
      if (g.phaseT <= 0) launchFlight();
    } else if (g.phase === 'flight') {
      g.flightT -= dt;
      const flying = g.ducks.filter(d => d.state === 'fly');
      if (g.flightT <= 0 && flying.length && !g.fled) {
        g.fled = true;
        flying.forEach(d => d.flee());
        popup(W / 2, 250, flying.length > 1 ? 'They got away!' : 'Got away!', '#ffd0d0', 34, 1.3);
        Sfx.escape();
      }
      if (g.ducks.length === 0) {
        g.flightIndex++;
        if (g.flightIndex >= g.p.flights) endWave();
        else { g.phase = 'between'; g.phaseT = 0.8; }
      }
    } else if (g.phase === 'clear') {
      g.phaseT -= dt;
      if (g.phaseT <= 0) { g.wave++; startWave(); }
    } else if (g.phase === 'fail') {
      g.phaseT -= dt;
      if (g.phaseT <= 0) gameOver();
    }
  }
  function endWave() {
    const hit = g.tally.filter(s => s === 'hit').length;
    if (hit >= g.p.quota) {
      g.phase = 'clear'; g.phaseT = 2.6;
      if (hit === g.p.total) {
        const bonus = 5000 + g.wave * 1000;
        g.score += bonus;
        banner('Perfect wave!', `+${fmt(bonus)} bonus`, 2.6, '#ffe58a');
        Sfx.perfect();
        for (let i = 0; i < 40; i++) spark(rand(300, 980), rand(200, 420), i % 2 ? '#ffd447' : '#ffffff', 1.2);
      } else {
        banner('Wave clear', `${hit} of ${g.p.total} down`, 2.6, '#c8ffe4');
        Sfx.clear();
      }
    } else {
      g.phase = 'fail'; g.phaseT = 2.4;
      banner('Out of luck', `Needed ${g.p.quota}, hit ${hit}`, 2.4, '#ffd0d0');
      Sfx.over();
    }
  }

  // ---------------------------------------------------------------- time attack mode
  function startAttack() {
    resetRun('attack');
    Object.assign(g, { timeLeft: 60, elapsed: 0, mag: MAG_SIZE, reloadT: 0, spawnT: 0.3, lastTick: 99, phase: 'intro', phaseT: 1.8 });
    palTarget = 0;
    banner('Time Attack', '60 seconds. Make them count.', 1.8);
  }
  function startReload() {
    if (g.reloadT > 0 || g.mag === MAG_SIZE) return;
    g.reloadT = RELOAD_TIME;
    Sfx.reload();
  }
  function updateAttack(dt) {
    if (g.phase === 'intro') {
      g.phaseT -= dt;
      if (g.phaseT <= 0) g.phase = 'run';
      return;
    }
    if (g.phase === 'over') {
      g.phaseT -= dt;
      if (g.phaseT <= 0) gameOver();
      return;
    }
    g.timeLeft -= dt; g.elapsed += dt;
    palTarget = Math.floor(g.elapsed / 15) % PALS.length;
    const sec = Math.ceil(g.timeLeft);
    if (sec <= 5 && sec < g.lastTick && sec > 0) Sfx.tick();
    g.lastTick = sec;
    if (g.reloadT > 0) {
      g.reloadT -= dt;
      if (g.reloadT <= 0) { g.reloadT = 0; g.mag = MAG_SIZE; }
    }
    g.spawnT -= dt;
    const live = g.ducks.filter(d => d.state === 'fly').length;
    const maxLive = Math.min(6, 2 + Math.floor(g.elapsed / 14));
    if (g.spawnT <= 0 && live < maxLive) {
      const level = 1 + Math.floor(g.elapsed / 10);
      g.ducks.push(new Duck(pickType(level), { speedMul: 1 + Math.min(0.7, g.elapsed / 80), life: rand(4, 6.5) }));
      g.spawnT = rand(0.35, 0.95);
      if (Math.random() < 0.4) Sfx.quack();
    }
    if (g.timeLeft <= 0) {
      g.timeLeft = 0;
      g.ducks.forEach(d => d.flee());
      g.phase = 'over'; g.phaseT = 2.2;
      banner('Time!', `${g.hits} ducks down`, 2.2);
      Sfx.over();
    }
  }

  // ---------------------------------------------------------------- shooting
  function shoot(x, y) {
    if (g.state !== 'playing') return;
    if (g.mode === 'classic') {
      if (g.phase !== 'flight') return;
      if (g.shells <= 0) { Sfx.empty(); return; }
      g.shells--;
    } else {
      if (g.phase !== 'run') return;
      if (g.reloadT > 0) { Sfx.empty(); return; }
      if (g.mag <= 0) { Sfx.empty(); startReload(); return; }
      g.mag--;
    }
    g.shots++;
    Sfx.shot();
    fx.recoil = 1; fx.shake = Math.max(fx.shake, 7); fx.flash = 0.06;
    ring(x, y);

    const struck = g.ducks.filter(d => d.alive && d.hits(x, y));
    if (struck.length) {
      struck.forEach(hitDuck);
      if (struck.length > 1) {
        const bonus = 1000 * (struck.length - 1);
        g.score += bonus;
        popup(x, y - 90, `${struck.length === 2 ? 'Double' : 'Triple'}! +${fmt(bonus)}`, '#7ef0c0', 30, 1.4);
      }
    } else {
      if (g.combo >= 3) popup(x, y - 30, 'Combo lost', 'rgba(255,255,255,0.75)', 20, 0.8);
      g.combo = 0;
    }

    if (g.mode === 'classic' && g.shells === 0) {
      // out of shells: remaining ducks bolt shortly after
      g.flightT = Math.min(g.flightT, 0.6);
    }
    if (g.mode === 'attack' && g.mag === 0) startReload();
  }
  function hitDuck(d) {
    d.shot();
    g.hits++; g.combo++;
    g.bestCombo = Math.max(g.bestCombo, g.combo);
    const mult = comboMult();
    const pts = d.t.points * mult;
    g.score += pts;
    popup(d.x, d.y - 46, `+${fmt(pts)}`, d.t.gold ? '#ffe58a' : '#ffffff', d.t.gold ? 34 : 28);
    if (mult > 1) popup(d.x, d.y - 16, `x${mult} combo`, '#ffb36b', 19, 0.9);
    feathers(d);
    fx.hitMarker = 0.28;
    Sfx.hit();
    if (d.t.gold) {
      g.golden++;
      Sfx.golden();
      for (let i = 0; i < 24; i++) spark(d.x, d.y, i % 2 ? '#ffd447' : '#fff6cf', 0.9);
      if (g.mode === 'attack') { g.timeLeft += 3; popup(d.x, d.y - 80, '+3s', '#7ef0c0', 30, 1.2); }
    }
    if (g.mode === 'classic' && d.idx >= 0) g.tally[d.idx] = 'hit';
  }

  // ---------------------------------------------------------------- attract mode (menu background)
  function updateAttract(dt) {
    g.attractT -= dt;
    palTarget = Math.floor(g.time / 10) % PALS.length;
    if (g.attractT <= 0 && g.ducks.filter(d => d.state === 'fly').length < 3) {
      g.ducks.push(new Duck(pickType(4), { life: rand(4, 7) }));
      g.attractT = rand(1, 2.4);
    }
  }

  // ---------------------------------------------------------------- update loop
  function update(dt) {
    g.time += dt;
    const k = Math.min(1, dt * 0.9);
    const tgt = PALS[palTarget];
    for (const key in pal) {
      if (Array.isArray(pal[key])) for (let i = 0; i < 3; i++) pal[key][i] += (tgt[key][i] - pal[key][i]) * k;
      else pal[key] += (tgt[key] - pal[key]) * k;
    }
    for (const c of clouds) {
      c.x += c.v * dt;
      if (c.x - 200 * c.s > viewR + 50) c.x = viewL - 220 * c.s;
    }
    if (g.state === 'playing') {
      if (g.mode === 'classic') updateClassic(dt); else updateAttack(dt);
    } else if (g.state === 'menu' || g.state === 'gameover') {
      updateAttract(dt);
    }
    for (const d of g.ducks) d.update(dt);
    for (const d of g.ducks) {
      if (d.dead && d.escaped && g.state === 'playing' && g.mode === 'classic' && d.idx >= 0 && g.tally[d.idx] === 'pending') g.tally[d.idx] = 'miss';
    }
    g.ducks = g.ducks.filter(d => !d.dead);
    updateParticles(dt);
    fx.shake = Math.max(0, fx.shake - dt * 40);
    fx.recoil = Math.max(0, fx.recoil - dt * 6);
    fx.hitMarker = Math.max(0, fx.hitMarker - dt);
    fx.flash = Math.max(0, fx.flash - dt);
  }

  // ---------------------------------------------------------------- scenery
  const clouds = Array.from({ length: 7 }, (_, i) => ({
    x: rand(-300, W + 300), y: rand(50, 300), s: rand(0.6, 1.3), v: rand(6, 18),
    puffs: Array.from({ length: 5 }, (_, j) => ({ dx: (j - 2) * 42 + rand(-10, 10), dy: -Math.abs(2 - j) * 10 + rand(-6, 4), r: rand(30, 48) - Math.abs(2 - j) * 6 })),
    a: 0.55 + (i % 3) * 0.12,
  }));
  const ridge = (x, base, a1, f1, a2, f2, a3, f3) =>
    base + Math.sin(x * f1 + 1.3) * a1 + Math.sin(x * f2 + 4.1) * a2 + Math.sin(x * f3 + 0.7) * a3;
  const farY = x => ridge(x, 440, 44, 0.004, 22, 0.011, 8, 0.031);
  const hillY = x => ridge(x, 545, 22, 0.0063, 12, 0.017, 4, 0.045);

  function drawSky() {
    const sky = ctx.createLinearGradient(0, viewT, 0, 600);
    sky.addColorStop(0, C(pal.skyTop)); sky.addColorStop(0.55, C(pal.skyMid)); sky.addColorStop(1, C(pal.skyLow));
    ctx.fillStyle = sky;
    ctx.fillRect(viewL - 2, viewT - 2, viewR - viewL + 4, viewB - viewT + 4);
    if (pal.stars > 0.02) {
      ctx.fillStyle = `rgba(255,255,255,${pal.stars * 0.85})`;
      for (let i = 0; i < 90; i++) {
        const x = viewL + hash(i) * (viewR - viewL), y = viewT + hash(i + 99) * (420 - viewT);
        const tw = 0.6 + Math.sin(g.time * 2 + i) * 0.4;
        ctx.globalAlpha = tw;
        ctx.fillRect(x, y, 2, 2);
      }
      ctx.globalAlpha = 1;
    }
    const sx = 1000, sy = pal.sunY;
    const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, 260);
    glow.addColorStop(0, C(pal.sun, 0.75)); glow.addColorStop(0.25, C(pal.sun, 0.3)); glow.addColorStop(1, C(pal.sun, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(sx - 260, sy - 260, 520, 520);
    ctx.fillStyle = C(pal.sun);
    ctx.beginPath(); ctx.arc(sx, sy, 44, 0, TAU); ctx.fill();
    for (const c of clouds) {
      ctx.fillStyle = C(pal.cloud, c.a);
      ctx.beginPath();
      for (const p of c.puffs) { ctx.moveTo(c.x + p.dx * c.s + p.r * c.s, c.y + p.dy * c.s); ctx.arc(c.x + p.dx * c.s, c.y + p.dy * c.s, p.r * c.s, 0, TAU); }
      ctx.fill();
    }
  }
  function drawRidge(fn, color, bottom) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(viewL - 10, bottom);
    for (let x = viewL - 10; x <= viewR + 20; x += 14) ctx.lineTo(x, fn(x));
    ctx.lineTo(viewR + 20, bottom);
    ctx.closePath(); ctx.fill();
  }
  function drawHills() {
    drawRidge(farY, C(pal.far), 640);
    const haze = ctx.createLinearGradient(0, 380, 0, 560);
    haze.addColorStop(0, C(pal.skyLow, 0)); haze.addColorStop(1, C(pal.skyLow, 0.35));
    ctx.fillStyle = haze; ctx.fillRect(viewL, 380, viewR - viewL, 180);
    drawRidge(hillY, C(pal.hill), 660);
    // trees on the near hills
    ctx.fillStyle = C(pal.tree);
    const step = 64;
    for (let i = Math.floor(viewL / step) - 1; i <= Math.ceil(viewR / step) + 1; i++) {
      if (hash(i * 3.7) > 0.55) continue;
      const x = i * step + hash(i) * 40, base = hillY(x) + 6, h = 34 + hash(i + 11) * 46;
      ctx.beginPath();
      if (hash(i + 5) < 0.35) {
        ctx.arc(x, base - h * 0.62, h * 0.36, 0, TAU);
        ctx.rect(x - 2.5, base - h * 0.4, 5, h * 0.4);
      } else {
        ctx.moveTo(x, base - h);
        ctx.lineTo(x + h * 0.28, base - h * 0.35); ctx.lineTo(x + h * 0.16, base - h * 0.35);
        ctx.lineTo(x + h * 0.34, base); ctx.lineTo(x - h * 0.34, base);
        ctx.lineTo(x - h * 0.16, base - h * 0.35); ctx.lineTo(x - h * 0.28, base - h * 0.35);
        ctx.closePath();
      }
      ctx.fill();
    }
    // lake glint strip
    const lake = ctx.createLinearGradient(0, 590, 0, 640);
    lake.addColorStop(0, C(pal.skyLow, 0.75)); lake.addColorStop(1, C(pal.skyMid, 0.55));
    ctx.fillStyle = lake;
    ctx.fillRect(viewL, 596, viewR - viewL, 44);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    for (let i = 0; i < 14; i++) {
      const x = viewL + hash(i + 40) * (viewR - viewL), w = 20 + hash(i + 70) * 60;
      ctx.fillRect(x + Math.sin(g.time * 0.8 + i) * 8, 604 + hash(i + 3) * 28, w, 2);
    }
  }
  function grassRow(baseY, stepW, hMin, hMax, seed, colA, colB, width) {
    const grad = ctx.createLinearGradient(0, baseY - hMax, 0, baseY);
    grad.addColorStop(0, colB); grad.addColorStop(1, colA);
    ctx.strokeStyle = grad; ctx.lineWidth = width; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = Math.floor(viewL / stepW) - 1; i <= Math.ceil(viewR / stepW) + 1; i++) {
      const x = i * stepW + hash(i * 3.1 + seed) * stepW;
      const h = hMin + hash(i * 7.7 + seed) * (hMax - hMin);
      const sway = Math.sin(g.time * 1.7 + x * 0.013 + seed) * 7 * (h / 80);
      ctx.moveTo(x, baseY);
      ctx.quadraticCurveTo(x + sway * 0.3, baseY - h * 0.6, x + sway, baseY - h);
    }
    ctx.stroke();
  }
  function drawForeground() {
    const ground = ctx.createLinearGradient(0, GROUND_Y, 0, Math.max(viewB, H));
    ground.addColorStop(0, C(pal.groundTop)); ground.addColorStop(1, C(pal.groundBot));
    ctx.fillStyle = ground;
    ctx.fillRect(viewL - 2, GROUND_Y, viewR - viewL + 4, viewB - GROUND_Y + 4);
    grassRow(GROUND_Y + 4, 7, 24, 68, 1, C(pal.grass), C(pal.grassTip), 3);
    // cattails
    for (let i = Math.floor(viewL / 48); i <= Math.ceil(viewR / 48); i++) {
      if (hash(i * 9.1) < 0.72) continue;
      const x = i * 48 + hash(i) * 30, h = 80 + hash(i + 2) * 50;
      const sway = Math.sin(g.time * 1.4 + x * 0.01) * 5;
      ctx.strokeStyle = C(pal.grass); ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(x, GROUND_Y + 10); ctx.quadraticCurveTo(x + sway * 0.4, GROUND_Y - h * 0.5, x + sway, GROUND_Y - h); ctx.stroke();
      ctx.fillStyle = '#6b4325';
      ctx.beginPath(); ctx.ellipse(x + sway * 0.95, GROUND_Y - h + 16, 5, 15, sway * 0.02, 0, TAU); ctx.fill();
    }
    grassRow(H - 14, 10, 40, 105, 2, C(pal.groundBot), C(pal.grass), 4);
  }

  // ---------------------------------------------------------------- duck drawing
  function wing(px, py, a, color, accent) {
    ctx.save();
    ctx.translate(px, py); ctx.rotate(a);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(8, 2);
    ctx.quadraticCurveTo(-8, -15, -42, -6);
    ctx.quadraticCurveTo(-30, 4, -16, 7);
    ctx.quadraticCurveTo(-4, 9, 8, 2);
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(-13, 1);
    ctx.quadraticCurveTo(-22, -6, -31, -4);
    ctx.lineTo(-29, 2);
    ctx.quadraticCurveTo(-21, 1, -14, 5);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  function drawDuck(d) {
    const t = d.t;
    ctx.save();
    ctx.translate(d.x, d.y);
    if (t.gold) {
      const glow = ctx.createRadialGradient(0, -6, 0, 0, -6, 70 * d.s);
      glow.addColorStop(0, 'rgba(255,225,110,0.55)'); glow.addColorStop(1, 'rgba(255,225,110,0)');
      ctx.fillStyle = glow; ctx.fillRect(-75, -80, 150, 150);
    }
    let rot;
    if (d.state === 'fall') rot = d.rot;
    else if (d.state === 'hit') rot = Math.sin(g.time * 70) * 0.07;
    else rot = clamp(d.vy / d.speed, -1, 1) * 0.35 * Math.sign(d.face || 1);
    ctx.rotate(rot);
    let fx_ = d.face;
    if (Math.abs(fx_) < 0.08) fx_ = fx_ < 0 ? -0.08 : 0.08;
    ctx.scale(fx_ * d.s, d.s);
    const flapA = d.state === 'hit' ? 1.25 : d.state === 'fall' ? 1.4 + Math.sin(g.time * 30) * 0.25 : 0.25 + Math.sin(d.flap) * 1.05;

    wing(-2, -8, flapA * 0.85 + 0.2, shade(t.wing, 0.72), shade(t.accent, 0.75));
    // tail
    ctx.fillStyle = t.wing;
    ctx.beginPath();
    ctx.moveTo(-24, -5); ctx.lineTo(-45, -13); ctx.lineTo(-40, 0); ctx.lineTo(-45, 9); ctx.lineTo(-24, 7);
    ctx.closePath(); ctx.fill();
    // body + belly
    ctx.fillStyle = t.body;
    ctx.beginPath(); ctx.ellipse(0, 0, 30, 17, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = t.belly;
    ctx.beginPath(); ctx.ellipse(4, 7, 21, 9, 0, 0, TAU); ctx.fill();
    // neck + head
    ctx.fillStyle = t.head;
    ctx.beginPath(); ctx.ellipse(20, -10, 9, 12, 0.5, 0, TAU); ctx.fill();
    if (t.collar) {
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.beginPath(); ctx.ellipse(17, -3, 3, 7.5, 0.6, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = t.head;
    ctx.beginPath(); ctx.arc(27, -19, 11.5, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(23.5, -23, 5, 0, TAU); ctx.fill();
    // beak
    ctx.fillStyle = t.beak;
    ctx.beginPath();
    ctx.moveTo(35, -22);
    ctx.quadraticCurveTo(50, -21, 53, -15);
    ctx.quadraticCurveTo(46, -11.5, 35, -14);
    ctx.closePath(); ctx.fill();
    // eye
    if (d.state === 'hit' || d.state === 'fall') {
      ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 2; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(27.5, -23.5); ctx.lineTo(32.5, -18.5);
      ctx.moveTo(32.5, -23.5); ctx.lineTo(27.5, -18.5);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(30, -21, 3.8, 0, TAU); ctx.fill();
      ctx.fillStyle = '#141414';
      ctx.beginPath(); ctx.arc(31, -21, 2.1, 0, TAU); ctx.fill();
    }
    wing(-4, -6, flapA, t.wing, t.accent);
    ctx.restore();
  }

  // ---------------------------------------------------------------- effects drawing
  function drawParticles() {
    for (const p of g.particles) {
      const a = clamp(p.life / p.max, 0, 1);
      if (p.k === 'feather') {
        ctx.save(); ctx.globalAlpha = Math.min(1, a * 1.6);
        ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.ellipse(0, 0, p.size, p.size * 0.36, 0, 0, TAU); ctx.fill();
        ctx.restore();
      } else if (p.k === 'spark') {
        ctx.globalAlpha = a; ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * a + 0.5, 0, TAU); ctx.fill();
        ctx.globalAlpha = 1;
      } else if (p.k === 'ring') {
        const r = p.r0 + (p.r1 - p.r0) * (1 - a);
        ctx.globalAlpha = a; ctx.strokeStyle = p.color; ctx.lineWidth = 3 * a + 0.5;
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (p.k === 'blade') {
        ctx.save(); ctx.globalAlpha = a;
        ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.strokeStyle = C(pal.grassTip); ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(-p.size, 0); ctx.lineTo(p.size, 0); ctx.stroke();
        ctx.restore();
      }
    }
  }
  const FONT = '"Fredoka", system-ui, sans-serif';
  function text(str, x, y, size, color, align = 'center', weight = 600) {
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.textAlign = align; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillText(str, x, y + Math.max(2, size * 0.06));
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
  }
  function drawPopups() {
    for (const p of g.popups) {
      const a = clamp(p.life / p.max * 1.8, 0, 1);
      const pop = 1 + Math.max(0, (p.life - p.max + 0.15) / 0.15) * 0.35;
      ctx.globalAlpha = a;
      text(p.text, p.x, p.y, p.size * pop, p.color, 'center', 700);
      ctx.globalAlpha = 1;
    }
  }
  function drawBanner() {
    const b = g.banner;
    if (!b) return;
    const el = b.max - b.life;
    const inT = clamp(el / 0.35, 0, 1), outT = clamp(b.life / 0.35, 0, 1);
    const ease = 1 - (1 - inT) ** 3;
    ctx.save();
    ctx.globalAlpha = Math.min(ease, outT);
    ctx.translate(W / 2, 290);
    ctx.scale(0.8 + ease * 0.2, 0.8 + ease * 0.2);
    ctx.fillStyle = 'rgba(10,16,34,0.45)';
    roundRect(-330, -70, 660, b.sub ? 140 : 100, 30); ctx.fill();
    text(b.title, 0, b.sub ? -18 : -20, 64, b.color, 'center', 700);
    if (b.sub) text(b.sub, 0, 38, 26, 'rgba(255,255,255,0.88)', 'center', 500);
    ctx.restore();
  }
  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); return; }
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function panel(x, y, w, h) {
    ctx.fillStyle = 'rgba(12,18,36,0.5)';
    roundRect(x, y, w, h, 18); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 1.5; ctx.stroke();
  }

  // ---------------------------------------------------------------- HUD
  function shellIcon(x, y, full) {
    ctx.fillStyle = full ? '#e2483d' : 'rgba(255,255,255,0.16)';
    roundRect(x - 7, y - 17, 14, 24, 4); ctx.fill();
    ctx.fillStyle = full ? '#e8b64c' : 'rgba(255,255,255,0.1)';
    roundRect(x - 7.5, y + 5, 15, 9, 2); ctx.fill();
  }
  function bulletIcon(x, y, full) {
    ctx.fillStyle = full ? '#f2c14e' : 'rgba(255,255,255,0.16)';
    ctx.beginPath();
    ctx.moveTo(x - 5, y + 13); ctx.lineTo(x - 5, y - 6); ctx.quadraticCurveTo(x, y - 20, x + 5, y - 6); ctx.lineTo(x + 5, y + 13);
    ctx.closePath(); ctx.fill();
    if (full) { ctx.fillStyle = '#b8862b'; ctx.fillRect(x - 5, y + 8, 10, 5); }
  }
  function tallyIcon(x, y, state, pulse) {
    ctx.save(); ctx.translate(x, y);
    const col = state === 'hit' ? '#ffd447' : state === 'miss' ? 'rgba(255,255,255,0.2)' : pulse ? `rgba(255,255,255,${0.55 + Math.sin(g.time * 8) * 0.3})` : 'rgba(255,255,255,0.5)';
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.ellipse(-2, 3, 10, 6.5, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(7, -5, 5, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.moveTo(11, -6.5); ctx.lineTo(17, -4); ctx.lineTo(11, -2.5); ctx.fill();
    if (state === 'miss') {
      ctx.strokeStyle = '#ff6b6b'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-9, -8); ctx.lineTo(9, 10); ctx.stroke();
    }
    ctx.restore();
  }
  function drawHUD() {
    const L = viewL + 20, T = viewT + 16, B = viewB - 16;

    // score
    panel(L, T, 250, 82);
    text('Score', L + 20, T + 22, 16, 'rgba(255,255,255,0.7)', 'left', 500);
    text(fmt(g.score), L + 20, T + 54, 34, '#ffffff', 'left', 700);
    const best = Math.max(saved.best[g.mode] || 0, g.score);
    text(`Best ${fmt(best)}`, L + 230, T + 22, 14, 'rgba(255,212,71,0.9)', 'right', 500);
    if (g.combo >= 2) {
      const m = comboMult();
      ctx.fillStyle = m > 1 ? 'rgba(255,159,28,0.85)' : 'rgba(12,18,36,0.5)';
      roundRect(L, T + 92, 170, 34, 17); ctx.fill();
      text(`${g.combo} streak${m > 1 ? ` · x${m}` : ''}`, L + 85, T + 109, 17, '#fff', 'center', 600);
    }

    // top centre: wave or clock
    if (g.mode === 'classic') {
      text(`Wave ${g.wave}`, W / 2, T + 24, 28, '#ffffff', 'center', 700);
      if (g.phase === 'flight') {
        const f = clamp(g.flightT / g.flightMax, 0, 1);
        ctx.fillStyle = 'rgba(12,18,36,0.45)'; roundRect(W / 2 - 110, T + 48, 220, 10, 5); ctx.fill();
        ctx.fillStyle = f > 0.3 ? '#7ef0c0' : '#ff8f6b';
        roundRect(W / 2 - 110, T + 48, 220 * f, 10, 5); ctx.fill();
      }
    } else {
      const tl = Math.max(0, g.timeLeft);
      const low = tl <= 10;
      const s = `${Math.floor(tl / 60)}:${String(Math.floor(tl % 60)).padStart(2, '0')}`;
      const pulse = low ? 1 + Math.max(0, Math.sin(g.time * 10)) * 0.08 : 1;
      text(s, W / 2, T + 32, 46 * pulse, low ? '#ff8f6b' : '#ffffff', 'center', 700);
    }

    // bottom left: ammo
    if (g.mode === 'classic') {
      const n = g.p ? g.p.flightSize + 1 : 3;
      const w = 40 + n * 26 + 70;
      panel(L, B - 64, w, 64);
      text('Shells', L + 18, B - 32, 16, 'rgba(255,255,255,0.75)', 'left', 500);
      for (let i = 0; i < n; i++) shellIcon(L + 92 + i * 26, B - 34, i < g.shells);
    } else {
      panel(L, B - 64, 270, 64);
      for (let i = 0; i < MAG_SIZE; i++) bulletIcon(L + 26 + i * 22, B - 32, i < g.mag && g.reloadT <= 0);
      if (g.reloadT > 0) {
        const f = 1 - g.reloadT / RELOAD_TIME;
        ctx.fillStyle = 'rgba(255,255,255,0.15)'; roundRect(L + 160, B - 38, 92, 10, 5); ctx.fill();
        ctx.fillStyle = '#f2c14e'; roundRect(L + 160, B - 38, 92 * f, 10, 5); ctx.fill();
        text('Reloading', L + 206, B - 50, 13, 'rgba(255,255,255,0.8)', 'center', 500);
      } else {
        text(g.mag === 0 ? 'Reload!' : 'R to reload', L + 206, B - 32, 15, g.mag === 0 ? '#ff8f6b' : 'rgba(255,255,255,0.6)', 'center', 500);
      }
    }

    // bottom centre: tally (classic) / stats (attack)
    if (g.mode === 'classic' && g.p) {
      const n = g.p.total, gap = 34, w = n * gap + 40;
      const x0 = W / 2 - w / 2;
      panel(x0, B - 64, w, 64);
      const hit = g.tally.filter(s => s === 'hit').length;
      const curFrom = g.flightIndex * g.p.flightSize, curTo = curFrom + g.p.flightSize;
      for (let i = 0; i < n; i++) {
        tallyIcon(x0 + 24 + i * gap, B - 38, g.tally[i], g.phase === 'flight' && i >= curFrom && i < curTo);
      }
      const ok = hit >= g.p.quota;
      text(`${hit} / ${g.p.quota} needed`, W / 2, B - 13, 14, ok ? '#7ef0c0' : 'rgba(255,255,255,0.75)', 'center', 500);
      // quota marker
      const qx = x0 + 24 + (g.p.quota - 0.5) * gap - 2;
      ctx.fillStyle = ok ? '#7ef0c0' : 'rgba(255,255,255,0.5)';
      ctx.fillRect(qx, B - 56, 2, 32);
    } else if (g.mode === 'attack') {
      const acc = g.shots ? Math.round(g.hits / g.shots * 100) : 0;
      panel(W / 2 - 150, B - 64, 300, 64);
      text(`${g.hits} down`, W / 2 - 70, B - 32, 22, '#fff', 'center', 600);
      text(`${acc}% accuracy`, W / 2 + 70, B - 32, 18, 'rgba(255,255,255,0.75)', 'center', 500);
    }
  }

  function drawCrosshair() {
    if (!pointer.seen) return;
    const k = 1 + fx.recoil * 0.5;
    ctx.save();
    ctx.translate(pointer.x, pointer.y);
    ctx.lineCap = 'round';
    for (const [col, lw] of [['rgba(0,0,0,0.45)', 5], ['#ffffff', 2.5]]) {
      ctx.strokeStyle = col; ctx.lineWidth = lw;
      ctx.beginPath(); ctx.arc(0, 0, 20 * k, 0, TAU); ctx.stroke();
      ctx.beginPath();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        ctx.moveTo(dx * 10 * k, dy * 10 * k); ctx.lineTo(dx * 29 * k, dy * 29 * k);
      }
      ctx.stroke();
    }
    ctx.fillStyle = '#ff5a4e';
    ctx.beginPath(); ctx.arc(0, 0, 2.6, 0, TAU); ctx.fill();
    if (fx.hitMarker > 0) {
      const a = fx.hitMarker / 0.28;
      ctx.globalAlpha = a; ctx.strokeStyle = '#ff5a4e'; ctx.lineWidth = 3.5;
      ctx.rotate(Math.PI / 4);
      ctx.beginPath();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        ctx.moveTo(dx * 8, dy * 8); ctx.lineTo(dx * (17 + (1 - a) * 6), dy * (17 + (1 - a) * 6));
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------- render
  function render() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const sx = fx.shake ? rand(-fx.shake, fx.shake) * 0.5 : 0, sy = fx.shake ? rand(-fx.shake, fx.shake) * 0.5 : 0;
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * (offX + sx * scale), dpr * (offY + sy * scale));
    drawSky();
    drawHills();
    for (const d of g.ducks) drawDuck(d);
    drawForeground();
    drawParticles();
    drawPopups();
    if (fx.flash > 0) {
      ctx.fillStyle = `rgba(255,250,230,${fx.flash * 2})`;
      ctx.fillRect(viewL, viewT, viewR - viewL, viewB - viewT);
    }
    if (g.state === 'playing' || g.state === 'paused') drawHUD();
    drawBanner();
    if (g.state === 'playing') drawCrosshair();
  }

  let last = performance.now();
  function frame(now) {
    const dt = clamp((now - last) / 1000, 0, 0.05);
    last = now;
    if (g.state !== 'paused') update(dt);
    render();
    requestAnimationFrame(frame);
  }

  // ---------------------------------------------------------------- UI wiring
  const $ = id => document.getElementById(id);
  const ui = {
    menu: $('menu'), pause: $('pause'), over: $('gameover'),
    hudBtns: $('hud-buttons'), reload: $('btn-reload'), mute: $('btn-mute'),
  };
  function show(el) { for (const o of [ui.menu, ui.pause, ui.over]) o.classList.toggle('hidden', o !== el); }
  function setIngame(on) {
    document.body.classList.toggle('ingame', on);
    ui.hudBtns.classList.toggle('hidden', !on);
    ui.reload.classList.toggle('hidden', !(on && g.mode === 'attack'));
  }
  function refreshBest() {
    $('best-classic').textContent = fmt(saved.best.classic || 0);
    $('best-attack').textContent = fmt(saved.best.attack || 0);
  }
  function syncMute() { ui.mute.classList.toggle('muted', !!saved.muted); }

  function start(mode) {
    Sfx.init();
    show(null);
    if (mode === 'classic') startClassic(); else startAttack();
    setIngame(true);
  }
  function pause() {
    if (g.state !== 'playing') return;
    g.state = 'paused';
    show(ui.pause);
    setIngame(false);
    $('btn-resume').focus();
  }
  function resume() {
    if (g.state !== 'paused') return;
    g.state = 'playing';
    show(null);
    setIngame(true);
    last = performance.now();
  }
  function toMenu() {
    g.state = 'menu';
    g.ducks = []; g.banner = null; g.popups = [];
    setIngame(false);
    refreshBest();
    show(ui.menu);
  }
  function gameOver() {
    g.state = 'gameover';
    setIngame(false);
    const prev = saved.best[g.mode] || 0;
    const isBest = g.score > prev;
    if (isBest) { saved.best[g.mode] = g.score; persist(); }
    $('go-title').textContent = g.mode === 'classic' ? 'Game over' : 'Time’s up';
    $('go-sub').textContent = g.mode === 'classic' ? `You made it to wave ${g.wave}.` : 'Time Attack complete.';
    $('go-score').textContent = fmt(g.score);
    $('go-newbest').classList.toggle('hidden', !isBest || g.score === 0);
    const acc = g.shots ? Math.round(g.hits / g.shots * 100) : 0;
    const stats = [
      ['Ducks down', g.hits],
      ['Accuracy', `${acc}%`],
      ['Best streak', g.bestCombo],
      [g.mode === 'classic' ? 'Wave reached' : 'Golden ducks', g.mode === 'classic' ? g.wave : g.golden],
    ];
    const dl = $('go-stats');
    dl.replaceChildren(...stats.map(([k, v]) => {
      const div = document.createElement('div');
      const dt = document.createElement('dt'); dt.textContent = k;
      const dd = document.createElement('dd'); dd.textContent = String(v);
      div.append(dt, dd);
      return div;
    }));
    refreshBest();
    show(ui.over);
    $('btn-again').focus();
  }

  document.querySelectorAll('.mode').forEach(b => b.addEventListener('click', () => start(b.dataset.mode)));
  $('btn-resume').addEventListener('click', resume);
  $('btn-quit').addEventListener('click', toMenu);
  $('btn-again').addEventListener('click', () => start(g.mode));
  $('btn-menu').addEventListener('click', toMenu);
  $('btn-pause').addEventListener('click', pause);
  ui.reload.addEventListener('click', () => { if (g.state === 'playing' && g.mode === 'attack' && g.phase === 'run') startReload(); });
  ui.mute.addEventListener('click', () => { Sfx.init(); Sfx.setMuted(!saved.muted); syncMute(); });

  // legend of duck types on the menu
  $('legend').replaceChildren(...Object.values(DUCKS).map(t => {
    const s = document.createElement('span');
    const i = document.createElement('i'); i.style.background = t.head;
    s.append(i, `${t.name} ${fmt(t.points)}`);
    return s;
  }));

  const toWorld = e => ({ x: (e.clientX - offX) / scale, y: (e.clientY - offY) / scale });
  window.addEventListener('pointermove', e => {
    const p = toWorld(e);
    pointer.x = p.x; pointer.y = p.y; pointer.seen = e.pointerType !== 'touch';
  });
  canvas.addEventListener('pointerdown', e => {
    e.preventDefault();
    Sfx.init();
    const p = toWorld(e);
    pointer.x = p.x; pointer.y = p.y;
    pointer.seen = e.pointerType !== 'touch';
    if (e.button === 2) { if (g.mode === 'attack' && g.phase === 'run' && g.state === 'playing') startReload(); return; }
    if (e.button === 0) shoot(p.x, p.y);
  });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  window.addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if (k === 'p' || k === 'escape') { if (g.state === 'playing') pause(); else if (g.state === 'paused') resume(); }
    else if (k === 'm') { Sfx.init(); Sfx.setMuted(!saved.muted); syncMute(); }
    else if (k === 'r' && g.state === 'playing' && g.mode === 'attack' && g.phase === 'run') startReload();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  window.addEventListener('blur', pause);

  refreshBest();
  syncMute();
  requestAnimationFrame(frame);

  // small hook for automated testing / tinkering in the console
  window.weccoHunt = { state: g, shoot, start };
}
