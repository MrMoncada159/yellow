/**
 * main.js — Orquestador maestro: Precarga Atómica + 7 Actos + Bucle Infinito.
 * --------------------------------------------------------------------------
 * Orden por frame (estricto):
 *   1. engine.ensureSize()        resize coalescido (máx. 1/frame)
 *   2. audio.update(now)          reloj maestro + bandas + beatPulse
 *   3. engine.beginFrame()        limpia capas usadas
 *   4. timeline / preloader       orquesta Capas 0 → 4 (cero basura)
 *   5. engine.composite()/draw()  composición 5 capas + atlas → canvas
 *   6. hud.update()               (sólo si está visible)
 */
import { AUDIO, LAYER, LAYER_NAMES, SIGNATURE } from './config.js?v=5';
import { AsciiEngine } from './engine.js?v=5';
import { AudioSync } from './audioSync.js?v=5';
import { Starfield, GoldenPulse } from './starfield.js?v=5';
import { GardenScene } from './botany.js?v=5';
import { MediaAsciiProcessor } from './mediaAscii.js?v=5';
import { ButterflyScene } from './butterflies.js?v=5';
import { LyricsEngine } from './lyrics.js?v=5';
import { SignatureScene } from './signature.js?v=5';
import { TimelineDirector } from './timeline.js?v=5';
import { AssetPreloader } from './preloader.js?v=5';

const $ = (id) => document.getElementById(id);

const PREVIEW_SLOTS = Object.freeze({
  1: 'eyes',
  2: 'silhouette_1',
  3: 'silhouette_2',
  4: 'portrait_bed',
  5: 'collage',
  6: 'video',
  7: 'bouquet_real',
});
const COLLAGE_CYCLE = Object.freeze(['collage', 'smile_0', 'smile_1', 'smile_2', 'smile_3']);
const WARMTH_MODES = Object.freeze([undefined, 1.0, 0.0]); // preset → 100% Yellow → original

/* ======================================================================== */
/*  Utilidades                                                              */
/* ======================================================================== */
const pad2 = (n) => (n < 10 ? '0' : '') + n;
const pad3 = (n) => (n < 10 ? '00' : n < 100 ? '0' : '') + n;

/** Segundos → mm:ss.mmm (con signo si es negativo por el offset). */
function fmtTime(t) {
  const sign = t < 0 ? '-' : '';
  const ms = Math.floor(Math.abs(t) * 1000 + 1e-6);
  const m = Math.floor(ms / 60000);
  const s = Math.floor(ms / 1000) % 60;
  return `${sign}${pad2(m)}:${pad2(s)}.${pad3(ms % 1000)}`;
}

/* ======================================================================== */
/*  HUD de calibración                                                      */
/* ======================================================================== */
class Hud {
  constructor(app, startVisible) {
    this.app = app;
    this.root = $('hud');
    this.el = {
      time: $('hud-time'), state: $('hud-state'), fps: $('hud-fps'), grid: $('hud-grid'),
      cells: $('hud-cells'), audio: $('hud-audio'), act: $('hud-act'),
      botany: $('hud-botany'), botanyBtn: $('hud-botany-btn'),
      butterflies: $('hud-butterflies'), butterflyBtn: $('hud-butterfly-btn'),
      sigBtn: $('hud-sig-btn'), media: $('hud-media'),
      mediaBtns: $('hud-media-btns'), offset: $('hud-offset'),
      scrub: $('hud-scrub'), play: $('hud-play'),
    };
    this.slotBtns = Array.from(this.el.mediaBtns.querySelectorAll('button[data-slot]'));
    this.bars = ['bass', 'mids', 'highs', 'energy', 'beat'].map((k) => ({
      k, bar: $(`bar-${k}`), val: $(`val-${k}`), last: -1,
    }));
    this.visible = false;
    this.dragging = false;
    this._vals = new Float32Array(5);

    // FPS reales (ventana de 500 ms) + peor frame
    this.fps = 0;
    this._frames = 0;
    this._fpsT = performance.now();
    this._worst = 0;
    this.worstMs = 0;
    this._textT = 0;

    this._bind();
    if (startVisible) this.show(true);
  }

  _bind() {
    const { scrub, mediaBtns } = this.el;
    const app = this.app;
    // Que nada del HUD llegue al canvas/ventana como gesto de inicio o paralaje.
    for (const type of ['pointerdown', 'pointerup', 'click', 'touchstart', 'touchend']) {
      this.root.addEventListener(type, (e) => e.stopPropagation());
    }

    scrub.addEventListener('pointerdown', () => { this.dragging = true; });
    const endDrag = () => { this.dragging = false; };
    scrub.addEventListener('pointerup', endDrag);
    scrub.addEventListener('pointercancel', endDrag);
    scrub.addEventListener('change', endDrag);
    scrub.addEventListener('input', () => app.seek(parseFloat(scrub.value)));

    const btn = (id, fn) => $(id).addEventListener('click', (e) => { fn(); e.currentTarget.blur(); });
    btn('hud-play', () => app.togglePlay(parseFloat(scrub.value)));
    btn('hud-off-minus', () => app.audio.nudgeOffset(-AUDIO.offsetStep));
    btn('hud-off-plus', () => app.audio.nudgeOffset(+AUDIO.offsetStep));
    btn('hud-off-reset', () => app.audio.setOffset(0));
    btn('hud-botany-btn', () => app.toggleBotanyDemo());
    btn('hud-butterfly-btn', () => app.toggleButterfliesDemo());
    btn('hud-sig-btn', () => app.jumpToSignature());

    mediaBtns.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-slot]');
      if (!b) return;
      const slot = parseInt(b.dataset.slot, 10);
      app.selectPreviewSlot(slot);
      b.blur();
    });
  }

  show(v) {
    this.visible = v;
    this.root.hidden = !v;
    document.body.classList.toggle('debug', v);
    this._textT = 0;
  }

  toggle() { this.show(!this.visible); }

  /** Siempre se llama (mide FPS aunque el HUD esté oculto). */
  tick(nowMs, dtMs) {
    this._frames++;
    if (dtMs > this._worst) this._worst = dtMs;
    const el = nowMs - this._fpsT;
    if (el >= 500) {
      this.fps = (this._frames * 1000) / el;
      this.worstMs = this._worst;
      this._frames = 0;
      this._worst = 0;
      this._fpsT = nowMs;
    }
  }

  update(f, nowMs) {
    if (!this.visible) return;
    const e = this.app.engine;

    // Barras: cada frame, sólo transform (sin layout), sólo si cambian.
    const vals = this._vals;
    vals[0] = f.bass; vals[1] = f.mids; vals[2] = f.highs; vals[3] = f.energy; vals[4] = f.beatPulse;
    for (let i = 0; i < 5; i++) {
      const b = this.bars[i];
      const v = Math.round(Math.min(1, Math.max(0, vals[i])) * 200) / 200;
      if (v !== b.last) { b.bar.style.transform = `scaleX(${v})`; b.last = v; }
    }

    // Texto: 10 Hz.
    if (nowMs - this._textT < 100) return;
    this._textT = nowMs;
    const el = this.el, a = this.app.audio, p = this.app.preview;
    const g = this.app.garden, bf = this.app.butterflies, tl = this.app.timeline;
    const pre = this.app.preloader;

    el.time.textContent = fmtTime(f.time);
    el.state.textContent = pre.ready ? a.status : `preload ${pre.loadedCount}/${pre.totalCount}`;
    el.fps.textContent = `${this.fps.toFixed(1)} fps · peor ${this.worstMs.toFixed(1)}ms`;
    el.grid.textContent = `${e.cols}×${e.rows} (HD ${e.fineCols}×${e.fineRows})`;
    el.cells.textContent =
      `celda ${e.cellW.toFixed(2)}×${e.cellH.toFixed(2)}px · micro ${e.fineCellW.toFixed(2)}×${e.fineCellH.toFixed(2)}px · ` +
      `dibujadas ${e.stats.drawn} (${e.stats.fineDrawn} HD, +${e.stats.glowDrawn} glow) · ` +
      `atlas ${e.atlas.count}+${e.fineAtlas.count} · capas ${LAYER_NAMES.length}`;

    for (let i = 0; i < 4; i++) this.bars[i].val.textContent = vals[i].toFixed(2);
    this.bars[4].val.textContent = String(f.beatCount);

    const off = a.offset;
    el.offset.textContent = `${off >= 0 ? '+' : ''}${off.toFixed(3)}s`;

    if (a.sampleRate) {
      const B = a.bins;
      el.audio.textContent =
        `media ${fmtTime(f.mediaTime)} / ${fmtTime(f.duration)} · sr ${a.sampleRate} · ` +
        `bass[${B.bass[0]}–${B.bass[1]}] mids[${B.mids[0]}–${B.mids[1]}] highs[${B.highs[0]}–${B.highs[1]}] · ` +
        `~${f.bpm ? f.bpm.toFixed(0) : '--'}bpm · lat ${(f.latency * 1000).toFixed(1)}ms`;
    } else {
      el.audio.textContent =
        `precarga: ${pre.loadedCount}/${pre.totalCount} (${(pre.progress * 100).toFixed(0)}%) · ` +
        `duración ${fmtTime(f.duration)}`;
    }

    // Telemetría del Timeline y Líricas / Firma
    const sigActive = f.time >= SIGNATURE.startSec && f.time < SIGNATURE.endSec;
    el.sigBtn.classList.toggle('is-active', sigActive);
    const lyr = this.app.lyrics.activeText;
    el.act.textContent =
      `${tl.actName} · master ${(e.masterAlpha * 100).toFixed(0)}%` +
      (sigActive ? ` · firma "Flor Angelina" (${this.app.signature.count} celdas)` : '') +
      (lyr ? ` · ♪ "${lyr}"` : '');

    // Estado del jardín botánico procedural
    el.botanyBtn.classList.toggle('is-active', g.demoMode !== 'off');
    el.botany.textContent =
      `jardín: growth ${(g.growth * 100).toFixed(0)}% · rest ${g.restClose.toFixed(2)} · ` +
      `${g.stats.phaseName} · polen ${g.stats.activePollen}`;

    // Estado de mariposas y crisálidas
    el.butterflyBtn.classList.toggle('is-active', bf.debugState !== 'off');
    el.butterflies.textContent =
      `mariposas [${bf.mode}]: vuelo ${bf.stats.activeFlying} · crisálidas ${bf.stats.activeChrysalis} · ` +
      `estela ${bf.stats.activeDust} · catálogo ${bf.stats.catalogCount} esp.`;

    // Estado de previsualización aislada
    for (let i = 0; i < this.slotBtns.length; i++) {
      const b = this.slotBtns[i];
      const s = parseInt(b.dataset.slot, 10);
      b.classList.toggle('is-active', s > 0 && s === p.slot);
    }
    if (p.id) {
      const info = this.app.media.getInfo(p.id);
      if (info && info.ready) {
        el.media.textContent = `override [${info.label}] · ${info.tw}×${info.th} celdas · rot ${info.rotDeg}°`;
      } else {
        el.media.textContent = `cargando ${p.id}...`;
      }
    } else {
      el.media.textContent = 'timeline activo · F salta a 4:12 ("Flor Angelina") · 1–6 / B / M override manual';
    }

    const scrub = el.scrub;
    if (f.duration > 0 && scrub.max !== String(f.duration)) scrub.max = String(f.duration);
    if (!this.dragging) scrub.value = String(f.mediaTime);
    el.play.innerHTML = f.playing ? '&#10073;&#10073;' : '&#9654;';
  }
}

/* ======================================================================== */
/*  Aplicación                                                              */
/* ======================================================================== */
class App {
  constructor() {
    this.canvas = $('stage');
    this.engine = new AsciiEngine(this.canvas);
    this.audio = new AudioSync();

    this.sky = new Starfield(this.engine);                           // LAYER 0
    this.pulse = new GoldenPulse(this.engine, true);                 // LAYER 0 (oculto hasta 100% preload)
    this.garden = new GardenScene(this.engine);                      // LAYER 1 (jardín botánico)
    this.media = new MediaAsciiProcessor(this.engine);               // LAYER 2 (retratos + video)
    this.butterflies = new ButterflyScene(this.engine, this.garden); // LAYER 3 (mariposas + crisálidas)
    this.lyrics = new LyricsEngine(this.engine);                     // LAYER 4 (líricas exactas)
    this.signature = new SignatureScene(this.engine);                // LAYER 4 ("Flor Angelina")

    this.timeline = new TimelineDirector({
      engine: this.engine,
      sky: this.sky,
      garden: this.garden,
      media: this.media,
      butterflies: this.butterflies,
      lyrics: this.lyrics,
      signature: this.signature,
      onLoopRestart: () => this.restartSeamlessLoop(),
    });

    this.preloader = new AssetPreloader({
      engine: this.engine,
      audio: this.audio,
      media: this.media,
      butterflies: this.butterflies,
    });

    // Estado de override manual en ?debug=1
    const urlDebug = new URLSearchParams(location.search).get('debug') === '1';
    this.debugEnabled = urlDebug;
    this.preview = {
      slot: 0,
      id: null,
      collageStep: 0,
      warmthIdx: 0,
      dissolveDemo: false,
      dissolveT0: 0,
    };
    this._previewOpts = {
      alpha: 1,
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      warmth: undefined,
      dissolve: 0,
      materialize: 1,
      audioBoost: 0,
      beatPulse: 0,
      time: 0,
      layer: LAYER.PORTRAIT,
    };

    this._downX = 0;
    this._downY = 0;

    // Contexto de render preasignado (se muta, no se recrea)
    this.rc = { frame: null, engine: this.engine, now: 0, dt: 0, ambient: 0 };

    this.hud = new Hud(this, urlDebug);
    this.engine.onResize(() => {
      this.sky.onResize();
      this.garden.onResize();
      this.media.onResize();
      this.butterflies.onResize();
      this.lyrics.onResize();
      this.signature.onResize();
    });

    // Lanza la precarga atómica; sólo al terminar 100% enciende el pulso dorado
    this.preloader.loadAll().then(() => {
      this.engine.requestResize(true);
      if (!this.audio.started) {
        document.body.classList.remove('is-loading');
        document.body.classList.add('is-idle');
        this.pulse.rekindle(performance.now() * 0.001);
      }
    });

    this._lastTs = 0;
    this._loop = this._loop.bind(this);
    this._bindInput();
    requestAnimationFrame(this._loop);
  }

  /* ---------------------------------------------------------------------- */
  /*  Modos de prueba y salto rápido a firma                                */
  /* ---------------------------------------------------------------------- */
  clearManualOverrides() {
    this.selectPreviewSlot(0);
    if (this.garden.demoMode !== 'off') {
      this.garden.demoMode = 'off';
    }
    if (this.butterflies.debugState !== 'off') {
      this.butterflies.debugState = 'off';
      this.butterflies.clearAll();
    }
  }

  toggleBotanyDemo() {
    if (!this.preloader.ready) return;
    this.garden.cycleDemoMode(performance.now() * 0.001);
  }

  toggleButterfliesDemo() {
    if (!this.preloader.ready) return;
    this.butterflies.cycleDebugMode(performance.now() * 0.001);
  }

  jumpToSignature() {
    if (!this.preloader.ready) return;
    this.clearManualOverrides();
    const targetSec = 252.0; // inicio del outro acústico previo a "Flor Angelina"
    if (!this.audio.started) {
      this.start(targetSec);
    } else {
      this.audio.seek(targetSec);
      if (this.audio.audio.paused) this.audio.resume();
    }
  }

  selectPreviewSlot(slot) {
    const p = this.preview;
    if (slot === 0 || !PREVIEW_SLOTS[slot]) {
      p.slot = 0;
      p.id = null;
      p.dissolveDemo = false;
      if (!this.audio.started) this.media.pauseVideo();
      return;
    }
    if (!this.preloader.ready) return;

    if (slot === 5) {
      if (p.slot !== 5) {
        p.slot = 5;
        p.collageStep = 0;
        p.id = COLLAGE_CYCLE[0];
      } else {
        p.collageStep++;
        if (p.collageStep >= COLLAGE_CYCLE.length) {
          p.slot = 0;
          p.id = null;
        } else {
          p.id = COLLAGE_CYCLE[p.collageStep];
        }
      }
    } else if (p.slot === slot) {
      p.slot = 0;
      p.id = null;
    } else {
      p.slot = slot;
      p.id = PREVIEW_SLOTS[slot];
    }

    if (p.id === 'video') this.media.ensureVideoPlaying();
  }

  /* ---------------------------------------------------------------------- */
  /*  Transporte y bucle infinito                                           */
  /* ---------------------------------------------------------------------- */
  get isRunning() { return this.audio.started && !this.audio.ended; }

  /**
   * Primer toque / clic del usuario (tras 100% de precarga):
   * desbloquea sincrónicamente AudioContext + <audio> + <video playsinline muted>
   * para compatibilidad total en Safari iOS y Chrome Android, y arranca en 0.000s.
   */
  start(from = AUDIO.startAtSec || 0) {
    if (!this.preloader.ready || this.isRunning) return;
    this.clearManualOverrides();
    this.timeline.resetAllStates();
    this.audio.resetAnalysisState();
    this.pulse.ignite(performance.now() * 0.001);
    document.body.classList.remove('is-idle', 'is-loading');

    this.media.unlockVideoOnGesture();

    this.audio.start(from).catch((err) => {
      console.warn('[main] Reproducción bloqueada o fallida:', err);
      this.pulse.rekindle(performance.now() * 0.001);
      document.body.classList.add('is-idle');
    });
  }

  /** Reinicio automático en AUDIO.startAtSec tras el respiro en negro puro final. */
  restartSeamlessLoop() {
    this.audio.resetAnalysisState();
    this.audio.seek(AUDIO.startAtSec || 0);
    this.audio.resume().catch(() => {});
  }

  togglePlay(fromIfIdle = AUDIO.startAtSec || 0) {
    if (!this.preloader.ready) return;
    if (!this.isRunning) this.start(this.audio.ended ? (AUDIO.startAtSec || 0) : fromIfIdle);
    else this.audio.togglePause();
  }

  seek(t) {
    if (!this.preloader.ready) return;
    this.clearManualOverrides();
    this.audio.seek(t);
  }

  /* ---------------------------------------------------------------------- */
  /*  Entrada (Escritorio + Safari iOS + Chrome Android)                    */
  /* ---------------------------------------------------------------------- */
  _tryStageStart() {
    if (!this.preloader.ready) return;
    if (this.preview.id === 'video') this.media.ensureVideoPlaying();
    const debugBusy = Boolean(this.preview.id) || this.garden.demoMode !== 'off' || this.butterflies.debugState !== 'off';
    if (!this.isRunning && !debugBusy) this.start(AUDIO.startAtSec || 0);
  }

  _bindInput() {
    const engine = this.engine;

    // Detección táctil/puntero universal (Safari iOS, WKWebView WhatsApp/IG, Chrome Android y PC)
    this.canvas.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary) return;
      this._downX = e.clientX;
      this._downY = e.clientY;
    }, { passive: true });

    this.canvas.addEventListener('pointerup', (e) => {
      if (!e.isPrimary) return;
      const dist = Math.hypot(e.clientX - this._downX, e.clientY - this._downY);
      if (dist <= 22) this._tryStageStart();
    });

    this.canvas.addEventListener('touchstart', (e) => {
      if (e.touches && e.touches.length > 0) {
        this._downX = e.touches[0].clientX;
        this._downY = e.touches[0].clientY;
      }
    }, { passive: true });

    this.canvas.addEventListener('touchend', (e) => {
      if (e.changedTouches && e.changedTouches.length > 0) {
        const t = e.changedTouches[0];
        if (Math.hypot(t.clientX - this._downX, t.clientY - this._downY) <= 24) {
          this._tryStageStart();
        }
      } else {
        this._tryStageStart();
      }
    }, { passive: true });

    this.canvas.addEventListener('click', () => this._tryStageStart());

    // Paralaje con puntero / dedo
    window.addEventListener('pointermove', (e) => {
      const w = engine.viewW || window.innerWidth, h = engine.viewH || window.innerHeight;
      this.sky.setPointer((e.clientX / w) * 2 - 1, (e.clientY / h) * 2 - 1);
    }, { passive: true });

    // Bloquea gestos nativos (scroll / zoom / pull-to-refresh) sobre el lienzo
    this.canvas.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

    // Teclado
    window.addEventListener('keydown', (e) => this._onKey(e));

    // Resize / cambio de DPR / rotación móvil
    const req = () => engine.requestResize();
    window.addEventListener('resize', req);
    window.addEventListener('orientationchange', req);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', req);
    const watchDpr = () => {
      try {
        const mq = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
        if (!mq || !mq.addEventListener) return;
        const onChange = () => { req(); mq.removeEventListener('change', onChange); watchDpr(); };
        mq.addEventListener('change', onChange);
      } catch { /* iOS WebKit legacy safe */ }
    };
    if (window.matchMedia) watchDpr();

    if (document.fonts && document.fonts.addEventListener) {
      document.fonts.addEventListener('loadingdone', () => engine.requestResize(true));
    }
  }

  _onKey(e) {
    const k = e.key;
    const inHudControl = e.target instanceof HTMLElement && e.target.closest('#hud');
    if (inHudControl && (k.startsWith('Arrow') || k === ' ' || k === 'Enter')) return;

    if (k === 'd' || k === 'D') {
      this.debugEnabled = true;
      this.hud.toggle();
      return;
    }
    if (k === ' ' || k === 'Enter') {
      e.preventDefault();
      if (!this.preloader.ready) return;
      if (!this.isRunning) this.start(AUDIO.startAtSec || 0);
      else if (k === ' ') this.audio.togglePause();
      return;
    }

    if (!this.debugEnabled && !this.hud.visible) return;

    if (k === 'f' || k === 'F') {
      this.jumpToSignature();
      return;
    }
    if (k === 'b' || k === 'B') {
      this.toggleBotanyDemo();
      return;
    }
    if (k === 'm' || k === 'M') {
      this.toggleButterfliesDemo();
      return;
    }
    if (k >= '1' && k <= '7') {
      this.selectPreviewSlot(k.charCodeAt(0) - 48);
      return;
    }
    if (k === '0' || k === 'Escape') {
      this.clearManualOverrides();
      return;
    }
    if (this.preview.id) {
      if (k === 'w' || k === 'W') {
        this.preview.warmthIdx = (this.preview.warmthIdx + 1) % WARMTH_MODES.length;
        return;
      }
      if (k === 'x' || k === 'X') {
        this.preview.dissolveDemo = !this.preview.dissolveDemo;
        this.preview.dissolveT0 = performance.now() * 0.001;
        return;
      }
      if (k === 'r') {
        this.media.cycleRotationOverride(this.preview.id, 1);
        return;
      }
      if (k === 'R') {
        this.media.resetRotationOverrides();
        return;
      }
    }

    if (!this.hud.visible) return;
    const a = this.audio;
    switch (k) {
      case 'ArrowLeft': e.preventDefault(); this.seek(a.audio.currentTime - (e.shiftKey ? 5 : 1)); break;
      case 'ArrowRight': e.preventDefault(); this.seek(a.audio.currentTime + (e.shiftKey ? 5 : 1)); break;
      case '[': a.nudgeOffset(-AUDIO.offsetStep); break;
      case ']': a.nudgeOffset(+AUDIO.offsetStep); break;
      case '{': a.nudgeOffset(-AUDIO.offsetFineStep); break;
      case '}': a.nudgeOffset(+AUDIO.offsetFineStep); break;
      default: break;
    }
  }

  /* ---------------------------------------------------------------------- */
  /*  Bucle principal                                                       */
  /* ---------------------------------------------------------------------- */
  _loop(ts) {
    requestAnimationFrame(this._loop);

    const dtMs = this._lastTs > 0 ? ts - this._lastTs : 16.667;
    this._lastTs = ts;
    const dt = Math.min(0.1, Math.max(0, dtMs * 0.001));

    const engine = this.engine;
    engine.ensureSize();

    const f = this.audio.update(ts);
    const nowSec = ts * 0.001;

    const manualOverride = Boolean(this.preview.id) || this.garden.demoMode !== 'off' || this.butterflies.debugState !== 'off';
    const timelineActive = this.preloader.ready && !manualOverride && (this.audio.started || f.mediaTime > 0.02);

    const rc = this.rc;
    rc.frame = f;
    rc.now = nowSec;
    rc.dt = dt * (timelineActive ? this.timeline.timeScale : 1.0);
    rc.ambient += rc.dt * (1 + f.energy * 0.8);

    engine.beginFrame();

    if (timelineActive) {
      // Obra cinematográfica completa sincronizada (7 Actos · Capas 0 a 4)
      this.pulse.render(rc); // termina su onda de ignición en los primeros 1.8 s
      this.timeline.render(rc, this.hud.dragging);
    } else {
      // Precarga atómica, pantalla de inicio minimalista o vistas debug aisladas
      engine.masterAlpha = 1.0;
      this.sky.render(rc);
      this.garden.render(rc);
      if (this.preloader.isVisible(nowSec)) {
        this.preloader.render(rc);
      }
      if (!manualOverride) {
        this.pulse.render(rc);
      }
      if (this.preview.id) {
        this.media.setParallax(this.sky.px, this.sky.py);
        const po = this._previewOpts;
        po.warmth = WARMTH_MODES[this.preview.warmthIdx];
        po.audioBoost = f.mids;
        po.beatPulse = f.beatPulse;
        po.time = nowSec;
        if (this.preview.dissolveDemo) {
          const cyc = ((nowSec - this.preview.dissolveT0) * 0.35) % 1;
          po.dissolve = cyc < 0.75 ? cyc / 0.75 : 1 - (cyc - 0.75) / 0.25;
        } else {
          po.dissolve = 0;
        }
        this.media.render(this.preview.id, po);
      }
      this.butterflies.render(rc);
    }

    this.media.tick(nowSec);

    engine.composite();
    engine.draw();

    this.hud.tick(ts, dtMs);
    this.hud.update(f, ts);
  }
}

/* ======================================================================== */
/*  Boot                                                                    */
/* ======================================================================== */
const app = new App();
window.__yellow = app;
