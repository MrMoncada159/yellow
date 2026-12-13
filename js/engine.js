/**
 * engine.js — Motor Canvas 2D ASCII Multi-Resolución a 60 FPS Constantes.
 * --------------------------------------------------------------------------
 *  · Un único <canvas> escalado por devicePixelRatio (backing store físico).
 *  · Grilla principal (cols × rows) snapeada a múltiplos pares de píxel físico
 *    para SKY (0), GARDEN (1), BUTTERFLY (3) y LYRICS (4).
 *  · Subgrilla Micro-ASCII Ultra-HD 2×2 (fineCols × fineRows = 4× densidad)
 *    para PORTRAIT (2: retratos y video), combinando láminas pre-rasterizadas
 *    100% en glifos ASCII del `fineAtlas` + partículas vivas en tiempo real
 *    → detalle fotográfico máximo en < 1.5 ms por frame (60 FPS sólidos).
 */
import { GRID, ATLAS, COMPOSITE, LAYER, LAYER_COUNT } from './config.js?v=5';

/* ======================================================================== */
/*  Utilidades de color (enteros 0xRRGGBB, sin strings)                     */
/* ======================================================================== */
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export const rgb = (r, g, b) => ((r & 255) << 16) | ((g & 255) << 8) | (b & 255);

export function lerpColor(a, b, t) {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  return ((ar + (br - ar) * t) << 16) | ((ag + (bg - ag) * t) << 8) | ((ab + (bb - ab) * t) | 0);
}

/** 0xRRGGBB → índice 12 bit 0xRGB (4096 colores). */
export const quantize12 = (c) => ((c >>> 12) & 0xf00) | ((c >>> 8) & 0xf0) | ((c >>> 4) & 0xf);

/** Cuantiza opacidad a 32 escalones para minimizar cambios de estado en Canvas 2D. */
const quantizeAlpha = (a) => (a >= 0.984 ? 1 : ((a * 32 + 0.5) | 0) * 0.03125);

const COLOR_KEYS_12 = 4096;

function isMobileOrIOSDevice() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod|Android|Mobile/i.test(ua)) return true;
  if (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1) return true;
  return (typeof window !== 'undefined') && Math.min(window.innerWidth || 9999, window.innerHeight || 9999) < 820;
}

/* ======================================================================== */
/*  Atlas de glifos dinámico ultrarrápido (100% compatible con iOS WebKit)  */
/* ======================================================================== */
class GlyphAtlas {
  constructor(maxGlyphs = ATLAS.maxGlyphs, atlasSize = ATLAS.size) {
    this.maxGlyphs = maxGlyphs;
    this.colorKeys = COLOR_KEYS_12;
    this.size = atlasSize;
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.size;
    this.canvas.height = this.size;
    this.ctx = this.canvas.getContext('2d');
    this.table = new Int32Array(this.maxGlyphs * COLOR_KEYS_12).fill(-1);
    this.slotX = new Int32Array(0);
    this.slotY = new Int32Array(0);
    this.slotKey = new Int32Array(0);
    this.slotW = 1;
    this.slotH = 1;
    this.capacity = 0;
    this.count = 0;
    this.cursor = 0;
    this.resets = 0;
    this.font = '';
    this.italicFont = '';
    this.baseline = 0;
  }

  configure(cellWd, cellHd, fontPx, weight = '') {
    this.slotW = cellWd;
    this.slotH = cellHd;
    const wPrefix = weight ? `${weight} ` : '';
    this.font = `${wPrefix}${fontPx.toFixed(2)}px ${GRID.fontFamily}`;
    this.italicFont = `italic ${this.font}`;

    const perRow = Math.max(1, Math.floor(this.size / this.slotW));
    const perCol = Math.max(1, Math.floor(this.size / this.slotH));
    const cap = perRow * perCol;
    if (cap !== this.capacity) {
      this.slotX = new Int32Array(cap);
      this.slotY = new Int32Array(cap);
      this.slotKey = new Int32Array(cap).fill(-1);
      this.capacity = cap;
    }
    for (let i = 0; i < cap; i++) {
      this.slotX[i] = (i % perRow) * this.slotW;
      this.slotY[i] = ((i / perRow) | 0) * this.slotH;
    }

    const ctx = this.ctx;
    ctx.font = this.font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const m = ctx.measureText('H');
    const cap_ = m.actualBoundingBoxAscent || fontPx * 0.72;
    this.baseline = Math.round((cellHd + cap_) * 0.5);
    this.reset();
  }

  reset() {
    this.table.fill(-1);
    this.slotKey.fill(-1);
    this.count = 0;
    this.cursor = 0;
    this.ctx.clearRect(0, 0, this.size, this.size);
    this.resets++;
  }

  slot(glyph, ch, q) {
    const key = glyph * COLOR_KEYS_12 + q;
    let s = this.table[key];
    if (s >= 0) return s;
    if (this.count < this.capacity) {
      s = this.count++;
    } else {
      s = this.cursor;
      this.cursor = (s + 1) % this.capacity;
      const oldKey = this.slotKey[s];
      if (oldKey >= 0) this.table[oldKey] = -1;
      this.ctx.clearRect(this.slotX[s], this.slotY[s], this.slotW, this.slotH);
    }
    this._raster(s, ch, q);
    this.slotKey[s] = key;
    this.table[key] = s;
    return s;
  }

  _raster(s, ch, q) {
    const ctx = this.ctx;
    const x = this.slotX[s], y = this.slotY[s];
    const r = ((q >> 8) & 15) * 17;
    const g = ((q >> 4) & 15) * 17;
    const b = (q & 15) * 17;
    const cx = x + this.slotW * 0.5;
    const by = y + this.baseline;

    const isItalic = ch.charCodeAt(0) === 1;
    const glyphStr = isItalic ? ch.slice(1) : ch;

    // Cero shadowBlur / SHADOW_SHIFT (evita buffers CoreGraphics gigantes en iOS Safari)
    ctx.font = isItalic ? this.italicFont : this.font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillText(glyphStr, cx, by);
  }
}

/* ======================================================================== */
/*  AsciiEngine                                                             */
/* ======================================================================== */
const MAX_LAYER_QUADS = 28;

export class AsciiEngine {
  /** @param {HTMLCanvasElement} canvas */
  constructor(canvas) {
    this.canvas = canvas;
    // Contexto 2D estándar (evita bug Metal de Safari iOS con alpha:false + 'lighter')
    this.ctx = canvas.getContext('2d');
    this.isMobileDevice = isMobileOrIOSDevice();

    // Métricas de grilla principal
    this.dpr = 1;
    this.viewW = 0;
    this.viewH = 0;
    this.pxW = 0;
    this.pxH = 0;
    this.fontSize = 0;
    this.cellW = 0;
    this.cellH = 0;
    this.cellAspect = 1;
    this.cols = 0;
    this.rows = 0;
    this.cellCount = 0;
    this.capacity = 0;
    this.offsetX = 0;
    this.offsetY = 0;
    this.charAdvance = GRID.fallbackAdvance;

    // Métricas de subgrilla Micro-ASCII Ultra-HD (2×2 por celda base)
    this.fineSub = GRID.fineSub || 2;
    this.subCwd = 4;
    this.subChd = 7;
    this.fineCols = 0;
    this.fineRows = 0;
    this.fineCount = 0;
    this.fineCapacity = 0;
    this.fineCellW = 0;
    this.fineCellH = 0;

    // Registro de glifos principales y micro-glifos HD
    this.glyphs = [''];
    this._glyphMap = new Map();
    this.fineGlyphs = [''];
    this._fineGlyphMap = new Map();

    // Buffers por capa de grilla principal
    this.layers = [];
    for (let l = 0; l < LAYER_COUNT; l++) {
      this.layers.push({ char: null, color: null, alpha: null, glow: null, used: false });
    }
    this.outBg = { char: null, color: null, alpha: null, glow: null, used: false };
    this.outFg = { char: null, color: null, alpha: null, glow: null, used: false };
    this.out = { char: null, color: null, alpha: null, glow: null };

    // Buffer de partículas/destellos vivos sobre la subgrilla Micro-ASCII (Capa 2)
    this.fine = { char: null, color: null, alpha: null, glow: null, used: false };

    // Cola preasignada de láminas 100% ASCII por capa (GARDEN=1, PORTRAIT=2, LYRICS=4)
    this._quads = [];
    for (let i = 0; i < MAX_LAYER_QUADS; i++) {
      this._quads.push({
        layer: LAYER.PORTRAIT,
        canvas: null, bloom: null,
        sx: 0, sy: 0, sw: 0, sh: 0,
        dx: 0, dy: 0, dw: 0, dh: 0,
        alpha: 0, bloomAlpha: 0, cellEstimate: 0,
        occludeCx: 0.5, occludeCy: 0.5, occludeRx: 0.0, occludeRy: 0.0, occludeStrength: 0,
      });
    }
    this._quadCount = 0;

    this.colX = new Int32Array(1024);
    this.rowY = new Int32Array(1024);
    this.fineColX = new Int32Array(2048);
    this.fineRowY = new Int32Array(2048);

    const coarseAtlasSize = this.isMobileDevice ? (ATLAS.sizeMobile || 768) : (ATLAS.size || 1024);
    this.atlas = new GlyphAtlas(ATLAS.maxGlyphs, coarseAtlasSize);
    this.fineAtlas = new GlyphAtlas(ATLAS.maxFineGlyphs, ATLAS.fineSize || 512);

    this.stats = { drawn: 0, glowDrawn: 0, composited: 0, fineDrawn: 0 };
    this.masterAlpha = 1;

    this._resizePending = true;
    this._metricsDirty = true;
    this._resizeListeners = [];
  }

  /* ---------------------------------------------------------------------- */
  /*  Registro de glifos                                                    */
  /* ---------------------------------------------------------------------- */
  glyph(ch) {
    const hit = this._glyphMap.get(ch);
    if (hit !== undefined) return hit;
    if (this.glyphs.length >= ATLAS.maxGlyphs) return 0;
    const idx = this.glyphs.length;
    this.glyphs.push(ch);
    this._glyphMap.set(ch, idx);
    return idx;
  }

  italicGlyph(ch) {
    return this.glyph('\x01' + ch);
  }

  fineGlyph(ch) {
    const hit = this._fineGlyphMap.get(ch);
    if (hit !== undefined) return hit;
    if (this.fineGlyphs.length >= ATLAS.maxFineGlyphs) return 0;
    const idx = this.fineGlyphs.length;
    this.fineGlyphs.push(ch);
    this._fineGlyphMap.set(ch, idx);
    return idx;
  }

  /* ---------------------------------------------------------------------- */
  /*  Resize / grilla dual                                                  */
  /* ---------------------------------------------------------------------- */
  onResize(fn) { this._resizeListeners.push(fn); }

  requestResize(remeasureFont = false) {
    this._resizePending = true;
    if (remeasureFont) this._metricsDirty = true;
  }

  ensureSize() {
    if (!this._resizePending) return false;
    this._resizePending = false;
    this._resize();
    for (let i = 0; i < this._resizeListeners.length; i++) this._resizeListeners[i](this);
    return true;
  }

  _measureFont() {
    const ctx = this.ctx;
    ctx.font = `100px ${GRID.fontFamily}`;
    const w = ctx.measureText('M').width;
    this.charAdvance = w > 0 ? w / 100 : GRID.fallbackAdvance;
    this._metricsDirty = false;
  }

  _resize() {
    if (this._metricsDirty) this._measureFont();

    const vw = this.canvas.clientWidth || window.innerWidth || 390;
    const vh = this.canvas.clientHeight || window.innerHeight || 844;
    this.isMobileDevice = isMobileOrIOSDevice() || Math.min(vw, vh) < 820;
    const dprCap = this.isMobileDevice ? (GRID.maxDprMobile || 2) : GRID.maxDpr;
    const maxCellsCap = this.isMobileDevice ? (GRID.maxCellsMobile || 16000) : GRID.maxCells;
    const dpr = clamp(window.devicePixelRatio || 1, 1, dprCap);
    const adv = this.charAdvance;
    const sub = this.fineSub;

    const shortSide = Math.min(vw, vh);
    let font = clamp(GRID.fontBase + GRID.fontSlope * shortSide, GRID.minFont, GRID.maxFont);
    font = Math.round(font / GRID.fontStep) * GRID.fontStep;

    let cwd, chd, cellW, cellH, cols, rows;
    for (;;) {
      cwd = Math.max(sub * 4, Math.round((adv * font * dpr) / sub) * sub);
      chd = Math.max(sub * 7, Math.round((font * GRID.lineHeight * dpr) / sub) * sub);
      cellW = cwd / dpr;
      cellH = chd / dpr;
      cols = Math.max(1, Math.floor(vw / cellW));
      rows = Math.max(1, Math.floor(vh / cellH));
      if (cols * rows <= maxCellsCap || font >= GRID.maxFont) break;
      font += GRID.fontStep;
    }

    const subCwd = (cwd / sub) | 0;
    const subChd = (chd / sub) | 0;
    const fineCols = cols * sub;
    const fineRows = rows * sub;

    this.dpr = dpr;
    this.viewW = vw;
    this.viewH = vh;
    this.fontSize = font;
    this.cellW = cellW;
    this.cellH = cellH;
    this.cellAspect = cellW / cellH;
    this.cols = cols;
    this.rows = rows;
    this.cellCount = cols * rows;

    this.subCwd = subCwd;
    this.subChd = subChd;
    this.fineCols = fineCols;
    this.fineRows = fineRows;
    this.fineCount = fineCols * fineRows;
    this.fineCellW = subCwd / dpr;
    this.fineCellH = subChd / dpr;

    this.offsetX = Math.round(((vw - cols * cellW) * 0.5) * dpr) / dpr;
    this.offsetY = Math.round(((vh - rows * cellH) * 0.5) * dpr) / dpr;

    const pxW = Math.round(vw * dpr), pxH = Math.round(vh * dpr);
    if (this.canvas.width !== pxW) this.canvas.width = pxW;
    if (this.canvas.height !== pxH) this.canvas.height = pxH;
    this.pxW = pxW;
    this.pxH = pxH;
    this.ctx.imageSmoothingEnabled = false;

    if (this.cellCount > this.capacity) this._allocate(Math.ceil(this.cellCount * 1.25));
    if (this.fineCount > this.fineCapacity) this._allocateFine(Math.ceil(this.fineCount * 1.25));

    if (cols > this.colX.length) this.colX = new Int32Array(cols * 2);
    if (rows > this.rowY.length) this.rowY = new Int32Array(rows * 2);
    if (fineCols > this.fineColX.length) this.fineColX = new Int32Array(fineCols * 2);
    if (fineRows > this.fineRowY.length) this.fineRowY = new Int32Array(fineRows * 2);

    const ox = Math.round(this.offsetX * dpr), oy = Math.round(this.offsetY * dpr);
    for (let x = 0; x < cols; x++) this.colX[x] = ox + x * cwd;
    for (let y = 0; y < rows; y++) this.rowY[y] = oy + y * chd;
    for (let fx = 0; fx < fineCols; fx++) this.fineColX[fx] = ox + fx * subCwd;
    for (let fy = 0; fy < fineRows; fy++) this.fineRowY[fy] = oy + fy * subChd;

    const fontPx = font * dpr;
    this.atlas.configure(cwd, chd, fontPx);

    const fineFontPx = Math.max(5.8, (subChd / GRID.lineHeight) * 1.02);
    const fineWeight = fineFontPx < 9.8 ? '600' : '500';
    this.fineAtlas.configure(subCwd, subChd, fineFontPx, fineWeight);

    for (let l = 0; l < LAYER_COUNT; l++) {
      this.layers[l].char.fill(0);
      this.layers[l].used = false;
    }
    this.fine.char.fill(0);
    this.fine.used = false;
    this._quadCount = 0;
  }

  _allocate(cap) {
    this.capacity = cap;
    for (let l = 0; l < LAYER_COUNT; l++) {
      const L = this.layers[l];
      L.char = new Uint8Array(cap);
      L.color = new Uint32Array(cap);
      L.alpha = new Float32Array(cap);
      L.glow = new Float32Array(cap);
      L.used = false;
    }
    for (const buf of [this.outBg, this.outFg, this.out]) {
      buf.char = new Uint8Array(cap);
      buf.color = new Uint32Array(cap);
      buf.alpha = new Float32Array(cap);
      buf.glow = new Float32Array(cap);
    }
  }

  _allocateFine(cap) {
    this.fineCapacity = cap;
    this.fine.char = new Uint8Array(cap);
    this.fine.color = new Uint32Array(cap);
    this.fine.alpha = new Float32Array(cap);
    this.fine.glow = new Float32Array(cap);
    this.fine.used = false;
  }

  /* ---------------------------------------------------------------------- */
  /*  API de escritura por frame                                            */
  /* ---------------------------------------------------------------------- */
  beginFrame() {
    const n = this.cellCount;
    for (let l = 0; l < LAYER_COUNT; l++) {
      const L = this.layers[l];
      if (!L.used) continue;
      L.char.fill(0, 0, n);
      L.used = false;
    }
    if (this.fine.used) {
      this.fine.char.fill(0, 0, this.fineCount);
      this.fine.used = false;
    }
    this._quadCount = 0;
  }

  put(layer, x, y, g, color, alpha, glow) {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= this.cols || y >= this.rows || alpha < COMPOSITE.minAlpha || g === 0) return;
    const L = this.layers[layer];
    const i = y * this.cols + x;
    if (L.char[i] !== 0 && L.alpha[i] >= alpha) return;
    L.char[i] = g;
    L.color[i] = color;
    L.alpha[i] = alpha > 1 ? 1 : alpha;
    L.glow[i] = glow;
    L.used = true;
  }

  putForce(layer, x, y, g, color, alpha, glow) {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= this.cols || y >= this.rows || g === 0) return;
    const L = this.layers[layer];
    const i = y * this.cols + x;
    L.char[i] = g;
    L.color[i] = color;
    L.alpha[i] = alpha > 1 ? 1 : alpha;
    L.glow[i] = glow;
    L.used = true;
  }

  finePut(fx, fy, g, color, alpha, glow) {
    fx |= 0; fy |= 0;
    if (fx < 0 || fy < 0 || fx >= this.fineCols || fy >= this.fineRows || alpha < COMPOSITE.minAlpha || g === 0) return;
    const F = this.fine;
    const i = fy * this.fineCols + fx;
    if (F.char[i] !== 0 && F.alpha[i] >= alpha) return;
    F.char[i] = g;
    F.color[i] = color;
    F.alpha[i] = alpha > 1 ? 1 : alpha;
    F.glow[i] = glow;
    F.used = true;
  }

  finePutForce(fx, fy, g, color, alpha, glow) {
    fx |= 0; fy |= 0;
    if (fx < 0 || fy < 0 || fx >= this.fineCols || fy >= this.fineRows || g === 0) return;
    const F = this.fine;
    const i = fy * this.fineCols + fx;
    F.char[i] = g;
    F.color[i] = color;
    F.alpha[i] = alpha > 1 ? 1 : alpha;
    F.glow[i] = glow;
    F.used = true;
  }

  /**
   * Encola una lámina pre-rasterizada 100% con glifos de `fineAtlas` en cualquier
   * capa Z (`LAYER.GARDEN`, `LAYER.PORTRAIT`, `LAYER.LYRICS`).
   * Soporta sub-rectángulo fuente `(srcW, srcH)` para reutilizar canvases de tamaño
   * fijo sin reasignar `.width`/`.height` (cero churn de IOSurface en Safari iOS).
   */
  queueLayerQuad(
    layer, canvas, bloom, dx, dy, dw, dh, alpha, bloomAlpha, cellEstimate,
    occCx = 0.5, occCy = 0.5, occRx = 0, occRy = 0, occStrength = 0,
    srcW = 0, srcH = 0
  ) {
    if (this._quadCount >= MAX_LAYER_QUADS || alpha <= 0.005 || !canvas) return;
    const sw = srcW > 0 ? srcW : canvas.width;
    const sh = srcH > 0 ? srcH : canvas.height;
    if (sw <= 0 || sh <= 0) return;
    const q = this._quads[this._quadCount++];
    q.layer = layer;
    q.canvas = canvas;
    q.bloom = bloom;
    q.sx = 0;
    q.sy = 0;
    q.sw = sw;
    q.sh = sh;
    q.dx = dx;
    q.dy = dy;
    q.dw = dw;
    q.dh = dh;
    q.alpha = alpha;
    q.bloomAlpha = bloomAlpha;
    q.cellEstimate = cellEstimate | 0;
    q.occludeCx = occCx;
    q.occludeCy = occCy;
    q.occludeRx = occRx;
    q.occludeRy = occRy;
    q.occludeStrength = occStrength;
  }

  queuePortraitQuad(
    canvas, bloom, dx, dy, dw, dh, alpha, bloomAlpha, cellEstimate,
    occCx, occCy, occRx, occRy, occStrength, srcW = 0, srcH = 0
  ) {
    this.queueLayerQuad(
      LAYER.PORTRAIT, canvas, bloom, dx, dy, dw, dh, alpha, bloomAlpha, cellEstimate,
      occCx, occCy, occRx, occRy, occStrength, srcW, srcH
    );
  }

  /** Devuelve si hay retratos activos y el centro del retrato principal (para mariposas). */
  getActivePortraitZone(out) {
    for (let i = 0; i < this._quadCount; i++) {
      const q = this._quads[i];
      if (q.layer === LAYER.PORTRAIT && q.occludeStrength > 0.15) {
        out.cx = q.occludeCx;
        out.cy = q.occludeCy;
        out.rx = q.occludeRx;
        out.ry = q.occludeRy;
        out.strength = q.occludeStrength;
        return true;
      }
    }
    return false;
  }

  /* ---------------------------------------------------------------------- */
  /*  Composición multicapa                                                 */
  /* ---------------------------------------------------------------------- */
  _compositeRange(target, fromLayer, toLayer) {
    const n = this.cellCount;
    const oc = target.char, ocol = target.color, oa = target.alpha, og = target.glow;
    const occ = COMPOSITE.occlusion;
    oc.fill(0, 0, n);
    let count = 0;
    for (let l = fromLayer; l <= toLayer; l++) {
      const L = this.layers[l];
      if (!L.used) continue;
      const lc = L.char, lcol = L.color, la = L.alpha, lg = L.glow;
      for (let i = 0; i < n; i++) {
        const g = lc[i];
        if (g === 0) continue;
        const a = la[i];
        if (oc[i] === 0) count++;
        else if (a < oa[i] * occ) continue;
        oc[i] = g;
        ocol[i] = lcol[i];
        oa[i] = a;
        og[i] = lg[i];
      }
    }
    target.used = count > 0;
    return count;
  }

  composite() {
    const cols = this.cols, rows = this.rows, n = this.cellCount;
    const occ = COMPOSITE.occlusion;
    const minA = COMPOSITE.minAlpha;

    const bgCount = this._compositeRange(this.outBg, LAYER.SKY, LAYER.PORTRAIT);
    const fgCount = this._compositeRange(this.outFg, LAYER.BUTTERFLY, LAYER.LYRICS);

    // Atenúa estrellas/tallos de fondo detrás de láminas con máscara de oclusión activa
    if (this._quadCount > 0 && bgCount > 0) {
      const bgC = this.outBg.char, bgA = this.outBg.alpha;
      const invCols = 1 / cols, invRows = 1 / rows;
      for (let qIdx = 0; qIdx < this._quadCount; qIdx++) {
        const q = this._quads[qIdx];
        if (q.occludeStrength <= 0.02 || q.occludeRx <= 0.01 || q.occludeRy <= 0.01) continue;
        const cx = q.occludeCx, cy = q.occludeCy;
        const invRx = 1 / q.occludeRx, invRy = 1 / q.occludeRy;
        const str = q.occludeStrength;
        const y0 = Math.max(0, Math.floor((cy - q.occludeRy) * rows));
        const y1 = Math.min(rows - 1, Math.ceil((cy + q.occludeRy) * rows));
        const x0 = Math.max(0, Math.floor((cx - q.occludeRx) * cols));
        const x1 = Math.min(cols - 1, Math.ceil((cx + q.occludeRx) * cols));

        for (let y = y0; y <= y1; y++) {
          const dy = ((y + 0.5) * invRows - cy) * invRy;
          const dy2 = dy * dy;
          const row = y * cols;
          for (let x = x0; x <= x1; x++) {
            const i = row + x;
            if (bgC[i] === 0) continue;
            const dx = ((x + 0.5) * invCols - cx) * invRx;
            const d2 = dx * dx + dy2;
            if (d2 >= 1) continue;
            const cover = (1 - d2) * str;
            const rem = bgA[i] * (1 - cover * 0.94);
            if (rem < minA) bgC[i] = 0;
            else bgA[i] = rem;
          }
        }
      }
    }

    let quadCells = 0;
    for (let i = 0; i < this._quadCount; i++) quadCells += this._quads[i].cellEstimate;

    // Mantiene `this.out` sincronizado para diagnósticos
    const oc = this.out.char, ocol = this.out.color, oa = this.out.alpha, og = this.out.glow;
    oc.set(this.outBg.char.subarray(0, n));
    ocol.set(this.outBg.color.subarray(0, n));
    oa.set(this.outBg.alpha.subarray(0, n));
    og.set(this.outBg.glow.subarray(0, n));
    if (fgCount > 0) {
      const fc = this.outFg.char, fcol = this.outFg.color, fa = this.outFg.alpha, fg = this.outFg.glow;
      for (let i = 0; i < n; i++) {
        if (fc[i] === 0) continue;
        if (oc[i] !== 0 && fa[i] < oa[i] * occ) continue;
        oc[i] = fc[i]; ocol[i] = fcol[i]; oa[i] = fa[i]; og[i] = fg[i];
      }
    }

    this.stats.composited = bgCount + fgCount + quadCells;
  }

  /* ---------------------------------------------------------------------- */
  /*  Rasterizado GPU (Fondo → Lámina ASCII HD + Partículas → Frente)       */
  /* ---------------------------------------------------------------------- */
  _drawCoarseBuffer(buf, ma) {
    if (!buf.used) return 0;
    const ctx = this.ctx;
    const cols = this.cols, rows = this.rows;
    const oc = buf.char, ocol = buf.color, oa = buf.alpha, og = buf.glow;
    const colX = this.colX, rowY = this.rowY, glyphs = this.glyphs;
    const glowMin = COMPOSITE.glowMin;

    const A = this.atlas;
    const aImg = A.canvas, sw = A.slotW, sh = A.slotH;
    let lastAlpha = -1, drawn = 0, glowCells = 0;

    ctx.globalCompositeOperation = 'source-over';
    for (let y = 0; y < rows; y++) {
      const dy = rowY[y];
      const base = y * cols;
      for (let x = 0; x < cols; x++) {
        const i = base + x;
        const g = oc[i];
        if (g === 0) continue;
        const a = quantizeAlpha(oa[i] * ma);
        if (a < 0.015) continue;
        const s = A.slot(g, glyphs[g], quantize12(ocol[i]));
        if (a !== lastAlpha) { ctx.globalAlpha = a; lastAlpha = a; }
        ctx.drawImage(aImg, A.slotX[s], A.slotY[s], sw, sh, colX[x], dy, sw, sh);
        drawn++;
        if (og[i] > glowMin) glowCells++;
      }
    }

    if (glowCells > 0) {
      // Halo aditivo suave reutilizando `this.atlas` (0 MB extra de VRAM, 100% seguro en iOS)
      const gw = Math.round(sw * 1.56), gh = Math.round(sh * 1.56);
      const padX = (gw - sw) * 0.5, padY = (gh - sh) * 0.5;
      const prevSmooth = ctx.imageSmoothingEnabled;
      ctx.imageSmoothingEnabled = true;
      ctx.globalCompositeOperation = 'lighter';
      for (let y = 0; y < rows; y++) {
        const dy = rowY[y] - padY;
        const base = y * cols;
        for (let x = 0; x < cols; x++) {
          const i = base + x;
          const g = oc[i];
          if (g === 0) continue;
          const gv = og[i];
          if (gv <= glowMin) continue;
          const a = quantizeAlpha(oa[i] * (gv > 1 ? 1 : gv) * 0.36 * ma);
          if (a < 0.015) continue;
          const s = A.slot(g, glyphs[g], quantize12(ocol[i]));
          if (a !== lastAlpha) { ctx.globalAlpha = a; lastAlpha = a; }
          ctx.drawImage(aImg, A.slotX[s], A.slotY[s], sw, sh, colX[x] - padX, dy, gw, gh);
          this.stats.glowDrawn++;
        }
      }
      ctx.imageSmoothingEnabled = prevSmooth;
      ctx.globalCompositeOperation = 'source-over';
    }
    return drawn;
  }

  _drawLayerQuads(targetLayer, ma) {
    if (this._quadCount === 0) return 0;
    const ctx = this.ctx;
    let count = 0;
    const prevSmooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = true;

    for (let i = 0; i < this._quadCount; i++) {
      const q = this._quads[i];
      if (q.layer !== targetLayer) continue;
      const a = clamp(q.alpha * ma, 0, 1);
      if (a <= 0.005 || !q.canvas) continue;

      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = a;
      ctx.drawImage(q.canvas, q.sx, q.sy, q.sw, q.sh, q.dx, q.dy, q.dw, q.dh);
      count += q.cellEstimate;

      if (!this.isMobileDevice && q.bloomAlpha > 0.015) {
        ctx.globalCompositeOperation = 'lighter';
        if (q.bloom) {
          ctx.globalAlpha = clamp(q.bloomAlpha * ma, 0, 1);
          ctx.drawImage(q.bloom, q.sx, q.sy, q.sw, q.sh, q.dx, q.dy, q.dw, q.dh);
        } else {
          const spread = 1.6 * this.dpr;
          ctx.globalAlpha = clamp(q.bloomAlpha * 0.34 * ma, 0, 1);
          ctx.drawImage(q.canvas, q.sx, q.sy, q.sw, q.sh, q.dx - spread, q.dy - spread, q.dw + spread * 2, q.dh + spread * 2);
        }
        this.stats.glowDrawn++;
      }
    }

    ctx.imageSmoothingEnabled = prevSmooth;
    ctx.globalCompositeOperation = 'source-over';
    return count;
  }

  _drawFineParticles(ma) {
    if (!this.fine.used) return 0;
    const ctx = this.ctx;
    const fCols = this.fineCols, fRows = this.fineRows;
    const fc = this.fine.char, fcol = this.fine.color, fa = this.fine.alpha;
    const fColX = this.fineColX, fRowY = this.fineRowY, fGlyphs = this.fineGlyphs;
    const A = this.fineAtlas;
    const aImg = A.canvas, sw = A.slotW, sh = A.slotH;
    let lastAlpha = -1, drawn = 0;

    ctx.globalCompositeOperation = 'source-over';
    for (let fy = 0; fy < fRows; fy++) {
      const dy = fRowY[fy];
      const base = fy * fCols;
      for (let fx = 0; fx < fCols; fx++) {
        const i = base + fx;
        const g = fc[i];
        if (g === 0) continue;
        const a = quantizeAlpha(fa[i] * ma);
        if (a < 0.015) continue;
        const s = A.slot(g, fGlyphs[g], quantize12(fcol[i]));
        if (a !== lastAlpha) { ctx.globalAlpha = a; lastAlpha = a; }
        ctx.drawImage(aImg, A.slotX[s], A.slotY[s], sw, sh, fColX[fx], dy, sw, sh);
        drawn++;
      }
    }
    return drawn;
  }

  draw() {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, this.pxW, this.pxH);

    this.stats.drawn = 0;
    this.stats.glowDrawn = 0;
    this.stats.fineDrawn = 0;

    const ma = this.masterAlpha;
    if (ma <= 0.002) return;

    let totalDrawn = 0;
    let fineTotal = 0;

    // Orden Z exacto: 0 (Sky) + 1 (Garden coarse) → 1 (Garden 3D HD) → 2 (Portrait HD + partículas) → 3 (Butterflies) → 4 (Lyrics ASCII HD + Signature)
    totalDrawn += this._drawCoarseBuffer(this.outBg, ma);
    fineTotal += this._drawLayerQuads(LAYER.GARDEN, ma);
    fineTotal += this._drawLayerQuads(LAYER.PORTRAIT, ma);
    fineTotal += this._drawFineParticles(ma);
    totalDrawn += this._drawCoarseBuffer(this.outFg, ma);
    fineTotal += this._drawLayerQuads(LAYER.LYRICS, ma);

    ctx.globalAlpha = 1;
    this.stats.fineDrawn = fineTotal;
    this.stats.drawn = totalDrawn + fineTotal;
  }

  present() {
    this.composite();
    this.draw();
  }
}
