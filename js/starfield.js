/**
 * starfield.js — Layer 0: cielo estrellado ASCII en profundidad + ondas
 * atmosféricas + pulso dorado de la pantalla de inicio.
 * --------------------------------------------------------------------------
 *  · 3 capas de paralaje (far / mid / near) con glifos · . + * ✦
 *  · Estrellas en coordenadas normalizadas (u, v) generadas con PRNG
 *    determinista → el cielo es idéntico tras cada resize y no se realoca.
 *  · Reactividad: bass → respiración radial, highs → titileo,
 *    energy → velocidad de deriva, beatPulse → destello dorado + ondas.
 */
import { STARFIELD, PULSE, LAYER } from './config.js?v=5';
import { lerpColor } from './engine.js?v=5';

const TAU = Math.PI * 2;

/** PRNG determinista de 32 bits. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function rnd() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Dibuja un anillo con corrección de aspecto (radio en px CSS).
 * Compartido por las ondas atmosféricas y el pulso dorado.
 */
export function drawRing(engine, layer, cx, cy, rPx, g, color, alpha, glow, wobble, phase, maxPoints) {
  if (rPx <= 0 || alpha <= 0) return;
  const cw = engine.cellW, ch = engine.cellH;
  let steps = Math.ceil((TAU * rPx) / (cw * 0.9));
  if (steps > maxPoints) steps = maxPoints;
  if (steps < 8) steps = 8;
  const inv = TAU / steps;
  for (let k = 0; k < steps; k++) {
    const ang = k * inv;
    const r = wobble > 0 ? rPx + Math.sin(ang * 6 + phase) * wobble * ch : rPx;
    engine.put(layer, cx + (Math.cos(ang) * r) / cw, cy + (Math.sin(ang) * r) / ch, g, color, alpha, glow);
  }
}

/* ======================================================================== */
/*  Starfield                                                               */
/* ======================================================================== */
export class Starfield {
  constructor(engine) {
    this.engine = engine;
    const cfg = STARFIELD;

    this.layers = cfg.layers.map((L, li) => {
      const n = L.max;
      const rnd = mulberry32(cfg.seed + li * 7919);
      const u = new Float32Array(n), v = new Float32Array(n);
      const phase = new Float32Array(n), freq = new Float32Array(n), base = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        u[i] = rnd();
        v[i] = rnd();
        phase[i] = rnd() * TAU;
        freq[i] = L.twinkle[0] + rnd() * (L.twinkle[1] - L.twinkle[0]);
        base[i] = 0.3 + 0.7 * Math.pow(rnd(), 1.8); // mayoría tenues, pocas brillantes
      }
      return {
        cfg: L, n, active: 0, u, v, phase, freq, base,
        glyphs: Int32Array.from(L.glyphs.map((c) => engine.glyph(c))),
        offU: 0, offV: 0,
      };
    });

    this.gFlareH = engine.glyph('-');
    this.gFlareV = engine.glyph('|');
    this.gSpark = engine.glyph('✦');
    this.gStar = engine.glyph('*');
    this.gDot = engine.glyph('·');
    this.gSlash = engine.glyph('/');
    this.gBackslash = engine.glyph('\\');

    // Polvo galáctico sutil (banda diagonal de Vía Láctea dorada/azulada)
    const nDust = 160;
    const rndDust = mulberry32(cfg.seed ^ 0x271828);
    this._dustU = new Float32Array(nDust);
    this._dustV = new Float32Array(nDust);
    this._dustTint = new Float32Array(nDust);
    for (let i = 0; i < nDust; i++) {
      const tBand = rndDust();
      const spread = (rndDust() + rndDust() - 1) * 0.16;
      let u = tBand + spread * 0.65;
      let v = 0.12 + (1 - tBand) * 0.56 + spread;
      u -= Math.floor(u);
      v = Math.max(0.03, Math.min(0.82, v));
      this._dustU[i] = u;
      this._dustV[i] = v;
      this._dustTint[i] = rndDust();
    }

    // Pool fijo de estrellas fugaces (cero asignaciones en runtime)
    const maxMeteors = 3;
    this._mAlive = new Uint8Array(maxMeteors);
    this._mX = new Float32Array(maxMeteors);
    this._mY = new Float32Array(maxMeteors);
    this._mVx = new Float32Array(maxMeteors);
    this._mVy = new Float32Array(maxMeteors);
    this._mAge = new Float32Array(maxMeteors);
    this._mLife = new Float32Array(maxMeteors);
    this._mCursor = 0;
    this._nextMeteorAt = 3.5;
    this._meteorSeed = 1;

    // Ondas atmosféricas (pool fijo)
    const W = cfg.waves;
    this.waveBirth = new Float32Array(W.max);
    this.waveStrength = new Float32Array(W.max);
    this.waveAlive = new Uint8Array(W.max);
    this.waveNext = 0;
    this.lastWaveAt = -1e9;
    this.gWave = engine.glyph(W.glyph);

    // Paralaje
    this.px = 0; this.py = 0;
    this.tx = 0; this.ty = 0;
    this.pointerActive = false;

    this.onResize();
  }

  /** Nº de estrellas activas ∝ nº de celdas (densidad constante en cualquier pantalla). */
  onResize() {
    const cells = this.engine.cellCount;
    for (const L of this.layers) L.active = Math.min(L.n, Math.round(cells * L.cfg.density));
  }

  /** nx, ny ∈ [-1, 1] */
  setPointer(nx, ny) {
    this.tx = nx;
    this.ty = ny;
    this.pointerActive = true;
  }

  spawnWave(t, strength) {
    const i = this.waveNext;
    this.waveBirth[i] = t;
    this.waveStrength[i] = strength;
    this.waveAlive[i] = 1;
    this.waveNext = (i + 1) % this.waveAlive.length;
    this.lastWaveAt = t;
  }

  /**
   * @param {{frame:object, ambient:number, dt:number, now:number}} rc
   */
  render(rc) {
    const e = this.engine;
    if (e.cellCount === 0) return;
    const f = rc.frame, dt = rc.dt, amb = rc.ambient;
    const cfg = STARFIELD;
    const cols = e.cols, rows = e.rows;

    // Paralaje suavizado + balanceo automático (Lissajous lento) sin puntero.
    const k = 1 - Math.exp(-dt * cfg.pointerEase);
    const sway = cfg.autoSway;
    const tx = this.pointerActive ? this.tx : Math.sin(amb * 0.071) * sway;
    const ty = this.pointerActive ? this.ty : Math.sin(amb * 0.053 + 1.3) * sway * 0.6;
    this.px += (tx - this.px) * k;
    this.py += (ty - this.py) * k;

    const driftMul = 1 + f.energy * cfg.energyDrift;
    const twDepth = cfg.baseTwinkle + f.highs * cfg.highsTwinkle;
    const bp = f.beatPulse;

    for (let li = 0; li < this.layers.length; li++) {
      const S = this.layers[li];
      const L = S.cfg;
      S.offU += L.drift[0] * dt * driftMul;
      S.offV += L.drift[1] * dt * driftMul;
      S.offU -= Math.floor(S.offU);
      S.offV -= Math.floor(S.offV);

      const parU = this.px * L.parallax, parV = this.py * L.parallax;
      const breath = 1 + f.bass * L.breath + bp * L.breath * 0.5;
      const glyphs = S.glyphs, ng = glyphs.length;
      const aMin = L.alpha[0], aRange = L.alpha[1] - L.alpha[0];
      const flare = L.flare;

      for (let i = 0; i < S.active; i++) {
        let u = S.u[i] + S.offU + parU;
        let v = S.v[i] + S.offV + parV;
        u -= Math.floor(u);
        v -= Math.floor(v);
        // Respiración radial desde el centro (bass)
        u = 0.5 + (u - 0.5) * breath;
        v = 0.5 + (v - 0.5) * breath;
        const x = (u * cols) | 0, y = (v * rows) | 0;
        if (x < 0 || y < 0 || x >= cols || y >= rows) continue;

        const tw = 0.5 + 0.5 * Math.sin(amb * S.freq[i] + S.phase[i]);
        const b0 = S.base[i];
        let b = b0 * (1 - twDepth + twDepth * tw) + bp * L.beatGain * b0;
        if (b > 1) b = 1;

        let gi = (b * ng) | 0;
        if (gi >= ng) gi = ng - 1;
        let color = lerpColor(L.colorA, L.colorB, b);
        if (bp > 0.01) color = lerpColor(color, cfg.beatTint, bp * cfg.beatTintAmount * b);
        const alpha = aMin + aRange * b;
        const glow = L.glow * b * (1 + bp);

        e.put(LAYER.SKY, x, y, glyphs[gi], color, alpha, glow);

        // Destello en cruz para estrellas cercanas muy brillantes
        if (flare && b > cfg.flareThreshold) {
          const fa = alpha * (b - cfg.flareThreshold) / (1 - cfg.flareThreshold) * 0.7;
          e.put(LAYER.SKY, x - 1, y, this.gFlareH, color, fa, glow * 0.5);
          e.put(LAYER.SKY, x + 1, y, this.gFlareH, color, fa, glow * 0.5);
          e.put(LAYER.SKY, x, y - 1, this.gFlareV, color, fa * 0.8, glow * 0.4);
          e.put(LAYER.SKY, x, y + 1, this.gFlareV, color, fa * 0.8, glow * 0.4);
        }
      }
    }

    // Velo galáctico sutil (da profundidad atmosférica real al firmamento)
    const dustGlow = 0.08 + 0.10 * f.mids;
    const dustParU = this.px * 0.004, dustParV = this.py * 0.004;
    for (let i = 0; i < this._dustU.length; i++) {
      let u = this._dustU[i] + dustParU - amb * 0.0012;
      let v = this._dustV[i] + dustParV;
      u -= Math.floor(u);
      const x = (u * cols) | 0, y = (v * rows) | 0;
      const shimmer = 0.5 + 0.5 * Math.sin(amb * 0.9 + i * 1.7);
      const col = lerpColor(0x28334a, 0x7a6230, this._dustTint[i] * (0.55 + 0.45 * f.mids));
      e.put(LAYER.SKY, x, y, this.gDot, col, 0.07 + 0.09 * shimmer + dustGlow * 0.35, 0);
    }

    this._renderMeteors(rc);
    this._renderWaves(rc);
  }

  _spawnMeteor(now) {
    const i = this._mCursor;
    this._mCursor = (i + 1) % this._mAlive.length;
    const s = (this._meteorSeed = (this._meteorSeed * 1664525 + 1013904223) >>> 0);
    const r1 = (s & 0xffff) / 65536;
    const r2 = ((s >>> 16) & 0xffff) / 65536;
    const dir = r1 > 0.35 ? -1 : 1; // mayoría cruzan en diagonal suave
    this._mAlive[i] = 1;
    this._mX[i] = dir < 0 ? (0.35 + r2 * 0.58) : (0.08 + r2 * 0.55);
    this._mY[i] = 0.05 + (r1 * 0.32);
    this._mVx[i] = dir * (0.28 + r2 * 0.18);
    this._mVy[i] = 0.14 + r1 * 0.11;
    this._mAge[i] = 0;
    this._mLife[i] = 0.75 + r2 * 0.55;
    this._nextMeteorAt = now + 5.2 + r1 * 6.5;
  }

  _renderMeteors(rc) {
    const e = this.engine, f = rc.frame, dt = rc.dt, now = rc.now;
    if (now >= this._nextMeteorAt || (f.playing && f.highs > 0.52 && now >= this._nextMeteorAt - 3.0)) {
      this._spawnMeteor(now);
    }
    const cols = e.cols, rows = e.rows;
    for (let i = 0; i < this._mAlive.length; i++) {
      if (!this._mAlive[i]) continue;
      const age = this._mAge[i] + dt;
      const life = this._mLife[i];
      if (age >= life) {
        this._mAlive[i] = 0;
        continue;
      }
      this._mAge[i] = age;
      this._mX[i] += this._mVx[i] * dt;
      this._mY[i] += this._mVy[i] * dt;

      const k = age / life;
      const env = k < 0.18 ? k / 0.18 : 1 - (k - 0.18) / 0.82;
      const hx = this._mX[i] * cols;
      const hy = this._mY[i] * rows;
      const spd = Math.hypot(this._mVx[i] * cols, this._mVy[i] * rows) || 1;
      const dx = (this._mVx[i] * cols) / spd;
      const dy = (this._mVy[i] * rows) / spd;
      const tailGlyph = (dx * dy >= 0) ? this.gBackslash : this.gSlash;

      e.put(LAYER.SKY, Math.round(hx), Math.round(hy), this.gSpark, 0xfff8e1, env * 0.92, env * 0.72);
      for (let t = 1; t <= 6; t++) {
        const tf = (1 - t / 7) * env;
        const gl = t < 3 ? tailGlyph : this.gDot;
        const col = lerpColor(0xffb300, 0xfff1c4, 1 - t / 7);
        e.put(LAYER.SKY, Math.round(hx - dx * t), Math.round(hy - dy * t), gl, col, tf * 0.68, tf * 0.35);
      }
    }
  }

  _renderWaves(rc) {
    const e = this.engine, f = rc.frame, W = STARFIELD.waves;
    const t = rc.now;

    if (f.beat && f.playing && f.beatPulse >= W.minPulse && t - this.lastWaveAt >= W.minInterval) {
      this.spawnWave(t, f.beatPulse);
    }

    const cx = e.cols * 0.5, cy = e.rows * 0.5;
    const halfDiag = Math.sqrt(e.viewW * e.viewW + e.viewH * e.viewH) * 0.5;
    for (let i = 0; i < this.waveAlive.length; i++) {
      if (!this.waveAlive[i]) continue;
      const age = t - this.waveBirth[i];
      if (age >= W.life) { this.waveAlive[i] = 0; continue; }
      const k = age / W.life;
      const r = age * W.speed * halfDiag;
      const a = this.waveStrength[i] * W.alpha * (1 - k) * (1 - k);
      drawRing(e, LAYER.SKY, cx, cy, r, this.gWave, W.color, a, 0, W.wobble, age * 3, W.maxPoints);
    }
  }
}

/* ======================================================================== */
/*  Pulso dorado (pantalla de inicio)                                       */
/* ======================================================================== */
export class GoldenPulse {
  constructor(engine, startHidden = false) {
    this.engine = engine;
    this.ramp = Int32Array.from(PULSE.ramp.map((c) => engine.glyph(c)));
    this.gRing = engine.glyph(PULSE.ringGlyph);
    this.mode = startHidden ? 'gone' : 'idle'; // idle | igniting | gone | rekindling
    this.t0 = 0;
  }

  get visible() { return this.mode !== 'gone'; }

  hide() { this.mode = 'gone'; }

  ignite(now) { this.mode = 'igniting'; this.t0 = now; }

  rekindle(now) {
    if (this.mode === 'idle' || this.mode === 'rekindling') return;
    this.mode = 'rekindling';
    this.t0 = now;
  }

  render(rc) {
    const e = this.engine;
    if (this.mode === 'gone' || e.cellCount === 0) return;
    const now = rc.now;

    let vis = 1, scale = 1, flash = 0, k = 0;
    if (this.mode === 'igniting') {
      k = (now - this.t0) / PULSE.igniteDuration;
      if (k >= 1) { this.mode = 'gone'; return; }
      const ek = 1 - (1 - k) * (1 - k) * (1 - k);
      vis = (1 - k) * (1 - k);
      scale = 1 + ek * 2.4;
      flash = Math.max(0, 1 - k * 4);
    } else if (this.mode === 'rekindling') {
      const kr = (now - this.t0) / PULSE.rekindleDuration;
      if (kr >= 1) this.mode = 'idle';
      else vis = kr * kr * (3 - 2 * kr);
    }

    const breath = 0.5 + 0.5 * Math.sin((now * TAU) / PULSE.breathPeriod);
    const cw = e.cellW, ch = e.cellH;
    const cx = e.cols * 0.5, cy = e.rows * 0.5;
    const shortSide = Math.min(e.viewW, e.viewH);
    const rPx = shortSide * PULSE.radius * (0.82 + 0.28 * breath) * scale;
    const inv = 1 / rPx;
    const rx = Math.ceil(rPx / cw) + 1, ry = Math.ceil(rPx / ch) + 1;
    const x0 = Math.max(0, Math.floor(cx - rx)), x1 = Math.min(e.cols - 1, Math.ceil(cx + rx));
    const y0 = Math.max(0, Math.floor(cy - ry)), y1 = Math.min(e.rows - 1, Math.ceil(cy + ry));
    const ramp = this.ramp, n = ramp.length;

    for (let y = y0; y <= y1; y++) {
      const dy = (y + 0.5 - cy) * ch;
      for (let x = x0; x <= x1; x++) {
        const dx = (x + 0.5 - cx) * cw;
        const d = Math.sqrt(dx * dx + dy * dy) * inv;
        if (d >= 1) continue;
        const fo = 1 - d;
        let I = fo * fo * (0.55 + 0.45 * breath) * vis + flash * fo;
        if (I < 0.035) continue;
        if (I > 1) I = 1;
        let gi = (I * n) | 0;
        if (gi >= n) gi = n - 1;
        const color = I > 0.5
          ? lerpColor(PULSE.mid, PULSE.core, (I - 0.5) * 2)
          : lerpColor(PULSE.edge, PULSE.mid, I * 2);
        e.put(LAYER.SKY, x, y, ramp[gi], color, Math.min(1, 0.25 + I), I * PULSE.glow);
      }
    }

    // Anillo emanante (latido visual) / onda de choque al encender
    if (this.mode === 'igniting') {
      const r = rPx * (1 + k * 5);
      drawRing(e, LAYER.SKY, cx, cy, r, this.gRing, PULSE.mid, 0.6 * (1 - k), 0.3 * (1 - k), 0, 0, 900);
    } else {
      const ph = (now % PULSE.breathPeriod) / PULSE.breathPeriod;
      const r = rPx * (1 + ph * PULSE.ringSpan);
      const a = (1 - ph) * (1 - ph) * PULSE.ringAlpha * vis;
      drawRing(e, LAYER.SKY, cx, cy, r, this.gRing, PULSE.edge, a, 0.15 * a, 0, 0, 600);
    }
  }
}
