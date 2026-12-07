/**
 * botany.js — Motor Botánico Volumétrico 3D + Time-Lapse Macro en ASCII Puro.
 * --------------------------------------------------------------------------
 * Inspirado directamente en los dos videos de referencia:
 *   1. `referencia.mp4` (@moon.lyr): Flores protagonistas en macro time-lapse
 *      desplegándose pétalo a pétalo en encuadre editorial (Tulipanes dorados/rojos,
 *      Rama de campanillas amarillas, Flores blancas de cerezo/jazmín, Peonías
 *      carmesí gemelas y Lirio Oriental Stargazer de su ramo real).
 *   2. `Referencia2.mp4` (@pythonascii): Ramo 3D giratorio en jarrón translúcido
 *      con ordenamiento de profundidad Z, iluminación volumétrica 3D, contornos
 *      angulares Sobel `['-', '\\', '|', '/']` y ley cromática vívida
 *      `fg_rgb = rgb * 0.38 + (rgb / max(r,g,b)) * 0.62` sobre `fineAtlas`.
 *
 * Mantiene 100% compatibilidad con anclajes vivos de crisálidas, waypoints de
 * mariposas y partículas de polen dorado a 60 FPS constantes.
 */
import { LAYER, BOTANY } from './config.js';
import { clamp, rgb, lerpColor, quantize12 } from './engine.js';

const PI = Math.PI;
const TAU = PI * 2;
const RAD2DEG = 180 / PI;
const INV255 = 1 / 255;

const BAYER2 = new Float32Array([-0.35, 0.12, 0.35, -0.12]);

export const subPhase = (v, a, b) => clamp((v - a) / (b - a), 0, 1);
export const easeInOutSine = (t) => 0.5 * (1 - Math.cos(PI * clamp(t, 0, 1)));

export function cubicBezier(x1, y1, x2, y2, t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  let u = t;
  for (let i = 0; i < 4; i++) {
    const x = ((ax * u + bx) * u + cx) * u - t;
    const dx = (3 * ax * u + 2 * bx) * u + cx;
    if (dx > 1e-5 || dx < -1e-5) u = clamp(u - x / dx, 0, 1);
  }
  return ((ay * u + by) * u + cy) * u;
}

function hash2i(a, b) {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function createSurface(w, h, freqRead = false) {
  let canvas;
  if (typeof OffscreenCanvas !== 'undefined') {
    canvas = new OffscreenCanvas(w, h);
  } else {
    canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = freqRead
    ? canvas.getContext('2d', { willReadFrequently: true })
    : canvas.getContext('2d');
  return { canvas, ctx };
}

/* Descriptores 3D del ramo giratorio estilo Referencia2.mp4 (coordenadas esféricas en el ramo) */
const BOUQUET_3D_HEADS = Object.freeze([
  { kind: 'stargazer', x:  0.00, y: -0.26, z:  0.34, r: 0.25, c1: '#880e4f', c2: '#f06292', c3: '#fffde7' },
  { kind: 'gerbera',   x: -0.26, y: -0.10, z:  0.26, r: 0.20, c1: '#f57f17', c2: '#ffee58', c3: '#fff9c4' },
  { kind: 'gerbera',   x:  0.27, y: -0.14, z:  0.22, r: 0.20, c1: '#bf360c', c2: '#ff7043', c3: '#ffccbc' },
  { kind: 'peony',     x: -0.14, y: -0.34, z: -0.18, r: 0.21, c1: '#4a148c', c2: '#ab47bc', c3: '#f3e5f5' },
  { kind: 'gerbera',   x:  0.16, y: -0.32, z: -0.22, r: 0.20, c1: '#90a4ae', c2: '#f5f5f5', c3: '#ffffff' },
  { kind: 'peony',     x:  0.00, y: -0.02, z:  0.38, r: 0.18, c1: '#880e4f', c2: '#ec407a', c3: '#f8bbd0' },
  { kind: 'tulip',     x: -0.33, y: -0.24, z: -0.06, r: 0.17, c1: '#e65100', c2: '#ffca28', c3: '#fff8e1' },
  { kind: 'tulip',     x:  0.33, y: -0.26, z: -0.04, r: 0.17, c1: '#ad1457', c2: '#f48fb1', c3: '#fce4ec' },
  { kind: 'stargazer', x:  0.02, y: -0.20, z: -0.34, r: 0.23, c1: '#ad1457', c2: '#f48fb1', c3: '#fffde7' },
  { kind: 'peony',     x: -0.20, y: -0.02, z: -0.28, r: 0.18, c1: '#1b5e20', c2: '#66bb6a', c3: '#c8e6c9' },
  { kind: 'peony',     x:  0.22, y: -0.02, z: -0.26, r: 0.18, c1: '#b71c1c', c2: '#ef5350', c3: '#ffcdd2' },
]);

const DEMO_SCENES = Object.freeze([
  'bouquet_vase_3d',
  'tulips_gold',
  'forsythia_branch',
  'white_blossoms',
  'stargazer_lily',
  'peonies_crimson',
]);

export class GardenScene {
  /** @param {import('./engine.js').AsciiEngine} engine */
  constructor(engine) {
    this.engine = engine;

    this.growth = 0.0;
    this.restClose = 0.0;
    this.demoMode = 'off';     // 'off' | 'cycle' | 'full'
    this.demoStartSec = 0;

    // Rampa de densidad + contornos Sobel de Referencia2 sobre `fineAtlas`
    const rampStr = ' ·.:+o*x%#&8@W';
    this.rampLen = rampStr.length;
    this.rampGlyphs = new Int32Array(this.rampLen);
    this.rampGlyphs[0] = 0;
    for (let i = 1; i < this.rampLen; i++) {
      this.rampGlyphs[i] = engine.fineGlyph(rampStr[i]);
    }
    this.edgeGlyphs = new Int32Array([
      engine.fineGlyph('-'),
      engine.fineGlyph('\\'),
      engine.fineGlyph('|'),
      engine.fineGlyph('/'),
    ]);
    this.pollenGlyphs = Int32Array.from(['·', '.', '✦'].map((c) => engine.glyph(c)));

    // Superficie de pintura volumétrica 2D → convertidor ASCII Sobel (@pythonascii)
    const paintSurf = createSurface(160, 180, true);
    this._paintCanvas = paintSurf.canvas;
    this._paintCtx = paintSurf.ctx;

    const asciiSurf = createSurface(640, 720, false);
    this._asciiCanvas = asciiSurf.canvas;
    this._asciiCtx = asciiSurf.ctx;

    const bloomSurf = createSurface(160, 180, false);
    this._bloomCanvas = bloomSurf.canvas;
    this._bloomCtx = bloomSurf.ctx;

    this._lumaBuf = new Float32Array(65536);
    this._lastHeroKey = '';
    this._lastHeroBakeAt = -10;
    this._activeHeroCells = 0;

    // Anclajes dinámicos de la escena floral actual para crisálidas y mariposas
    this.heroCenterX = 0.50;
    this.heroCenterY = 0.54;
    this.heroScale = 0.62;
    this.heroActive = false;
    this.plants = new Array(8).fill(0).map((_, i) => ({ phase: i * 0.8 }));

    // Pool fijo de partículas de polen dorado
    const np = BOTANY.pollenPool;
    this._pAlive = new Uint8Array(np);
    this._pX = new Float32Array(np);
    this._pY = new Float32Array(np);
    this._pVx = new Float32Array(np);
    this._pVy = new Float32Array(np);
    this._pAge = new Float32Array(np);
    this._pLife = new Float32Array(np);
    this._pGlyph = new Int32Array(np);
    this._pCursor = 0;

    this._sortedHeads = BOUQUET_3D_HEADS.map((h) => ({ h, rx: 0, ry: 0, rz: 0 }));

    this.isMobileLayout = false;
    this.stats = { activePlants: 0, activePollen: 0, phaseName: 'inactivo' };
    this.onResize();
  }

  setState(growth, restClose = 0) {
    this.growth = clamp(growth, 0, 1);
    this.restClose = clamp(restClose, 0, 1);
  }

  reset() {
    this.growth = 0.0;
    this.restClose = 0.0;
    this.heroActive = false;
    this._lastHeroKey = '';
    this._lastHeroBakeAt = -10;
    this._pAlive.fill(0);
    this._pCursor = 0;
    this.stats.activePlants = 0;
    this.stats.activePollen = 0;
    this.stats.phaseName = 'inactivo';
  }

  cycleDemoMode(nowSec) {
    if (this.demoMode === 'off') {
      this.demoMode = 'cycle';
      this.demoStartSec = nowSec;
    } else if (this.demoMode === 'cycle') {
      this.demoMode = 'full';
      this.growth = 1.0;
      this.restClose = 0.0;
    } else {
      this.demoMode = 'off';
      this.growth = 0.0;
      this.restClose = 0.0;
      this._pAlive.fill(0);
    }
    return this.demoMode;
  }

  onResize() {
    const e = this.engine;
    const vw = e.viewW || window.innerWidth || 1920;
    const vh = e.viewH || window.innerHeight || 1080;
    this.isMobileLayout = vw / vh < 1.05;
    this._lastHeroKey = '';
  }

  /** Punto vivo de anclaje en tallo/rama de la flor protagonista para colgar crisálidas. */
  getChrysalisAnchor(slotIdx, ambient, out) {
    const vw = this.engine.viewW || 1280;
    const vh = this.engine.viewH || 800;
    const sway = Math.sin(ambient * 1.1 + slotIdx * 0.9) * vw * 0.012;
    const spreadX = ((slotIdx % 4) - 1.5) * 0.065;
    const spreadY = 0.06 + (slotIdx % 3) * 0.065;
    out.x = clamp((this.heroCenterX + spreadX) * vw + sway, vw * 0.10, vw * 0.90);
    out.y = clamp((this.heroCenterY + spreadY) * vh, vh * 0.24, vh * 0.86);
    return out;
  }

  /** Waypoint vivo sobre los pétalos de la escena floral activa para que las mariposas se posen. */
  getFlowerWaypoint(slotIdx, ambient, out) {
    const vw = this.engine.viewW || 1280;
    const vh = this.engine.viewH || 800;
    const ang = (slotIdx * 2.39996) + Math.sin(ambient * 0.4) * 0.2;
    const rad = (0.06 + (slotIdx % 4) * 0.045) * Math.min(vw, vh);
    const sway = Math.sin(ambient * 1.05 + slotIdx) * vw * 0.010;
    out.x = clamp(this.heroCenterX * vw + Math.cos(ang) * rad + sway, vw * 0.08, vw * 0.92);
    out.y = clamp(this.heroCenterY * vh + Math.sin(ang) * rad * 0.85, vh * 0.14, vh * 0.88);
    return out;
  }

  /* ---------------------------------------------------------------------- */
  /*  Renderizado Público de Escena Botánica Hero Volumétrica               */
  /* ---------------------------------------------------------------------- */
  /**
   * Dibuja un espécimen botánico volumétrico en alta definición ASCII (`LAYER.GARDEN`).
   * @param {string} sceneKind  'stargazer_lily' | 'tulips_gold' | 'forsythia_branch' |
   *                            'white_blossoms' | 'peonies_crimson' | 'bouquet_vase_3d'
   * @param {object} opts
   * @param {number} [opts.open=1]       apertura time-lapse (0.0 capullo → 1.0 flor abierta)
   * @param {number} [opts.alpha=1]      opacidad (0..1)
   * @param {number} [opts.scale=0.62]   fracción del viewport (0.40..0.85)
   * @param {number} [opts.centerX=0.5]  posición horizontal normalizada (0..1)
   * @param {number} [opts.centerY=0.52] posición vertical normalizada (0..1)
   * @param {number} [opts.rotY=0]       ángulo de rotación 3D para bouquet_vase_3d
   * @param {boolean} [opts.mirror=false] espejo horizontal para alternar lado izq/der
   * @param {object} [opts.rc]           contexto de frame
   */
  renderHero(sceneKind, opts = {}) {
    const e = this.engine;
    if (e.fineCount === 0) return;

    const alpha = opts.alpha !== undefined ? opts.alpha : 1;
    if (alpha <= 0.008) return;

    const open = clamp(opts.open !== undefined ? opts.open : 1, 0, 1);
    const scale = opts.scale !== undefined ? opts.scale : (this.isMobileLayout ? 0.62 : 0.66);
    const cxNorm = opts.centerX !== undefined ? opts.centerX : 0.50;
    const cyNorm = opts.centerY !== undefined ? opts.centerY : 0.52;
    const rotY = opts.rotY !== undefined ? opts.rotY : 0;
    const mirror = Boolean(opts.mirror);
    const rc = opts.rc || null;
    const nowSec = rc ? rc.now : performance.now() * 0.001;
    const amb = rc ? rc.ambient : nowSec;
    const f = rc ? rc.frame : { bass: 0, mids: 0, highs: 0, beatPulse: 0 };

    this.heroCenterX = cxNorm;
    this.heroCenterY = cyNorm;
    this.heroScale = scale;
    this.heroActive = true;
    this.growth = Math.max(this.growth, 0.4 + 0.6 * open);
    this.stats.activePlants = sceneKind === 'bouquet_vase_3d' ? 11 : 5;
    this.stats.phaseName = `${sceneKind} (${Math.round(open * 100)}%)`;

    // Tamaño físico objetivo en pantalla y resolución de celdas Micro-ASCII
    const boxSideCss = Math.min(e.viewW * (this.isMobileLayout ? 0.82 : 0.56), e.viewH * 0.78) * (scale / 0.62);
    const tw = clamp(Math.round((boxSideCss * 1.18) / e.fineCellW) & ~1, 48, 220);
    const th = clamp(Math.round((boxSideCss * 1.24) / e.fineCellH) & ~1, 48, 220);

    // Re-hornea la malla ASCII a ~26 FPS para animaciones fluidas de apertura/viento/rotación 3D
    const key = `${sceneKind}:${tw}x${th}:${mirror ? 1 : 0}:${e.subCwd}x${e.subChd}`;
    const minInterval = 1 / 26;
    if (this._lastHeroKey !== key || nowSec - this._lastHeroBakeAt >= minInterval) {
      this._paintAndConvertHero(sceneKind, tw, th, open, rotY, mirror, amb, f);
      this._lastHeroKey = key;
      this._lastHeroBakeAt = nowSec;
    }

    const breath = 1 + 0.012 * f.bass + 0.008 * f.beatPulse;
    const dwPx = boxSideCss * e.dpr * breath;
    const dhPx = boxSideCss * 1.05 * e.dpr * breath;
    const dxPx = cxNorm * e.pxW - dwPx * 0.5;
    const dyPx = cyNorm * e.pxH - dhPx * 0.5;
    const bloomAlpha = alpha * (0.20 + 0.16 * f.mids);

    e.queueLayerQuad(
      LAYER.GARDEN,
      this._asciiCanvas,
      this._bloomCanvas,
      dxPx, dyPx, dwPx, dhPx,
      alpha, bloomAlpha, this._activeHeroCells,
      cxNorm, cyNorm, (dwPx * 0.36) / Math.max(1, e.pxW), (dhPx * 0.38) / Math.max(1, e.pxH), alpha * 0.75
    );

    // Emisión sutil de polen dorado reactivo a agudos alrededor de las anteras
    if (rc && open > 0.45 && f.highs > BOTANY.pollenHighsThreshold) {
      if (hash2i((nowSec * 50) | 0, 31) < (f.highs - BOTANY.pollenHighsThreshold) * 0.55) {
        this._spawnPollen(cxNorm * e.viewW, cyNorm * e.viewH, nowSec, f.highs);
      }
    }
    if (rc) {
      this._updateAndRenderPollen(rc.dt, amb, alpha);
    }
  }

  /** Compatibilidad con modo demo B y llamadas clásicas `garden.render(rc)`. */
  render(rc) {
    if (this.demoMode === 'off') {
      if (this.stats.activePollen > 0) this._updateAndRenderPollen(rc.dt, rc.ambient, 1);
      return;
    }
    const elapsed = rc.now - this.demoStartSec;
    if (this.demoMode === 'cycle') {
      const idx = Math.floor(elapsed / 3.5) % DEMO_SCENES.length;
      const local = (elapsed % 3.5) / 3.5;
      const open = local < 0.75 ? easeInOutSine(local / 0.75) : 1.0;
      this.renderHero(DEMO_SCENES[idx], {
        open,
        rotY: elapsed * 0.7,
        centerX: 0.50,
        centerY: 0.52,
        scale: 0.68,
        rc,
      });
    } else {
      this.renderHero('bouquet_vase_3d', {
        open: 1.0,
        rotY: elapsed * 0.62,
        centerX: 0.50,
        centerY: 0.52,
        scale: 0.70,
        rc,
      });
    }
  }

  /* ---------------------------------------------------------------------- */
  /*  Pintor Volumétrico 3D → Convertidor ASCII Sobel (@pythonascii)        */
  /* ---------------------------------------------------------------------- */
  _paintAndConvertHero(kind, tw, th, open, rotY, mirror, amb, f) {
    const pc = this._paintCanvas, pctx = this._paintCtx;
    if (pc.width !== tw) pc.width = tw;
    if (pc.height !== th) pc.height = th;

    pctx.save();
    pctx.setTransform(1, 0, 0, 1, 0, 0);
    pctx.clearRect(0, 0, tw, th);
    pctx.fillStyle = '#000000';
    pctx.fillRect(0, 0, tw, th);

    if (mirror) {
      pctx.translate(tw, 0);
      pctx.scale(-1, 1);
    }

    const sway = Math.sin(amb * 1.15) * tw * 0.022;

    switch (kind) {
      case 'tulips_gold':
        this._drawTulipsCluster(pctx, tw, th, open, sway, amb);
        break;
      case 'forsythia_branch':
        this._drawForsythiaBranch(pctx, tw, th, open, sway);
        break;
      case 'white_blossoms':
        this._drawWhiteBlossomsBranch(pctx, tw, th, open, sway);
        break;
      case 'peonies_crimson':
        this._drawTwinPeonies(pctx, tw, th, open, sway);
        break;
      case 'bouquet_vase_3d':
        this._drawBouquetVase3D(pctx, tw, th, open, rotY, sway);
        break;
      case 'stargazer_lily':
      default:
        this._drawStargazerMacro(pctx, tw, th, open, sway, amb);
        break;
    }
    pctx.restore();

    // Conversión exacta estilo Referencia2 (@pythonascii): Luma + Sobel (- \ | /) + Vivid Color
    const img = pctx.getImageData(0, 0, tw, th).data;
    const n = tw * th;
    if (this._lumaBuf.length < n) this._lumaBuf = new Float32Array(n * 2);
    const lum = this._lumaBuf;

    for (let i = 0, p = 0; i < n; i++, p += 4) {
      lum[i] = (0.299 * img[p] + 0.587 * img[p + 1] + 0.114 * img[p + 2]) * INV255;
    }

    const e = this.engine;
    const sw = e.subCwd, sh = e.subChd;
    const pw = tw * sw, ph = th * sh;
    if (this._asciiCanvas.width !== pw) this._asciiCanvas.width = pw;
    if (this._asciiCanvas.height !== ph) this._asciiCanvas.height = ph;

    const actx = this._asciiCtx;
    actx.setTransform(1, 0, 0, 1, 0, 0);
    actx.clearRect(0, 0, pw, ph);
    actx.imageSmoothingEnabled = false;
    actx.globalAlpha = 1;

    const A = e.fineAtlas;
    const aImg = A.canvas;
    const fGlyphs = e.fineGlyphs;
    const ramp = this.rampGlyphs, rampLen = this.rampLen;
    const edgeG = this.edgeGlyphs;
    const wMax = tw - 1, hMax = th - 1;
    let active = 0;
    let lastAlpha = 1;

    for (let y = 0; y < th; y++) {
      const ym = (y > 0 ? y - 1 : 0) * tw;
      const yc = y * tw;
      const yp = (y < hMax ? y + 1 : hMax) * tw;
      const dy = y * sh;
      const bRow = (y & 1) << 1;

      for (let x = 0; x < tw; x++) {
        const i = yc + x;
        const l0 = lum[i];
        if (l0 < 0.045) continue;

        const xm = x > 0 ? x - 1 : 0;
        const xp = x < wMax ? x + 1 : wMax;
        const gx = (lum[ym + xp] + 2 * lum[yc + xp] + lum[yp + xp]) -
                   (lum[ym + xm] + 2 * lum[yc + xm] + lum[yp + xm]);
        const gy = (lum[yp + xm] + 2 * lum[yp + x] + lum[yp + xp]) -
                   (lum[ym + xm] + 2 * lum[ym + x] + lum[ym + xp]);
        const mag = Math.hypot(gx, gy) * 0.25;

        const bVal = BAYER2[bRow | (x & 1)];
        let glyph = 0;
        if (mag > 0.22 && l0 > 0.10) {
          const ang = ((Math.atan2(gy, gx) * RAD2DEG + 90) % 180 + 180) % 180;
          const eIdx = (((ang + 22.5) % 180) / 45) | 0;
          glyph = edgeG[eIdx & 3];
        } else {
          let rIdx = Math.round(clamp(l0 + bVal * 0.06, 0.04, 1) * (rampLen - 1));
          if (rIdx < 1) rIdx = 1;
          glyph = ramp[rIdx];
        }

        const p = i * 4;
        const r = img[p] * INV255, g = img[p + 1] * INV255, b = img[p + 2] * INV255;
        const vMax = Math.max(r, g, b, 0.08);
        // Fórmula cromática exacta de Referencia2 (@pythonascii): colores puros y luminosos!
        const vr = r * 0.36 + (r / vMax) * 0.64;
        const vg = g * 0.36 + (g / vMax) * 0.64;
        const vb = b * 0.36 + (b / vMax) * 0.64;
        const shade = 0.55 + 0.45 * Math.sqrt(l0);
        const col = rgb(
          clamp(vr * shade * 255 + bVal * 18, 0, 255),
          clamp(vg * shade * 255 + bVal * 18, 0, 255),
          clamp(vb * shade * 255 + bVal * 18, 0, 255)
        );

        const aCell = l0 < 0.14 ? clamp((l0 - 0.04) * 10, 0.25, 1) : 1;
        const qa = aCell >= 0.96 ? 1 : 0.65;
        if (qa !== lastAlpha) { actx.globalAlpha = qa; lastAlpha = qa; }

        const slot = A.slot(glyph, fGlyphs[glyph], quantize12(col));
        actx.drawImage(aImg, A.slotX[slot], A.slotY[slot], sw, sh, x * sw, dy, sw, sh);
        active++;
      }
    }
    actx.globalAlpha = 1;

    const bw = Math.max(16, pw >> 2), bh = Math.max(16, ph >> 2);
    if (this._bloomCanvas.width !== bw) this._bloomCanvas.width = bw;
    if (this._bloomCanvas.height !== bh) this._bloomCanvas.height = bh;
    const bctx = this._bloomCtx;
    bctx.setTransform(1, 0, 0, 1, 0, 0);
    bctx.clearRect(0, 0, bw, bh);
    bctx.imageSmoothingEnabled = true;
    if ('filter' in bctx) bctx.filter = 'blur(3px)';
    bctx.drawImage(this._asciiCanvas, 0, 0, bw, bh);
    if ('filter' in bctx) bctx.filter = 'none';

    this._activeHeroCells = active;
    void f;
  }

  /* ---------------------------------------------------------------------- */
  /*  Geometrías Botánicas 3D con Sombreado Volumétrico                     */
  /* ---------------------------------------------------------------------- */
  _drawStem3D(ctx, x0, y0, cx, cy, x1, y1, thickness, colShadow, colLit) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = colShadow;
    ctx.lineWidth = thickness;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(cx, cy, x1, y1);
    ctx.stroke();

    ctx.strokeStyle = colLit;
    ctx.lineWidth = Math.max(1, thickness * 0.48);
    ctx.beginPath();
    ctx.moveTo(x0 - thickness * 0.15, y0);
    ctx.quadraticCurveTo(cx - thickness * 0.15, cy, x1 - thickness * 0.12, y1);
    ctx.stroke();
    ctx.restore();
  }

  _drawLeaf3D(ctx, bx, by, ang, len, wid, cDark = '#1b5e20', cMid = '#43a047', cHi = '#a5d6a7') {
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(ang);
    const grad = ctx.createLinearGradient(0, -wid, len, wid);
    grad.addColorStop(0, cHi);
    grad.addColorStop(0.45, cMid);
    grad.addColorStop(1, cDark);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(len * 0.45, -wid, len, 0);
    ctx.quadraticCurveTo(len * 0.45, wid, 0, 0);
    ctx.fill();

    ctx.strokeStyle = cHi;
    ctx.lineWidth = Math.max(0.8, wid * 0.12);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(len * 0.9, 0);
    ctx.stroke();
    ctx.restore();
  }

  /** 1) Lirio Oriental Stargazer Macro (fiel al ramo real `(4).jpeg` + `referencia.mp4`). */
  _drawStargazerMacro(ctx, w, h, open, sway, amb) {
    const cx = w * 0.50 + sway;
    const cy = h * 0.44;
    const R = Math.min(w, h) * 0.42;

    this._drawStem3D(ctx, w * 0.48, h * 0.99, w * 0.46 + sway * 0.4, h * 0.72, cx, cy + R * 0.12, w * 0.036, '#1b5e20', '#81c784');
    this._drawLeaf3D(ctx, w * 0.47 + sway * 0.3, h * 0.78, -2.35, R * 0.78, R * 0.16);
    this._drawLeaf3D(ctx, w * 0.48 + sway * 0.35, h * 0.68, -0.75, R * 0.74, R * 0.15);

    // Capullo secundario lateral verde-rosado (como en referencia.mp4 00:39)
    const bx = cx - R * 0.34, by = cy + R * 0.25;
    this._drawStem3D(ctx, w * 0.47 + sway * 0.35, h * 0.70, bx - 4, by + R * 0.22, bx, by, w * 0.022, '#2e7d32', '#a5d6a7');
    this._drawLeaf3D(ctx, bx, by, -1.85, R * 0.52, R * 0.13, '#33691e', '#7cb342', '#f48fb1');

    // 6 tépalos curvos (3 externos + 3 internos) desplegándose de capullo (open=0) a estrella (open=1)
    for (let whorl = 0; whorl < 2; whorl++) {
      for (let k = 0; k < 3; k++) {
        const baseAng = -PI * 0.5 + whorl * (PI / 3) + k * (TAU / 3) + Math.sin(amb * 1.1 + k) * 0.03;
        const spread = 0.18 + 0.82 * cubicBezier(0.34, 1.08, 0.64, 1.0, clamp((open - whorl * 0.10) / 0.90, 0, 1));
        const pLen = R * (0.68 + 0.34 * spread);
        const pWid = R * (whorl === 1 ? 0.28 : 0.24) * (0.45 + 0.55 * spread);

        ctx.save();
        ctx.translate(cx, cy);
        // En capullo cerrado todos apuntan hacia arriba (-PI/2); al abrir rotan a su ángulo radial
        const curAng = -PI * 0.5 + (((baseAng + PI * 0.5 + PI) % TAU) - PI) * spread;
        ctx.rotate(curAng);

        const grad = ctx.createRadialGradient(pLen * 0.22, 0, pLen * 0.04, pLen * 0.48, 0, pLen * 0.65);
        if (spread < 0.28) {
          grad.addColorStop(0, '#81c784');
          grad.addColorStop(0.6, '#aed581');
          grad.addColorStop(1, '#f48fb1');
        } else {
          grad.addColorStop(0, '#dcedc8');
          grad.addColorStop(0.24, '#ec407a');
          grad.addColorStop(0.68, '#f48fb1');
          grad.addColorStop(1, '#fffde7');
        }

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(pLen * 0.30, -pWid * 1.15, pLen * 0.74, -pWid * 0.95, pLen, 0);
        ctx.bezierCurveTo(pLen * 0.74, pWid * 0.95, pLen * 0.30, pWid * 1.15, 0, 0);
        ctx.fill();

        // Borde blanco estelar nítido + nervadura carmesí + motas oscuras
        ctx.strokeStyle = spread > 0.28 ? '#ffffff' : '#c5e1a5';
        ctx.lineWidth = Math.max(1.1, R * 0.026);
        ctx.stroke();

        if (spread > 0.32) {
          ctx.strokeStyle = '#ad1457';
          ctx.lineWidth = Math.max(1.0, R * 0.024);
          ctx.beginPath();
          ctx.moveTo(pLen * 0.08, 0);
          ctx.lineTo(pLen * 0.80, 0);
          ctx.stroke();

          ctx.fillStyle = '#880e4f';
          for (let sp = 0; sp < 8; sp++) {
            const su = 0.22 + (sp / 8) * 0.48;
            const sv = ((sp & 1) ? 1 : -1) * (0.22 + (sp % 3) * 0.14) * pWid;
            ctx.beginPath();
            ctx.arc(pLen * su, sv, Math.max(0.9, R * 0.018), 0, TAU);
            ctx.fill();
          }
        }
        ctx.restore();
      }
    }

    // 6 Estambres curvos con anteras doradas/cobrizas
    if (open > 0.42) {
      const stVis = (open - 0.42) / 0.58;
      for (let s = 0; s < 6; s++) {
        const sa = -PI * 0.5 + (s - 2.5) * 0.42 + Math.sin(amb * 1.8 + s) * 0.05;
        const sl = R * 0.52 * stVis;
        const sx = cx + Math.cos(sa) * sl;
        const sy = cy + Math.sin(sa) * sl * 0.88;
        ctx.strokeStyle = '#dcedc8';
        ctx.lineWidth = Math.max(1, R * 0.018);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.quadraticCurveTo(cx + Math.cos(sa) * sl * 0.5, cy - R * 0.08, sx, sy);
        ctx.stroke();

        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(sa + 0.6);
        ctx.fillStyle = '#ffb300';
        ctx.beginPath();
        ctx.ellipse(0, 0, Math.max(1.8, R * 0.055), Math.max(1.1, R * 0.024), 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  /** 2) Ramo de 5 Tulipanes Oro y Fuego (fiel a `referencia.mp4` 00:00–00:06). */
  _drawTulipsCluster(ctx, w, h, open, sway, amb) {
    const baseR = Math.min(w, h) * 0.22;
    const heads = [
      { x: 0.36, y: 0.25, tilt: -0.22, sc: 0.95 },
      { x: 0.65, y: 0.33, tilt:  0.16, sc: 1.02 },
      { x: 0.34, y: 0.49, tilt: -0.35, sc: 1.00 },
      { x: 0.78, y: 0.56, tilt:  0.42, sc: 0.94 },
      { x: 0.54, y: 0.62, tilt:  0.08, sc: 1.12 }, // tulipán central abierto mostrando estambres!
    ];

    // Hojas anchas envolventes en la base
    this._drawLeaf3D(ctx, w * 0.42, h * 0.98, -2.15, baseR * 2.1, baseR * 0.42, '#2e5718', '#558b2f', '#aed581');
    this._drawLeaf3D(ctx, w * 0.56, h * 0.98, -1.15, baseR * 2.0, baseR * 0.38, '#1b5e20', '#43a047', '#9ccc65');

    for (let i = 0; i < heads.length; i++) {
      const hd = heads[i];
      const hx = w * hd.x + sway * (0.7 + i * 0.12);
      const hy = h * hd.y;
      const r = baseR * hd.sc;
      this._drawStem3D(ctx, w * (0.46 + i * 0.025), h * 0.99, hx * 0.5 + w * 0.24, (hy + h) * 0.52, hx, hy + r * 0.4, w * 0.028, '#33691e', '#8bc34a');

      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate(hd.tilt + Math.sin(amb * 1.2 + i) * 0.03);
      const cupOpen = 0.25 + 0.75 * open;

      // Pétalos acopados con llama roja interior y borde amarillo oro intenso
      for (let p = -2; p <= 2; p++) {
        const ang = p * 0.26 * cupOpen;
        ctx.save();
        ctx.rotate(ang);
        const grad = ctx.createLinearGradient(0, r * 0.55, 0, -r * 0.95);
        grad.addColorStop(0, '#d50000');
        grad.addColorStop(0.42, '#ff6d00');
        grad.addColorStop(0.82, '#ffd600');
        grad.addColorStop(1, '#ffff8d');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(p * r * 0.14 * cupOpen, -r * 0.18, r * 0.38, r * 0.72, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = '#ffea00';
        ctx.lineWidth = Math.max(0.9, r * 0.05);
        ctx.stroke();
        ctx.restore();
      }

      // El tulipán frontal muestra su corazón carmesí y anteras oscuras al abrirse
      if (i === 4 && open > 0.35) {
        ctx.fillStyle = '#b71c1c';
        ctx.beginPath();
        ctx.arc(0, -r * 0.12, r * 0.30 * open, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#21120c';
        for (let a = 0; a < 5; a++) {
          const aa = (a / 5) * TAU;
          ctx.beginPath();
          ctx.arc(Math.cos(aa) * r * 0.14, -r * 0.12 + Math.sin(aa) * r * 0.14, Math.max(1.2, r * 0.06), 0, TAU);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  /** 3) Rama dorada de Campanillas / Forsythia abriendo en time-lapse (`referencia.mp4` 00:07–00:11). */
  _drawForsythiaBranch(ctx, w, h, open, sway) {
    const tipX = w * 0.44 + sway;
    const tipY = h * 0.16;
    this._drawStem3D(ctx, w * 0.28, h * 0.98, w * 0.35 + sway * 0.5, h * 0.56, tipX, tipY, w * 0.028, '#4e342e', '#9ccc65');

    const nodes = [
      { t: 0.88, side:  1, delay: 0.00 },
      { t: 0.74, side: -1, delay: 0.08 },
      { t: 0.60, side:  1, delay: 0.16 },
      { t: 0.42, side: -1, delay: 0.24 },
      { t: 0.34, side:  1, delay: 0.30 },
    ];

    const R = Math.min(w, h) * 0.20;
    for (let i = 0; i < nodes.length; i++) {
      const nd = nodes[i];
      const u = nd.t;
      const nx = (1 - u) * w * 0.28 + u * tipX;
      const ny = (1 - u) * h * 0.98 + u * tipY;
      const locOpen = cubicBezier(0.34, 1.12, 0.64, 1.0, clamp((open - nd.delay) / (1 - nd.delay), 0, 1));

      ctx.save();
      ctx.translate(nx, ny);
      // En capullo cuelga hacia abajo; al abrir se yergue y abre sus 4 pétalos amarillo limón
      const droop = (1 - locOpen) * 0.85 * nd.side + nd.side * 0.45;
      ctx.rotate(droop);

      // Cáliz verde tierno
      ctx.fillStyle = '#7cb342';
      ctx.beginPath();
      ctx.ellipse(nd.side * R * 0.12, R * 0.08, R * 0.12, R * 0.18, 0, 0, TAU);
      ctx.fill();

      for (let p = 0; p < 4; p++) {
        const spread = (p - 1.5) * (0.14 + 0.58 * locOpen);
        ctx.save();
        ctx.translate(nd.side * R * 0.14, R * 0.16);
        ctx.rotate(spread);
        const grad = ctx.createLinearGradient(0, 0, 0, R * 0.95);
        grad.addColorStop(0, '#fbc02d');
        grad.addColorStop(0.45, '#ffea00');
        grad.addColorStop(1, '#ffff8d');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(0, R * 0.44, R * (0.13 + 0.10 * locOpen), R * 0.46, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }
  }

  /** 4) Rama de Flores Blancas de Cerezo / Jazmín con estambres dorados (`referencia.mp4` 00:13–00:23 y 00:48–00:58). */
  _drawWhiteBlossomsBranch(ctx, w, h, open, sway) {
    this._drawStem3D(ctx, w * 0.96, h * 0.24, w * 0.66, h * 0.38, w * 0.36 + sway * 0.5, h * 0.52, w * 0.042, '#3e2723', '#8d6e63');
    this._drawLeaf3D(ctx, w * 0.54, h * 0.44, 2.55, w * 0.32, w * 0.09, '#33691e', '#689f38', '#c5e1a5');
    this._drawLeaf3D(ctx, w * 0.62, h * 0.48, 2.15, w * 0.26, w * 0.08, '#4e342e', '#7cb342', '#dcedc8');

    const blooms = [
      { x: 0.56, y: 0.26, r: 0.18, d: 0.00 },
      { x: 0.74, y: 0.46, r: 0.22, d: 0.10 },
      { x: 0.78, y: 0.72, r: 0.21, d: 0.22 },
      { x: 0.42, y: 0.34, r: 0.10, d: 0.55 }, // capullo redondo blanco
    ];

    const S = Math.min(w, h);
    for (let b = 0; b < blooms.length; b++) {
      const bl = blooms[b];
      const bx = w * bl.x + sway * 0.6;
      const by = h * bl.y;
      const r = S * bl.r;
      const bo = cubicBezier(0.34, 1.08, 0.64, 1.0, clamp((open - bl.d) / (1 - bl.d * 0.8), 0, 1));

      ctx.save();
      ctx.translate(bx, by);
      if (bo < 0.22) {
        const gBud = ctx.createRadialGradient(-r * 0.15, -r * 0.15, r * 0.05, 0, 0, r * 0.55);
        gBud.addColorStop(0, '#ffffff');
        gBud.addColorStop(0.7, '#eceff1');
        gBud.addColorStop(1, '#81c784');
        ctx.fillStyle = gBud;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.48, 0, TAU);
        ctx.fill();
      } else {
        const pr = r * (0.45 + 0.55 * bo);
        for (let p = 0; p < 5; p++) {
          const a = (p / 5) * TAU - PI * 0.5;
          ctx.save();
          ctx.rotate(a);
          const gPet = ctx.createRadialGradient(0, -pr * 0.45, pr * 0.05, 0, -pr * 0.45, pr * 0.52);
          gPet.addColorStop(0, '#ffffff');
          gPet.addColorStop(0.75, '#eceff1');
          gPet.addColorStop(1, '#cfd8dc');
          ctx.fillStyle = gPet;
          ctx.beginPath();
          ctx.ellipse(0, -pr * 0.48, pr * 0.38, pr * 0.48, 0, 0, TAU);
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = Math.max(0.9, pr * 0.04);
          ctx.stroke();
          ctx.restore();
        }
        // Corona radiante de estambres dorados
        ctx.fillStyle = '#aed581';
        ctx.beginPath();
        ctx.arc(0, 0, pr * 0.14, 0, TAU);
        ctx.fill();
        for (let s = 0; s < 12; s++) {
          const sa = (s / 12) * TAU;
          const sl = pr * 0.42 * bo;
          ctx.strokeStyle = '#fffde7';
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(sa) * sl, Math.sin(sa) * sl);
          ctx.stroke();
          ctx.fillStyle = '#ffd600';
          ctx.beginPath();
          ctx.arc(Math.cos(sa) * sl, Math.sin(sa) * sl, Math.max(1.1, pr * 0.05), 0, TAU);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  /** 5) Peonías / Rosas Carmesí Gemelas desplegando múltiples capas (`referencia.mp4` 00:33–00:38). */
  _drawTwinPeonies(ctx, w, h, open, sway) {
    const R = Math.min(w, h) * 0.27;
    const centers = [
      { x: 0.34, y: 0.46, r: R * 0.94 },
      { x: 0.68, y: 0.50, r: R * 1.06 },
    ];
    this._drawStem3D(ctx, w * 0.42, h * 0.98, w * 0.38, h * 0.72, w * 0.34 + sway * 0.6, h * 0.48, w * 0.026, '#1b5e20', '#66bb6a');
    this._drawStem3D(ctx, w * 0.58, h * 0.98, w * 0.64, h * 0.74, w * 0.68 + sway * 0.6, h * 0.52, w * 0.028, '#1b5e20', '#66bb6a');
    this._drawLeaf3D(ctx, w * 0.72, h * 0.64, 0.55, R * 1.05, R * 0.28);

    for (let c = 0; c < 2; c++) {
      const cc = centers[c];
      const px = w * cc.x + sway * 0.7;
      const py = h * cc.y;
      const rad = cc.r * (0.62 + 0.38 * open);

      // 4 anillos concéntricos de pétalos rizados desde el exterior hacia el corazón
      for (let ring = 3; ring >= 0; ring--) {
        const count = 6 + ring * 3;
        const rr = rad * (0.28 + ring * 0.24);
        for (let k = 0; k < count; k++) {
          const a = (k / count) * TAU + ring * 0.5;
          const kx = px + Math.cos(a) * rr * 0.58;
          const ky = py + Math.sin(a) * rr * 0.52;
          const gP = ctx.createRadialGradient(kx, ky - rr * 0.12, rr * 0.04, kx, ky, rr * 0.48);
          gP.addColorStop(0, '#ff80ab');
          gP.addColorStop(0.55, '#d81b60');
          gP.addColorStop(1, '#6a0836');
          ctx.fillStyle = gP;
          ctx.beginPath();
          ctx.ellipse(kx, ky, rr * 0.42, rr * 0.34, a + PI * 0.5, 0, TAU);
          ctx.fill();
          ctx.strokeStyle = '#ffadc6';
          ctx.lineWidth = Math.max(0.8, rad * 0.025);
          ctx.stroke();
        }
      }
    }
  }

  /** 6) Ramo Volumétrico 3D Giratorio en Jarrón de Cristal (Homenaje directo a `Referencia2.mp4`!). */
  _drawBouquetVase3D(ctx, w, h, open, rotY, sway) {
    const cx = w * 0.50 + sway * 0.35;
    const vaseTopY = h * 0.60;
    const vaseBotY = h * 0.94;
    const S = Math.min(w, h);

    // 1) Tallos sumergidos visibles detrás del cristal
    for (let i = -3; i <= 3; i++) {
      ctx.strokeStyle = i & 1 ? '#2e7d32' : '#558b2f';
      ctx.lineWidth = Math.max(1.2, w * 0.018);
      ctx.beginPath();
      ctx.moveTo(cx + i * w * 0.032, vaseTopY - h * 0.04);
      ctx.lineTo(cx - i * w * 0.024, vaseBotY - h * 0.03);
      ctx.stroke();
    }

    // 2) Jarrón acanalado translúcido con reflejos especulares laterales (como Referencia2.mp4 00:08–00:16)
    const vGrad = ctx.createLinearGradient(cx - S * 0.22, vaseTopY, cx + S * 0.22, vaseTopY);
    vGrad.addColorStop(0.00, '#80deea');
    vGrad.addColorStop(0.22, '#263238');
    vGrad.addColorStop(0.50, '#4fc3f7');
    vGrad.addColorStop(0.78, '#1c2833');
    vGrad.addColorStop(1.00, '#b2ebf2');
    ctx.fillStyle = vGrad;
    ctx.globalAlpha = 0.76;
    ctx.beginPath();
    ctx.moveTo(cx - S * 0.13, vaseTopY);
    ctx.bezierCurveTo(cx - S * 0.26, vaseTopY + S * 0.12, cx - S * 0.22, vaseBotY - S * 0.06, cx - S * 0.13, vaseBotY);
    ctx.lineTo(cx + S * 0.13, vaseBotY);
    ctx.bezierCurveTo(cx + S * 0.22, vaseBotY - S * 0.06, cx + S * 0.26, vaseTopY + S * 0.12, cx + S * 0.13, vaseTopY);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1.0;

    ctx.strokeStyle = '#e0f7fa';
    ctx.lineWidth = Math.max(1.1, S * 0.014);
    ctx.stroke();

    // Cuello/anillo brillante del jarrón
    ctx.strokeStyle = '#fff59d';
    ctx.beginPath();
    ctx.ellipse(cx, vaseTopY, S * 0.135, S * 0.032, 0, 0, TAU);
    ctx.stroke();

    // 3) Proyección 3D y ordenamiento Z (Painter's Algorithm) de las 11 cabezas florales girando!
    const cosY = Math.cos(rotY), sinY = Math.sin(rotY);
    const bloomGrow = 0.45 + 0.55 * open;
    const arr = this._sortedHeads;
    for (let i = 0; i < arr.length; i++) {
      const item = arr[i];
      const src = item.h;
      item.rx = src.x * cosY + src.z * sinY;
      item.rz = -src.x * sinY + src.z * cosY;
      item.ry = src.y;
    }
    arr.sort((a, b) => a.rz - b.rz);

    // Follaje esmeralda de soporte alrededor de la boca del jarrón
    this._drawLeaf3D(ctx, cx - S * 0.12, vaseTopY, -2.55, S * 0.28 * bloomGrow, S * 0.08);
    this._drawLeaf3D(ctx, cx + S * 0.12, vaseTopY, -0.60, S * 0.28 * bloomGrow, S * 0.08);

    for (let i = 0; i < arr.length; i++) {
      const it = arr[i];
      const src = it.h;
      const persp = 1 / (1 - it.rz * 0.34);
      const fx = cx + it.rx * S * 0.68 * bloomGrow * persp;
      const fy = (h * 0.47) + it.ry * S * 0.62 * bloomGrow * persp;
      const fr = src.r * S * 0.54 * bloomGrow * persp;
      const depthShade = clamp(0.62 + (it.rz + 0.38) * 0.55, 0.48, 1.0);

      ctx.save();
      ctx.globalAlpha = depthShade;
      if (src.kind === 'gerbera') {
        const rays = 14;
        for (let k = 0; k < rays; k++) {
          const a = (k / rays) * TAU + rotY * 0.3;
          ctx.save();
          ctx.translate(fx, fy);
          ctx.rotate(a);
          ctx.fillStyle = k & 1 ? src.c2 : src.c3;
          ctx.beginPath();
          ctx.ellipse(fr * 0.52, 0, fr * 0.48, fr * 0.16, 0, 0, TAU);
          ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = '#3e2723';
        ctx.beginPath();
        ctx.arc(fx, fy, fr * 0.26, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = '#ffd54f';
        ctx.lineWidth = Math.max(1, fr * 0.08);
        ctx.stroke();
      } else if (src.kind === 'stargazer') {
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * TAU + rotY * 0.25;
          ctx.save();
          ctx.translate(fx, fy);
          ctx.rotate(a);
          const gL = ctx.createLinearGradient(0, 0, fr, 0);
          gL.addColorStop(0, '#c5e1a5');
          gL.addColorStop(0.45, src.c2);
          gL.addColorStop(1, src.c3);
          ctx.fillStyle = gL;
          ctx.beginPath();
          ctx.ellipse(fr * 0.48, 0, fr * 0.52, fr * 0.20, 0, 0, TAU);
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = Math.max(0.9, fr * 0.05);
          ctx.stroke();
          ctx.restore();
        }
      } else {
        // Rosa / Peonía / Tulipán acopado 3D
        const gR = ctx.createRadialGradient(fx - fr * 0.2, fy - fr * 0.2, fr * 0.08, fx, fy, fr);
        gR.addColorStop(0, src.c3);
        gR.addColorStop(0.55, src.c2);
        gR.addColorStop(1, src.c1);
        ctx.fillStyle = gR;
        ctx.beginPath();
        ctx.arc(fx, fy, fr * 0.88, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = src.c3;
        ctx.lineWidth = Math.max(0.9, fr * 0.07);
        for (let r = 1; r <= 2; r++) {
          ctx.beginPath();
          ctx.arc(fx, fy, fr * (0.30 * r), r * 0.8, r * 0.8 + PI * 1.35);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  /* ---------------------------------------------------------------------- */
  /*  Polen microscópico dorado cero-GC                                     */
  /* ---------------------------------------------------------------------- */
  _spawnPollen(px, py, seed, strength) {
    const i = this._pCursor;
    this._pCursor = (i + 1) % this._pAlive.length;
    const h1 = hash2i(i + 13, (seed * 997) | 0);
    const h2 = hash2i(i + 71, (seed * 577) | 0);
    this._pAlive[i] = 1;
    this._pX[i] = px + (h1 - 0.5) * 40;
    this._pY[i] = py + (h2 - 0.5) * 32;
    this._pVx[i] = (h1 - 0.5) * 20;
    this._pVy[i] = -(14 + h2 * 26) * (0.7 + 0.6 * strength);
    this._pAge[i] = 0;
    this._pLife[i] = 1.4 + h1 * 1.8;
    const gi = h2 > 0.82 ? 2 : h2 > 0.42 ? 0 : 1;
    this._pGlyph[i] = this.pollenGlyphs[gi];
  }

  _updateAndRenderPollen(dt, amb, lumaDim) {
    const e = this.engine;
    const cw = e.cellW, ch = e.cellH;
    const colPollen = BOTANY.palette.pollen;
    let active = 0;
    for (let i = 0; i < this._pAlive.length; i++) {
      if (!this._pAlive[i]) continue;
      const age = this._pAge[i] + dt;
      const life = this._pLife[i];
      if (age >= life) {
        this._pAlive[i] = 0;
        continue;
      }
      this._pAge[i] = age;
      const sway = Math.sin(amb * 2.4 + i * 1.7) * 12;
      this._pX[i] += (this._pVx[i] + sway) * dt;
      this._pY[i] += this._pVy[i] * dt;

      const k = age / life;
      const env = k < 0.2 ? k / 0.2 : 1 - (k - 0.2) / 0.8;
      const alpha = env * env * 0.78 * lumaDim;
      if (alpha > 0.03) {
        e.put(LAYER.GARDEN, (this._pX[i] / cw) | 0, (this._pY[i] / ch) | 0, this._pGlyph[i], colPollen, alpha, alpha * 0.55);
      }
      active++;
    }
    this.stats.activePollen = active;
  }
}
