/**
 * timeline.js — Guion y Montaje Rítmico de la Historia "Flor Angelina".
 * --------------------------------------------------------------------------
 * Edit cinematográfico mobile/tablet-first sincronizado al milisegundo real
 * con los formantes vocales PCM de "Coldplay - Yellow.mp3" (2.05 – 272.0 s):
 *
 *   Prólogo   (0:02.0 – 0:13.3)  Estrella fugaz · Semilla → Capullo 3D Stargazer
 *   Cap. I    (0:13.3 – 0:35.8)  Explosión · Ramo 3D giratorio · Rosa 3D PM.mp4
 *   Cap. II   (0:35.8 – 0:54.8)  Verso 1 · Sus ojos en el cielo + campanillas 3D
 *   Cap. III  (0:55.1 – 1:35.5)  Versos 2–3 · Tulipanes 3D + Ramo real + Lirio 3D
 *   Cap. IV   (1:35.6 – 1:53.0)  Coro 1 · Eclosión · Siluetas 1→2 · Drop en cama
 *   Cap. V    (1:53.0 – 2:15.6)  Interludio · Cerezos 3D + Ramo 3D + 16 mariposas
 *   Cap. VI   (2:15.6 – 2:58.1)  Versos 4–5 · Sus 4 sonrisas al compás + Mosaico 2×2
 *   Cap. VII  (2:58.1 – 3:40.0)  Coro 2 y Clímax · Su video tierno + Rosa 3D + Pétalos
 *   Epílogo   (3:40.0 – 4:32.0)  "It's true" · Lirio/Rosa 3D · "Flor Angelina" → #000
 */
import { LAYER, SIGNATURE, TIMELINE } from './config.js?v=5';
import { clamp, lerpColor } from './engine.js?v=5';
import { drawRing } from './starfield.js?v=5';

const PI = Math.PI;
const TAU = PI * 2;

const easeInOutSine = (x) => 0.5 * (1 - Math.cos(PI * clamp(x, 0, 1)));
const sub = (t, a, b) => clamp((t - a) / (b - a), 0, 1);

export function envTrap(t, i0, i1, o0, o1) {
  if (t <= i0 || t >= o1) return 0;
  if (t < i1) return easeInOutSine((t - i0) / (i1 - i0));
  if (t > o0) return 1 - easeInOutSine((t - o0) / (o1 - o0));
  return 1;
}

function hash2i(a, b) {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const PROLOGUE_IDS = Object.freeze([11, 13]);
const INTRO_BOUQUET_IDS = Object.freeze([28, 1, 11, 13, 5, 21]);
const CHRYS_HERO_IDS = Object.freeze([1, 28, 5, 28]);
const CHORUS1_ORBIT_IDS = Object.freeze([28, 1, 5, 28, 11, 13, 2, 3, 21, 31]);
const INTERLUDE_SWARM_IDS = Object.freeze([
  28, 1, 45, 5, 21, 31, 11, 13, 2, 36, 46, 19, 27, 29, 32, 34,
]);
const SMILES_IDS = Object.freeze([28, 21, 31, 45, 1, 5, 11, 13, 46, 19]);
const VIDEO_IDS = Object.freeze([28, 1, 45, 5, 28, 46, 11, 13, 21, 31, 36, 8]);

export class TimelineDirector {
  constructor(deps) {
    this.engine = deps.engine;
    this.sky = deps.sky;
    this.garden = deps.garden;
    this.media = deps.media;
    this.butterflies = deps.butterflies;
    this.lyrics = deps.lyrics;
    this.signature = deps.signature;
    this.onLoopRestart = deps.onLoopRestart;

    this.gSpark = this.engine.glyph('✦');
    this.gStar = this.engine.glyph('*');
    this.gDot = this.engine.glyph('·');
    this.gPeriod = this.engine.glyph('.');
    this.petalGlyphs = Int32Array.from(['o', '*', '~', '(', ')', '✦'].map((c) => this.engine.glyph(c)));

    this._rainCount = 68;
    this._rainU = new Float32Array(this._rainCount);
    this._rainSpd = new Float32Array(this._rainCount);
    this._rainPhase = new Float32Array(this._rainCount);
    this._rainCol = new Uint32Array(this._rainCount);
    for (let i = 0; i < this._rainCount; i++) {
      const h1 = hash2i(i + 7, 31), h2 = hash2i(i + 19, 83);
      this._rainU[i] = 0.04 + h1 * 0.92;
      this._rainSpd[i] = 0.14 + h2 * 0.18;
      this._rainPhase[i] = h1 * TAU;
      this._rainCol[i] = (i % 3 === 0) ? 0xf48fb1 : (i % 3 === 1) ? 0xffd54f : 0xfff8e1;
    }

    this._fireflyCount = 22;
    this._ffU = new Float32Array(this._fireflyCount);
    this._ffV = new Float32Array(this._fireflyCount);
    for (let i = 0; i < this._fireflyCount; i++) {
      this._ffU[i] = 0.10 + hash2i(i + 3, 61) * 0.80;
      this._ffV[i] = 0.14 + hash2i(i + 17, 29) * 0.72;
    }

    this._mOptsA = {
      alpha: 1, scale: 1, offsetX: 0, offsetY: 0,
      warmth: undefined, dissolve: 0, materialize: 1,
      audioBoost: 0, beatPulse: 0, time: 0, layer: LAYER.PORTRAIT,
    };
    this._mOptsB = {
      alpha: 1, scale: 1, offsetX: 0, offsetY: 0,
      warmth: undefined, dissolve: 0, materialize: 1,
      audioBoost: 0, beatPulse: 0, time: 0, layer: LAYER.PORTRAIT,
    };
    this._gOpts = {
      open: 1, dissolve: 0, alpha: 1, scale: 0.64, centerX: 0.5, centerY: 0.52,
      rotY: 0, mirror: false, rc: null,
    };

    this._lastTime = -10;
    this._faunaStage = -1;
    this._shockBirth = -10;
    this._loopCooldownUntil = -1;
    this._firedSpark = false;
    this._firedCrash13 = false;
    this._firedEclose95 = false;
    this._firedCrash113 = false;
    this._firedClimax196 = false;

    this.actName = 'Prólogo · La Semilla';
    this.timeScale = 1.0;
  }

  resetAllStates() {
    this._lastTime = -10;
    this._faunaStage = -1;
    this._shockBirth = -10;
    this._firedSpark = false;
    this._firedCrash13 = false;
    this._firedEclose95 = false;
    this._firedCrash113 = false;
    this._firedClimax196 = false;

    this.engine.masterAlpha = 1.0;
    this.lyrics.reset();
    this.garden.reset();
    this.butterflies.clearAll();
    this.butterflies.setMode('wander');
    this.butterflies.setGuideTargets(null);
    this.sky.waveAlive.fill(0);
    this.media.rewindAndPauseVideo();
  }

  /**
   * Posiciona el sujeto visual (flor 3D o retrato) siempre en el lado OPUESTO
   * a las líricas activas para composición limpia de Edit en celular, tablet y PC.
   */
  _editorialSlot(subjectSide, isPortrait, vBand = 'lower') {
    if (isPortrait) {
      const cx = subjectSide === 'left' ? 0.45 : subjectSide === 'right' ? 0.55 : 0.50;
      const cy = vBand === 'upper' ? 0.27 : vBand === 'center' ? 0.50 : 0.63;
      return { cx, cy, offX: (cx - 0.5) * 2, offY: (cy - 0.5) * 2 };
    }
    const cx = subjectSide === 'left' ? 0.29 : subjectSide === 'right' ? 0.71 : 0.50;
    const cy = vBand === 'upper' ? 0.30 : 0.51;
    return { cx, cy, offX: (cx - 0.5) * 2, offY: (cy - 0.5) * 2 };
  }

  render(rc, isScrubbing = false) {
    const f = rc.frame;
    const t = Math.max(0, f.time);
    const e = this.engine;
    const isPortrait = (e.viewW || e.cols) / Math.max(1, e.viewH || e.rows) < 1.05;

    // 0) Reinicio infinito tras ~1.5 s de negro puro al extinguirse la guitarra (272.0 s)
    if (
      !isScrubbing &&
      rc.now >= this._loopCooldownUntil &&
      ((f.playing && t >= TIMELINE.loopRestartSec) || f.ended)
    ) {
      this._loopCooldownUntil = rc.now + 1.0;
      this.resetAllStates();
      if (this.onLoopRestart) this.onLoopRestart();
      return;
    }

    const jumped = Math.abs(t - this._lastTime) > 1.25;
    if (jumped) {
      this._faunaStage = -1;
      this._firedSpark = t >= 3.7;
      this._firedCrash13 = t >= 13.34;
      this._firedEclose95 = t >= 91.36;
      this._firedCrash113 = t >= 113.45;
      this._firedClimax196 = t >= 196.55;
      this.butterflies._dAlive.fill(0);
    }
    this._lastTime = t;

    // Ralentización íntima en los dos drops acústicos reales del MP3 (108.4–113.45 s y 191.4–196.55 s)
    const drop1 = envTrap(t, 108.2, 108.9, 112.9, 113.55);
    const drop2 = envTrap(t, 191.2, 191.9, 195.9, 196.62);
    const dropSlow = Math.max(drop1, drop2);
    this.timeScale = 1 - 0.55 * dropSlow;

    this.actName = this._resolveActName(t);

    if (t >= TIMELINE.blackoutStartSec) {
      e.masterAlpha = 0.0;
      this.media.pauseVideo();
      return;
    }
    e.masterAlpha = t > 269.1
      ? 1 - easeInOutSine((t - 269.1) / (TIMELINE.blackoutStartSec - 269.1))
      : 1.0;

    // CAPA 0: Cielo estrellado + ondas + paralaje
    this.sky.render(rc);
    this.media.setParallax(this.sky.px, this.sky.py);
    this._triggerMusicalWaves(t, rc.now);

    if (t >= 2.2 && t <= 4.0) {
      this._renderFallingSpark(t);
    }
    if (this._shockBirth > 0 && rc.now - this._shockBirth < 2.2) {
      this._renderGoldShockwave(rc.now - this._shockBirth);
    }

    // CAPA 1: Escenas Botánicas 3D Z-Buffer + Dispersión de Polen en Viento (Estilo PM.mp4)
    this.garden.heroActive = false;
    this._directBotanyStory(t, rc, isPortrait);

    // CAPA 2: Sus Ojos, Siluetas, Ramo Real, 4 Sonrisas y Video
    this._directMediaStory(t, rc.now, f, isPortrait);

    // CAPA 3: Mariposas Tropicales 2.5D, Crisálidas, Luciérnagas y Lluvia de Pétalos
    this._directButterflyStory(t, f, isPortrait);
    this.butterflies.render(rc);

    if (dropSlow > 0.02) {
      this._renderAcousticFireflies(rc.ambient, dropSlow);
    }
    if (t >= 196.55 && t < 219.5) {
      const rainEnv = envTrap(t, 196.55, 198.0, 215.8, 219.2);
      if (rainEnv > 0.01) this._renderAscendingPetalRain(t, rainEnv);
    }

    // CAPA 4: Líricas Cinéticas Palabra por Palabra en ASCII + Caligrafía "Flor Angelina"
    this.lyrics.alphaMul = t > 264.6 ? clamp(1 - sub(t, 264.6, 265.4), 0, 1) : 1.0;
    this.lyrics.render(rc);
    this.signature.render(rc);
  }

  _resolveActName(t) {
    if (t < 13.34) return 'Prólogo · La Semilla';
    if (t < 35.75) return 'Cap. I · Floración 3D y Ramo';
    if (t < 52.5)  return 'Cap. II · Su Mirada en las Estrellas';
    if (t < 91.35) return 'Cap. III · Sus Flores 3D y Crisálidas';
    if (t < 113.5) return 'Cap. IV · Su Silueta y Retrato';
    if (t < 135.55) return 'Cap. V · Danza Botánica 3D';
    if (t < 174.3) return 'Cap. VI · Sus 4 Sonrisas';
    if (t < 217.15) return 'Cap. VII · Su Video y Clímax';
    return 'Epílogo · Flor Angelina';
  }

  _triggerMusicalWaves(t, nowSec) {
    if (!this._firedSpark && t >= 3.7) {
      this._firedSpark = true;
      this.sky.spawnWave(nowSec, 0.85);
    }
    if (!this._firedCrash13 && t >= 13.34) {
      this._firedCrash13 = true;
      this._shockBirth = nowSec;
      this.sky.spawnWave(nowSec, 1.0);
    }
    if (!this._firedCrash113 && t >= 113.45) {
      this._firedCrash113 = true;
      this._shockBirth = nowSec;
      this.sky.spawnWave(nowSec, 0.96);
    }
    if (!this._firedClimax196 && t >= 196.55) {
      this._firedClimax196 = true;
      this._shockBirth = nowSec;
      this.sky.spawnWave(nowSec, 1.0);
    }
  }

  /* ---------------------------------------------------------------------- */
  /*  CAPA 1: Dirección de Flores 3D Z-Buffer + Dispersión de Polen PM.mp4  */
  /* ---------------------------------------------------------------------- */
  _hero(kind, open, dissolve, alpha, scale, slot, rotY, mirror, rc) {
    if (alpha <= 0.01) return;
    const g = this._gOpts;
    g.open = open;
    g.dissolve = dissolve;
    g.alpha = alpha;
    g.scale = scale;
    g.centerX = slot.cx;
    g.centerY = slot.cy;
    g.rotY = rotY;
    g.mirror = mirror;
    g.rc = rc;
    this.garden.renderHero(kind, g);
  }

  _directBotanyStory(t, rc, isPortrait) {
    // 1) Prólogo (3.5 – 13.34 s): Semilla → Capullo 3D de Lirio Stargazer germinando
    if (t >= 3.5 && t < 13.45) {
      const slot = this._editorialSlot('center', isPortrait, 'center');
      this._hero(
        'stargazer_lily',
        0.02 + 0.34 * easeInOutSine(sub(t, 3.6, 13.2)),
        sub(t, 12.3, 13.4),
        envTrap(t, 3.5, 4.5, 12.8, 13.45),
        isPortrait ? 0.62 : 0.66,
        slot, 0, false, rc
      );
      return;
    }

    // 2) Cap. I-A (13.34 – 24.7 s): Ramo 3D giratorio en jarrón de cristal (Referencia2.mp4!)
    if (t >= 13.3 && t < 24.8) {
      const slot = this._editorialSlot('center', isPortrait, 'center');
      this._hero(
        'bouquet_vase_3d',
        0.28 + 0.72 * easeInOutSine(sub(t, 13.3, 20.0)),
        sub(t, 23.2, 24.75),
        envTrap(t, 13.3, 14.2, 24.0, 24.8),
        isPortrait ? 0.68 : 0.72,
        slot, (t - 13.3) * 0.56, false, rc
      );
      return;
    }

    // 3) Cap. I-B (24.6 – 35.85 s): Rosa Filotáctica 3D de 26 pétalos abriendo desde semilla → ráfaga de polen (PM.mp4!)
    if (t >= 24.6 && t < 35.9) {
      const slot = this._editorialSlot('center', isPortrait, 'center');
      this._hero(
        'rose_bloom_3d',
        0.02 + 0.98 * easeInOutSine(sub(t, 24.7, 33.4)),
        sub(t, 33.9, 35.85),
        envTrap(t, 24.6, 25.4, 35.1, 35.9),
        isPortrait ? 0.68 : 0.72,
        slot, (t - 24.6) * 0.42, false, rc
      );
      return;
    }

    // 4) Cap. II cierre (49.7 – 52.5 s · "Yeah, they were all yellow"): Rama 3D de campanillas doradas
    if (t >= 49.7 && t < 52.55 && !isPortrait) {
      const slot = this._editorialSlot('left', false, 'center');
      this._hero(
        'forsythia_branch',
        0.10 + 0.90 * easeInOutSine(sub(t, 49.75, 51.6)),
        sub(t, 51.7, 52.5),
        envTrap(t, 49.7, 50.2, 51.9, 52.55),
        0.62,
        slot, 0, false, rc
      );
    }

    // 5) Cap. III-A (52.5 – 60.85 s · "I came along / I wrote a song for you"): Tulipanes Cáliz 3D Oro y Llama!
    if (t >= 52.5 && t < 60.9) {
      const lyrRight = t >= 55.0;
      const slot = this._editorialSlot(lyrRight ? 'left' : 'right', isPortrait, 'lower');
      this._hero(
        'tulips_gold',
        0.04 + 0.96 * easeInOutSine(sub(t, 52.6, 58.8)),
        sub(t, 59.4, 60.85),
        envTrap(t, 52.5, 53.2, 60.1, 60.9),
        isPortrait ? 0.64 : 0.68,
        slot, 0, lyrRight, rc
      );
      return;
    }

    // 6) Cap. III-C (71.6 – 91.4 s · Verso 3 + 4 crisálidas): Lirio Oriental Stargazer 3D Trompeta Real!
    if (t >= 71.6 && t < 91.45) {
      const lyrRight = t >= 77.15 && t < 83.0;
      const slot = this._editorialSlot(lyrRight ? 'left' : 'right', isPortrait, 'lower');
      this._hero(
        'stargazer_lily',
        0.05 + 0.95 * easeInOutSine(sub(t, 71.7, 87.2)),
        sub(t, 89.4, 91.38),
        envTrap(t, 71.6, 72.5, 90.5, 91.45),
        isPortrait ? 0.66 : 0.70,
        slot, 0, lyrRight, rc
      );
      return;
    }

    // 7) Cap. V Interludio Eléctrico (113.45 – 135.6 s): Rama 3D de Cerezos Blancos → Ramo 3D Giratorio
    if (t >= 113.45 && t < 124.5) {
      const slot = this._editorialSlot('center', isPortrait, 'center');
      this._hero(
        'white_blossoms',
        0.05 + 0.95 * easeInOutSine(sub(t, 113.55, 121.6)),
        sub(t, 122.7, 124.45),
        envTrap(t, 113.45, 114.3, 123.7, 124.5),
        isPortrait ? 0.68 : 0.72,
        slot, 0, false, rc
      );
      return;
    }
    if (t >= 124.2 && t < 135.65) {
      const slot = this._editorialSlot('center', isPortrait, 'center');
      this._hero(
        'bouquet_vase_3d',
        0.45 + 0.55 * easeInOutSine(sub(t, 124.2, 128.5)),
        sub(t, 133.9, 135.6),
        envTrap(t, 124.2, 125.1, 134.8, 135.65),
        isPortrait ? 0.70 : 0.74,
        slot, (t - 124.2) * 0.66, false, rc
      );
      return;
    }

    // 8) Clímax Instrumental parte 2 (207.2 – 217.25 s): Rosa Filotáctica 3D floreciendo bajo la lluvia de pétalos!
    if (t >= 207.2 && t < 217.3) {
      const slot = this._editorialSlot('center', isPortrait, 'center');
      this._hero(
        'rose_bloom_3d',
        0.04 + 0.96 * easeInOutSine(sub(t, 207.3, 214.8)),
        sub(t, 215.6, 217.25),
        envTrap(t, 207.2, 208.1, 216.5, 217.3),
        isPortrait ? 0.68 : 0.72,
        slot, (t - 207.2) * 0.52, false, rc
      );
      return;
    }

    // 9) Epílogo Refrain A (217.15 – 237.9 s · "It's true / Look how they shine"): Lirio Stargazer 3D!
    if (t >= 217.15 && t < 237.95) {
      // Cues: 217.18 ('right'), 221.28 ('left'), 226.86 ('right'), 232.38 ('left')
      const lyrLeft = (t >= 221.2 && t < 226.8) || (t >= 232.3);
      const slot = this._editorialSlot(lyrLeft ? 'right' : 'left', isPortrait, 'lower');
      this._hero(
        'stargazer_lily',
        0.08 + 0.92 * easeInOutSine(sub(t, 217.2, 231.0)),
        sub(t, 236.1, 237.9),
        envTrap(t, 217.15, 218.0, 237.1, 237.95),
        isPortrait ? 0.65 : 0.68,
        slot, 0, !lyrLeft, rc
      );
      return;
    }

    // 10) Epílogo Refrain B (237.85 – 251.8 s · "Look how they shine for you"): Rosa 3D + ráfaga de polen!
    if (t >= 237.85 && t < 251.82) {
      // Cues: 237.90 ('right'), 243.40 ('left'), 248.96 ('right')
      const lyrLeft = t >= 243.3 && t < 248.9;
      const slot = this._editorialSlot(lyrLeft ? 'right' : 'left', isPortrait, 'lower');
      this._hero(
        'rose_bloom_3d',
        0.06 + 0.94 * easeInOutSine(sub(t, 237.9, 248.0)),
        sub(t, 249.9, 251.75),
        envTrap(t, 237.85, 238.7, 251.0, 251.82),
        isPortrait ? 0.65 : 0.68,
        slot, (t - 237.85) * 0.44, !lyrLeft, rc
      );
    }
  }

  /* ---------------------------------------------------------------------- */
  /*  CAPA 2: Dirección Narrativa de Fotos y Video (Encuadre Limpio Edit)   */
  /* ---------------------------------------------------------------------- */
  _directMediaStory(t, nowSec, f, isPortrait) {
    const A = this._mOptsA;
    const B = this._mOptsB;
    const boost = f.mids;
    const beat = f.beatPulse;

    // 1) Cap. II (35.7 – 52.5 s): Sus ojos en el firmamento opuestos a cada estrofa del Verso 1
    if (t >= 35.7 && t < 52.5) {
      const lyrRight = (t >= 38.7 && t < 44.1) || (t >= 49.7);
      const slot = isPortrait
        ? this._editorialSlot('center', true, 'upper')
        : this._editorialSlot(lyrRight ? 'left' : 'right', false, 'center');
      const kb = easeInOutSine(sub(t, 35.7, 52.5));
      A.alpha = envTrap(t, 35.7, 37.2, 51.1, 52.5) * 0.98;
      A.scale = (isPortrait ? 0.92 : 0.88) * (0.97 + 0.05 * kb);
      A.offsetX = slot.offX;
      A.offsetY = slot.offY;
      A.warmth = undefined;
      A.materialize = sub(t, 35.7, 37.6);
      A.dissolve = sub(t, 51.0, 52.5);
      A.audioBoost = boost;
      A.beatPulse = beat;
      A.time = nowSec;
      this.media.render('eyes', A);
    }

    // 2) Cap. III-B (60.8 – 71.6 s · "And all the things you do / And it was called Yellow"): Su ramo real `(4).jpeg`!
    if (t >= 60.8 && t < 71.6) {
      const lyrRight = t >= 66.4;
      const slot = this._editorialSlot(lyrRight ? 'left' : 'right', isPortrait, 'lower');
      const kb = easeInOutSine(sub(t, 60.8, 71.6));
      A.alpha = envTrap(t, 60.8, 61.9, 70.3, 71.6) * 0.98;
      A.scale = 0.90 * (0.96 + 0.06 * kb);
      A.offsetX = slot.offX;
      A.offsetY = slot.offY;
      A.warmth = undefined;
      A.materialize = sub(t, 60.8, 62.1);
      A.dissolve = sub(t, 70.2, 71.6);
      A.audioBoost = boost;
      A.beatPulse = beat;
      A.time = nowSec;
      this.media.render('bouquet_real', A);
    }

    // 3) Cap. IV-A (91.3 – 97.6 s · "Your skin, oh yeah, your skin and bones"): Silueta 1 `(2).jpeg`
    if (t >= 91.3 && t < 97.6) {
      const slot = this._editorialSlot('right', isPortrait, 'lower');
      const kb = easeInOutSine(sub(t, 91.3, 97.6));
      A.alpha = envTrap(t, 91.3, 92.5, 96.4, 97.6) * 0.98;
      A.scale = 0.92 * (0.96 + 0.05 * kb);
      A.offsetX = slot.offX;
      A.offsetY = slot.offY;
      A.warmth = undefined;
      A.materialize = sub(t, 91.3, 92.7);
      A.dissolve = sub(t, 96.4, 97.6) * 0.65;
      A.audioBoost = boost;
      A.beatPulse = beat;
      A.time = nowSec;
      this.media.render('silhouette_1', A);
    }

    // 4) Cap. IV-B (97.2 – 109.1 s · "Turn into something beautiful / And you know, you know I love you so"): Silueta 2 `(3).jpeg`
    if (t >= 97.2 && t < 109.1) {
      const lyrLeft = t >= 103.25;
      const slot = this._editorialSlot(lyrLeft ? 'right' : 'left', isPortrait, 'lower');
      const kb = easeInOutSine(sub(t, 97.2, 109.1));
      B.alpha = envTrap(t, 97.2, 98.4, 107.7, 109.1) * 0.98;
      B.scale = 0.92 * (0.96 + 0.05 * kb);
      B.offsetX = slot.offX;
      B.offsetY = slot.offY;
      B.warmth = undefined;
      B.materialize = sub(t, 97.2, 98.6);
      B.dissolve = sub(t, 107.6, 109.1);
      B.audioBoost = boost;
      B.beatPulse = beat;
      B.time = nowSec;
      this.media.render('silhouette_2', B);
    }

    // 5) Cap. IV-C (108.7 – 113.6 s · Drop acústico "You know I love you so"): Retrato íntimo en cama `(5).jpeg`!
    if (t >= 108.7 && t < 113.6) {
      const slot = this._editorialSlot('left', isPortrait, 'lower');
      const kb = easeInOutSine(sub(t, 108.7, 113.6));
      A.alpha = envTrap(t, 108.7, 109.8, 112.5, 113.6) * 0.99;
      A.scale = 0.92 * (0.96 + 0.06 * kb);
      A.offsetX = slot.offX;
      A.offsetY = slot.offY;
      A.warmth = undefined;
      A.materialize = sub(t, 108.7, 110.0);
      A.dissolve = sub(t, 112.4, 113.6);
      A.audioBoost = boost * 0.85;
      A.beatPulse = beat * 0.6;
      A.time = nowSec;
      this.media.render('portrait_bed', A);
    }

    // 6) Cap. VI (135.55 – 174.35 s · Versos 4 y 5): Sus 4 sonrisas al compás exacto + Mosaico 2×2!
    if (t >= 135.55 && t < 143.55) {
      const lyrRight = t >= 137.95;
      this._renderEditorialPhoto('smile_0', t, 135.55, 136.5, 142.5, 143.55, lyrRight ? 'left' : 'right', boost, beat, nowSec, isPortrait);
    }
    if (t >= 143.45 && t < 152.3) {
      const lyrRight = t >= 149.45;
      this._renderEditorialPhoto('smile_1', t, 143.45, 144.5, 151.2, 152.3, lyrRight ? 'left' : 'right', boost, beat, nowSec, isPortrait);
    }
    if (t >= 152.2 && t < 160.25) {
      const lyrRight = t >= 154.6;
      this._renderEditorialPhoto('smile_2', t, 152.2, 153.1, 159.2, 160.25, lyrRight ? 'left' : 'right', boost, beat, nowSec, isPortrait);
    }
    if (t >= 160.15 && t < 166.1) {
      this._renderEditorialPhoto('smile_3', t, 160.15, 161.1, 165.0, 166.1, 'right', boost, beat, nowSec, isPortrait);
    }
    if (t >= 165.95 && t < 174.35) {
      // Mosaico 2×2 de las 4 sonrisas en "And it was all yellow" (166.06 – 172.00 s)
      this._renderEditorialPhoto('collage', t, 165.95, 167.0, 173.1, 174.35, 'left', boost, beat, nowSec, isPortrait);
    }

    // 7) Cap. VII (174.3 – 207.4 s · Coro 2 + Drop + Clímax): Su video tierno frunciendo la nariz!
    if (t >= 174.3 && t < 207.4) {
      let subjSide = 'right'; // 174.36–180.22 lyrics left → video right
      if (t >= 180.4 && t < 186.3) subjSide = 'left';         // "Turn into something beautiful" right
      else if (t >= 193.25 && t < 197.3) subjSide = 'left';   // Drop "For you I'd bleed myself dry" right
      else if (t >= 197.3) subjSide = isPortrait ? 'center' : 'left';

      const slot = this._editorialSlot(subjSide, isPortrait, 'lower');
      const intimate = envTrap(t, 191.2, 192.2, 195.8, 196.7) * 0.05;
      A.alpha = envTrap(t, 174.3, 175.6, 205.6, 207.4) * 0.99;
      A.scale = 0.88 + intimate;
      A.offsetX = slot.offX;
      A.offsetY = slot.offY;
      A.warmth = undefined;
      A.materialize = sub(t, 174.3, 175.8);
      A.dissolve = sub(t, 205.4, 207.4);
      A.audioBoost = boost;
      A.beatPulse = beat;
      A.time = nowSec;
      this.media.render('video', A);
    }

    // En el estallido del clímax (196.55 – 207.4 s) sus ojos regresan brillando en el firmamento
    if (t >= 196.55 && t < 207.4) {
      const slot = isPortrait
        ? this._editorialSlot('center', true, 'upper')
        : this._editorialSlot('right', false, 'center');
      B.alpha = envTrap(t, 196.55, 198.0, 205.6, 207.4) * 0.94;
      B.scale = isPortrait ? 0.84 : 0.82;
      B.offsetX = slot.offX;
      B.offsetY = slot.offY;
      B.warmth = undefined;
      B.materialize = sub(t, 196.55, 198.2);
      B.dissolve = sub(t, 205.4, 207.4);
      B.audioBoost = boost;
      B.beatPulse = beat;
      B.time = nowSec;
      this.media.render('eyes', B);
    }

    // 8) Epílogo acústico íntimo (251.75 – 260.9 s · "Look at the stars / Look how they shine for you")
    if (t >= 251.75 && t < 260.9) {
      const slot = this._editorialSlot(t < 254.5 ? 'right' : 'left', isPortrait, 'lower');
      B.alpha = envTrap(t, 251.75, 253.1, 259.2, 260.9) * 0.92;
      B.scale = 0.86;
      B.offsetX = slot.offX;
      B.offsetY = slot.offY;
      B.warmth = undefined;
      B.materialize = sub(t, 251.75, 253.3);
      B.dissolve = sub(t, 259.0, 260.9);
      B.audioBoost = boost * 0.7;
      B.beatPulse = beat * 0.5;
      B.time = nowSec;
      this.media.render('eyes', B);
    }
  }

  _renderEditorialPhoto(id, t, i0, i1, o0, o1, subjectSide, boost, beat, nowSec, isPortrait) {
    const o = this._mOptsB;
    const slot = this._editorialSlot(subjectSide, isPortrait, 'lower');
    const kb = easeInOutSine(sub(t, i0, o1));
    o.alpha = envTrap(t, i0, i1, o0, o1) * 0.98;
    o.scale = (id === 'collage' ? 0.94 : 0.90) * (0.96 + 0.05 * kb);
    o.offsetX = slot.offX;
    o.offsetY = slot.offY;
    o.warmth = undefined;
    o.materialize = sub(t, i0, i1 + 0.3);
    o.dissolve = sub(t, o0, o1);
    o.audioBoost = boost;
    o.beatPulse = beat;
    o.time = nowSec;
    this.media.render(id, o);
  }

  /* ---------------------------------------------------------------------- */
  /*  CAPA 3: Coreografía de Mariposas y Crisálidas                         */
  /* ---------------------------------------------------------------------- */
  _setFaunaRoster(ids, mode, alpha = 1.0) {
    const bf = this.butterflies;
    const vw = this.engine.viewW || 1280, vh = this.engine.viewH || 800;
    bf.setMode(mode);

    const n = Math.min(bf.pool.length, ids.length);
    for (let i = 0; i < bf.pool.length; i++) {
      const b = bf.pool[i];
      if (i >= n) {
        b.state = 0;
        continue;
      }
      const sp = bf.getSpecies(ids[i]);
      if (b.state !== 2) {
        const ang = (i / n) * TAU;
        const rad = 0.24 + 0.16 * hash2i(i + 9, 41);
        b.x = vw * (0.5 + Math.cos(ang) * rad);
        b.y = vh * (0.5 + Math.sin(ang) * rad);
        b.vx = Math.cos(ang + 1.3) * 45;
        b.vy = Math.sin(ang + 1.3) * 35;
        b.wingPhase = (i * 0.9) % TAU;
        b.flapHz = 2.5 + hash2i(i, 17) * 1.6;
        b.glideTimer = -0.8 - hash2i(i, 61) * 1.5;
        b.perchTimer = 0;
        b.heading = 0;
      }
      b.state = 2;
      b.species = sp;
      b.scale = sp ? sp.scale : 1.0;
      b.unfold = 1.0;
      b.alpha = alpha;
      b.orbitPhase = (i / n) * TAU;
    }
  }

  _directButterflyStory(t, f, isPortrait) {
    const bf = this.butterflies;

    if (t < 6.0) {
      if (this._faunaStage !== 0) {
        bf.clearAll();
        this._faunaStage = 0;
      }
      return;
    }

    if (t < 13.34) {
      if (this._faunaStage !== 1) {
        this._setFaunaRoster(PROLOGUE_IDS, 'wander', 0.85);
        this._faunaStage = 1;
      }
      const fadeIn = sub(t, 6.0, 9.5);
      for (let i = 0; i < 2; i++) bf.pool[i].alpha = fadeIn * 0.85;
      return;
    }

    if (t < 71.7) {
      if (this._faunaStage !== 2) {
        this._setFaunaRoster(INTRO_BOUQUET_IDS, 'wander', 0.92);
        this._faunaStage = 2;
      }
      return;
    }

    // Verso 3 (71.7 – 91.36 s): 4 crisálidas brillantes latiendo con el bajo antes del Coro 1
    if (t < 91.36) {
      if (this._faunaStage !== 3) {
        this._setFaunaRoster(PROLOGUE_IDS, 'wander', 0.82);
        for (let k = 0; k < 4; k++) {
          bf.spawnChrysalis(2 + k, CHRYS_HERO_IDS[k], false);
        }
        this._faunaStage = 3;
      }
      const cProg = 0.08 + 0.88 * easeInOutSine(sub(t, 71.7, 91.1));
      for (let k = 0; k < 4; k++) {
        const c = bf.pool[2 + k];
        if (c.state === 1) c.chrysalisProg = cProg;
      }
      return;
    }

    // Coro 1 (91.36 – 113.45 s): Eclosión exacta en "Your skin" → Morpho azul + Azufre amarillo
    if (t < 113.45) {
      if (this._faunaStage !== 4) {
        if (!this._firedEclose95) {
          this._firedEclose95 = true;
          for (let k = 0; k < 4; k++) {
            const c = bf.pool[2 + k];
            if (c.state === 1) bf._triggerEclosionTakeoff(c, 2 + k);
          }
        }
        this._setFaunaRoster(CHORUS1_ORBIT_IDS, 'orbit', 0.95);
        bf.setOrbitCenter(0.50, isPortrait ? 0.54 : 0.50, 0.36, 0.34);
        this._faunaStage = 4;
      }
      return;
    }

    // Interludio (113.45 – 135.55 s): 16 mariposas tropicales danzando con las flores 3D
    if (t < 135.55) {
      if (this._faunaStage !== 5) {
        this._setFaunaRoster(INTERLUDE_SWARM_IDS, 'orbit', 0.96);
        bf.setOrbitCenter(0.50, 0.50, 0.35, 0.35);
        this._faunaStage = 5;
      }
      return;
    }

    // Versos 4–5 (135.55 – 174.3 s): Vuelo suave acompañando sus 4 sonrisas
    if (t < 174.3) {
      if (this._faunaStage !== 6) {
        this._setFaunaRoster(SMILES_IDS, 'wander', 0.90);
        this._faunaStage = 6;
      }
      return;
    }

    // Coro 2 (174.3 – 196.55 s): Enmarcando su video tierno
    if (t < 196.55) {
      if (this._faunaStage !== 7) {
        this._setFaunaRoster(VIDEO_IDS, 'orbit', 0.92);
        bf.setOrbitCenter(0.50, isPortrait ? 0.56 : 0.50, 0.36, 0.34);
        this._faunaStage = 7;
      }
      return;
    }

    // Clímax + Refrain (196.55 – 263.4 s): Enjambre completo de 25 en vórtice → calma 'wander'
    if (t < SIGNATURE.startSec) {
      if (this._faunaStage !== 8) {
        bf.spawnSwarm(25);
        this._faunaStage = 8;
      }
      if (t < 217.2) {
        bf.setMode('vortex');
        bf.setOrbitCenter(0.50, 0.50, 0.36, 0.38);
      } else {
        bf.setMode('wander');
      }
      return;
    }

    // Cierre Caligráfico (263.4 – 270.5 s): 25 mariposas trazan y coronan "Flor Angelina"
    if (this._faunaStage !== 9) {
      bf.spawnSwarm(25);
      bf.setMode('guideToTarget');
      this._faunaStage = 9;
    }
    bf.setGuideTargets(this.signature.getLiveGuideTargets(t));

    const outroAlpha = t >= SIGNATURE.sweepStartSec
      ? clamp(1 - sub(t, SIGNATURE.sweepStartSec, SIGNATURE.endSec - 0.15), 0, 1)
      : 1.0;
    for (let i = 0; i < bf.pool.length; i++) {
      if (bf.pool[i].state === 2) bf.pool[i].alpha = outroAlpha;
    }
    void f;
  }

  /* ---------------------------------------------------------------------- */
  /*  Efectos Atmosféricos Poéticos                                         */
  /* ---------------------------------------------------------------------- */
  _renderFallingSpark(t) {
    const e = this.engine;
    const p = clamp((t - 2.2) / 1.5, 0, 1);
    const easeP = p * p * (3 - 2 * p);
    const cx = Math.round(0.50 * (e.cols - 1));
    const cy = Math.round((0.05 + easeP * 0.52) * (e.rows - 1));

    if (t <= 3.72) {
      e.putForce(LAYER.BUTTERFLY, cx, cy, this.gSpark, 0xfff8e1, 1.0, 0.95);
      for (let k = 1; k <= 7; k++) {
        const fade = 1 - k / 8;
        const gl = k < 3 ? this.gStar : k < 5 ? this.gPeriod : this.gDot;
        e.put(LAYER.BUTTERFLY, cx, cy - k, gl, lerpColor(0xffb300, 0xfff8e1, fade), fade * 0.85, fade * 0.6);
      }
    } else {
      const k = (t - 3.7) / 0.3;
      drawRing(e, LAYER.GARDEN, cx, cy, k * e.cellW * 10, this.gDot, 0xffd54f, (1 - k) * 0.85, 0.4 * (1 - k), 0, 0, 120);
    }
  }

  _renderGoldShockwave(ageSec) {
    const e = this.engine;
    const k = clamp(ageSec / 2.2, 0, 1);
    const halfDiag = Math.sqrt(e.viewW * e.viewW + e.viewH * e.viewH) * 0.52;
    const r = (1 - Math.pow(1 - k, 2.4)) * halfDiag;
    const alpha = (1 - k) * (1 - k) * 0.60;
    drawRing(e, LAYER.BUTTERFLY, e.cols * 0.5, e.rows * 0.5, r, this.gDot, 0xffd54f, alpha, alpha * 0.55, 0.4, ageSec * 4, 720);
  }

  _renderAcousticFireflies(amb, env) {
    const e = this.engine;
    for (let i = 0; i < this._fireflyCount; i++) {
      const u = this._ffU[i] + Math.sin(amb * 0.45 + i * 1.7) * 0.035;
      const v = this._ffV[i] + Math.cos(amb * 0.38 + i * 2.3) * 0.035;
      const pulse = 0.4 + 0.6 * Math.sin(amb * 2.2 + i * 1.9);
      const a = env * pulse * 0.82;
      if (a <= 0.04) continue;
      const gl = pulse > 0.82 ? this.gSpark : this.gDot;
      e.put(LAYER.BUTTERFLY, Math.round(u * e.cols), Math.round(v * e.rows), gl, 0xffe082, a, a * 0.75);
    }
  }

  _renderAscendingPetalRain(t, env) {
    const e = this.engine;
    const dtClimax = t - 195.9;
    for (let i = 0; i < this._rainCount; i++) {
      const cyc = (dtClimax * this._rainSpd[i] + (i / this._rainCount)) % 1;
      const v = 1.02 - cyc * 1.08;
      if (v < -0.02 || v > 1.0) continue;
      const u = this._rainU[i] + Math.sin(cyc * 6.5 + this._rainPhase[i]) * 0.035;
      const fade = cyc < 0.12 ? cyc / 0.12 : cyc > 0.82 ? (1 - cyc) / 0.18 : 1;
      const a = env * fade * 0.78;
      const gl = this.petalGlyphs[i % this.petalGlyphs.length];
      e.put(LAYER.BUTTERFLY, Math.round(u * (e.cols - 1)), Math.round(v * (e.rows - 1)), gl, this._rainCol[i], a, a * 0.45);
    }
  }
}
