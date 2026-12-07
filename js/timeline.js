/**
 * timeline.js — Guion y Montaje Rítmico de la Historia "Flor Angelina".
 * --------------------------------------------------------------------------
 * Concebido como un Edit cinematográfico mobile/tablet-first donde cada corte,
 * flor en time-lapse, ramo 3D, retrato sin sobre-zoom, mariposa y bloque de
 * líricas en ASCII multi-tipografía dialogan en lados opuestos de la pantalla
 * sincronizados al milisegundo real de "Coldplay - Yellow.mp3" (2.05 – 272.0 s):
 *
 *   Prólogo   (0:02.0 – 0:13.3)  Estrella fugaz · germinación de su Lirio Stargazer
 *   Cap. I    (0:13.3 – 0:35.5)  Explosión · Ramo 3D giratorio en jarrón · Peonías
 *   Cap. II   (0:35.6 – 0:54.5)  Verso 1 · Sus ojos en el cielo + campanillas de oro
 *   Cap. III  (0:54.9 – 1:31.2)  Versos 2–3 · Tulipanes + Su ramo real + Crisálidas
 *   Cap. IV   (1:31.4 – 1:53.2)  Coro 1 · Eclosión · Siluetas 1→2 · Drop en cama
 *   Cap. V    (1:53.3 – 2:15.4)  Interludio · Cerezos blancos + Ramo 3D + 16 mariposas
 *   Cap. VI   (2:15.5 – 2:54.0)  Versos 4–5 · Sus 4 sonrisas al compás + Mosaico 2×2
 *   Cap. VII  (2:54.1 – 3:37.4)  Coro 2 y Clímax · Su video tierno + Lluvia de pétalos
 *   Epílogo   (3:37.5 – 4:32.0)  "It's true" · Flores blancas · "Flor Angelina" → #000
 */
import { LAYER, SIGNATURE, TIMELINE } from './config.js';
import { clamp, lerpColor } from './engine.js';
import { drawRing } from './starfield.js';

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
      open: 1, alpha: 1, scale: 0.62, centerX: 0.5, centerY: 0.52,
      rotY: 0, mirror: false, rc: null,
    };

    this._lastTime = -10;
    this._faunaStage = -1;
    this._shockBirth = -10;
    this._loopCooldownUntil = -1;
    this._firedSpark = false;
    this._firedCrash13 = false;
    this._firedEclose91 = false;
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
    this._firedEclose91 = false;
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
   * Calcula posición editorial (offsetX, offsetY para Media o centerX, centerY para Garden)
   * ubicando siempre el sujeto visual en el lado OPUESTO a las líricas activas!
   */
  _editorialSlot(subjectSide, isPortrait, vBand = 'lower') {
    if (isPortrait) {
      // En vertical (celular y tablet vertical): líricas arriba → sujeto en tercio medio-inferior (o viceversa)
      const cx = subjectSide === 'left' ? 0.44 : subjectSide === 'right' ? 0.56 : 0.50;
      const cy = vBand === 'upper' ? 0.27 : vBand === 'center' ? 0.50 : 0.64;
      return { cx, cy, offX: (cx - 0.5) * 2, offY: (cy - 0.5) * 2 };
    }
    // En horizontal (PC y tablet horizontal): división limpia Izquierda (0.29) vs Derecha (0.71)
    const cx = subjectSide === 'left' ? 0.29 : subjectSide === 'right' ? 0.71 : 0.50;
    const cy = vBand === 'upper' ? 0.30 : 0.51;
    return { cx, cy, offX: (cx - 0.5) * 2, offY: (cy - 0.5) * 2 };
  }

  render(rc, isScrubbing = false) {
    const f = rc.frame;
    const t = Math.max(0, f.time);
    const e = this.engine;
    const isPortrait = (e.viewW || e.cols) / Math.max(1, e.viewH || e.rows) < 1.05;

    // 0) Reinicio infinito tras ~1.5 s de negro puro al terminar el acorde final (271.9 s)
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
      this._firedEclose91 = t >= 91.3;
      this._firedCrash113 = t >= 113.3;
      this._firedClimax196 = t >= 196.0;
      this.butterflies._dAlive.fill(0);
    }
    this._lastTime = t;

    // Ralentización íntima en los dos drops acústicos (108.0–113.2 s y 190.8–195.9 s)
    const drop1 = envTrap(t, 107.8, 108.6, 112.6, 113.3);
    const drop2 = envTrap(t, 190.6, 191.4, 195.2, 196.0);
    const dropSlow = Math.max(drop1, drop2);
    this.timeScale = 1 - 0.55 * dropSlow;

    this.actName = this._resolveActName(t);

    if (t >= TIMELINE.blackoutStartSec) {
      e.masterAlpha = 0.0;
      this.media.pauseVideo();
      return;
    }
    e.masterAlpha = t > 269.0
      ? 1 - easeInOutSine((t - 269.0) / (TIMELINE.blackoutStartSec - 269.0))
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

    // CAPA 1: Escenas Botánicas Volumétricas 3D y Time-Lapse (Estilo Referencia1 + Referencia2)
    this.garden.heroActive = false;
    this._directBotanyStory(t, rc, isPortrait);

    // CAPA 2: Sus Ojos, Siluetas, Ramo Real, 4 Sonrisas y Video (Sin Sobre-Zoom!)
    this._directMediaStory(t, rc.now, f, isPortrait);

    // CAPA 3: Mariposas Tropicales 2.5D, Crisálidas, Luciérnagas y Lluvia de Pétalos
    this._directButterflyStory(t, f, isPortrait);
    this.butterflies.render(rc);

    if (dropSlow > 0.02) {
      this._renderAcousticFireflies(rc.ambient, dropSlow);
    }
    if (t >= 196.0 && t < 222.0) {
      const rainEnv = envTrap(t, 196.0, 197.6, 216.0, 221.5);
      if (rainEnv > 0.01) this._renderAscendingPetalRain(t, rainEnv);
    }

    // CAPA 4: Líricas Cinéticas en ASCII Multi-Tipografía + Firma "Flor Angelina"
    this.lyrics.alphaMul = t > 266.8 ? clamp(1 - sub(t, 266.8, 268.2), 0, 1) : 1.0;
    this.lyrics.render(rc);
    this.signature.render(rc);
  }

  _resolveActName(t) {
    if (t < 13.34) return 'Prólogo · La Semilla';
    if (t < 35.5)  return 'Cap. I · Ramo 3D y Despertar';
    if (t < 54.6)  return 'Cap. II · Su Mirada en las Estrellas';
    if (t < 91.3)  return 'Cap. III · Sus Flores y Crisálidas';
    if (t < 113.3) return 'Cap. IV · Su Silueta y Retrato';
    if (t < 135.4) return 'Cap. V · Danza Botánica 3D';
    if (t < 174.0) return 'Cap. VI · Sus 4 Sonrisas';
    if (t < 217.5) return 'Cap. VII · Su Video y Clímax';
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
    if (!this._firedCrash113 && t >= 113.3) {
      this._firedCrash113 = true;
      this._shockBirth = nowSec;
      this.sky.spawnWave(nowSec, 0.96);
    }
    if (!this._firedClimax196 && t >= 196.0) {
      this._firedClimax196 = true;
      this._shockBirth = nowSec;
      this.sky.spawnWave(nowSec, 1.0);
    }
  }

  /* ---------------------------------------------------------------------- */
  /*  CAPA 1: Dirección de Flores Macro y Ramo 3D Giratorio                 */
  /* ---------------------------------------------------------------------- */
  _hero(kind, open, alpha, scale, slot, rotY, mirror, rc) {
    if (alpha <= 0.01) return;
    const g = this._gOpts;
    g.open = open;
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
    // 1) Prólogo (3.5 – 13.34 s): Capullo de Lirio Stargazer germinando en el centro
    if (t >= 3.5 && t < 13.5) {
      const slot = this._editorialSlot('center', isPortrait, 'center');
      this._hero(
        'stargazer_lily',
        0.04 + 0.32 * easeInOutSine(sub(t, 3.6, 13.3)),
        envTrap(t, 3.5, 4.6, 12.6, 13.5),
        isPortrait ? 0.58 : 0.62,
        slot, 0, false, rc
      );
      return;
    }

    // 2) Cap. I-A (13.34 – 24.6 s): Ramo 3D giratorio en jarrón (Homenaje Referencia2.mp4!)
    if (t >= 13.3 && t < 24.8) {
      const slot = this._editorialSlot('center', isPortrait, 'center');
      this._hero(
        'bouquet_vase_3d',
        0.38 + 0.62 * easeInOutSine(sub(t, 13.3, 19.5)),
        envTrap(t, 13.3, 14.3, 23.8, 24.8),
        isPortrait ? 0.66 : 0.70,
        slot, (t - 13.3) * 0.58, false, rc
      );
      return;
    }

    // 3) Cap. I-B (24.5 – 35.6 s): Peonías carmesí gemelas abriendo en macro (referencia.mp4 00:33)
    if (t >= 24.5 && t < 35.8) {
      const slot = this._editorialSlot('center', isPortrait, 'center');
      this._hero(
        'peonies_crimson',
        0.22 + 0.78 * easeInOutSine(sub(t, 24.6, 33.5)),
        envTrap(t, 24.5, 25.6, 34.6, 35.8),
        isPortrait ? 0.64 : 0.68,
        slot, 0, false, rc
      );
      return;
    }

    // 4) Cap. II cierre (49.4 – 54.6 s · "Yeah, they were all yellow"): Rama de campanillas amarillas!
    if (t >= 49.4 && t < 54.8) {
      const slot = this._editorialSlot('left', isPortrait, isPortrait ? 'upper' : 'center');
      this._hero(
        'forsythia_branch',
        easeInOutSine(sub(t, 49.5, 53.8)),
        envTrap(t, 49.4, 50.2, 53.9, 54.8) * (isPortrait ? 0.0 : 0.95), // en móvil arriba están sus ojos
        0.58,
        slot, 0, false, rc
      );
    }

    // 5) Cap. III-A (54.8 – 63.2 s · "I came along / I wrote a song for you"): Tulipanes dorados!
    if (t >= 54.8 && t < 63.3) {
      const lyrRight = t >= 57.6;
      const slot = this._editorialSlot(lyrRight ? 'left' : 'right', isPortrait, 'lower');
      this._hero(
        'tulips_gold',
        0.25 + 0.75 * easeInOutSine(sub(t, 54.9, 61.5)),
        envTrap(t, 54.8, 55.6, 62.4, 63.3),
        isPortrait ? 0.60 : 0.64,
        slot, 0, lyrRight, rc
      );
      return;
    }

    // 6) Cap. III-C (74.3 – 91.3 s · Verso 3 + 4 crisálidas): Lirio Oriental Stargazer abriendo al 100%!
    if (t >= 74.3 && t < 91.4) {
      const lyrRight = t >= 79.8 && t < 85.3;
      const slot = this._editorialSlot(lyrRight ? 'left' : 'right', isPortrait, 'lower');
      this._hero(
        'stargazer_lily',
        0.22 + 0.78 * easeInOutSine(sub(t, 74.4, 88.5)),
        envTrap(t, 74.3, 75.3, 90.4, 91.4),
        isPortrait ? 0.62 : 0.66,
        slot, 0, lyrRight, rc
      );
      return;
    }

    // 7) Cap. V Interludio Eléctrico (113.3 – 135.5 s): Flores blancas en rama → Ramo 3D giratorio
    if (t >= 113.3 && t < 124.5) {
      const slot = this._editorialSlot('center', isPortrait, 'center');
      this._hero(
        'white_blossoms',
        easeInOutSine(sub(t, 113.4, 122.0)),
        envTrap(t, 113.3, 114.2, 123.5, 124.5),
        isPortrait ? 0.66 : 0.70,
        slot, 0, false, rc
      );
      return;
    }
    if (t >= 124.2 && t < 135.5) {
      const slot = this._editorialSlot('center', isPortrait, 'center');
      this._hero(
        'bouquet_vase_3d',
        1.0,
        envTrap(t, 124.2, 125.2, 134.5, 135.5),
        isPortrait ? 0.68 : 0.72,
        slot, (t - 124.2) * 0.68, false, rc
      );
      return;
    }

    // 8) Clímax Instrumental parte 2 (206.8 – 217.5 s): Ramo 3D giratorio glorioso bajo lluvia de pétalos
    if (t >= 206.8 && t < 217.6) {
      const slot = this._editorialSlot('right', isPortrait, 'lower');
      this._hero(
        'bouquet_vase_3d',
        1.0,
        envTrap(t, 206.8, 208.0, 216.4, 217.6),
        isPortrait ? 0.62 : 0.64,
        slot, (t - 206.8) * 0.75, false, rc
      );
      return;
    }

    // 9) Epílogo Refrain A (217.4 – 231.7 s · "It's true / Look how they shine"): Lirio Stargazer radiante!
    if (t >= 217.4 && t < 231.7) {
      // 217.5 ('right'), 220.8 ('left'), 226.3 ('right') → flor se ubica siempre en el lado opuesto!
      const lyrSide = (t >= 220.7 && t < 226.2) ? 'left' : 'right';
      const slot = this._editorialSlot(lyrSide === 'left' ? 'right' : 'left', isPortrait, 'lower');
      this._hero(
        'stargazer_lily',
        0.30 + 0.70 * easeInOutSine(sub(t, 217.5, 224.5)),
        envTrap(t, 217.4, 218.2, 230.8, 231.7),
        isPortrait ? 0.62 : 0.66,
        slot, 0, lyrSide === 'right', rc
      );
      return;
    }

    // 10) Epílogo Refrain B (231.7 – 252.1 s · "Look how they shine for you"): Flores blancas abriendo!
    if (t >= 231.7 && t < 252.1) {
      const lyrLeft = (t < 237.2) || (t >= 242.7 && t < 248.2);
      const slot = this._editorialSlot(lyrLeft ? 'right' : 'left', isPortrait, 'lower');
      this._hero(
        'white_blossoms',
        0.18 + 0.82 * easeInOutSine(sub(t, 231.8, 246.0)),
        envTrap(t, 231.7, 232.6, 251.0, 252.1),
        isPortrait ? 0.62 : 0.66,
        slot, 0, !lyrLeft, rc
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

    // 1) Cap. II (35.5 – 54.6 s): Sus ojos en el firmamento opuestos a cada verso
    if (t >= 35.5 && t < 54.6) {
      const lyrRight = (t >= 38.3 && t < 43.9) || (t >= 49.4);
      const slot = isPortrait
        ? this._editorialSlot('center', true, 'upper')
        : this._editorialSlot(lyrRight ? 'left' : 'right', false, 'center');
      const kb = easeInOutSine(sub(t, 35.5, 54.6));
      A.alpha = envTrap(t, 35.5, 37.2, 53.0, 54.6) * 0.98;
      A.scale = (isPortrait ? 0.92 : 0.88) * (0.97 + 0.05 * kb);
      A.offsetX = slot.offX;
      A.offsetY = slot.offY;
      A.warmth = undefined;
      A.materialize = sub(t, 35.5, 37.6);
      A.dissolve = sub(t, 52.8, 54.6);
      A.audioBoost = boost;
      A.beatPulse = beat;
      A.time = nowSec;
      this.media.render('eyes', A);
    }

    // 2) Cap. III-B (63.2 – 74.3 s · "And it was called Yellow"): Su ramo real `(4).jpeg`!
    if (t >= 63.2 && t < 74.3) {
      const lyrRight = t >= 68.8;
      const slot = this._editorialSlot(lyrRight ? 'left' : 'right', isPortrait, 'lower');
      const kb = easeInOutSine(sub(t, 63.2, 74.3));
      A.alpha = envTrap(t, 63.2, 64.5, 72.9, 74.3) * 0.98;
      A.scale = 0.90 * (0.96 + 0.06 * kb);
      A.offsetX = slot.offX;
      A.offsetY = slot.offY;
      A.warmth = undefined;
      A.materialize = sub(t, 63.2, 64.8);
      A.dissolve = sub(t, 72.8, 74.3);
      A.audioBoost = boost;
      A.beatPulse = beat;
      A.time = nowSec;
      this.media.render('bouquet_real', A);
    }

    // 3) Cap. IV-A (91.3 – 97.2 s · "Your skin..."): Silueta 1 (cabello largo + ramo dorado)
    if (t >= 91.3 && t < 97.2) {
      const slot = this._editorialSlot('right', isPortrait, 'lower');
      const kb = easeInOutSine(sub(t, 91.3, 97.2));
      A.alpha = envTrap(t, 91.3, 92.6, 95.8, 97.2) * 0.98;
      A.scale = 0.92 * (0.96 + 0.05 * kb);
      A.offsetX = slot.offX;
      A.offsetY = slot.offY;
      A.warmth = undefined;
      A.materialize = sub(t, 91.3, 92.8);
      A.dissolve = sub(t, 95.8, 97.2) * 0.6;
      A.audioBoost = boost;
      A.beatPulse = beat;
      A.time = nowSec;
      this.media.render('silhouette_1', A);
    }

    // 4) Cap. IV-B (96.6 – 108.0 s · "Turn into something beautiful"): Silueta 2 (vestido blanco)
    if (t >= 96.6 && t < 108.0) {
      const lyrLeft = t >= 102.3;
      const slot = this._editorialSlot(lyrLeft ? 'right' : 'left', isPortrait, 'lower');
      const kb = easeInOutSine(sub(t, 96.6, 108.0));
      B.alpha = envTrap(t, 96.6, 98.0, 106.5, 108.0) * 0.98;
      B.scale = 0.92 * (0.96 + 0.05 * kb);
      B.offsetX = slot.offX;
      B.offsetY = slot.offY;
      B.warmth = undefined;
      B.materialize = sub(t, 96.6, 98.2);
      B.dissolve = sub(t, 106.4, 108.0);
      B.audioBoost = boost;
      B.beatPulse = beat;
      B.time = nowSec;
      this.media.render('silhouette_2', B);
    }

    // 5) Cap. IV-C (107.9 – 113.4 s · Drop acústico "You know I love you so"): Retrato en cama!
    if (t >= 107.9 && t < 113.4) {
      const slot = this._editorialSlot('left', isPortrait, 'lower');
      const kb = easeInOutSine(sub(t, 107.9, 113.4));
      A.alpha = envTrap(t, 107.9, 109.0, 112.2, 113.4) * 0.99;
      A.scale = 0.92 * (0.96 + 0.06 * kb);
      A.offsetX = slot.offX;
      A.offsetY = slot.offY;
      A.warmth = undefined;
      A.materialize = sub(t, 107.9, 109.2);
      A.dissolve = sub(t, 112.1, 113.4);
      A.audioBoost = boost * 0.85;
      A.beatPulse = beat * 0.6;
      A.time = nowSec;
      this.media.render('portrait_bed', A);
    }

    // 6) Cap. VI (135.4 – 174.0 s · Versos 4 y 5): Sus 4 sonrisas al ritmo + Mosaico final!
    if (t >= 135.4 && t < 143.8) {
      const lyrRight = t >= 138.2;
      this._renderEditorialPhoto('smile_0', t, 135.4, 136.5, 142.6, 143.8, lyrRight ? 'left' : 'right', boost, beat, nowSec, isPortrait);
    }
    if (t >= 143.6 && t < 154.7) {
      const lyrRight = t >= 149.2;
      this._renderEditorialPhoto('smile_1', t, 143.6, 144.8, 153.4, 154.7, lyrRight ? 'left' : 'right', boost, beat, nowSec, isPortrait);
    }
    if (t >= 154.6 && t < 163.2) {
      const lyrRight = t >= 157.6;
      this._renderEditorialPhoto('smile_2', t, 154.6, 155.7, 162.0, 163.2, lyrRight ? 'left' : 'right', boost, beat, nowSec, isPortrait);
    }
    if (t >= 163.0 && t < 168.8) {
      this._renderEditorialPhoto('smile_3', t, 163.0, 164.0, 167.7, 168.8, 'right', boost, beat, nowSec, isPortrait);
    }
    if (t >= 168.6 && t < 174.1) {
      // Mosaico 2×2 de las 4 sonrisas en "And it was all yellow"
      this._renderEditorialPhoto('collage', t, 168.6, 169.6, 172.9, 174.1, 'left', boost, beat, nowSec, isPortrait);
    }

    // 7) Cap. VII (174.0 – 207.2 s · Coro 2 + Clímax): Su video tierno frunciendo la nariz (nítido y sin sobre-zoom!)
    if (t >= 174.0 && t < 207.2) {
      let subjSide = 'right';
      if (t >= 179.5 && t < 185.1) subjSide = 'left';
      else if (t >= 190.7 && t < 196.0) subjSide = 'left';
      else if (t >= 196.0) subjSide = isPortrait ? 'center' : 'left';

      const slot = this._editorialSlot(subjSide, isPortrait, 'lower');
      const intimate = envTrap(t, 190.8, 191.8, 195.0, 196.0) * 0.05;
      A.alpha = envTrap(t, 174.0, 175.4, 205.4, 207.2) * 0.99;
      A.scale = 0.88 + intimate;
      A.offsetX = slot.offX;
      A.offsetY = slot.offY;
      A.warmth = undefined;
      A.materialize = sub(t, 174.0, 175.6);
      A.dissolve = sub(t, 205.2, 207.2);
      A.audioBoost = boost;
      A.beatPulse = beat;
      A.time = nowSec;
      this.media.render('video', A);
    }

    // En el estallido del clímax (196.0 – 207.0 s) sus ojos brillan arriba acompañando el video
    if (t >= 196.0 && t < 207.2) {
      const slot = isPortrait
        ? this._editorialSlot('center', true, 'upper')
        : this._editorialSlot('right', false, 'center');
      B.alpha = envTrap(t, 196.0, 197.6, 205.4, 207.2) * 0.94;
      B.scale = isPortrait ? 0.84 : 0.82;
      B.offsetX = slot.offX;
      B.offsetY = slot.offY;
      B.warmth = undefined;
      B.materialize = sub(t, 196.0, 197.8);
      B.dissolve = sub(t, 205.2, 207.2);
      B.audioBoost = boost;
      B.beatPulse = beat;
      B.time = nowSec;
      this.media.render('eyes', B);
    }

    // 8) Epílogo íntimo (252.2 – 260.6 s · "Look at the stars"): última mirada suave antes de su nombre
    if (t >= 252.2 && t < 260.6) {
      const slot = this._editorialSlot(t < 255.3 ? 'right' : 'left', isPortrait, 'lower');
      B.alpha = envTrap(t, 252.2, 253.6, 258.8, 260.6) * 0.92;
      B.scale = 0.86;
      B.offsetX = slot.offX;
      B.offsetY = slot.offY;
      B.warmth = undefined;
      B.materialize = sub(t, 252.2, 253.8);
      B.dissolve = sub(t, 258.6, 260.6);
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

    if (t < 74.4) {
      if (this._faunaStage !== 2) {
        this._setFaunaRoster(INTRO_BOUQUET_IDS, 'wander', 0.92);
        this._faunaStage = 2;
      }
      return;
    }

    // Verso 3 (74.4 – 91.3 s): 4 crisálidas brillantes latiendo con el bajo antes del Coro 1
    if (t < 91.3) {
      if (this._faunaStage !== 3) {
        this._setFaunaRoster(PROLOGUE_IDS, 'wander', 0.82);
        for (let k = 0; k < 4; k++) {
          bf.spawnChrysalis(2 + k, CHRYS_HERO_IDS[k], false);
        }
        this._faunaStage = 3;
      }
      const cProg = 0.08 + 0.86 * easeInOutSine(sub(t, 74.4, 91.1));
      for (let k = 0; k < 4; k++) {
        const c = bf.pool[2 + k];
        if (c.state === 1) c.chrysalisProg = cProg;
      }
      return;
    }

    // Coro 1 (91.3 – 113.3 s): Eclosión en 91.3 s → Morpho azul + Azufre amarillo
    if (t < 113.3) {
      if (this._faunaStage !== 4) {
        if (!this._firedEclose91) {
          this._firedEclose91 = true;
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

    // Interludio (113.3 – 135.4 s): 16 mariposas tropicales danzando con las flores y el ramo 3D
    if (t < 135.4) {
      if (this._faunaStage !== 5) {
        this._setFaunaRoster(INTERLUDE_SWARM_IDS, 'orbit', 0.96);
        bf.setOrbitCenter(0.50, 0.50, 0.35, 0.35);
        this._faunaStage = 5;
      }
      return;
    }

    // Versos 4–5 (135.4 – 174.0 s): Vuelo suave acompañando sus 4 sonrisas
    if (t < 174.0) {
      if (this._faunaStage !== 6) {
        this._setFaunaRoster(SMILES_IDS, 'wander', 0.90);
        this._faunaStage = 6;
      }
      return;
    }

    // Coro 2 (174.0 – 196.0 s): Enmarcando su video tierno
    if (t < 196.0) {
      if (this._faunaStage !== 7) {
        this._setFaunaRoster(VIDEO_IDS, 'orbit', 0.92);
        bf.setOrbitCenter(0.50, isPortrait ? 0.56 : 0.50, 0.36, 0.34);
        this._faunaStage = 7;
      }
      return;
    }

    // Clímax + Refrain (196.0 – 259.5 s): Enjambre completo de 25 en vórtice → calma 'wander'
    if (t < SIGNATURE.startSec) {
      if (this._faunaStage !== 8) {
        bf.spawnSwarm(25);
        this._faunaStage = 8;
      }
      if (t < 217.5) {
        bf.setMode('vortex');
        bf.setOrbitCenter(0.50, 0.50, 0.36, 0.38);
      } else {
        bf.setMode('wander');
      }
      return;
    }

    // Cierre Caligráfico (259.5 – 270.4 s): 25 mariposas trazan y coronan "Flor Angelina"
    if (this._faunaStage !== 9) {
      bf.spawnSwarm(25);
      bf.setMode('guideToTarget');
      this._faunaStage = 9;
    }
    bf.setGuideTargets(this.signature.getLiveGuideTargets(t));

    const outroAlpha = t >= SIGNATURE.sweepStartSec
      ? clamp(1 - sub(t, SIGNATURE.sweepStartSec, SIGNATURE.endSec - 0.2), 0, 1)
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
    const dtClimax = t - 196.0;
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
