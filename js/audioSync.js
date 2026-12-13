/**
 * audioSync.js — Reloj maestro + análisis audio-reactivo en tiempo real.
 * --------------------------------------------------------------------------
 * Grafo:  <audio> → MediaElementSource → onsetAnalyser (1024, s=0)
 *                                       → analyser (2048, s=0.82) → destination
 *
 * Expone por frame (objeto preasignado, mutado in-place → cero basura):
 *   time       audio.currentTime (+ suavizado anti-jitter) + SYNC_OFFSET
 *   bass       20–150 Hz        mids 150–2000 Hz        highs 2000–12000 Hz
 *   energy     RMS total del dominio temporal
 *   beatPulse  1 → 0 con decaimiento exponencial tras cada transiente
 *
 * Regla: ninguna animación se sincroniza con setTimeout; todo deriva de `time`.
 */
import { AUDIO, ANALYSIS, BEAT } from './config.js?v=5';

const LN2 = Math.LN2;

/** Rango semiabierto [lo, hi) en Hz → bins inclusivos [a, b] sin solapes. */
function binRange(lo, hi, binHz, maxBin) {
  const a = Math.max(1, Math.ceil(lo / binHz));
  const b = Math.min(maxBin, Math.ceil(hi / binHz) - 1);
  return [a, Math.max(a, b)];
}

function loadOffset() {
  try {
    const v = parseFloat(localStorage.getItem(AUDIO.offsetStorageKey));
    return Number.isFinite(v) ? v : AUDIO.syncOffsetDefault;
  } catch { return AUDIO.syncOffsetDefault; }
}

export class AudioSync {
  constructor() {
    const a = new Audio();
    const isMobile = typeof navigator !== 'undefined' && (
      /iPad|iPhone|iPod|Android|Mobile/i.test(navigator.userAgent || '') ||
      (/Macintosh/i.test(navigator.userAgent || '') && navigator.maxTouchPoints > 1)
    );
    a.preload = isMobile ? 'metadata' : 'auto';
    a.setAttribute('playsinline', '');
    a.setAttribute('webkit-playsinline', '');
    this.audio = a;
    this._isMobile = isMobile;
    this._srcAttached = false;
    this._seekTarget = 0;
    this._seekHoldUntil = 0;

    this.ctx = null;
    this.source = null;
    this.analyser = null;
    this.onsetAnalyser = null;

    this.offset = loadOffset();
    this.started = false;
    this.ended = false;
    this.status = 'loading';
    this.duration = 0;
    this.sampleRate = 0;
    this.binHz = 0;
    this.onsetBinHz = 0;
    this.bins = { bass: [0, 0], mids: [0, 0], highs: [0, 0], kick: [0, 0], strum: [0, 0] };

    // Buffers (se asignan una sola vez al crear el grafo)
    this.freq = null;
    this.timeDomain = null;
    this.timeDomainBytes = null;
    this.onsetFreq = null;
    this.onsetPrev = null;

    // Estado del reloj
    this._smooth = 0;
    this._lastRaw = 0;
    this._rawStamp = 0;
    this._lastNow = 0;

    // Envolventes y AGC
    this._env = { bass: 0, mids: 0, highs: 0, energy: 0 };
    this._peak = { bass: ANALYSIS.agc.floor, mids: ANALYSIS.agc.floor, highs: ANALYSIS.agc.floor };

    // Detector de transientes
    this._hist = new Float32Array(BEAT.history);
    this._histIdx = 0;
    this._histCount = 0;
    this._lastBeatAt = -1;
    this._ioi = 0;
    this._beatArmAt = 0;

    /** Frame público preasignado */
    this.frame = {
      time: 0, mediaTime: 0, offset: this.offset, latency: 0,
      duration: 0, progress: 0,
      playing: false, started: false, ended: false,
      bass: 0, mids: 0, highs: 0, energy: 0,
      beatPulse: 0, beat: false, beatCount: 0, bpm: 0,
      flux: 0, threshold: 0, dt: 0,
    };

    a.addEventListener('loadedmetadata', () => { this.duration = a.duration || 0; });
    a.addEventListener('durationchange', () => { this.duration = a.duration || 0; });
    a.addEventListener('canplaythrough', () => { if (this.status === 'loading') this.status = 'ready'; });
    a.addEventListener('playing', () => { this.status = 'playing'; });
    a.addEventListener('pause', () => { if (!this.ended) this.status = 'paused'; });
    a.addEventListener('waiting', () => { this.status = 'buffering'; });
    a.addEventListener('ended', () => { this.ended = true; this.status = 'ended'; });
    a.addEventListener('error', () => {
      this.status = 'error';
      console.error('[audioSync] No se pudo cargar', AUDIO.src, a.error);
    });
  }

  /* ---------------------------------------------------------------------- */
  /*  Grafo Web Audio (se crea dentro del gesto del usuario)                */
  /* ---------------------------------------------------------------------- */
  _ensureGraph() {
    if (this.ctx || this._graphFailed) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) {
        this._graphFailed = true;
        return;
      }
      const ctx = new AC({ latencyHint: 'interactive' });
      this.ctx = ctx;
      this.source = ctx.createMediaElementSource(this.audio);

      const onset = ctx.createAnalyser();
      onset.fftSize = BEAT.fftSize;
      onset.smoothingTimeConstant = BEAT.smoothing;
      onset.minDecibels = ANALYSIS.minDecibels;
      onset.maxDecibels = ANALYSIS.maxDecibels;

      const an = ctx.createAnalyser();
      an.fftSize = ANALYSIS.fftSize;
      an.smoothingTimeConstant = ANALYSIS.smoothing;
      an.minDecibels = ANALYSIS.minDecibels;
      an.maxDecibels = ANALYSIS.maxDecibels;

      // En serie: los AnalyserNode son pass-through, así ambos se procesan siempre.
      this.source.connect(onset);
      onset.connect(an);
      an.connect(ctx.destination);
      this.onsetAnalyser = onset;
      this.analyser = an;

      this.freq = new Uint8Array(an.frequencyBinCount);              // 1024
      this.timeDomain = new Float32Array(an.fftSize);                // 2048
      this.timeDomainBytes = new Uint8Array(an.fftSize);
      this.onsetFreq = new Uint8Array(onset.frequencyBinCount);      // 512
      this.onsetPrev = new Uint8Array(onset.frequencyBinCount);

      const sr = ctx.sampleRate || 44100;
      this.sampleRate = sr;
      this.binHz = sr / an.fftSize;
      this.onsetBinHz = sr / onset.fftSize;
      const maxA = an.frequencyBinCount - 1, maxO = onset.frequencyBinCount - 1;
      const B = ANALYSIS.bands;
      this.bins.bass = binRange(B.bass[0], B.bass[1], this.binHz, maxA);
      this.bins.mids = binRange(B.mids[0], B.mids[1], this.binHz, maxA);
      this.bins.highs = binRange(B.highs[0], B.highs[1], this.binHz, maxA);
      this.bins.kick = binRange(BEAT.kick[0], BEAT.kick[1], this.onsetBinHz, maxO);
      this.bins.strum = binRange(BEAT.strum[0], BEAT.strum[1], this.onsetBinHz, maxO);
    } catch (err) {
      console.warn('[audioSync] WebAudio restringido en este navegador; reproduciendo audio directo:', err);
      this._graphFailed = true;
      this.analyser = null;
      this.onsetAnalyser = null;
    }
  }

  /**
   * Conecta la URL precargada en memoria (Blob URL) sin duplicar descargas
   * y resuelve cuando los metadatos están listos (con tope anti-bloqueo iOS).
   */
  attachPreloadedUrl(url) {
    if (this._srcAttached && this.audio.src) return Promise.resolve();
    const a = this.audio;
    this._srcAttached = true;
    this.status = 'loading';
    if (this._isMobile) {
      // En Safari iOS evita decodificar 50 MB PCM antes del gesto del usuario
      a.src = url;
      this.status = 'ready';
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        if (a.duration && Number.isFinite(a.duration)) this.duration = a.duration;
        if (this.status === 'loading') this.status = 'ready';
        resolve();
      };
      a.addEventListener('loadedmetadata', finish, { once: true });
      a.addEventListener('canplaythrough', finish, { once: true });
      a.addEventListener('error', finish, { once: true });
      a.src = url;
      a.load();
      setTimeout(finish, 900);
    });
  }

  /** Reinicia envolventes, AGC y detector de pulsos para un bucle limpio. */
  resetAnalysisState() {
    this._env.bass = 0;
    this._env.mids = 0;
    this._env.highs = 0;
    this._env.energy = 0;
    this._peak.bass = ANALYSIS.agc.floor;
    this._peak.mids = ANALYSIS.agc.floor;
    this._peak.highs = ANALYSIS.agc.floor;
    this.frame.beatPulse = 0;
    this.frame.beat = false;
    this._resetBeat();
  }

  /* ---------------------------------------------------------------------- */
  /*  Transporte                                                            */
  /* ---------------------------------------------------------------------- */
  /**
   * Debe invocarse SINCRÓNICAMENTE dentro de un gesto (click/touch/tecla):
   * crea/reanuda el AudioContext y llama a play() en el mismo tick.
   */
  start(fromTime = 0) {
    if (!this._srcAttached) {
      this.audio.src = './' + encodeURIComponent(AUDIO.src);
      this._srcAttached = true;
    }
    this._ensureGraph();
    const resume = (this.ctx && this.ctx.state !== 'running')
      ? this.ctx.resume().catch(() => {})
      : Promise.resolve();

    const a = this.audio;
    this._seekTarget = fromTime;
    this._seekHoldUntil = performance.now() + 340;
    const applyDeferredSeek = () => {
      if (fromTime > 0 && Math.abs(a.currentTime - fromTime) > 0.45) {
        try {
          a.currentTime = fromTime;
          this._resetClock(fromTime);
        } catch { /* ignore */ }
      }
    };
    if (a.readyState >= 1) {
      try { a.currentTime = fromTime; } catch { /* Safari iOS diferido */ }
    } else if (fromTime > 0) {
      a.addEventListener('loadedmetadata', applyDeferredSeek, { once: true });
    }
    if (fromTime > 0) {
      a.addEventListener('playing', applyDeferredSeek, { once: true });
    }

    this._resetClock(fromTime);
    this._resetBeat();
    this.started = true;
    this.ended = false;
    const play = Promise.resolve(a.play());
    return Promise.all([resume, play]).catch((err) => {
      this.started = false;
      this.status = 'blocked';
      throw err;
    });
  }

  pause() { this.audio.pause(); }

  resume() {
    if (this.ctx && this.ctx.state !== 'running') this.ctx.resume();
    this._resetClock(this.audio.currentTime);
    return this.audio.play();
  }

  togglePause() {
    if (this.audio.paused) return this.resume();
    this.pause();
    return Promise.resolve();
  }

  /** Scrubbing: salta a un segundo absoluto del medio (sin offset). */
  seek(t) {
    const max = this.duration > 0 ? this.duration - 0.05 : Infinity;
    const target = Math.max(0, Math.min(max, t));
    this._seekTarget = target;
    this._seekHoldUntil = performance.now() + 180;
    try { this.audio.currentTime = target; } catch { return; }
    this.ended = false;
    this._resetClock(target);
    this._resetBeat();
  }

  /* ---------------------------------------------------------------------- */
  /*  SYNC_OFFSET                                                           */
  /* ---------------------------------------------------------------------- */
  setOffset(v) {
    this.offset = Math.round(v * 1000) / 1000;
    try { localStorage.setItem(AUDIO.offsetStorageKey, String(this.offset)); } catch { /* privado */ }
  }
  nudgeOffset(d) { this.setOffset(this.offset + d); }

  /* ---------------------------------------------------------------------- */
  /*  Reloj maestro                                                         */
  /* ---------------------------------------------------------------------- */
  _resetClock(t) {
    this._smooth = t;
    this._lastRaw = t;
    this._rawStamp = performance.now();
  }

  /**
   * audio.currentTime puede avanzar a saltos (cuantizado por bloques de render
   * o por el pipeline del decoder). Se extrapola desde el último cambio real y
   * se corrige con slew; si el error supera hardResync se salta en duro.
   * El resultado sigue anclado al reloj del medio (nunca a performance.now()).
   */
  _updateClock(nowMs, dt) {
    const a = this.audio;
    let raw = a.currentTime;
    // Protege contra lectura transitoria del tiempo antiguo mientras <audio> completa un seek
    if (nowMs < this._seekHoldUntil && (a.seeking || Math.abs(raw - this._seekTarget) > 1.5)) {
      raw = this._seekTarget;
    }
    const playing = !a.paused && !a.ended && a.readyState >= 2;
    if (!playing) {
      this._resetClock(raw);
      return raw;
    }
    if (raw !== this._lastRaw) {
      this._lastRaw = raw;
      this._rawStamp = nowMs;
    }
    const rate = a.playbackRate || 1;
    const C = AUDIO.clock;
    const since = Math.min((nowMs - this._rawStamp) * 0.001, C.maxExtrapolation);
    const predicted = this._lastRaw + since * rate;
    let s = this._smooth + dt * rate;
    const err = predicted - s;
    if (err > C.hardResync || err < -C.hardResync) s = predicted;
    else s += err * C.slew;
    this._smooth = s;
    return s;
  }

  /* ---------------------------------------------------------------------- */
  /*  Beat                                                                  */
  /* ---------------------------------------------------------------------- */
  _resetBeat() {
    this._histCount = 0;
    this._histIdx = 0;
    this._beatArmAt = performance.now() * 0.001 + 0.15; // ignora el flujo espurio post-seek
    if (this.onsetPrev) this.onsetPrev.fill(0);
  }

  _detectBeat(nowS, dt, playing) {
    const f = this.frame;
    const cur = this.onsetFreq, prev = this.onsetPrev;
    const kb = this.bins.kick, sb = this.bins.strum; // sin destructuring (evita iteradores)
    const k0 = kb[0], k1 = kb[1], s0 = sb[0], s1 = sb[1];

    // Flujo espectral positivo (half-wave rectified) en dominio log (byte = dB).
    let kick = 0, strum = 0;
    for (let k = k0; k <= k1; k++) { const d = cur[k] - prev[k]; if (d > 0) kick += d; }
    for (let k = s0; k <= s1; k++) { const d = cur[k] - prev[k]; if (d > 0) strum += d; }
    const top = k1 > s1 ? k1 : s1;
    for (let k = 0; k <= top; k++) prev[k] = cur[k];
    kick /= (k1 - k0 + 1) * 255;
    strum /= (s1 - s0 + 1) * 255;
    const flux = BEAT.kickWeight * kick + BEAT.strumWeight * strum;

    // Umbral adaptativo: media + k·σ de la ventana móvil.
    const H = this._hist, n = this._histCount;
    let mean = 0, varc = 0;
    for (let i = 0; i < n; i++) mean += H[i];
    mean = n > 0 ? mean / n : 0;
    for (let i = 0; i < n; i++) { const d = H[i] - mean; varc += d * d; }
    const std = n > 1 ? Math.sqrt(varc / n) : 0;
    const threshold = mean + BEAT.sensitivity * std;

    // Decaimiento exponencial independiente del frame-rate.
    f.beatPulse *= Math.exp(-dt / BEAT.decay);
    f.beat = false;

    if (
      playing && n >= BEAT.warmup && nowS >= this._beatArmAt &&
      flux > threshold && flux > BEAT.minFlux &&
      nowS - this._lastBeatAt > BEAT.refractory
    ) {
      const strength = Math.min(1, (flux - threshold) / (threshold + 1e-4));
      const p = 0.6 + 0.4 * strength;
      if (p > f.beatPulse) f.beatPulse = p;
      f.beat = true;
      f.beatCount++;
      if (this._lastBeatAt > 0) {
        const ioi = nowS - this._lastBeatAt;
        const lo = 60 / BEAT.bpmRange[1], hi = 60 / BEAT.bpmRange[0];
        if (ioi >= lo && ioi <= hi) {
          this._ioi = this._ioi > 0 ? this._ioi * 0.85 + ioi * 0.15 : ioi;
          f.bpm = 60 / this._ioi;
        }
      }
      this._lastBeatAt = nowS;
    }

    // Empuja a la historia
    H[this._histIdx] = flux;
    this._histIdx = (this._histIdx + 1) % H.length;
    if (this._histCount < H.length) this._histCount++;

    f.flux = flux;
    f.threshold = threshold;
  }

  /* ---------------------------------------------------------------------- */
  /*  Update por frame                                                      */
  /* ---------------------------------------------------------------------- */
  _band(lo, hi) {
    const d = this.freq;
    let s = 0;
    for (let k = lo; k <= hi; k++) s += d[k];
    return s / ((hi - lo + 1) * 255);
  }

  _shape(raw, gain, key, dt) {
    const g = Math.min(1, raw * gain);
    const shaped = Math.pow(g, ANALYSIS.curve);
    // AGC: seguidor de picos con semivida configurable.
    const P = this._peak;
    const decayed = P[key] * Math.exp(-dt * LN2 / ANALYSIS.agc.halfLife);
    P[key] = Math.max(shaped, decayed, ANALYSIS.agc.floor);
    const norm = shaped / P[key];
    const m = ANALYSIS.agc.mix;
    return shaped * (1 - m) + norm * m;
  }

  _envelope(key, target, dt) {
    const E = this._env;
    const tau = target > E[key] ? ANALYSIS.envelope.attack : ANALYSIS.envelope.release;
    E[key] += (target - E[key]) * (1 - Math.exp(-dt / tau));
    return E[key];
  }

  /**
   * @param {number} nowMs  timestamp de requestAnimationFrame / performance.now()
   * @returns {object} frame preasignado
   */
  update(nowMs) {
    const f = this.frame;
    const dt = this._lastNow > 0 ? Math.min(0.1, Math.max(0, (nowMs - this._lastNow) * 0.001)) : 1 / 60;
    this._lastNow = nowMs;
    f.dt = dt;

    const a = this.audio;
    const playing = this.started && !a.paused && !a.ended;
    const media = this._updateClock(nowMs, dt);
    const latency = this.ctx ? (this.ctx.baseLatency || 0) + (this.ctx.outputLatency || 0) : 0;

    f.mediaTime = media;
    f.offset = this.offset;
    f.latency = latency;
    f.time = media + this.offset - (AUDIO.autoLatencyCompensation ? latency : 0);
    f.duration = this.duration;
    f.progress = this.duration > 0 ? media / this.duration : 0;
    f.playing = playing;
    f.started = this.started;
    f.ended = this.ended;

    let tb = 0, tm = 0, th = 0, te = 0;
    if (this.analyser) {
      this.analyser.getByteFrequencyData(this.freq);
      this.onsetAnalyser.getByteFrequencyData(this.onsetFreq);

      const G = ANALYSIS.gain, b = this.bins;
      tb = this._shape(this._band(b.bass[0], b.bass[1]), G.bass, 'bass', dt);
      tm = this._shape(this._band(b.mids[0], b.mids[1]), G.mids, 'mids', dt);
      th = this._shape(this._band(b.highs[0], b.highs[1]), G.highs, 'highs', dt);

      // RMS del dominio temporal
      let sum = 0;
      if (this.analyser.getFloatTimeDomainData) {
        const td = this.timeDomain;
        this.analyser.getFloatTimeDomainData(td);
        for (let i = 0; i < td.length; i++) sum += td[i] * td[i];
        sum /= td.length;
      } else {
        const tb8 = this.timeDomainBytes;
        this.analyser.getByteTimeDomainData(tb8);
        for (let i = 0; i < tb8.length; i++) { const v = (tb8[i] - 128) / 128; sum += v * v; }
        sum /= tb8.length;
      }
      te = Math.min(1, Math.sqrt(sum) * G.energy);

      this._detectBeat(nowMs * 0.001, dt, playing);
    }

    // Respaldo rítmico sintético (86.68 BPM de "Yellow") si WebView iOS silencia FFT
    if (playing && (!this.analyser || (tb + tm + th < 0.003 && media > 2.4 && media < 267.0))) {
      const isQuiet =
        media < 13.3 ||
        (media > 107.8 && media < 112.9) ||
        (media > 191.1 && media < 195.8) ||
        media > 251.6;
      const amp = isQuiet ? 0.34 : 0.76;
      const beatPeriod = 60 / 86.68;
      const phase = ((media - 2.18) % beatPeriod + beatPeriod) % beatPeriod / beatPeriod;
      const pulse = Math.exp(-phase * 4.4);
      tb = amp * (0.38 + 0.52 * pulse);
      tm = amp * (0.42 + 0.34 * (0.5 + 0.5 * Math.sin(media * 3.1)));
      th = amp * (0.28 + 0.32 * pulse);
      te = amp * (0.44 + 0.34 * pulse);
      if (phase < 0.08 && nowMs * 0.001 - this._lastBeatAt > 0.35) {
        f.beatPulse = Math.max(f.beatPulse, 0.72 * amp);
        f.beat = true;
        f.beatCount++;
        f.bpm = 86.7;
        this._lastBeatAt = nowMs * 0.001;
      } else {
        f.beatPulse *= Math.exp(-dt / BEAT.decay);
        f.beat = false;
      }
    } else if (!this.analyser) {
      f.beatPulse *= Math.exp(-dt / BEAT.decay);
      f.beat = false;
    }

    f.bass = this._envelope('bass', tb, dt);
    f.mids = this._envelope('mids', tm, dt);
    f.highs = this._envelope('highs', th, dt);
    f.energy = this._envelope('energy', te, dt);
    return f;
  }
}
