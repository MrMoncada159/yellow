/**
 * mediaAscii.js — Procesador Multimedia ASCII de Nitidez Óptica (Estilo Edit).
 * --------------------------------------------------------------------------
 *  · Resuelve el exceso de zoom: encuadra retratos y video en proporción
 *    editorial respirable (54–62% del viewport) con sobremuestreo interno de
 *    densidad ASCII (`internalDensityBoost`), logrando máxima nitidez visual
 *    en celulares, tablets y escritorio dejando aire limpio para las líricas.
 *  · Pre-filtrado anti-macrobloques (`denoise`) específico para limpiar la
 *    compresión de `eyes` (14 KB) y `video` (54 KB) antes de extraer bordes.
 *  · Ley cromática vívida inspirada directamente en `Referencia2.mp4`:
 *      fg_rgb = rgb * (1 - vividMix) + (rgb / max(r,g,b)) * vividMix
 *    + selección angular exacta de trazos Sobel `['-', '\\', '|', '/']`.
 */
import { LAYER, MEDIA } from './config.js?v=5';
import { clamp, rgb, lerpColor, quantize12 } from './engine.js?v=5';

const INV255 = 1 / 255;
const HALF_PI = Math.PI * 0.5;
const PI = Math.PI;
const RAD2DEG = 180 / Math.PI;

const BAYER2 = new Float32Array([-0.375, 0.125, 0.375, -0.125]);

function encodeMediaPath(rawPath) {
  if (rawPath.startsWith('blob:') || rawPath.startsWith('data:')) return rawPath;
  const clean = rawPath.replace(/^\.\//, '');
  return './' + clean
    .split('/')
    .map((seg) => encodeURIComponent(seg).replace(/\(/g, '%28').replace(/\)/g, '%29'))
    .join('/');
}

function createSurface(w, h, freqRead = false) {
  // HTMLCanvasElement estándar (evita fugas IOSurface de OffscreenCanvas en Safari iOS)
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = freqRead
    ? canvas.getContext('2d', { willReadFrequently: true })
    : canvas.getContext('2d');
  return { canvas, ctx };
}

function hash2d(x, y, salt) {
  let h = (Math.imul(x + 1, 374761393) + Math.imul(y + 1, 668265263) + Math.imul(salt, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function blitCroppedRotated(ctx, src, pxSx, pxSy, pxSw, pxSh, dw, dh, rotQuarter) {
  const q = ((rotQuarter % 4) + 4) % 4;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, dw, dh);
  ctx.imageSmoothingEnabled = true;
  if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';

  if (q === 0) {
    ctx.drawImage(src, pxSx, pxSy, pxSw, pxSh, 0, 0, dw, dh);
  } else if (q === 1) {
    ctx.translate(dw, 0);
    ctx.rotate(HALF_PI);
    ctx.drawImage(src, pxSx, pxSy, pxSw, pxSh, 0, 0, dh, dw);
  } else if (q === 2) {
    ctx.translate(dw, dh);
    ctx.rotate(PI);
    ctx.drawImage(src, pxSx, pxSy, pxSw, pxSh, 0, 0, dw, dh);
  } else {
    ctx.translate(0, dh);
    ctx.rotate(-HALF_PI);
    ctx.drawImage(src, pxSx, pxSy, pxSw, pxSh, 0, 0, dh, dw);
  }
  ctx.restore();
}

function boxBlurSeparable(src, tmp, dst, w, h, rad) {
  const r = Math.max(1, Math.min(rad | 0, Math.min(w, h) - 1));
  const inv = 1 / (2 * r + 1);
  const wMax = w - 1, hMax = h - 1;

  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = src[row] * (r + 1);
    for (let k = 1; k <= r; k++) sum += src[row + (k <= wMax ? k : wMax)];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = sum * inv;
      const xOut = x - r;
      const xIn = x + r + 1;
      sum += src[row + (xIn <= wMax ? xIn : wMax)] - src[row + (xOut >= 0 ? xOut : 0)];
    }
  }

  for (let x = 0; x < w; x++) {
    let sum = tmp[x] * (r + 1);
    for (let k = 1; k <= r; k++) sum += tmp[(k <= hMax ? k : hMax) * w + x];
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = sum * inv;
      const yOut = y - r;
      const yIn = y + r + 1;
      sum += tmp[(yIn <= hMax ? yIn : hMax) * w + x] - tmp[(yOut >= 0 ? yOut : 0) * w + x];
    }
  }
}

/* ======================================================================== */
/*  MediaAsciiProcessor                                                     */
/* ======================================================================== */
export class MediaAsciiProcessor {
  /** @param {import('./engine.js').AsciiEngine} engine */
  constructor(engine) {
    this.engine = engine;

    const rampStr = MEDIA.ramp;
    this.rampLen = rampStr.length;
    this.rampGlyphs = new Int32Array(this.rampLen);
    this.rampGlyphs[0] = 0;
    for (let i = 1; i < this.rampLen; i++) {
      this.rampGlyphs[i] = engine.fineGlyph(rampStr[i]);
    }

    // Orden angular idéntico a Referencia2.mp4: ['-', '\\', '|', '/']
    const eg = MEDIA.edgeGlyphs || ['-', '\\', '|', '/'];
    this.edgeGlyphs = new Int32Array([
      engine.fineGlyph(eg[0]),
      engine.fineGlyph(eg[1]),
      engine.fineGlyph(eg[2]),
      engine.fineGlyph(eg[3]),
    ]);

    this.dissolveGlyphs = Int32Array.from(MEDIA.dissolveGlyphs.map((c) => engine.fineGlyph(c)));

    const surf = createSurface(360, 360, true);
    this._sampleCanvas = surf.canvas;
    this._sampleCtx = surf.ctx;
    this._rgbScratch = new Uint8Array(360 * 360 * 4);

    // Pool acotado de 4 láminas GPU de tamaño estático por resize (cero churn de IOSurface en Safari iOS)
    const initSheetW = engine.isMobileDevice ? 480 : 720;
    const initSheetH = engine.isMobileDevice ? 576 : 832;
    this._sheetPool = [];
    for (let i = 0; i < 4; i++) {
      const s = createSurface(initSheetW, initSheetH, false);
      this._sheetPool.push({
        canvas: s.canvas,
        ctx: s.ctx,
        ownerKey: '',
        lastUsedTick: 0,
        pw: 64,
        ph: 64,
      });
    }
    this._sheetTick = 1;

    this._scratchCap = 0;
    this._rawLuma = null;
    this._cleanLuma = null;
    this._blurTmp = null;
    this._localMean = null;
    this._broadMean = null;
    this._ensureScratch(24576);

    this._imageMap = new Map();

    this.video = null;
    this._videoSeq = 0;
    this._videoHasRVFC = false;
    this._videoLastUsedAt = -10;
    this._videoSamplesTotal = 0;

    this.entries = new Map();
    for (const [id, spec] of Object.entries(MEDIA.sources)) {
      this.entries.set(id, this._createEntry(id, spec));
    }

    this.parallaxX = 0;
    this.parallaxY = 0;

    this._emptyOpts = Object.freeze({});
    this._quadOpts = {
      alpha: 1, scale: 1, offsetX: 0, offsetY: 0,
      warmth: undefined, dissolve: 0, materialize: 1,
      audioBoost: 0, beatPulse: 0, time: 0, layer: LAYER.PORTRAIT,
    };
  }

  setParallax(nx, ny) {
    this.parallaxX = clamp(nx, -1, 1);
    this.parallaxY = clamp(ny, -1, 1);
  }

  _createEntry(id, spec) {
    return {
      id,
      spec,
      ready: false,
      error: false,
      rawW: 0,
      rawH: 0,
      cropPx: [0, 0, 0, 0],
      uprightW: 0,
      uprightH: 0,
      aspect: 1,
      sourceImg: null,
      srcRgba: null,
      srcW: 0,
      srcH: 0,
      srcRot: -1,
      rotOverride: null,

      tw: 0,
      th: 0,
      bakedWarmthQ: -1,
      bakedSubW: 0,
      bakedSubH: 0,
      activeCells: 0,

      sampledRot: -1,
      sampledVideoSeq: -1,
      sampledVideoTime: -1,
      lastSampleAt: -1,
      hasPrevVideoLuma: false,
      cap: 0,
      prevRaw: null,
      baseLuma: null,
      cellGlyph: null,
      vig: null,
      origColor: null,
      gradeColor: null,

      sparkCount: 0,
      sparkX: new Int16Array(240),
      sparkY: new Int16Array(240),
      sparkKind: new Uint8Array(240),
    };
  }

  preloadAll() {
    if (this._preloadPromise) return this._preloadPromise;
    const tasks = [];
    for (const entry of this.entries.values()) {
      if (entry.spec.kind === 'image') tasks.push(this._loadImageEntry(entry));
      else tasks.push(this._loadVideoEntry(entry));
    }
    this._preloadPromise = Promise.allSettled(tasks);
    return this._preloadPromise;
  }

  _loadSharedImage(src) {
    let rec = this._imageMap.get(src);
    if (rec) return rec.promise;
    const img = new Image();
    img.decoding = 'async';
    const promise = new Promise((resolve, reject) => {
      img.onload = () => resolve(img);
      img.onerror = (err) => reject(err);
    });
    img.src = encodeMediaPath(src);
    rec = { img, promise };
    this._imageMap.set(src, rec);
    return promise;
  }

  /**
   * Extrae de inmediato los recortes submuestreados (<= 224 px en móvil/iOS, <= 340 px en PC)
   * a TypedArrays compactos en JS y suelta por completo el `HTMLImageElement` original,
   * reduciendo la memoria nativa ImageIO/CGImage de ~30 MB a 0 MB en Safari iOS.
   */
  ingestAndReleaseImage(rawSrc, img) {
    if (!img) return;
    const W = img.naturalWidth || img.width || 1;
    const H = img.naturalHeight || img.height || 1;
    for (const entry of this.entries.values()) {
      if (entry.spec.kind === 'image' && entry.spec.src === rawSrc) {
        entry.rawW = W;
        entry.rawH = H;
        this._bakeImageClean(entry, img);
        entry.ready = true;
      }
    }
  }

  async hydratePreloaded(imageMap, videoUrl) {
    if (imageMap && imageMap.size > 0) {
      for (const [src, img] of imageMap.entries()) {
        this.ingestAndReleaseImage(src, img);
        try { img.onload = null; img.onerror = null; img.src = ''; } catch { /* ignore */ }
      }
    }
    const jobs = [];
    for (const entry of this.entries.values()) {
      if (entry.spec.kind === 'image') {
        if (!entry.ready) jobs.push(this._loadImageEntry(entry));
      } else {
        jobs.push(this._loadVideoEntry(entry, videoUrl));
      }
    }
    this._preloadPromise = Promise.allSettled(jobs);
    return this._preloadPromise;
  }

  async _loadImageEntry(entry) {
    try {
      const img = await this._loadSharedImage(entry.spec.src);
      this.ingestAndReleaseImage(entry.spec.src, img);
      this._imageMap.delete(entry.spec.src);
      try { img.onload = null; img.onerror = null; img.src = ''; } catch { /* ignore */ }
    } catch (err) {
      entry.error = true;
      console.error(`[mediaAscii] Error cargando imagen "${entry.id}" (${entry.spec.src}):`, err);
    }
  }

  _bakeImageClean(entry, img) {
    const spec = entry.spec;
    const W = entry.rawW, H = entry.rawH;
    const [ux, uy, uw, uh] = spec.crop;
    const sx = ux * W, sy = uy * H, sw = uw * W, sh = uh * H;
    entry.cropPx = [sx, sy, sw, sh];

    const rot = entry.rotOverride !== null ? entry.rotOverride : spec.rotQuarter;
    const odd = (rot & 1) === 1;
    const fullW = odd ? sh : sw;
    const fullH = odd ? sw : sh;
    entry.uprightW = Math.max(1, Math.round(fullW));
    entry.uprightH = Math.max(1, Math.round(fullH));
    entry.aspect = entry.uprightW / entry.uprightH;

    const maxSide = Math.min(352, this.engine.isMobileDevice ? (MEDIA.maxBakeSideMobile || 224) : (MEDIA.maxBakeSide || 340));
    const scale = Math.min(1, maxSide / Math.max(entry.uprightW, entry.uprightH));
    const bw = clamp(Math.round(entry.uprightW * scale), 16, 352);
    const bh = clamp(Math.round(entry.uprightH * scale), 16, 352);

    const sctx = this._sampleCtx;
    blitCroppedRotated(sctx, img, sx, sy, sw, sh, bw, bh, rot);
    const pixels = sctx.getImageData(0, 0, bw, bh).data;
    entry.srcRgba = new Uint8Array(pixels.buffer.slice(0));
    entry.srcW = bw;
    entry.srcH = bh;
    entry.srcRot = rot;
    entry.sourceImg = null; // Libera referencia al CGImage gigante
    entry.tw = 0;
  }

  _loadVideoEntry(entry, preloadedUrl = null) {
    return new Promise((resolve) => {
      const v = document.createElement('video');
      v.muted = true;
      v.defaultMuted = true;
      v.loop = true;
      v.playsInline = true;
      v.preload = 'metadata';
      v.setAttribute('muted', '');
      v.setAttribute('playsinline', '');
      v.setAttribute('webkit-playsinline', '');
      v.setAttribute('loop', '');
      v.src = preloadedUrl || encodeMediaPath(entry.spec.src);
      this.video = v;
      this._rvfcArmed = false;

      let settled = false;
      const markReady = () => {
        if (entry.ready) {
          if (!settled) { settled = true; resolve(v); }
          return;
        }
        entry.rawW = v.videoWidth || 360;
        entry.rawH = v.videoHeight || 640;
        this._updateVideoGeometry(entry);
        entry.ready = true;
        if (!settled) { settled = true; resolve(v); }
      };

      v.addEventListener('loadedmetadata', () => {
        if (v.videoWidth && v.videoHeight) {
          entry.rawW = v.videoWidth;
          entry.rawH = v.videoHeight;
          this._updateVideoGeometry(entry);
        }
        markReady();
      });
      v.addEventListener('loadeddata', markReady);
      v.addEventListener('canplay', markReady);
      v.addEventListener('error', () => {
        entry.error = true;
        if (!settled) { settled = true; resolve(null); }
      }, { once: true });
      setTimeout(markReady, 900);
    });
  }

  _updateVideoGeometry(entry) {
    const W = entry.rawW, H = entry.rawH;
    const [ux, uy, uw, uh] = entry.spec.crop;
    const sx = ux * W, sy = uy * H, sw = uw * W, sh = uh * H;
    entry.cropPx = [sx, sy, sw, sh];
    const rot = entry.rotOverride !== null ? entry.rotOverride : entry.spec.rotQuarter;
    const odd = (rot & 1) === 1;
    const fullW = odd ? sh : sw;
    const fullH = odd ? sw : sh;
    entry.uprightW = Math.round(fullW);
    entry.uprightH = Math.round(fullH);
    entry.aspect = fullW / fullH;
  }

  ensureVideoPlaying() {
    const v = this.video;
    if (!v) return;
    if (!this._rvfcArmed && 'requestVideoFrameCallback' in v) {
      this._rvfcArmed = true;
      this._videoHasRVFC = true;
      const onFrame = () => {
        this._videoSeq++;
        if (!v.paused) v.requestVideoFrameCallback(onFrame);
        else this._rvfcArmed = false;
      };
      v.requestVideoFrameCallback(onFrame);
    }
    if (!v.paused) return;
    v.muted = true;
    const p = v.play();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  }

  pauseVideo() {
    const v = this.video;
    if (v && !v.paused) v.pause();
  }

  unlockVideoOnGesture() {
    const v = this.video;
    if (!v) return;
    v.muted = true;
    const p = v.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        if (performance.now() * 0.001 - this._videoLastUsedAt > 0.25) {
          v.pause();
          try { v.currentTime = 0; } catch { /* ignore */ }
        }
      }).catch(() => {});
    }
  }

  rewindAndPauseVideo() {
    const v = this.video;
    if (!v) return;
    if (!v.paused) v.pause();
    try { v.currentTime = 0; } catch { /* ignore */ }
    const ve = this.entries.get('video');
    if (ve) ve.hasPrevVideoLuma = false;
  }

  tick(nowSec) {
    const v = this.video;
    if (v && !v.paused && nowSec - this._videoLastUsedAt > 0.6) {
      v.pause();
    }
  }

  onResize() {
    const capW = this.engine.isMobileDevice ? 480 : 720;
    const capH = this.engine.isMobileDevice ? 576 : 832;
    for (const slot of this._sheetPool) {
      slot.ownerKey = '';
      if (slot.canvas.width !== capW) slot.canvas.width = capW;
      if (slot.canvas.height !== capH) slot.canvas.height = capH;
    }
    for (const entry of this.entries.values()) {
      entry.tw = 0;
      entry.th = 0;
      entry.bakedWarmthQ = -1;
      entry.hasPrevVideoLuma = false;
    }
  }

  isReady(id) {
    if (id === 'collage') {
      return this.isReady('smile_0') && this.isReady('smile_1') &&
             this.isReady('smile_2') && this.isReady('smile_3');
    }
    const e = this.entries.get(id);
    return Boolean(e && e.ready);
  }

  cycleRotationOverride(id, deltaQuarter = 1) {
    const ids = id === 'collage' ? ['smile_0', 'smile_1', 'smile_2', 'smile_3'] : [id];
    for (const key of ids) {
      const entry = this.entries.get(key);
      if (!entry || !entry.ready) continue;
      const cur = entry.rotOverride !== null ? entry.rotOverride : entry.spec.rotQuarter;
      entry.rotOverride = ((cur + deltaQuarter) % 4 + 4) % 4;
      if (entry.spec.kind === 'image') {
        const rec = this._imageMap.get(entry.spec.src);
        if (rec && rec.img) this._bakeImageClean(entry, rec.img);
      } else {
        this._updateVideoGeometry(entry);
        entry.tw = 0;
      }
    }
  }

  resetRotationOverrides() {
    for (const entry of this.entries.values()) {
      if (entry.rotOverride === null) continue;
      entry.rotOverride = null;
      if (!entry.ready) continue;
      if (entry.spec.kind === 'image') {
        const rec = this._imageMap.get(entry.spec.src);
        if (rec && rec.img) this._bakeImageClean(entry, rec.img);
      } else {
        this._updateVideoGeometry(entry);
        entry.tw = 0;
      }
    }
  }

  getInfo(id) {
    if (id === 'collage') {
      const s0 = this.entries.get('smile_0');
      return {
        id: 'collage',
        label: '5 · Collage 4 sonrisas (sin sobre-zoom)',
        ready: this.isReady('collage'),
        rawW: s0 ? s0.rawW : 0,
        rawH: s0 ? s0.rawH : 0,
        uprightW: s0 ? s0.uprightW * 2 : 0,
        uprightH: s0 ? s0.uprightH * 2 : 0,
        tw: s0 ? s0.tw * 2 : 0,
        th: s0 ? s0.th * 2 : 0,
        rotDeg: -90,
        videoSamples: this._videoSamplesTotal,
      };
    }
    const e = this.entries.get(id);
    if (!e) return null;
    const q = e.rotOverride !== null ? e.rotOverride : e.spec.rotQuarter;
    const degMap = [0, 90, 180, -90];
    return {
      id: e.id,
      label: e.spec.label,
      ready: e.ready,
      rawW: e.rawW,
      rawH: e.rawH,
      cropPx: e.cropPx,
      uprightW: e.uprightW,
      uprightH: e.uprightH,
      tw: e.tw,
      th: e.th,
      rotDeg: degMap[q],
      videoSamples: this._videoSamplesTotal,
    };
  }

  _ensureScratch(n) {
    if (n <= this._scratchCap) return;
    const cap = Math.ceil(n * 1.25);
    this._scratchCap = cap;
    this._rawLuma = new Float32Array(cap);
    this._cleanLuma = new Float32Array(cap);
    this._blurTmp = new Float32Array(cap);
    this._localMean = new Float32Array(cap);
    this._broadMean = new Float32Array(cap);
  }

  _ensureEntryBuffers(entry, n) {
    if (n <= entry.cap) return;
    const cap = Math.ceil(n * 1.2);
    entry.cap = cap;
    entry.prevRaw = new Float32Array(cap);
    entry.baseLuma = new Float32Array(cap);
    entry.cellGlyph = new Uint8Array(cap);
    entry.vig = new Float32Array(cap);
    entry.origColor = new Uint32Array(cap);
    entry.gradeColor = new Uint32Array(cap);
    entry.hasPrevVideoLuma = false;
  }

  _needsSample(entry, tw, th, rot, nowSec) {
    const e = this.engine;
    if (
      entry.tw !== tw ||
      entry.th !== th ||
      entry.sampledRot !== rot ||
      entry.bakedSubW !== e.subCwd ||
      entry.bakedSubH !== e.subChd
    ) {
      return true;
    }
    if (entry.spec.kind !== 'video') return false;

    const v = this.video;
    if (!v || v.readyState < 2) return false;
    const minDt = 1 / MEDIA.videoFps;
    if (entry.lastSampleAt > 0 && nowSec - entry.lastSampleAt < minDt) return false;
    if (this._videoHasRVFC) return this._videoSeq !== entry.sampledVideoSeq;
    return Math.abs(v.currentTime - entry.sampledVideoTime) >= 0.015;
  }

  _resampleBakedRgba(entry, tw, th) {
    const need = tw * th * 4;
    if (this._rgbScratch.length < need) this._rgbScratch = new Uint8Array(need);
    const dst = this._rgbScratch;
    const src = entry.srcRgba;
    const sw = entry.srcW, sh = entry.srcH;
    const swMax = sw - 1, shMax = sh - 1;
    const scaleX = sw / tw;
    const scaleY = sh / th;
    let p = 0;

    for (let y = 0; y < th; y++) {
      const fy = clamp((y + 0.5) * scaleY - 0.5, 0, shMax);
      const y0 = fy | 0;
      const y1 = y0 < shMax ? y0 + 1 : shMax;
      const wy = fy - y0;
      const wy0 = 1 - wy;
      const row0 = y0 * sw * 4;
      const row1 = y1 * sw * 4;

      for (let x = 0; x < tw; x++) {
        const fx = clamp((x + 0.5) * scaleX - 0.5, 0, swMax);
        const x0 = fx | 0;
        const x1 = x0 < swMax ? x0 + 1 : swMax;
        const wx = fx - x0;
        const wx0 = 1 - wx;

        const i00 = row0 + (x0 << 2), i10 = row0 + (x1 << 2);
        const i01 = row1 + (x0 << 2), i11 = row1 + (x1 << 2);
        const w00 = wx0 * wy0, w10 = wx * wy0, w01 = wx0 * wy, w11 = wx * wy;

        dst[p]     = (src[i00] * w00 + src[i10] * w10 + src[i01] * w01 + src[i11] * w11 + 0.5) | 0;
        dst[p + 1] = (src[i00 + 1] * w00 + src[i10 + 1] * w10 + src[i01 + 1] * w01 + src[i11 + 1] * w11 + 0.5) | 0;
        dst[p + 2] = (src[i00 + 2] * w00 + src[i10 + 2] * w10 + src[i01 + 2] * w01 + src[i11 + 2] * w11 + 0.5) | 0;
        dst[p + 3] = 255;
        p += 4;
      }
    }
    return dst;
  }

  _sampleEntry(entry, tw, th, rot, nowSec) {
    const n = tw * th;
    this._ensureScratch(n);
    this._ensureEntryBuffers(entry, n);

    const spec = entry.spec;
    const isVideo = spec.kind === 'video';
    const sameSize = entry.tw === tw && entry.th === th && entry.sampledRot === rot;

    let data;
    if (!isVideo && entry.srcRgba && entry.srcRot === rot) {
      // Muestreo bilineal puro en CPU desde el recorte compacto (0 llamadas a Canvas/IOSurface!)
      data = this._resampleBakedRgba(entry, tw, th);
    } else {
      const sctx = this._sampleCtx;
      const [sx, sy, sw, sh] = entry.cropPx;
      const v = this.video;
      sctx.save();
      sctx.setTransform(1, 0, 0, 1, 0, 0);
      sctx.clearRect(0, 0, tw, th);
      sctx.imageSmoothingEnabled = true;
      blitCroppedRotated(sctx, v, sx, sy, sw, sh, tw, th, rot);
      sctx.restore();
      entry.sampledVideoSeq = this._videoSeq;
      entry.sampledVideoTime = v.currentTime;
      entry.lastSampleAt = nowSec;
      this._videoSamplesTotal++;
      data = sctx.getImageData(0, 0, tw, th).data;
    }

    const raw = this._rawLuma, clean = this._cleanLuma, tmp = this._blurTmp;
    const meanFine = this._localMean, meanBroad = this._broadMean;

    if (isVideo && sameSize && entry.hasPrevVideoLuma) {
      const prev = entry.prevRaw;
      const kOld = MEDIA.temporalSmooth || 0.28;
      const kNew = 1 - kOld;
      for (let i = 0, p = 0; i < n; i++, p += 4) {
        const cur = (0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]) * INV255;
        const diff = Math.abs(cur - prev[i]);
        const blend = diff > 0.11 ? cur : cur * kNew + prev[i] * kOld;
        raw[i] = blend;
        prev[i] = blend;
      }
    } else {
      const prev = entry.prevRaw;
      for (let i = 0, p = 0; i < n; i++, p += 4) {
        const cur = (0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]) * INV255;
        raw[i] = cur;
        if (isVideo) prev[i] = cur;
      }
      if (isVideo) entry.hasPrevVideoLuma = true;
    }

    // Pre-denoise suave sobre luminancia cuando hay compresión fuerte (eyes / video)
    if ((spec.denoise || 0) >= 2) {
      boxBlurSeparable(raw, tmp, clean, tw, th, 1);
      for (let i = 0; i < n; i++) clean[i] = raw[i] * 0.48 + clean[i] * 0.52;
    } else {
      clean.set(raw.subarray(0, n));
    }

    boxBlurSeparable(clean, tmp, meanFine, tw, th, 2);
    const broadRad = Math.max(6, Math.round(Math.min(tw, th) * 0.10));
    boxBlurSeparable(clean, tmp, meanBroad, tw, th, broadRad);

    const black = spec.black, invSpan = 1 / Math.max(0.05, spec.white - black);
    const gamma = spec.gamma;
    const kLocal = spec.localContrast || 0.45;
    const kSobel = spec.sobelGain || 0.45;
    const edgeStrength = spec.edgeStrength !== undefined ? spec.edgeStrength : 0.52;
    const shadowLift = spec.shadowLift || 0;
    const hiComp = spec.highlightCompress || 0;
    const hairSheen = spec.hairSheen || 0;
    const eyeSpec = spec.eyeSpecBoost || 0;
    const vividMix = spec.vividMix !== undefined ? spec.vividMix : 0.52;
    const wallSup = spec.wallSuppress || 0;
    const tileSup = spec.tileSuppress || 0;
    const cutoff = MEDIA.blackCutoff;

    const V = spec.vignette;
    const vcx = V.cx, vcy = V.cy, invRx = 1 / V.rx, invRy = 1 / V.ry;
    const vInner = V.inner, invTwoSigma2 = 1 / (2 * V.sigma * V.sigma);

    const G = MEDIA.grade;
    const outLuma = entry.baseLuma, outGlyph = entry.cellGlyph, outVig = entry.vig;
    const outOrig = entry.origColor, outGrade = entry.gradeColor;
    const ramp = this.rampGlyphs, rampLen = this.rampLen;
    const edgeGlyphs = this.edgeGlyphs;
    const ditherLumaScale = 0.85 / rampLen;
    const sobelThresh = 0.82 - 0.56 * edgeStrength;

    const wMax = tw - 1, hMax = th - 1;
    const invTw = 1 / tw, invTh = 1 / th;
    let sparkCount = 0;

    for (let y = 0; y < th; y++) {
      const ym = (y > 0 ? y - 1 : 0) * tw;
      const yc = y * tw;
      const yp = (y < hMax ? y + 1 : hMax) * tw;
      const v = (y + 0.5) * invTh;
      const dv = (v - vcy) * invRy;
      const dv2 = dv * dv;
      const bayerRow = (y & 1) << 1;

      for (let x = 0; x < tw; x++) {
        const xm = x > 0 ? x - 1 : 0;
        const xp = x < wMax ? x + 1 : wMax;
        const i = yc + x;
        const u = (x + 0.5) * invTw;

        const du = (u - vcx) * invRx;
        const d = Math.sqrt(du * du + dv2);
        if (d >= 1.0) {
          outVig[i] = 0;
          outLuma[i] = 0;
          outGlyph[i] = 0;
          continue;
        }
        let vig = 1;
        if (d > vInner) {
          const dr = d - vInner;
          vig = Math.exp(-dr * dr * invTwoSigma2) * (d > 0.78 ? smoothstep(1.0, 0.78, d) : 1);
        }
        outVig[i] = vig;

        // Sobel sobre la luminancia pre-limpiada (cero ruido de compresión!)
        const tl = clean[ym + xm], tc = clean[ym + x], tr = clean[ym + xp];
        const ml = clean[yc + xm],                     mr = clean[yc + xp];
        const bl = clean[yp + xm], bc = clean[yp + x], br = clean[yp + xp];
        const gx = (tr + 2 * mr + br) - (tl + 2 * ml + bl);
        const gy = (bl + 2 * bc + br) - (tl + 2 * tc + tr);
        const mag = clamp(Math.hypot(gx, gy) * 0.78, 0, 1);

        const y0 = clean[i];
        const mFine = meanFine[i];
        const mBroad = meanBroad[i];
        const dLocal = y0 - mFine;

        const p = i * 4;
        const r = data[p] * INV255, g = data[p + 1] * INV255, b = data[p + 2] * INV255;
        const cMax = r > g ? (r > b ? r : b) : (g > b ? g : b);
        const cMin = r < g ? (r < b ? r : b) : (g < b ? g : b);
        const chroma = cMax - cMin;

        let yn = clamp((y0 - black) * invSpan, 0, 1);
        if (yn > 0 && yn < 1) yn = Math.pow(yn, gamma);

        // Rescate Retinex suave de sombras (equilibra ambos ojos en eyes y video)
        if (shadowLift > 0 && mBroad < 0.45 && y0 > 0.015) {
          const darkZone = (0.45 - mBroad) / 0.45;
          yn += shadowLift * darkZone * clamp(y0 * 4.0, 0, 1) * (1 - yn * 0.68);
        }
        if (hiComp > 0 && mBroad > 0.66 && yn > 0.62) {
          const overZone = (mBroad - 0.66) / 0.34;
          yn -= hiComp * overZone * (yn - 0.62);
        }

        let ycVal = yn + kLocal * dLocal;

        if (wallSup > 0) {
          const isBouquet = (u < 0.64 && v > 0.42 && chroma > 0.085);
          const isDress = Boolean(spec.protectDress && u > 0.24 && u < 0.72 && v > 0.32 && y0 > 0.56);
          const isDarkHair = y0 < 0.25;
          if (!isBouquet && !isDress && !isDarkHair) {
            const acrom = clamp(1 - chroma * 9.5, 0, 1);
            const lowTex = clamp(1 - (Math.abs(dLocal) * 5.0 + mag * 1.6), 0, 1);
            const upperWall = v < 0.52 ? 1.0 : 0.75;
            ycVal *= 1 - wallSup * acrom * (0.45 + 0.55 * lowTex) * upperWall;
          }
        }

        if (tileSup > 0 && y0 > 0.46) {
          const skinWarmth = (r - b) + (r - g) * 0.5;
          const isAcromTile = clamp(1 - Math.max(0, skinWarmth - 0.045) * 9.0, 0, 1);
          const distFace = Math.hypot((u - V.cx) * 1.35, (v - V.cy) * 1.15);
          const periph = smoothstep(0.28, 0.62, distFace);
          ycVal *= 1 - tileSup * isAcromTile * periph;
        }

        // Definición limpia de pestañas, pupilas y línea labial sin surcos oscuros en piel
        const isDarkFeature = mBroad > 0.28 && dLocal < -0.022;
        if (isDarkFeature) {
          ycVal -= kSobel * 0.62 * mag;
        } else {
          ycVal += kSobel * 0.32 * mag * (1 - 0.45 * clamp(ycVal, 0, 1));
        }

        let hMask = 0;
        if (hairSheen > 0 && y0 > 0.012 && y0 < 0.24 && chroma < 0.16 && vig > 0.14) {
          hMask = clamp((0.24 - y0) / 0.18, 0, 1) * smoothstep(0.14, 0.36, vig);
          const strandWave = 0.5 + 0.5 * Math.sin(x * 1.45 + Math.sin(y * 0.22) * 2.4);
          const strandLift = (0.10 + 0.125 * strandWave + 0.24 * clamp(Math.abs(gx) * 1.8, 0, 1)) * hairSheen;
          ycVal = Math.max(ycVal, strandLift * hMask) + mag * 0.26 * hairSheen * hMask;
        }

        let sMask = 0;
        if (eyeSpec > 0 && y0 > 0.60 && dLocal > 0.070 && mBroad < 0.70) {
          sMask = clamp((dLocal - 0.070) * 8.0, 0, 1) * eyeSpec;
          ycVal = Math.min(1, ycVal + sMask * 0.34);
        }

        const lRaw = clamp(ycVal, 0, 1);
        const effLuma = lRaw * vig;
        outLuma[i] = lRaw;

        if (effLuma < cutoff) {
          outGlyph[i] = 0;
          continue;
        }

        const bVal = BAYER2[bayerRow | (x & 1)];
        const lDith = clamp(effLuma + bVal * ditherLumaScale, 0.01, 0.999);

        // Selección angular exacta de Referencia2.mp4:
        //   ang = (degrees(atan2(gy, gx)) + 90) % 180 → ['-', '\\', '|', '/']
        let glyph = 0;
        if ((mag > sobelThresh && effLuma > 0.11 && effLuma < 0.76) || (hMask > 0.58 && Math.abs(gx) > 0.09)) {
          const ang = ((Math.atan2(gy, gx) * RAD2DEG + 90) % 180 + 180) % 180;
          const eIdx = (((ang + 22.5) % 180) / 45) | 0;
          glyph = edgeGlyphs[eIdx & 3];
        }
        if (glyph === 0) {
          let rIdx = Math.round(lDith * (rampLen - 1));
          if (rIdx >= rampLen) rIdx = rampLen - 1;
          if (rIdx < 1) rIdx = 1;
          glyph = ramp[rIdx];
        }
        outGlyph[i] = glyph;

        // Ley cromática vívida de Referencia2.mp4:
        //   fg_rgb = rgb * (1 - vividMix) + (rgb / max(r,g,b)) * vividMix
        // Evita oscurecer doblemente los colores (el brillo ya lo codifica el glifo!)
        const invMax = 1 / Math.max(cMax, 0.14);
        let vr = r * (1 - vividMix) + (r * invMax) * vividMix;
        let vg = g * (1 - vividMix) + (g * invMax) * vividMix;
        let vb = b * (1 - vividMix) + (b * invMax) * vividMix;

        // Ligero realce de saturación (+16%) para labios, ojos y pétalos
        const vAvg = (vr + vg + vb) * 0.3333;
        vr = clamp(vAvg + (vr - vAvg) * 1.16, 0, 1);
        vg = clamp(vAvg + (vg - vAvg) * 1.16, 0, 1);
        vb = clamp(vAvg + (vb - vAvg) * 1.16, 0, 1);

        // Atenuación suave sólo en sombras profundas para preservar tridimensionalidad natural
        const shadowTone = 0.52 + 0.48 * Math.sqrt(lRaw);
        const rgbDith = bVal * 22;
        let origCol = rgb(
          clamp(vr * shadowTone * 255 + rgbDith, 0, 255),
          clamp(vg * shadowTone * 255 + rgbDith, 0, 255),
          clamp(vb * shadowTone * 255 + rgbDith, 0, 255)
        );

        const tTone = clamp(lRaw * 1.04, 0, 1);
        let warmCol = tTone < 0.5
          ? lerpColor(G.amber, G.gold, tTone * 2)
          : lerpColor(G.gold, G.cream, (tTone - 0.5) * 2);

        const roseMask = clamp(((r - g) - 0.10) * 4.0, 0, 1) * clamp(1 - Math.max(0, g - b) * 3.0, 0, 1);
        if (roseMask > 0.01) {
          warmCol = lerpColor(warmCol, G.rose, roseMask * 0.84);
        }

        if (hMask > 0.08) {
          const silkTint = lerpColor(G.espresso, G.gold, clamp(mag * 1.35, 0, 0.85));
          origCol = lerpColor(origCol, silkTint, clamp(hMask * 0.62, 0, 0.88));
          warmCol = lerpColor(warmCol, silkTint, clamp(hMask * 0.72, 0, 0.90));
        }

        if (sMask > 0.18) {
          origCol = lerpColor(origCol, 0xffffff, clamp(sMask * 0.90, 0, 0.98));
          warmCol = lerpColor(warmCol, 0xfffdf5, clamp(sMask * 0.90, 0, 0.98));
          if (sparkCount < 235 && ((x + y) & 1) === 0) {
            entry.sparkX[sparkCount] = x;
            entry.sparkY[sparkCount] = y;
            entry.sparkKind[sparkCount] = 1;
            sparkCount++;
          }
        } else if (hMask > 0.45 && mag > 0.24 && sparkCount < 235 && ((x * 7 + y * 13) & 15) === 0) {
          entry.sparkX[sparkCount] = x;
          entry.sparkY[sparkCount] = y;
          entry.sparkKind[sparkCount] = 2;
          sparkCount++;
        }

        outOrig[i] = origCol;
        outGrade[i] = warmCol;
      }
    }

    entry.sparkCount = sparkCount;
    entry.tw = tw;
    entry.th = th;
    entry.sampledRot = rot;
    entry.bakedWarmthQ = -1;
  }

  _acquireAsciiSheet(entry, warmthQ, forceRebake) {
    const e = this.engine;
    const tw = entry.tw, th = entry.th;
    const sw = e.subCwd, sh = e.subChd;
    const ownerKey = `${entry.id}|${tw}×${th}|${sw}×${sh}|${warmthQ}`;
    const tick = ++this._sheetTick;

    // 1) Hit directo en el pool LRU de 4 láminas
    if (!forceRebake) {
      for (let i = 0; i < this._sheetPool.length; i++) {
        const s = this._sheetPool[i];
        if (s.ownerKey === ownerKey) {
          s.lastUsedTick = tick;
          return s;
        }
      }
    }

    // 2) Recicla la lámina existente del mismo entry o la menos usada (LRU)
    let slotObj = null;
    for (let i = 0; i < this._sheetPool.length; i++) {
      if (this._sheetPool[i].ownerKey.startsWith(entry.id + '|')) {
        slotObj = this._sheetPool[i];
        break;
      }
    }
    if (!slotObj) {
      slotObj = this._sheetPool[0];
      for (let i = 1; i < this._sheetPool.length; i++) {
        if (this._sheetPool[i].lastUsedTick < slotObj.lastUsedTick) {
          slotObj = this._sheetPool[i];
        }
      }
    }

    const capW = slotObj.canvas.width, capH = slotObj.canvas.height;
    const pw = Math.min(capW, tw * sw);
    const ph = Math.min(capH, th * sh);
    const clrW = Math.min(capW, Math.max(pw, slotObj.pw || 64));
    const clrH = Math.min(capH, Math.max(ph, slotObj.ph || 64));
    slotObj.pw = pw;
    slotObj.ph = ph;

    const actx = slotObj.ctx;
    actx.setTransform(1, 0, 0, 1, 0, 0);
    actx.clearRect(0, 0, clrW, clrH);
    actx.imageSmoothingEnabled = false;

    const A = e.fineAtlas;
    const aImg = A.canvas;
    const fGlyphs = e.fineGlyphs;
    const cellGlyph = entry.cellGlyph, vig = entry.vig, baseLuma = entry.baseLuma;
    const origColor = entry.origColor, gradeColor = entry.gradeColor;
    const warmth = warmthQ * 0.05;
    const cutoff = MEDIA.blackCutoff;

    let lastAlpha = -1;
    let activeCells = 0;

    for (let y = 0; y < th; y++) {
      const dy = y * sh;
      if (dy + sh > ph) break;
      const row = y * tw;
      for (let x = 0; x < tw; x++) {
        const dstX = x * sw;
        if (dstX + sw > pw) break;
        const i = row + x;
        const g = cellGlyph[i];
        if (g === 0) continue;
        const vm = vig[i];
        const luma = baseLuma[i] * vm;

        let col = lerpColor(origColor[i], gradeColor[i], warmth);
        if (vm < 0.62) {
          col = lerpColor(0x000000, col, clamp(0.22 + vm * 1.28, 0, 1));
        }

        const rawA = clamp(vm * 1.24, 0, 1) * clamp((luma - cutoff) * 10.0, 0.28, 1);
        const qa = rawA >= 0.96 ? 1 : ((rawA * 16 + 0.5) | 0) * 0.0625;
        if (qa < 0.04) continue;

        const slot = A.slot(g, fGlyphs[g], quantize12(col));
        if (qa !== lastAlpha) { actx.globalAlpha = qa; lastAlpha = qa; }
        actx.drawImage(aImg, A.slotX[slot], A.slotY[slot], sw, sh, dstX, dy, sw, sh);
        activeCells++;
      }
    }
    actx.globalAlpha = 1;

    entry.activeCells = activeCells;
    entry.bakedWarmthQ = warmthQ;
    entry.bakedSubW = sw;
    entry.bakedSubH = sh;

    slotObj.ownerKey = ownerKey;
    slotObj.lastUsedTick = tick;
    return slotObj;
  }

  /* ---------------------------------------------------------------------- */
  /*  Renderizado público sin sobre-zoom (Encuadre Editorial Nítido)        */
  /* ---------------------------------------------------------------------- */
  render(id, opts) {
    if (id === 'collage') return this.renderCollage(opts);
    const entry = this.entries.get(id);
    const e = this.engine;
    if (!entry || !entry.ready || e.fineCount === 0) return false;

    const o = opts || this._emptyOpts;
    const alpha = o.alpha !== undefined ? o.alpha : 1;
    if (alpha <= 0.005) return false;

    const baseScale = o.scale !== undefined ? o.scale : 1;
    if (baseScale <= 0.01) return false;

    const nowSec = o.time !== undefined ? o.time : performance.now() * 0.001;
    const isVideo = entry.spec.kind === 'video';
    if (isVideo) {
      this._videoLastUsedAt = performance.now() * 0.001;
      this.ensureVideoPlaying();
    }

    const audioBoost = clamp(o.audioBoost !== undefined ? o.audioBoost : 0, 0, 1);
    const beatPulse = clamp(o.beatPulse !== undefined ? o.beatPulse : 0, 0, 1);

    const isPortraitViewport = e.viewW / Math.max(1, e.viewH) < 1.05;
    const fitMargin = isPortraitViewport ? MEDIA.fitMarginMobile : MEDIA.fitMarginDesktop;
    const mobileMul = isPortraitViewport && entry.spec.mobileZoom ? entry.spec.mobileZoom : 1;
    const fitW = e.viewW * fitMargin;
    const fitH = e.viewH * fitMargin;
    const displayFit = Math.min(fitW / entry.uprightW, fitH / entry.uprightH) * mobileMul;

    const densityBoost = e.isMobileDevice
      ? (MEDIA.internalDensityBoostMobile || 1.12)
      : (MEDIA.internalDensityBoost || 1.28);
    const maxTw = Math.min(352, Math.floor((this._sheetPool[0].canvas.width) / Math.max(1, e.subCwd)) & ~1);
    const maxTh = Math.min(352, Math.floor((this._sheetPool[0].canvas.height) / Math.max(1, e.subChd)) & ~1);
    const sampleScale = displayFit * (baseScale < 0.65 ? baseScale : 1.0) * densityBoost;
    const tw = clamp(Math.round((entry.uprightW * sampleScale) / e.fineCellW) & ~1, 20, maxTw);
    const th = clamp(Math.round((entry.uprightH * sampleScale) / e.fineCellH) & ~1, 20, maxTh);

    const rot = entry.rotOverride !== null ? entry.rotOverride : entry.spec.rotQuarter;
    const reSampled = this._needsSample(entry, tw, th, rot, nowSec);
    if (reSampled) {
      this._sampleEntry(entry, tw, th, rot, nowSec);
    }

    const warmth = clamp(o.warmth !== undefined ? o.warmth : entry.spec.warmth, 0, 1);
    const warmthQ = Math.round(warmth * 20);
    const sheetSlot = this._acquireAsciiSheet(entry, warmthQ, reSampled);

    const dissolve = clamp(o.dissolve !== undefined ? o.dissolve : 0, 0, 1);
    const materialize = clamp(o.materialize !== undefined ? o.materialize : 1, 0, 1);
    const offsetX = o.offsetX !== undefined ? o.offsetX : 0;
    const offsetY = o.offsetY !== undefined ? o.offsetY : 0;

    // Tamaño final en píxeles físicos (sin sobre-zoom: respeta displayFit * baseScale!)
    const breath = isVideo ? 1.0 : (1.0 + 0.014 * Math.sin(nowSec * 0.72) + 0.007 * beatPulse);
    const targetVisualScale = (baseScale / (baseScale < 0.65 ? baseScale : 1.0)) / densityBoost * breath;

    const dwPx = sheetSlot.pw * targetVisualScale;
    const dhPx = sheetSlot.ph * targetVisualScale;

    const parShiftX = (Math.sin(nowSec * 0.52) * 2.5 + this.parallaxX * 7.5) * e.dpr;
    const parShiftY = (Math.cos(nowSec * 0.64) * 1.8 + this.parallaxY * 5.0) * e.dpr;

    const centerPxX = e.pxW * (0.5 + offsetX * 0.5) + parShiftX;
    const centerPxY = e.pxH * (0.5 + offsetY * 0.5) + parShiftY;
    const dxPx = centerPxX - dwPx * 0.5;
    const dyPx = centerPxY - dhPx * 0.5;

    const coreMat = smoothstep(0.06, 0.85, materialize);
    const coreDis = 1 - smoothstep(0.06, 0.84, dissolve);
    const coreAlpha = alpha * coreMat * coreDis * (1 + audioBoost * 0.06);
    const bloomAlpha = coreAlpha * (entry.spec.glowPeak * 0.85 + audioBoost * 0.14 + beatPulse * 0.08);

    const V = entry.spec.vignette;
    const occCx = (dxPx + dwPx * V.cx) / Math.max(1, e.pxW);
    const occCy = (dyPx + dhPx * V.cy) / Math.max(1, e.pxH);
    const occRx = (dwPx * V.rx * 0.88) / Math.max(1, e.pxW);
    const occRy = (dhPx * V.ry * 0.88) / Math.max(1, e.pxH);

    if (coreAlpha > 0.008) {
      e.queuePortraitQuad(
        sheetSlot.canvas, null,
        dxPx, dyPx, dwPx, dhPx,
        coreAlpha, bloomAlpha, entry.activeCells,
        occCx, occCy, occRx, occRy, coreAlpha,
        sheetSlot.pw, sheetSlot.ph
      );
    }

    const oxPx = e.fineColX[0] || 0;
    const oyPx = e.fineRowY[0] || 0;
    const startFX = (dxPx - oxPx) / e.subCwd;
    const startFY = (dyPx - oyPx) / e.subChd;
    const cellStepX = (dwPx / Math.max(1, tw)) / e.subCwd;
    const cellStepY = (dhPx / Math.max(1, th)) / e.subChd;

    const dGlyphs = this.dissolveGlyphs, dLen = dGlyphs.length;
    const goldSpark = MEDIA.grade.gold;

    // Destellos vivos en pupilas y ondas de luz en el cabello
    if (coreAlpha > 0.25 && entry.sparkCount > 0) {
      const eyeTwinkle = clamp(0.55 + 0.45 * Math.sin(nowSec * 3.2) + audioBoost * 0.5, 0, 1);
      const glStar = dGlyphs[dLen - 1];
      const glDot = dGlyphs[1];
      for (let s = 0; s < entry.sparkCount; s++) {
        const sx = Math.round(startFX + entry.sparkX[s] * cellStepX);
        const sy = Math.round(startFY + entry.sparkY[s] * cellStepY);
        if (entry.sparkKind[s] === 1) {
          e.finePutForce(sx, sy, glStar, 0xffffff, coreAlpha * eyeTwinkle, 0);
        } else {
          const wave = 0.5 + 0.5 * Math.sin((entry.sparkY[s] / th) * 6.0 - nowSec * 1.5 + s * 0.3);
          if (wave > 0.68) {
            e.finePut(sx, sy, glDot, goldSpark, coreAlpha * (wave - 0.68) * 2.4, 0);
          }
        }
      }
    }

    // Partículas estelares de entrada y salida
    const needMatParticles = materialize > 0.005 && materialize < 0.94;
    const needDisParticles = dissolve > 0.01 && dissolve < 0.995;
    if (needMatParticles || needDisParticles) {
      const cellGlyph = entry.cellGlyph, vig = entry.vig, origColor = entry.origColor;
      const upSpan = (e.fineRows / 150) * 32;
      const invTh = 1 / th;

      for (let y = 0; y < th; y += 3) {
        const row = y * tw;
        const vNorm = y * invTh;
        for (let x = 0; x < tw; x += 3) {
          const i = row + x;
          if (cellGlyph[i] === 0) continue;
          const vm = vig[i];
          const h1 = hash2d(x, y, 17);
          const fx = startFX + x * cellStepX;
          const fy = startFY + y * cellStepY;

          if (needMatParticles) {
            const mLocal = clamp((materialize * 1.35 - h1 * 0.55) / 0.55, 0, 1);
            if (mLocal > 0.02 && mLocal < 0.86) {
              const pull = (1 - mLocal) * (1 - mLocal);
              const h2 = hash2d(x, y, 53);
              const px = Math.round(fx + Math.cos(h1 * 6.283) * pull * 14);
              const py = Math.round(fy + (h2 - 0.65) * pull * 16);
              const gl = dGlyphs[clamp((mLocal * dLen) | 0, 0, dLen - 1)];
              const col = lerpColor(goldSpark, origColor[i], mLocal);
              e.finePut(px, py, gl, col, alpha * (1 - Math.abs(mLocal - 0.45) * 1.8) * vm, 0);
            }
          }

          if (needDisParticles) {
            const threshold = (0.55 * h1 + 0.25 * vNorm + 0.20 * vm) * 0.58;
            const p = clamp((dissolve * 1.38 - threshold) / 0.80, 0, 1);
            if (p > 0.04 && p < 0.98) {
              const h2 = hash2d(x, y, 37);
              const h3 = hash2d(x, y, 73);
              const lift = p * p * (0.35 + 0.65 * h2) * upSpan;
              const sway = Math.sin(p * 5.2 + h1 * 6.283 + nowSec * 1.4) * p * (2.0 + 5.5 * h3);
              const px = Math.round(fx + sway);
              const py = Math.round(fy - lift);
              const di = clamp(((1 - p) * dLen) | 0, 0, dLen - 1);
              const col = lerpColor(origColor[i], goldSpark, clamp(p * 1.15, 0, 1));
              const fade = 1 - p;
              e.finePut(px, py, dGlyphs[di], col, alpha * fade * fade * vm, 0);
            }
          }
        }
      }
    }

    return true;
  }

  renderCollage(opts) {
    const o = opts || this._emptyOpts;
    if (typeof o.subIndex === 'number' && o.subIndex >= 0 && o.subIndex <= 3) {
      return this.render(`smile_${o.subIndex}`, o);
    }
    const baseScale = (o.scale !== undefined ? o.scale : 1) * 0.49;
    const baseOffX = o.offsetX !== undefined ? o.offsetX : 0;
    const baseOffY = o.offsetY !== undefined ? o.offsetY : 0;
    const q = this._quadOpts;
    q.alpha = o.alpha !== undefined ? o.alpha : 1;
    q.scale = baseScale;
    q.warmth = o.warmth;
    q.dissolve = o.dissolve !== undefined ? o.dissolve : 0;
    q.materialize = o.materialize !== undefined ? o.materialize : 1;
    q.audioBoost = o.audioBoost !== undefined ? o.audioBoost : 0;
    q.beatPulse = o.beatPulse !== undefined ? o.beatPulse : 0;
    q.time = o.time !== undefined ? o.time : 0;
    q.layer = o.layer !== undefined ? o.layer : LAYER.PORTRAIT;

    const dx = 0.29, dy = 0.29;
    let ok = false;
    q.offsetX = baseOffX - dx; q.offsetY = baseOffY - dy; ok = this.render('smile_0', q) || ok;
    q.offsetX = baseOffX + dx; q.offsetY = baseOffY - dy; ok = this.render('smile_1', q) || ok;
    q.offsetX = baseOffX - dx; q.offsetY = baseOffY + dy; ok = this.render('smile_2', q) || ok;
    q.offsetX = baseOffX + dx; q.offsetY = baseOffY + dy; ok = this.render('smile_3', q) || ok;
    return ok;
  }

  renderEyes(opts)        { return this.render('eyes', opts); }
  renderSilhouette1(opts) { return this.render('silhouette_1', opts); }
  renderSilhouette2(opts) { return this.render('silhouette_2', opts); }
  renderBedPortrait(opts) { return this.render('portrait_bed', opts); }
  renderSmile(i, opts)    { return this.render(`smile_${i & 3}`, opts); }
  renderVideo(opts)       { return this.render('video', opts); }
}
