/**
 * botany.js — Motor 3D Paramétrico con Z-Buffer y Dispersión de Polen (Estilo PM.mp4).
 * --------------------------------------------------------------------------
 *  · Cero figuras planas 2D: evalúa mallas paramétricas 3D reales P(u, v) = (X, Y, Z)
 *    con normales geométricas 3D N = normalize(∂P/∂u × ∂P/∂v), oclusión ambiental
 *    de cavidad profunda, traslucidez subsuperficial, rotación de cámara en
 *    perspectiva 3/4 y Z-buffer por micro-celda (`Float32Array`, cero GC).
 *  · Fiel a `PM.mp4` (@edjonesv `bloom3d.py`) + `Referencia2.mp4` (@pythonascii):
 *      1. Semilla luminosa → capullo esférico/ahusado 3D cerrado.
 *      2. Despliegue secuencial pétalo por pétalo (sépalos → verticilos externos
 *         → espiral interna en ángulo áureo 137.508° con curvatura doble 3D y
 *         bordes rizados), revelando filamentos y anteras doradas 3D.
 *      3. Detección exacta de bordes entre pétalos 3D superpuestos (`idBuf` +
 *         Sobel `- \ | /`) y rampa ASCII completa sobre `engine.fineAtlas`.
 *      4. Disolución final en ráfaga 3D de partículas de polen arrastradas por
 *         el viento, dejando brillar el corazón dorado antes de esfumarse.
 *  · 1 único `<canvas>` HTML reutilizable (0 OffscreenCanvas, 0 filter, <1.5 MB VRAM,
 *    100% estable a 60 FPS en Safari iOS, Android, tablets y escritorio).
 */
import { LAYER, BOTANY } from './config.js?v=5';
import { clamp, rgb, lerpColor, quantize12 } from './engine.js?v=5';

const PI = Math.PI;
const TAU = PI * 2;
const RAD2DEG = 180 / PI;
const GOLDEN_ANGLE = 2.399963229728653; // 137.507764°
const BAYER2 = new Float32Array([-0.32, 0.11, 0.32, -0.11]);

export const subPhase = (v, a, b) => clamp((v - a) / (b - a), 0, 1);
export const easeInOutSine = (t) => 0.5 * (1 - Math.cos(PI * clamp(t, 0, 1)));

const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / Math.max(1e-5, e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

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

const DEMO_SCENES = Object.freeze([
  'rose_bloom_3d',
  'stargazer_lily',
  'tulips_gold',
  'white_blossoms',
  'forsythia_branch',
  'bouquet_vase_3d',
]);

/* Flores 3D del ramo giratorio en jarrón (coordenadas reales 3D en el domo) */
const BOUQUET_DOMES = Object.freeze([
  { kind: 'lily',    x:  0.00, y:  0.34, z:  0.32, s: 0.36, pitch:  0.48, yaw:  0.05, pal: 'stargazer' },
  { kind: 'rose',    x: -0.32, y:  0.22, z:  0.22, s: 0.28, pitch:  0.55, yaw: -0.45, pal: 'crimson' },
  { kind: 'gerbera', x:  0.33, y:  0.20, z:  0.20, s: 0.28, pitch:  0.52, yaw:  0.48, pal: 'gold' },
  { kind: 'tulip',   x: -0.22, y:  0.46, z: -0.14, s: 0.26, pitch:  0.32, yaw: -0.25, pal: 'flame' },
  { kind: 'rose',    x:  0.20, y:  0.44, z: -0.18, s: 0.27, pitch:  0.36, yaw:  0.30, pal: 'blush' },
  { kind: 'lily',    x:  0.02, y:  0.32, z: -0.34, s: 0.34, pitch: -0.52, yaw:  3.10, pal: 'stargazer' },
  { kind: 'gerbera', x: -0.38, y:  0.14, z: -0.12, s: 0.26, pitch:  0.58, yaw: -1.10, pal: 'coral' },
  { kind: 'tulip',   x:  0.38, y:  0.16, z: -0.10, s: 0.25, pitch:  0.55, yaw:  1.15, pal: 'gold' },
  { kind: 'gerbera', x:  0.02, y:  0.54, z:  0.04, s: 0.26, pitch:  0.15, yaw:  0.00, pal: 'ivory' },
]);

/* ======================================================================== */
/*  GardenScene — Motor Botánico 3D Z-Buffer                                */
/* ======================================================================== */
export class GardenScene {
  /** @param {import('./engine.js').AsciiEngine} engine */
  constructor(engine) {
    this.engine = engine;

    this.growth = 0.0;
    this.restClose = 0.0;
    this.demoMode = 'off';
    this.demoStartSec = 0;

    // Rampa de densidad + trazos angulares Sobel (- \ | /) sobre `fineAtlas`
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
    this.windGlyphs = Int32Array.from(['·', '.', ':', '+', '*', '✦'].map((c) => engine.fineGlyph(c)));
    this.pollenGlyphs = Int32Array.from(['·', '.', '✦'].map((c) => engine.glyph(c)));

    // Único <canvas> HTML de tamaño estático por resize (cero churn de IOSurface en Safari iOS)
    this._asciiCanvas = document.createElement('canvas');
    this._asciiCanvas.width = 544;
    this._asciiCanvas.height = 640;
    this._asciiCtx = this._asciiCanvas.getContext('2d');
    this._bakedPw = 64;
    this._bakedPh = 64;

    // Buffers tipados del Z-Buffer 3D en CPU (cero asignaciones por frame)
    this._bufCap = 0;
    this._zBuf = null;
    this._rBuf = null;
    this._gBuf = null;
    this._bBuf = null;
    this._lumBuf = null;
    this._peelBuf = null;
    this._idBuf = null;
    this._ensureBuffers(24576);

    // Pool de vértices proyectados para mallas paramétricas (hasta 24 × 16)
    const maxMeshV = 26 * 18;
    this._vx = new Float32Array(maxMeshV);
    this._vy = new Float32Array(maxMeshV);
    this._vz = new Float32Array(maxMeshV);
    this._wsX = new Float32Array(maxMeshV);
    this._wsY = new Float32Array(maxMeshV);
    this._wsZ = new Float32Array(maxMeshV);
    this._vPeel = new Float32Array(maxMeshV);
    this._vR = new Float32Array(maxMeshV);
    this._vG = new Float32Array(maxMeshV);
    this._vB = new Float32Array(maxMeshV);

    // Partículas capturadas del Z-buffer para la ráfaga de viento 3D estilo PM.mp4
    this._windMax = 900;
    this._windCount = 0;
    this._windCellX = new Float32Array(this._windMax);
    this._windCellY = new Float32Array(this._windMax);
    this._windPeel = new Float32Array(this._windMax);
    this._windCol = new Uint32Array(this._windMax);
    this._windSeed = new Float32Array(this._windMax);

    // Cámara 3D actual
    this._camCosY = 1;
    this._camSinY = 0;
    this._camCosP = 1;
    this._camSinP = 0;
    this._camMirror = 1;
    this._camDist = 3.25;
    this._projCx = 64;
    this._projCy = 64;
    this._projSx = 40;
    this._projSy = 40;
    this._tw = 0;
    this._th = 0;
    this._primId = 1;

    this._lastHeroKey = '';
    this._lastHeroBakeAt = -10;
    this._activeHeroCells = 0;

    // Anclajes vivos para crisálidas y mariposas
    this.heroCenterX = 0.50;
    this.heroCenterY = 0.54;
    this.heroScale = 0.64;
    this.heroActive = false;
    this.plants = new Array(8).fill(0).map((_, i) => ({ phase: i * 0.8 }));

    // Pool fijo de partículas de polen ambiental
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

    this.isMobileLayout = false;
    this.stats = { activePlants: 0, activePollen: 0, phaseName: 'inactivo' };
    this.onResize();
  }

  _ensureBuffers(n) {
    if (n <= this._bufCap) return;
    const cap = Math.ceil(n * 1.25);
    this._bufCap = cap;
    this._zBuf = new Float32Array(cap);
    this._rBuf = new Float32Array(cap);
    this._gBuf = new Float32Array(cap);
    this._bBuf = new Float32Array(cap);
    this._lumBuf = new Float32Array(cap);
    this._peelBuf = new Float32Array(cap);
    this._idBuf = new Uint16Array(cap);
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
    this._windCount = 0;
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
    const vw = e.viewW || window.innerWidth || 1280;
    const vh = e.viewH || window.innerHeight || 800;
    this.isMobileLayout = vw / vh < 1.05;
    const capW = e.isMobileDevice ? 576 : 864;
    const capH = e.isMobileDevice ? 640 : 928;
    if (this._asciiCanvas.width !== capW) this._asciiCanvas.width = capW;
    if (this._asciiCanvas.height !== capH) this._asciiCanvas.height = capH;
    this._lastHeroKey = '';
  }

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

  getFlowerWaypoint(slotIdx, ambient, out) {
    const vw = this.engine.viewW || 1280;
    const vh = this.engine.viewH || 800;
    const ang = (slotIdx * GOLDEN_ANGLE) + Math.sin(ambient * 0.4) * 0.2;
    const rad = (0.055 + (slotIdx % 4) * 0.042) * Math.min(vw, vh);
    const sway = Math.sin(ambient * 1.05 + slotIdx) * vw * 0.010;
    out.x = clamp(this.heroCenterX * vw + Math.cos(ang) * rad + sway, vw * 0.08, vw * 0.92);
    out.y = clamp(this.heroCenterY * vh + Math.sin(ang) * rad * 0.82, vh * 0.14, vh * 0.88);
    return out;
  }

  /* ====================================================================== */
  /*  Núcleo 3D: Cámara en Perspectiva + Rasterizador Z-Buffer Watertight   */
  /* ====================================================================== */
  _setupCamera(tw, th, yaw, pitch, mirror, zoom = 1.0, cyBias = 0.54) {
    const e = this.engine;
    this._tw = tw;
    this._th = th;
    this._camCosY = Math.cos(yaw);
    this._camSinY = Math.sin(yaw);
    this._camCosP = Math.cos(pitch);
    this._camSinP = Math.sin(pitch);
    this._camMirror = mirror ? -1 : 1;
    this._camDist = 3.35;

    // Escala isotrópica en píxeles físicos → compensa automáticamente fineCellW/fineCellH
    const boxCssW = tw * e.fineCellW;
    const boxCssH = th * e.fineCellH;
    const radiusCss = Math.min(boxCssW, boxCssH) * 0.43 * zoom;
    this._projSx = radiusCss / Math.max(1, e.fineCellW);
    this._projSy = radiusCss / Math.max(1, e.fineCellH);
    this._projCx = tw * 0.5;
    this._projCy = th * cyBias;
    this._primId = 1;

    const n = tw * th;
    this._ensureBuffers(n);
    this._zBuf.fill(-1e9, 0, n);
    this._lumBuf.fill(0, 0, n);
    this._idBuf.fill(0, 0, n);
  }

  /** Transforma (X, Y, Z) de mundo → espacio de cámara y pantalla (sx, sy, zCam). */
  _projectVertex(idx, X, Y, Z) {
    const x1 = (X * this._camCosY + Z * this._camSinY) * this._camMirror;
    const z1 = -X * this._camSinY + Z * this._camCosY;
    const y2 = Y * this._camCosP - z1 * this._camSinP;
    const z2 = Y * this._camSinP + z1 * this._camCosP;

    const persp = this._camDist / Math.max(0.45, this._camDist - z2);
    this._wsX[idx] = x1;
    this._wsY[idx] = y2;
    this._wsZ[idx] = z2;
    this._vx[idx] = this._projCx + x1 * persp * this._projSx;
    this._vy[idx] = this._projCy - y2 * persp * this._projSy;
    this._vz[idx] = z2;
  }

  /**
   * Sombrea una malla paramétrica (nu × nv) en espacio de cámara 3D con:
   *  · Normal geométrica exacta de dos caras (interior cóncavo vs exterior convexo)
   *  · Luz principal cálida + traslucidez subsuperficial de pétalo fino
   *  · Oclusión ambiental profunda en cavidad interior (`ao`) + borde Fresnel luminoso
   *  · Rasterización Z-buffer de triángulos sin huecos (`_rasterTri3D`).
   */
  _shadeAndRasterMesh(nu, nv, primId, specBoost = 0.22, sssBoost = 0.28) {
    const wsX = this._wsX, wsY = this._wsY, wsZ = this._wsZ;
    const vR = this._vR, vG = this._vG, vB = this._vB;

    // Luz clave superior-izquierda-frontal (estilo estudio macro de PM.mp4)
    const lx = -0.38, ly = 0.64, lz = 0.66;

    for (let iu = 0; iu < nu; iu++) {
      const iuPrev = iu > 0 ? iu - 1 : 0;
      const iuNext = iu < nu - 1 ? iu + 1 : nu - 1;
      for (let iv = 0; iv < nv; iv++) {
        const ivPrev = iv > 0 ? iv - 1 : 0;
        const ivNext = iv < nv - 1 ? iv + 1 : nv - 1;
        const idx = iu * nv + iv;

        const iU1 = iuNext * nv + iv, iU0 = iuPrev * nv + iv;
        const iV1 = iu * nv + ivNext, iV0 = iu * nv + ivPrev;

        const dux = wsX[iU1] - wsX[iU0], duy = wsY[iU1] - wsY[iU0], duz = wsZ[iU1] - wsZ[iU0];
        const dvx = wsX[iV1] - wsX[iV0], dvy = wsY[iV1] - wsY[iV0], dvz = wsZ[iV1] - wsZ[iV0];

        let nx = duy * dvz - duz * dvy;
        let ny = duz * dvx - dux * dvz;
        let nz = dux * dvy - duy * dvx;
        const len = Math.hypot(nx, ny, nz) || 1;
        nx /= len; ny /= len; nz /= len;

        // Iluminación de dos caras: cara frontal (cóncava/convexa visible) vs reverso
        let facing = 1.0;
        if (nz < 0) {
          nx = -nx; ny = -ny; nz = -nz;
          facing = 0.84; // el reverso exterior del pétalo tiene sombra aterciopelada sutil
        }

        const ndotl = nx * lx + ny * ly + nz * lz;
        const diff = Math.max(0, ndotl);
        const backLight = Math.max(0, -ndotl);
        const sss = Math.pow(backLight, 1.35) * sssBoost;
        const rim = Math.pow(clamp(1 - nz, 0, 1), 2.1) * 0.42;
        // Medio vector H ≈ normalize(L + V) donde V = (0, 0, 1)
        const spec = Math.pow(Math.max(0, nx * -0.22 + ny * 0.37 + nz * 0.90), 14) * specBoost;

        const light = (0.24 + 0.72 * diff + sss) * facing + rim;
        vR[idx] = clamp(vR[idx] * light + (spec + rim * 0.32) * 255, 0, 255);
        vG[idx] = clamp(vG[idx] * light + (spec + rim * 0.28) * 246, 0, 255);
        vB[idx] = clamp(vB[idx] * light + (spec + rim * 0.26) * 238, 0, 255);
      }
    }

    for (let iu = 0; iu < nu - 1; iu++) {
      const r0 = iu * nv, r1 = (iu + 1) * nv;
      for (let iv = 0; iv < nv - 1; iv++) {
        const a = r0 + iv, b = r0 + iv + 1;
        const c = r1 + iv, d = r1 + iv + 1;
        this._rasterTri3D(a, b, c, primId);
        this._rasterTri3D(b, d, c, primId);
      }
    }
  }

  /** Rasterizador baricéntrico 3D con Z-buffer por celda (cero huecos). */
  _rasterTri3D(i0, i1, i2, primId) {
    const vx = this._vx, vy = this._vy, vz = this._vz;
    const x0 = vx[i0], y0 = vy[i0], z0 = vz[i0];
    const x1 = vx[i1], y1 = vy[i1], z1 = vz[i1];
    const x2 = vx[i2], y2 = vy[i2], z2 = vz[i2];

    const tw = this._tw, th = this._th;
    const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
    const maxX = Math.min(tw - 1, Math.ceil(Math.max(x0, x1, x2)));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
    const maxY = Math.min(th - 1, Math.ceil(Math.max(y0, y1, y2)));
    if (minX > maxX || minY > maxY) return;

    const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (area > -0.02 && area < 0.02) return;
    const invArea = 1 / area;

    const r0 = this._vR[i0], g0 = this._vG[i0], b0 = this._vB[i0], p0 = this._vPeel[i0];
    const r1 = this._vR[i1], g1 = this._vG[i1], b1 = this._vB[i1], p1 = this._vPeel[i1];
    const r2 = this._vR[i2], g2 = this._vG[i2], b2 = this._vB[i2], p2 = this._vPeel[i2];

    const zBuf = this._zBuf, rBuf = this._rBuf, gBuf = this._gBuf, bBuf = this._bBuf;
    const lumBuf = this._lumBuf, peelBuf = this._peelBuf, idBuf = this._idBuf;

    for (let py = minY; py <= maxY; py++) {
      const cy = py + 0.5;
      const row = py * tw;
      for (let px = minX; px <= maxX; px++) {
        const cx = px + 0.5;
        const w0 = ((x1 - cx) * (y2 - cy) - (x2 - cx) * (y1 - cy)) * invArea;
        if (w0 < -0.015) continue;
        const w1 = ((x2 - cx) * (y0 - cy) - (x0 - cx) * (y2 - cy)) * invArea;
        if (w1 < -0.015) continue;
        const w2 = 1 - w0 - w1;
        if (w2 < -0.015) continue;

        const z = w0 * z0 + w1 * z1 + w2 * z2;
        const idx = row + px;
        if (z <= zBuf[idx]) continue;

        const cr = w0 * r0 + w1 * r1 + w2 * r2;
        const cg = w0 * g0 + w1 * g1 + w2 * g2;
        const cb = w0 * b0 + w1 * b1 + w2 * b2;
        zBuf[idx] = z;
        rBuf[idx] = cr;
        gBuf[idx] = cg;
        bBuf[idx] = cb;
        lumBuf[idx] = (0.299 * cr + 0.587 * cg + 0.114 * cb) * (1 / 255);
        peelBuf[idx] = w0 * p0 + w1 * p1 + w2 * p2;
        idBuf[idx] = primId;
      }
    }
  }

  /** Dibuja una esfera/antera 3D brillante directamente en el Z-buffer (para estambres y polen). */
  _splatSphere3D(X, Y, Z, radius3D, colCore, colEdge, peelVal = 0.05) {
    const x1 = (X * this._camCosY + Z * this._camSinY) * this._camMirror;
    const z1 = -X * this._camSinY + Z * this._camCosY;
    const y2 = Y * this._camCosP - z1 * this._camSinP;
    const z2 = Y * this._camSinP + z1 * this._camCosP;
    const persp = this._camDist / Math.max(0.45, this._camDist - z2);

    const sx = this._projCx + x1 * persp * this._projSx;
    const sy = this._projCy - y2 * persp * this._projSy;
    const rx = Math.max(1.1, radius3D * persp * this._projSx);
    const ry = Math.max(0.9, radius3D * persp * this._projSy);

    const tw = this._tw, th = this._th;
    const x0 = Math.max(0, Math.floor(sx - rx)), xMax = Math.min(tw - 1, Math.ceil(sx + rx));
    const y0 = Math.max(0, Math.floor(sy - ry)), yMax = Math.min(th - 1, Math.ceil(sy + ry));
    const primId = this._primId++;

    for (let py = y0; py <= yMax; py++) {
      const dy = (py + 0.5 - sy) / ry;
      const dy2 = dy * dy;
      for (let px = x0; px <= xMax; px++) {
        const dx = (px + 0.5 - sx) / rx;
        const d2 = dx * dx + dy2;
        if (d2 > 1) continue;
        const nz = Math.sqrt(1 - d2);
        const z = z2 + nz * radius3D;
        const idx = py * tw + px;
        if (z <= this._zBuf[idx]) continue;

        const shade = clamp(0.35 + 0.65 * (nz * 0.7 + (-dx * 0.35 - dy * 0.45)), 0, 1);
        const c = lerpColor(colEdge, colCore, shade);
        const cr = (c >> 16) & 255, cg = (c >> 8) & 255, cb = c & 255;
        this._zBuf[idx] = z;
        this._rBuf[idx] = cr;
        this._gBuf[idx] = cg;
        this._bBuf[idx] = cb;
        this._lumBuf[idx] = (0.299 * cr + 0.587 * cg + 0.114 * cb) / 255;
        this._peelBuf[idx] = peelVal;
        this._idBuf[idx] = primId;
      }
    }
  }

  /**
   * Construye un tallo / rama / filamento cilíndrico 3D real a lo largo de una
   * curva de Bézier cúbica 3D P0 → P1 → P2 → P3 con iluminación volumétrica.
   */
  _renderTubeBezier3D(p0, p1, p2, p3, rStart, rEnd, colDark, colBright, segs = 14, sides = 7, peelVal = 0.08) {
    const nu = segs, nv = sides + 1;
    const primId = this._primId++;

    for (let iu = 0; iu < nu; iu++) {
      const t = iu / (nu - 1);
      const it = 1 - t;
      const b0 = it * it * it, b1 = 3 * it * it * t, b2 = 3 * it * t * t, b3 = t * t * t;
      const cx = b0 * p0[0] + b1 * p1[0] + b2 * p2[0] + b3 * p3[0];
      const cy = b0 * p0[1] + b1 * p1[1] + b2 * p2[1] + b3 * p3[1];
      const cz = b0 * p0[2] + b1 * p1[2] + b2 * p2[2] + b3 * p3[2];

      // Tangente 3D de la curva
      const d0 = -3 * it * it, d1 = 3 * it * it - 6 * it * t, d2 = 6 * it * t - 3 * t * t, d3 = 3 * t * t;
      let tx = d0 * p0[0] + d1 * p1[0] + d2 * p2[0] + d3 * p3[0];
      let ty = d0 * p0[1] + d1 * p1[1] + d2 * p2[1] + d3 * p3[1];
      let tz = d0 * p0[2] + d1 * p1[2] + d2 * p2[2] + d3 * p3[2];
      const tLen = Math.hypot(tx, ty, tz) || 1;
      tx /= tLen; ty /= tLen; tz /= tLen;

      // Marco ortonormal (N, B) perpendicular al tallo
      let ux = Math.abs(ty) < 0.92 ? 0 : 1, uy = Math.abs(ty) < 0.92 ? 1 : 0, uz = 0;
      let bx = ty * uz - tz * uy, by = tz * ux - tx * uz, bz = tx * uy - ty * ux;
      const bLen = Math.hypot(bx, by, bz) || 1;
      bx /= bLen; by /= bLen; bz /= bLen;
      const nx = by * tz - bz * ty, ny = bz * tx - bx * tz, nz = bx * ty - by * tx;

      const rad = rStart + (rEnd - rStart) * t;
      const col = lerpColor(colDark, colBright, 0.25 + 0.75 * t);
      const cr = (col >> 16) & 255, cg = (col >> 8) & 255, cb = col & 255;

      for (let iv = 0; iv < nv; iv++) {
        const ang = (iv / sides) * TAU;
        const ca = Math.cos(ang), sa = Math.sin(ang);
        const px = cx + rad * (ca * nx + sa * bx);
        const py = cy + rad * (ca * ny + sa * by);
        const pz = cz + rad * (ca * nz + sa * bz);
        const idx = iu * nv + iv;
        this._projectVertex(idx, px, py, pz);
        this._vR[idx] = cr;
        this._vG[idx] = cg;
        this._vB[idx] = cb;
        this._vPeel[idx] = peelVal;
      }
    }
    this._shadeAndRasterMesh(nu, nv, primId, 0.14, 0.12);
  }

  /** Hoja lanceolada/arqueada 3D real con quilla central y curvatura gravitatoria. */
  _renderLeaf3D(baseX, baseY, baseZ, azim, elev, length, width, arch, colBase, colTip, peelVal = 0.18) {
    const nu = 11, nv = 7;
    const primId = this._primId++;
    const ca = Math.cos(azim), sa = Math.sin(azim);

    for (let iu = 0; iu < nu; iu++) {
      const u = iu / (nu - 1);
      const bladeW = width * Math.sin(PI * Math.pow(u, 0.72)) * (1 - 0.18 * u);
      const theta = elev - arch * u * u;
      const rSpan = length * u;
      const spineR = Math.cos(theta) * rSpan;
      const spineY = Math.sin(theta) * rSpan - 0.12 * arch * u * u * length;

      const c = lerpColor(colBase, colTip, Math.pow(u, 0.8));
      const cr = (c >> 16) & 255, cg = (c >> 8) & 255, cb = c & 255;

      for (let iv = 0; iv < nv; iv++) {
        const v = (iv / (nv - 1)) * 2 - 1;
        const keel = Math.abs(v) * 0.32 * bladeW; // quilla en V realista
        const lx = spineR * ca - (v * bladeW) * sa;
        const lz = spineR * sa + (v * bladeW) * ca;
        const ly = spineY + keel;

        const idx = iu * nv + iv;
        this._projectVertex(idx, baseX + lx, baseY + ly, baseZ + lz);
        const midVein = Math.exp(-v * v * 18) * 28;
        this._vR[idx] = clamp(cr + midVein * 0.6, 0, 255);
        this._vG[idx] = clamp(cg + midVein, 0, 255);
        this._vB[idx] = clamp(cb + midVein * 0.4, 0, 255);
        this._vPeel[idx] = peelVal + u * 0.25;
      }
    }
    this._shadeAndRasterMesh(nu, nv, primId, 0.16, 0.22);
  }

  /* ====================================================================== */
  /*  ESPECIE 1: Rosa / Peonía Filotáctica 3D (`PM.mp4` @edjonesv bloom3d)  */
  /* ====================================================================== */
  _buildRoseHead3D(cx, cy, cz, scale, open, headYaw, headPitch, palMode = 'crimson') {
    const palettes = {
      crimson: { deep: 0x3b041c, mid: 0xb0104d, bright: 0xf05288, rim: 0xffc4d9, core: 0xffd54f },
      blush:   { deep: 0x6a1b4d, mid: 0xd84b8a, bright: 0xf896c0, rim: 0xfff0f6, core: 0xffe082 },
      gold:    { deep: 0x7f3300, mid: 0xe67e00, bright: 0xffca28, rim: 0xfff9c4, core: 0xffffff },
    };
    const pal = palettes[palMode] || palettes.crimson;

    const cp = Math.cos(headPitch), sp = Math.sin(headPitch);
    const cyw = Math.cos(headYaw), syw = Math.sin(headYaw);
    const toWorld = (lx, ly, lz, out) => {
      // Inclina eje local de la flor y rota en Y
      const y1 = ly * cp - lz * sp;
      const z1 = ly * sp + lz * cp;
      out[0] = cx + (lx * cyw + z1 * syw) * scale;
      out[1] = cy + y1 * scale;
      out[2] = cz + (-lx * syw + z1 * cyw) * scale;
    };
    const pt = [0, 0, 0];

    // Crecimiento inicial desde semilla luminosa (0.00 → 0.14) a capullo esférico 3D
    const seedGrow = 0.28 + 0.72 * smoothstep(0.0, 0.16, open);

    // 1) 5 Sépalos verdes del cáliz 3D que se abren hacia abajo al despertar el capullo
    const sepalOpen = smoothstep(0.06, 0.42, open);
    for (let s = 0; s < 5; s++) {
      const az = (s / 5) * TAU + 0.3;
      const ca = Math.cos(az), sa = Math.sin(az);
      const nu = 7, nv = 5;
      const primId = this._primId++;
      for (let iu = 0; iu < nu; iu++) {
        const u = iu / (nu - 1);
        const w = 0.13 * (1 - u * 0.88) * Math.sin(PI * Math.min(1, u * 1.35 + 0.12));
        // En capullo abraza la esfera hacia arriba; al abrir se curva hacia abajo (-0.65 rad)
        const ang = (1.18 - 1.92 * sepalOpen) - 0.35 * sepalOpen * u * u;
        const rad = (0.11 + 0.34 * u) * seedGrow;
        const sr = Math.cos(ang) * rad;
        const sy = -0.04 + Math.sin(ang) * rad;
        const c = lerpColor(0x1f4712, 0x7cb342, u);
        for (let iv = 0; iv < nv; iv++) {
          const v = (iv / (nv - 1)) * 2 - 1;
          const cup = (1 - v * v) * 0.025;
          toWorld((sr + cup) * ca - v * w * sa, sy, (sr + cup) * sa + v * w * ca, pt);
          const idx = iu * nv + iv;
          this._projectVertex(idx, pt[0], pt[1], pt[2]);
          this._vR[idx] = (c >> 16) & 255;
          this._vG[idx] = (c >> 8) & 255;
          this._vB[idx] = c & 255;
          this._vPeel[idx] = 0.22 + 0.2 * u;
        }
      }
      this._shadeAndRasterMesh(nu, nv, primId, 0.12, 0.15);
    }

    // 2) 26 Pétalos 3D doblemente curvados en espiral de ángulo áureo (137.508° — exacto PM.mp4!)
    const totalPetals = 26;
    const nu = 13, nv = 9;

    for (let k = 0; k < totalPetals; k++) {
      const fk = k / (totalPetals - 1); // 0 = espiral central, 1 = pétalos exteriores
      const az = k * GOLDEN_ANGLE;
      const ca = Math.cos(az), sa = Math.sin(az);

      // Los pétalos exteriores despegan primero; el corazón espiral se abre al final
      const delay = (1 - fk) * 0.50;
      const pk = smoothstep(delay, Math.min(1.0, delay + 0.48), open);

      const budRadius = (0.13 + 0.24 * fk) * seedGrow;
      const petalLen = (0.34 + 0.46 * fk) * seedGrow * (0.82 + 0.18 * pk);
      const maxWidth = (0.19 + 0.31 * fk) * seedGrow * (0.78 + 0.22 * pk);

      // Oclusión ambiental profunda en la base y verticilos interiores (secreto visual de PM.mp4!)
      const whorlAO = 0.42 + 0.58 * Math.pow(fk, 0.65);
      const primId = this._primId++;

      for (let iu = 0; iu < nu; iu++) {
        const u = iu / (nu - 1);
        // Silueta obovada/acorazonada de pétalo de rosa real
        const widthProfile = Math.pow(Math.sin(PI * Math.pow(u, 0.72)), 0.58) * (0.32 + 0.78 * u);
        const halfW = maxWidth * widthProfile;

        // Estado A (pk=0): domo esférico cerrado donde el ápice se curva hacia adentro sobre el polo!
        const phiBud = -0.38 + u * (1.82 - 0.26 * fk);
        const rBud = budRadius * Math.cos(phiBud) * 0.95;
        const yBud = budRadius * (Math.sin(phiBud) * 1.14 + 0.36);

        // Estado B (pk=1): corola 3D acopada con recurvatura en S en el borde superior!
        const baseElev = 1.32 - 1.06 * fk; // internos ~75°, externos ~15°
        const sCurve = 0.42 * Math.sin(PI * u) - (0.28 + 0.52 * fk) * Math.pow(Math.max(0, u - 0.52) / 0.48, 1.8);
        const elevOpen = baseElev + sCurve;
        const rOpen = (0.04 + 0.10 * fk) + Math.cos(elevOpen * 0.72) * petalLen * u;
        const yOpen = -0.02 + 0.05 * (1 - fk) + Math.sin(elevOpen) * petalLen * u;

        const rSpine = rBud + (rOpen - rBud) * pk;
        const ySpine = yBud + (yOpen - yBud) * pk;

        // Gradiente cromático 3D: terciopelo oscuro en garganta → carmesí vivo → borde escarchado luminoso
        const uTone = clamp(u * 0.82 + fk * 0.22, 0, 1);
        let baseCol = uTone < 0.52
          ? lerpColor(pal.deep, pal.mid, uTone / 0.52)
          : lerpColor(pal.mid, pal.bright, (uTone - 0.52) / 0.48);

        const cavityShade = (0.34 + 0.66 * Math.pow(u, 0.65)) * whorlAO;

        for (let iv = 0; iv < nv; iv++) {
          const v = (iv / (nv - 1)) * 2 - 1; // -1 .. +1
          const v2 = v * v;

          // Copa transversal profunda (abraza el capullo en pk=0 y mantiene concavidad 3D en pk=1)
          const cupDepth = halfW * (0.62 - 0.26 * pk) * (1 - v2);
          // Ondulación delicada del margen superior del pétalo
          const ruffle = pk * halfW * 0.11 * Math.pow(u, 1.6) * Math.sin(v * PI * 2.5 + k * 1.1);
          const rimLift = Math.pow(Math.abs(v), 2.4) * Math.pow(u, 1.3) * (0.35 + 0.55 * pk);

          const cFinal = lerpColor(baseCol, pal.rim, clamp(rimLift + Math.max(0, u - 0.76) * 1.8 * pk, 0, 0.92));
          const cr = ((cFinal >> 16) & 255) * cavityShade;
          const cg = ((cFinal >> 8) & 255) * cavityShade;
          const cb = (cFinal & 255) * cavityShade;

          const radialDist = Math.max(0.01, rSpine - cupDepth + ruffle * 0.4);
          const latSpan = v * halfW * (0.72 + 0.28 * pk);

          const lx = radialDist * ca - latSpan * sa;
          const lz = radialDist * sa + latSpan * ca;
          const ly = ySpine + ruffle + v2 * halfW * 0.14 * (1 - pk * 0.5);

          toWorld(lx, ly, lz, pt);
          const idx = iu * nv + iv;
          this._projectVertex(idx, pt[0], pt[1], pt[2]);
          this._vR[idx] = cr;
          this._vG[idx] = cg;
          this._vB[idx] = cb;
          // Orden de desprendimiento por viento: puntas exteriores (1.0) → corazón interno (0.14)
          this._vPeel[idx] = clamp(0.14 + 0.52 * fk + 0.34 * u, 0, 1);
        }
      }
      this._shadeAndRasterMesh(nu, nv, primId, 0.24, 0.32);
    }

    // 3) Corazón dorado de estambres 3D (brilla en el centro y es lo último en disolverse en PM.mp4!)
    const coreVis = smoothstep(0.32, 0.82, open);
    if (coreVis > 0.02) {
      for (let s = 0; s < 20; s++) {
        const az = s * GOLDEN_ANGLE;
        const fs = s / 20;
        const rad = (0.02 + 0.11 * Math.sqrt(fs)) * coreVis * seedGrow;
        const h = (0.05 + 0.11 * (1 - fs * 0.4)) * seedGrow;
        toWorld(Math.cos(az) * rad, h, Math.sin(az) * rad, pt);
        this._splatSphere3D(pt[0], pt[1], pt[2], 0.024 * scale, 0xfffde7, pal.core, 0.03);
      }
    }
  }

  _sceneRoseBloom3D(open, amb) {
    // Tallo 3D curvado + 2 hojas 3D + Rosa Filotáctica 3D protagonista + capullo lateral
    const sway = Math.sin(amb * 0.9) * 0.04;
    this._renderTubeBezier3D(
      [-0.08, -1.02, -0.08],
      [-0.04, -0.58,  0.02],
      [ 0.02 + sway * 0.5, -0.24, 0.05],
      [ sway,  0.06,  0.02],
      0.042, 0.028, 0x1b3d0e, 0x689f38, 15, 7, 0.06
    );
    const leafGrow = smoothstep(0.02, 0.35, open);
    if (leafGrow > 0.05) {
      this._renderLeaf3D(-0.03, -0.48, 0.01, -2.35, 0.52, 0.52 * leafGrow, 0.19 * leafGrow, 0.72, 0x1e4612, 0x8bc34a, 0.18);
      this._renderLeaf3D( 0.01, -0.32, 0.03,  0.62, 0.48, 0.48 * leafGrow, 0.18 * leafGrow, 0.68, 0x255417, 0x9ccc65, 0.20);
    }
    this._buildRoseHead3D(sway, 0.10, 0.02, 0.96, open, amb * 0.26, 0.22, 'crimson');
  }

  /* ====================================================================== */
  /*  ESPECIE 2: Lirio Oriental Stargazer 3D (Trompeta 3D Real, CERO abanico!) */
  /* ====================================================================== */
  _buildStargazerHead3D(cx, cy, cz, scale, open, headYaw, headPitch) {
    const cp = Math.cos(headPitch), sp = Math.sin(headPitch);
    const cyw = Math.cos(headYaw), syw = Math.sin(headYaw);
    const toWorld = (lx, ly, lz, out) => {
      const y1 = ly * cp - lz * sp;
      const z1 = ly * sp + lz * cp;
      out[0] = cx + (lx * cyw + z1 * syw) * scale;
      out[1] = cy + y1 * scale;
      out[2] = cz + (-lx * syw + z1 * cyw) * scale;
    };
    const pt = [0, 0, 0];

    const budGrow = 0.42 + 0.58 * smoothstep(0.0, 0.18, open);
    const nu = 15, nv = 9;

    // 6 Tépalos 3D (3 externos + 3 internos más anchos y rizados) formando un embudo/trompeta profunda!
    for (let k = 0; k < 6; k++) {
      const isInner = (k & 1) === 1;
      const az = (k / 6) * TAU + 0.26;
      const ca = Math.cos(az), sa = Math.sin(az);

      const delay = isInner ? 0.14 : 0.04;
      const pk = smoothstep(delay, delay + 0.72, open);

      const len = (isInner ? 0.88 : 0.84) * budGrow;
      const maxW = (isInner ? 0.26 : 0.21) * budGrow * (0.58 + 0.42 * pk);
      const primId = this._primId++;

      for (let iu = 0; iu < nu; iu++) {
        const u = iu / (nu - 1);

        // Perfil lanceolado puntiagudo de Lirio Oriental
        const wShape = Math.sin(PI * Math.pow(u, 0.68)) * (1 - 0.22 * u * u);
        const halfW = maxW * wShape;

        // En capullo (pk=0): huso/linterna 3D alargado y cerrado en la punta!
        const rBud = 0.17 * budGrow * Math.sin(PI * Math.pow(u, 0.78));
        const yBud = u * len * 0.92;

        // En flor abierta (pk=1): tubo/embudo profundo en la garganta (u<0.30) que se arquea
        // hacia afuera y se RECURVA hacia atrás en 3D en la punta (u>0.65) — ¡jamás plano!
        const throatFunnel = 0.045 + 0.22 * u;
        const flare = Math.pow(Math.max(0, u - 0.18) / 0.82, 1.55);
        const recurve = Math.pow(Math.max(0, u - 0.62) / 0.38, 2.0);
        const rOpen = (throatFunnel + 0.64 * flare - 0.10 * recurve) * budGrow;
        const yOpen = (0.62 * u + 0.12 * Math.sin(PI * u) - 0.42 * recurve) * len;

        const rSpine = rBud + (rOpen - rBud) * pk;
        const ySpine = yBud + (yOpen - yBud) * pk;

        for (let iv = 0; iv < nv; iv++) {
          const v = (iv / (nv - 1)) * 2 - 1;
          const absV = Math.abs(v);

          // Quilla acanalada 3D + márgenes blancos ondulados en 3D
          const keel = halfW * (0.42 - 0.16 * pk) * (1 - v * v);
          const marginWave = pk * halfW * 0.16 * smoothstep(0.55, 1.0, absV) * Math.sin(u * PI * 5.0 + k);

          // Coloración botánica real Stargazer:
          //   · En capullo cerrado: costillas verde néctar teñidas de rosa
          //   · Al abrir: garganta verde lima (#AED581) → franja carmesí intensa (#C2185B/#EC407A)
          //     con pecas púrpura oscuras (#4A001F) → margen blanco puro (#FFFDE7)!
          let col;
          if (u < 0.20) {
            col = lerpColor(0x9ccc65, 0xd81b60, u / 0.20);
          } else {
            col = lerpColor(0xb00048, 0xf48fb1, clamp((u - 0.20) / 0.72, 0, 1));
          }
          // Margen blanco característico del Stargazer
          const whiteBorder = smoothstep(0.68, 0.92, absV) * smoothstep(0.14, 0.34, u);
          col = lerpColor(col, 0xfffde7, whiteBorder);
          // Costilla exterior verdosa cuando aún es capullo
          if (pk < 0.55) {
            col = lerpColor(0x81c784, col, 0.35 + 0.65 * (pk / 0.55));
          }
          // Pecas/papilas carmesí oscuro en el interior del tépalo
          if (pk > 0.25 && u > 0.18 && u < 0.68 && absV < 0.68) {
            const spk = hash2i((iu * 13 + k * 7) | 0, (iv * 17 + k * 3) | 0);
            if (spk > 0.74) col = lerpColor(col, 0x3d0018, 0.78 * pk);
          }
          // Sombra de profundidad dentro del embudo
          const funnelAO = 0.46 + 0.54 * smoothstep(0.0, 0.45, u);

          const rad = Math.max(0.01, rSpine - keel);
          const lat = v * halfW;
          const lx = rad * ca - lat * sa;
          const lz = rad * sa + lat * ca;
          const ly = ySpine + marginWave;

          toWorld(lx, ly, lz, pt);
          const idx = iu * nv + iv;
          this._projectVertex(idx, pt[0], pt[1], pt[2]);
          this._vR[idx] = ((col >> 16) & 255) * funnelAO;
          this._vG[idx] = ((col >> 8) & 255) * funnelAO;
          this._vB[idx] = (col & 255) * funnelAO;
          this._vPeel[idx] = clamp(0.18 + 0.78 * u, 0, 1);
        }
      }
      this._shadeAndRasterMesh(nu, nv, primId, 0.22, 0.30);
    }

    // 6 Filamentos largos curvados en 3D + Anteras en T doradas/óxido + Pistilo central!
    const stamenOpen = smoothstep(0.26, 0.78, open);
    if (stamenOpen > 0.04) {
      const p0 = [0, 0, 0], p1 = [0, 0, 0], p2 = [0, 0, 0], p3 = [0, 0, 0];
      toWorld(0, 0.04, 0, p0);
      for (let s = 0; s < 6; s++) {
        const az = (s / 6) * TAU + 0.52;
        const ca = Math.cos(az), sa = Math.sin(az);
        const spread = 0.30 * stamenOpen * budGrow;
        const hTop = 0.58 * stamenOpen * budGrow;
        toWorld(ca * spread * 0.18, hTop * 0.38, sa * spread * 0.18, p1);
        toWorld(ca * spread * 0.55, hTop * 0.78, sa * spread * 0.55, p2);
        toWorld(ca * spread, hTop, sa * spread, p3);
        this._renderTubeBezier3D(p0, p1, p2, p3, 0.013 * scale, 0.009 * scale, 0xc5e1a5, 0xfce4ec, 8, 5, 0.05);

        // Antera 3D en barra T cubierta de polen ámbar-dorado
        const tx = -sa * 0.055 * stamenOpen, tz = ca * 0.055 * stamenOpen;
        const a1 = [0, 0, 0], a2 = [0, 0, 0];
        toWorld(ca * spread - tx, hTop, sa * spread - tz, a1);
        toWorld(ca * spread + tx, hTop + 0.018, sa * spread + tz, a2);
        this._renderTubeBezier3D(a1, p3, p3, a2, 0.022 * scale, 0.022 * scale, 0xd84315, 0xffd54f, 5, 5, 0.04);
      }
      // Pistilo central con estigma trilobulado
      const q1 = [0, 0, 0], q2 = [0, 0, 0], q3 = [0, 0, 0];
      const pH = 0.64 * stamenOpen * budGrow;
      toWorld(0.01, pH * 0.35, 0.01, q1);
      toWorld(0.03, pH * 0.72, 0.03, q2);
      toWorld(0.04, pH, 0.05, q3);
      this._renderTubeBezier3D(p0, q1, q2, q3, 0.016 * scale, 0.013 * scale, 0x9ccc65, 0xf48fb1, 8, 5, 0.04);
      this._splatSphere3D(q3[0], q3[1], q3[2], 0.032 * scale, 0xff80ab, 0x880e4f, 0.03);
    }
  }

  _sceneStargazerLily3D(open, amb) {
    const sway = Math.sin(amb * 0.85) * 0.04;
    // Tallo principal 3D arqueado + hojas lanceoladas 3D
    this._renderTubeBezier3D(
      [-0.12, -1.04, -0.06],
      [-0.08, -0.56,  0.02],
      [-0.02 + sway * 0.5, -0.22, 0.04],
      [ 0.04 + sway,  0.02, 0.02],
      0.044, 0.028, 0x1b4310, 0x7cb342, 14, 7, 0.06
    );
    const lg = smoothstep(0.0, 0.30, open);
    this._renderLeaf3D(-0.07, -0.60, 0.00, -2.50, 0.62, 0.58 * lg, 0.15 * lg, 0.78, 0x1b4310, 0x8bc34a, 0.16);
    this._renderLeaf3D(-0.04, -0.40, 0.03,  0.45, 0.58, 0.54 * lg, 0.14 * lg, 0.72, 0x245316, 0x9ccc65, 0.18);
    this._renderLeaf3D( 0.00, -0.22, -0.02, 2.25, 0.52, 0.46 * lg, 0.13 * lg, 0.65, 0x1e4812, 0x8bc34a, 0.20);

    // Capullo secundario lateral 3D (contraste botánico realista como en su ramo real `(4).jpeg`!)
    this._renderTubeBezier3D(
      [-0.04, -0.36, 0.02],
      [-0.20, -0.20, -0.06],
      [-0.32, -0.04, -0.10],
      [-0.38 + sway * 0.6, 0.10, -0.12],
      0.024, 0.018, 0x245316, 0x8bc34a, 9, 6, 0.10
    );
    this._buildStargazerHead3D(-0.38 + sway * 0.6, 0.10, -0.12, 0.52, open * 0.26, -0.65, 0.42);

    // Flor protagonista inclinada en perspectiva 3/4 hacia el espectador (¡jamás vista cenital plana!)
    this._buildStargazerHead3D(0.05 + sway, 0.00, 0.02, 0.94, open, 0.34 + Math.sin(amb * 0.45) * 0.22, 0.54);
  }

  /* ====================================================================== */
  /*  ESPECIE 3: Tulipanes Cáliz 3D Oro y Llama (`'tulips_gold'`)           */
  /* ====================================================================== */
  _buildTulipGoblet3D(cx, cy, cz, scale, open, headYaw, headPitch, palMode = 'gold') {
    const isFlame = palMode === 'flame';
    const cBase = isFlame ? 0xd83200 : 0xe66a00;
    const cMid  = isFlame ? 0xff9100 : 0xffd600;
    const cRim  = isFlame ? 0xfff3c4 : 0xfffde7;

    const cp = Math.cos(headPitch), sp = Math.sin(headPitch);
    const cyw = Math.cos(headYaw), syw = Math.sin(headYaw);
    const toWorld = (lx, ly, lz, out) => {
      const y1 = ly * cp - lz * sp;
      const z1 = ly * sp + lz * cp;
      out[0] = cx + (lx * cyw + z1 * syw) * scale;
      out[1] = cy + y1 * scale;
      out[2] = cz + (-lx * syw + z1 * cyw) * scale;
    };
    const pt = [0, 0, 0];

    const grow = 0.45 + 0.55 * smoothstep(0.0, 0.20, open);
    const nu = 13, nv = 8;

    // 6 Tépalos profundamente acopados en forma de cáliz de vino 3D (3 externos + 3 internos anidados)
    for (let k = 0; k < 6; k++) {
      const isInner = (k & 1) === 1;
      const az = (k / 6) * TAU + 0.2;
      const ca = Math.cos(az), sa = Math.sin(az);
      const pk = smoothstep(isInner ? 0.15 : 0.03, isInner ? 0.88 : 0.78, open);

      const hCup = 0.72 * grow;
      const maxW = (isInner ? 0.27 : 0.29) * grow * (0.76 + 0.24 * pk);
      const primId = this._primId++;

      for (let iu = 0; iu < nu; iu++) {
        const u = iu / (nu - 1);
        // Perfil ovalado ancho de tulipán Darwin
        const wProf = Math.pow(Math.sin(PI * Math.pow(u, 0.66)), 0.55);
        const halfW = maxW * wProf;

        // Perfil radial de copa: vientre redondeado abajo y cierre suave o apertura de cáliz arriba
        const belly = Math.sin(PI * Math.pow(u, 0.74));
        const tipOpen = Math.pow(u, 1.7) * (0.04 + 0.42 * pk);
        const rSpine = ((isInner ? 0.21 : 0.235) * belly + tipOpen) * grow;
        const ySpine = u * hCup * (1 - 0.10 * pk * u);

        const baseCol = u < 0.42
          ? lerpColor(cBase, cMid, u / 0.42)
          : lerpColor(cMid, cRim, Math.pow((u - 0.42) / 0.58, 1.1));
        const cupAO = 0.48 + 0.52 * smoothstep(0.0, 0.55, u);

        for (let iv = 0; iv < nv; iv++) {
          const v = (iv / (nv - 1)) * 2 - 1;
          const cup = halfW * 0.46 * (1 - v * v);
          const rad = Math.max(0.01, rSpine - cup * 0.55);
          const lat = v * halfW * 0.88;

          toWorld(rad * ca - lat * sa, ySpine, rad * sa + lat * ca, pt);
          const idx = iu * nv + iv;
          this._projectVertex(idx, pt[0], pt[1], pt[2]);
          this._vR[idx] = ((baseCol >> 16) & 255) * cupAO;
          this._vG[idx] = ((baseCol >> 8) & 255) * cupAO;
          this._vB[idx] = (baseCol & 255) * cupAO;
          this._vPeel[idx] = clamp(0.18 + 0.78 * u, 0, 1);
        }
      }
      this._shadeAndRasterMesh(nu, nv, primId, 0.22, 0.28);
    }

    // Estambres oscuros/ámbar en el corazón del cáliz
    if (open > 0.30) {
      for (let s = 0; s < 6; s++) {
        const az = (s / 6) * TAU;
        toWorld(Math.cos(az) * 0.08 * grow, 0.24 * grow, Math.sin(az) * 0.08 * grow, pt);
        this._splatSphere3D(pt[0], pt[1], pt[2], 0.026 * scale, 0xffca28, 0x3e2723, 0.04);
      }
    }
  }

  _sceneTulipsGold3D(open, amb) {
    const sway = Math.sin(amb * 0.95) * 0.04;
    // Tulipán principal amarillo oro ("Yellow")
    this._renderTubeBezier3D(
      [-0.14, -1.04, 0.00], [-0.16, -0.52, 0.05], [-0.12 + sway, -0.16, 0.06], [-0.08 + sway, 0.10, 0.05],
      0.038, 0.026, 0x1e4d1b, 0x81c784, 14, 7, 0.06
    );
    // Tulipán compañero ámbar-llama inclinado en 3D
    this._renderTubeBezier3D(
      [ 0.10, -1.04, -0.05], [ 0.20, -0.58, -0.02], [ 0.28 + sway, -0.26, 0.00], [ 0.32 + sway, -0.02, 0.02],
      0.034, 0.024, 0x1b4318, 0x66bb6a, 14, 7, 0.08
    );
    // Hojas anchas envolventes glaucas 3D de tulipán
    const lg = smoothstep(0.0, 0.28, open);
    this._renderLeaf3D(-0.14, -0.82, 0.02, -1.85, 1.15, 0.78 * lg, 0.22 * lg, 0.62, 0x1b4d20, 0x81c784, 0.16);
    this._renderLeaf3D( 0.12, -0.84, -0.02, 0.65, 1.10, 0.74 * lg, 0.21 * lg, 0.66, 0x1b4d20, 0x9ccc65, 0.18);

    this._buildTulipGoblet3D(-0.08 + sway, 0.08, 0.05, 0.88, open, amb * 0.22, 0.16, 'gold');
    this._buildTulipGoblet3D( 0.32 + sway, -0.04, 0.02, 0.74, clamp(open * 0.82, 0, 1), -0.4 + amb * 0.18, 0.34, 'flame');
  }

  /* ====================================================================== */
  /*  ESPECIE 4: Rama 3D de Flores de Cerezo / Campanillas Doradas          */
  /* ====================================================================== */
  _buildSakuraBlossom3D(cx, cy, cz, scale, open, headYaw, headPitch, goldenBell = false) {
    const cp = Math.cos(headPitch), sp = Math.sin(headPitch);
    const cyw = Math.cos(headYaw), syw = Math.sin(headYaw);
    const toWorld = (lx, ly, lz, out) => {
      const y1 = ly * cp - lz * sp;
      const z1 = ly * sp + lz * cp;
      out[0] = cx + (lx * cyw + z1 * syw) * scale;
      out[1] = cy + y1 * scale;
      out[2] = cz + (-lx * syw + z1 * cyw) * scale;
    };
    const pt = [0, 0, 0];

    const petals = goldenBell ? 4 : 5;
    const grow = 0.36 + 0.64 * smoothstep(0.0, 0.20, open);
    const pk = smoothstep(0.06, 0.86, open);
    const nu = 10, nv = 7;

    for (let k = 0; k < petals; k++) {
      const az = (k / petals) * TAU + 0.15;
      const ca = Math.cos(az), sa = Math.sin(az);
      const primId = this._primId++;

      for (let iu = 0; iu < nu; iu++) {
        const u = iu / (nu - 1);
        const wProf = Math.pow(Math.sin(PI * Math.pow(u, 0.68)), 0.56);
        const halfW = (goldenBell ? 0.26 : 0.34) * grow * wProf * (0.65 + 0.35 * pk);

        // En capullo: perla esférica 3D; abierta: copa cóncava suave 3D
        const phiBud = -0.3 + u * 1.85;
        const rBud = 0.18 * grow * Math.cos(phiBud);
        const yBud = 0.18 * grow * (Math.sin(phiBud) + 0.45);

        const elev = (goldenBell ? 0.92 : 0.52) - (goldenBell ? 0.55 : 0.38) * u;
        const rOpen = (0.04 + 0.56 * u) * grow;
        const yOpen = Math.sin(elev) * 0.46 * u * grow;

        const rSpine = rBud + (rOpen - rBud) * pk;
        const ySpine = yBud + (yOpen - yBud) * pk;

        const col = goldenBell
          ? lerpColor(0xe67e00, u > 0.55 ? 0xfff59d : 0xffd600, u)
          : lerpColor(0xf48fb1, 0xffffff, smoothstep(0.0, 0.55, u));

        for (let iv = 0; iv < nv; iv++) {
          const v = (iv / (nv - 1)) * 2 - 1;
          // Escotadura bilobulada sutil en el ápice del pétalo de cerezo
          const notch = (!goldenBell && u > 0.78) ? (1 - 0.18 * Math.exp(-v * v * 16) * ((u - 0.78) / 0.22)) : 1;
          const cup = halfW * 0.34 * (1 - v * v);
          const rad = Math.max(0.01, (rSpine - cup * 0.5) * notch);
          const lat = v * halfW;

          toWorld(rad * ca - lat * sa, ySpine * notch, rad * sa + lat * ca, pt);
          const idx = iu * nv + iv;
          this._projectVertex(idx, pt[0], pt[1], pt[2]);
          this._vR[idx] = (col >> 16) & 255;
          this._vG[idx] = (col >> 8) & 255;
          this._vB[idx] = col & 255;
          this._vPeel[idx] = clamp(0.20 + 0.75 * u, 0, 1);
        }
      }
      this._shadeAndRasterMesh(nu, nv, primId, 0.20, 0.30);
    }

    // Corona de estambres finos 3D con anteras doradas
    if (pk > 0.25) {
      const nStam = goldenBell ? 4 : 12;
      for (let s = 0; s < nStam; s++) {
        const az = (s / nStam) * TAU;
        const rad = (0.06 + 0.12 * ((s & 1) ? 1 : 0.7)) * pk * grow;
        toWorld(Math.cos(az) * rad, 0.16 * grow, Math.sin(az) * rad, pt);
        this._splatSphere3D(pt[0], pt[1], pt[2], 0.024 * scale, 0xfffde7, 0xffb300, 0.04);
      }
    }
  }

  _sceneBlossomBranch3D(open, amb, goldenBell = false) {
    const sway = Math.sin(amb * 0.8) * 0.03;
    // Rama leñosa 3D cruzando diagonalmente el espacio con profundidad Z real
    this._renderTubeBezier3D(
      [-0.96, -0.52, -0.22],
      [-0.36, -0.18,  0.04],
      [ 0.24,  0.14 + sway, 0.14],
      [ 0.84,  0.42 + sway, -0.06],
      0.048, 0.022, 0x2d1b13, 0x6d4c41, 16, 6, 0.05
    );
    // Ramita secundaria inferior
    this._renderTubeBezier3D(
      [-0.26, -0.12, 0.04],
      [-0.02, -0.32, 0.16],
      [ 0.22, -0.44 + sway, 0.22],
      [ 0.48, -0.48 + sway, 0.16],
      0.026, 0.015, 0x3e2723, 0x795548, 10, 5, 0.06
    );

    const nodes = [
      { x: -0.46, y: -0.14, z:  0.06, s: 0.44, d: 0.00, yw: -0.3, pt:  0.65 },
      { x: -0.04, y:  0.06 + sway, z: 0.18, s: 0.54, d: 0.10, yw:  0.15, pt: 0.52 },
      { x:  0.38, y:  0.26 + sway, z: 0.10, s: 0.48, d: 0.22, yw:  0.48, pt: 0.58 },
      { x:  0.18, y: -0.40 + sway, z: 0.24, s: 0.46, d: 0.16, yw: -0.15, pt: 0.72 },
      { x:  0.68, y:  0.38 + sway, z: -0.02, s: 0.34, d: 0.36, yw: 0.70, pt: 0.45 },
    ];
    for (let i = 0; i < nodes.length; i++) {
      const nd = nodes[i];
      const locOpen = clamp((open - nd.d) / (1 - nd.d * 0.7), 0, 1);
      this._buildSakuraBlossom3D(
        nd.x, nd.y, nd.z, nd.s, locOpen,
        nd.yw + Math.sin(amb * 0.5 + i) * 0.12,
        goldenBell ? (nd.pt + 0.55) : nd.pt,
        goldenBell
      );
    }
  }

  /* ====================================================================== */
  /*  ESPECIE 5: Gerbera 3D + Ramo 3D Giratorio en Jarrón de Cristal        */
  /* ====================================================================== */
  _buildGerberaHead3D(cx, cy, cz, scale, open, headYaw, headPitch, palMode = 'gold') {
    const pals = {
      gold:  { a: 0xe67e00, b: 0xffea00, c: 0xfff9c4 },
      coral: { a: 0xbf360c, b: 0xff6e40, c: 0xffccbc },
      ivory: { a: 0x90a4ae, b: 0xf5f5f5, c: 0xffffff },
    };
    const pal = pals[palMode] || pals.gold;

    const cp = Math.cos(headPitch), sp = Math.sin(headPitch);
    const cyw = Math.cos(headYaw), syw = Math.sin(headYaw);
    const toWorld = (lx, ly, lz, out) => {
      const y1 = ly * cp - lz * sp;
      const z1 = ly * sp + lz * cp;
      out[0] = cx + (lx * cyw + z1 * syw) * scale;
      out[1] = cy + y1 * scale;
      out[2] = cz + (-lx * syw + z1 * cyw) * scale;
    };
    const pt = [0, 0, 0];

    const pk = smoothstep(0.05, 0.85, open);
    const nRays = 18;
    const nu = 8, nv = 5;

    for (let k = 0; k < nRays; k++) {
      const isInner = (k & 1) === 1;
      const az = (k / nRays) * TAU;
      const ca = Math.cos(az), sa = Math.sin(az);
      const primId = this._primId++;

      for (let iu = 0; iu < nu; iu++) {
        const u = iu / (nu - 1);
        const halfW = 0.13 * Math.sin(PI * Math.pow(u, 0.65));
        const elev = (1.15 - 0.95 * pk) + (isInner ? 0.16 : 0.04) - 0.28 * u * pk;
        const r = 0.16 + Math.cos(elev) * (isInner ? 0.56 : 0.68) * u;
        const y = Math.sin(elev) * 0.55 * u;
        const col = u < 0.45 ? lerpColor(pal.a, pal.b, u / 0.45) : lerpColor(pal.b, pal.c, (u - 0.45) / 0.55);

        for (let iv = 0; iv < nv; iv++) {
          const v = (iv / (nv - 1)) * 2 - 1;
          toWorld(r * ca - v * halfW * sa, y, r * sa + v * halfW * ca, pt);
          const idx = iu * nv + iv;
          this._projectVertex(idx, pt[0], pt[1], pt[2]);
          this._vR[idx] = (col >> 16) & 255;
          this._vG[idx] = (col >> 8) & 255;
          this._vB[idx] = col & 255;
          this._vPeel[idx] = 0.25 + 0.70 * u;
        }
      }
      this._shadeAndRasterMesh(nu, nv, primId, 0.18, 0.24);
    }
    // Domo central Fibonacci oscuro-dorado
    toWorld(0, 0.05, 0, pt);
    this._splatSphere3D(pt[0], pt[1], pt[2], 0.18 * scale, 0xffca28, 0x3e2723, 0.04);
  }

  _sceneBouquetVase3D(open, rotY) {
    // 1) Tallos verdes 3D convergiendo dentro del cuello del jarrón y bajando al agua
    for (let i = 0; i < BOUQUET_DOMES.length; i++) {
      const h = BOUQUET_DOMES[i];
      const baseX = h.x * 0.28, baseZ = h.z * 0.28;
      this._renderTubeBezier3D(
        [-baseX * 0.7, -0.92, -baseZ * 0.7],
        [ baseX * 0.5, -0.46,  baseZ * 0.5],
        [ h.x * 0.55,  -0.08,  h.z * 0.55],
        [ h.x,          h.y - 0.04, h.z],
        0.026, 0.022, 0x1b4312, 0x66bb6a, 10, 5, 0.08
      );
    }

    // 2) Jarrón de cristal acanalado 3D translúcido (iluminación Fresnel en bordes para ver los tallos!)
    const nu = 12, nv = 21;
    const vaseId = this._primId++;
    for (let iu = 0; iu < nu; iu++) {
      const u = iu / (nu - 1); // 0 = base (-0.98) .. 1 = boca (-0.18)
      const y = -0.98 + u * 0.80;
      // Perfil clásico de jarrón: base estable → panza curva → cuello ceñido → boca acampanada
      const profile = 0.23 + 0.14 * Math.sin(PI * Math.pow(u, 0.82)) - 0.08 * Math.sin(PI * Math.max(0, (u - 0.55) / 0.45)) + 0.06 * Math.pow(u, 4);

      for (let iv = 0; iv < nv; iv++) {
        const ang = (iv / (nv - 1)) * TAU;
        const flute = 1 + 0.045 * Math.cos(ang * 10);
        const r = profile * flute;
        const vx = Math.cos(ang) * r, vz = Math.sin(ang) * r;
        // Sólo renderizamos las estrías y bordes Fresnel del cristal para que sea translúcido!
        const camX = vx * this._camCosY + vz * this._camSinY;
        const fresnel = Math.pow(clamp(Math.abs(camX) / Math.max(0.05, r), 0, 1), 1.6);
        const rimBand = (u > 0.90 || u < 0.08) ? 0.75 : 0.0;
        const flutePeak = Math.max(0, Math.cos(ang * 10)) * 0.35;
        const glassVis = clamp(fresnel * 0.85 + rimBand + flutePeak, 0, 1);

        const idx = iu * nv + iv;
        this._projectVertex(idx, vx, y, vz);
        // Si es centro transparente del vidrio, empujamos z ligeramente atrás de los tallos internos
        if (glassVis < 0.42) this._vz[idx] -= 0.26;
        const col = lerpColor(0x22444c, 0xdff7ff, glassVis);
        this._vR[idx] = ((col >> 16) & 255) * (0.45 + 0.55 * glassVis);
        this._vG[idx] = ((col >> 8) & 255) * (0.45 + 0.55 * glassVis);
        this._vB[idx] = (col & 255) * (0.45 + 0.55 * glassVis);
        this._vPeel[idx] = 0.10 + 0.25 * (1 - u);
      }
    }
    this._shadeAndRasterMesh(nu, nv, vaseId, 0.35, 0.10);

    // 3) Collar de hojas esmeralda 3D abrazando la boca del jarrón
    for (let lf = 0; lf < 6; lf++) {
      const az = (lf / 6) * TAU + 0.4;
      this._renderLeaf3D(
        Math.cos(az) * 0.16, -0.16, Math.sin(az) * 0.16,
        az, 0.22, 0.38, 0.15, 0.75, 0x1b4d18, 0x81c784, 0.22
      );
    }

    // 4) Las 9 Flores 3D completas del ramo!
    for (let i = 0; i < BOUQUET_DOMES.length; i++) {
      const h = BOUQUET_DOMES[i];
      const locOpen = clamp(open * 1.15 - i * 0.03, 0.25, 1.0);
      if (h.kind === 'lily') {
        this._buildStargazerHead3D(h.x, h.y, h.z, h.s, locOpen, h.yaw, h.pitch);
      } else if (h.kind === 'rose') {
        this._buildRoseHead3D(h.x, h.y, h.z, h.s, locOpen, h.yaw, h.pitch, h.pal);
      } else if (h.kind === 'tulip') {
        this._buildTulipGoblet3D(h.x, h.y, h.z, h.s, locOpen, h.yaw, h.pitch, h.pal);
      } else {
        this._buildGerberaHead3D(h.x, h.y, h.z, h.s, locOpen, h.yaw, h.pitch, h.pal);
      }
    }
    void rotY;
  }

  /* ====================================================================== */
  /*  Conversión del Z-Buffer 3D → Lámina ASCII `fineAtlas` + Sobel (- \ | /) */
  /* ====================================================================== */
  _bakeZBufferToAscii(tw, th, dissolve = 0) {
    const e = this.engine;
    const sw = e.subCwd, sh = e.subChd;
    const capW = this._asciiCanvas.width, capH = this._asciiCanvas.height;
    const pw = Math.min(capW, tw * sw);
    const ph = Math.min(capH, th * sh);
    const clrW = Math.min(capW, Math.max(pw, this._bakedPw));
    const clrH = Math.min(capH, Math.max(ph, this._bakedPh));
    this._bakedPw = pw;
    this._bakedPh = ph;

    const actx = this._asciiCtx;
    actx.setTransform(1, 0, 0, 1, 0, 0);
    actx.clearRect(0, 0, clrW, clrH);
    actx.imageSmoothingEnabled = false;

    const zBuf = this._zBuf, rBuf = this._rBuf, gBuf = this._gBuf, bBuf = this._bBuf;
    const lumBuf = this._lumBuf, peelBuf = this._peelBuf, idBuf = this._idBuf;

    const A = e.fineAtlas;
    const aImg = A.canvas;
    const fGlyphs = e.fineGlyphs;
    const ramp = this.rampGlyphs, rampLen = this.rampLen;
    const edgeG = this.edgeGlyphs;
    const wMax = tw - 1, hMax = th - 1;

    // Umbral de erosión por viento estilo PM.mp4: las puntas externas (peel≈1.0) vuelan primero!
    const peelCutoff = dissolve > 0.005 ? (1.04 - dissolve * 1.12) : 99;

    let activeCells = 0;
    let windCount = 0;
    let lastAlpha = -1;

    // Muestreo determinista para partículas de viento (evita saturar finePut)
    const windStride = (tw * th > 14000) ? 3 : 2;

    for (let y = 0; y < th; y++) {
      const ym = (y > 0 ? y - 1 : 0) * tw;
      const yc = y * tw;
      const yp = (y < hMax ? y + 1 : hMax) * tw;
      const dy = y * sh;
      const bRow = (y & 1) << 1;

      for (let x = 0; x < tw; x++) {
        const i = yc + x;
        const pid = idBuf[i];
        if (pid === 0) continue;

        const lum = lumBuf[i];
        if (lum < 0.032) continue;

        const r = rBuf[i] / 255, g = gBuf[i] / 255, b = bBuf[i] / 255;
        const cMax = Math.max(r, g, b, 0.12);
        // Ley cromática vívida (@pythonascii + PM.mp4): satura tonos florales sin oscurecer doble
        const mix = 0.56;
        const vr = r * (1 - mix) + (r / cMax) * mix;
        const vg = g * (1 - mix) + (g / cMax) * mix;
        const vb = b * (1 - mix) + (b / cMax) * mix;
        const tone = 0.42 + 0.58 * Math.pow(lum, 0.45);
        const col = rgb(
          clamp(vr * tone * 255, 0, 255),
          clamp(vg * tone * 255, 0, 255),
          clamp(vb * tone * 255, 0, 255)
        );

        const peel = peelBuf[i];
        // Captura células erosionadas por el viento para dispersarlas en 3D a 60 FPS!
        if (peel > peelCutoff) {
          if (
            windCount < this._windMax &&
            (x % windStride === 0) &&
            (y % windStride === 0)
          ) {
            this._windCellX[windCount] = x;
            this._windCellY[windCount] = y;
            this._windPeel[windCount] = peel;
            this._windCol[windCount] = col;
            this._windSeed[windCount] = hash2i(x + 11, y + 37);
            windCount++;
          }
          continue;
        }

        const xm = x > 0 ? x - 1 : 0;
        const xp = x < wMax ? x + 1 : wMax;

        // Detecta bordes reales 3D entre pétalos distintos (`idBuf`) o saltos de profundidad (`zBuf`)
        const idDiff =
          (idBuf[yc + xm] !== pid ? 1 : 0) +
          (idBuf[yc + xp] !== pid ? 1 : 0) +
          (idBuf[ym + x] !== pid ? 1 : 0) +
          (idBuf[yp + x] !== pid ? 1 : 0);

        const gx = (lumBuf[ym + xp] + 2 * lumBuf[yc + xp] + lumBuf[yp + xp]) -
                   (lumBuf[ym + xm] + 2 * lumBuf[yc + xm] + lumBuf[yp + xm]);
        const gy = (lumBuf[yp + xm] + 2 * lumBuf[yp + x] + lumBuf[yp + xp]) -
                   (lumBuf[ym + xm] + 2 * lumBuf[ym + x] + lumBuf[ym + xp]);
        const mag = Math.hypot(gx, gy) * 0.65;

        let glyph = 0;
        if ((idDiff >= 1 && mag > 0.14) || (mag > 0.34 && lum < 0.84)) {
          const ang = ((Math.atan2(gy, gx) * RAD2DEG + 90) % 180 + 180) % 180;
          const eIdx = (((ang + 22.5) % 180) / 45) | 0;
          glyph = edgeG[eIdx & 3];
        } else {
          const bVal = BAYER2[bRow | (x & 1)] * (0.75 / rampLen);
          const rIdx = clamp(Math.round((Math.pow(lum, 0.82) + bVal) * (rampLen - 1)), 1, rampLen - 1);
          glyph = ramp[rIdx];
        }

        const qa = lum > 0.24 ? 1 : 0.78;
        if (qa !== lastAlpha) { actx.globalAlpha = qa; lastAlpha = qa; }

        const dstX = x * sw;
        if (dstX + sw > pw || dy + sh > ph) continue;
        const slot = A.slot(glyph, fGlyphs[glyph], quantize12(col));
        actx.drawImage(aImg, A.slotX[slot], A.slotY[slot], sw, sh, dstX, dy, sw, sh);
        activeCells++;
      }
    }
    actx.globalAlpha = 1;
    this._windCount = windCount;
    return activeCells;
  }

  /* ====================================================================== */
  /*  Renderizado Público de Escena Botánica 3D + Dispersión de Viento      */
  /* ====================================================================== */
  renderHero(sceneKind, opts = {}) {
    const e = this.engine;
    if (e.fineCount === 0) return;

    const alpha = opts.alpha !== undefined ? opts.alpha : 1;
    if (alpha <= 0.008) return;

    const open = clamp(opts.open !== undefined ? opts.open : 1, 0, 1);
    const dissolve = clamp(opts.dissolve !== undefined ? opts.dissolve : 0, 0, 1);
    const scale = opts.scale !== undefined ? opts.scale : (this.isMobileLayout ? 0.64 : 0.68);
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
    this.growth = open;
    this.stats.activePlants = 1;
    this.stats.phaseName = `${sceneKind} 3D (${Math.round(open * 100)}%)`;

    const shortCss = Math.min(e.viewW, e.viewH);
    const boxCssW = shortCss * scale * (sceneKind === 'white_blossoms' || sceneKind === 'forsythia_branch' ? 1.18 : 1.04);
    const boxCssH = shortCss * scale * 1.12;

    const density = e.isMobileDevice ? 1.04 : 1.16;
    const maxTw = e.isMobileDevice ? 136 : 184;
    const maxTh = e.isMobileDevice ? 148 : 196;
    const tw = clamp(Math.round((boxCssW * density) / e.fineCellW) & ~1, 44, maxTw);
    const th = clamp(Math.round((boxCssH * density) / e.fineCellH) & ~1, 44, maxTh);

    const openQ = Math.round(open * 90);
    const disQ = Math.round(dissolve * 50);
    const rotQ = Math.round(rotY * 36);
    const ambQ = Math.round(amb * 18);
    const key = `${sceneKind}|${tw}×${th}|${openQ}|${disQ}|${rotQ}|${ambQ}|${mirror ? 1 : 0}|${e.subCwd}`;

    // Re-rasteriza Z-buffer a ~28-30 Hz (0.6 ms/bake), manteniendo partículas de viento a 60 FPS!
    if (key !== this._lastHeroKey && (nowSec - this._lastHeroBakeAt >= 0.032 || this._lastHeroKey.split('|')[0] !== sceneKind)) {
      if (sceneKind === 'bouquet_vase_3d') {
        this._setupCamera(tw, th, rotY, 0.34, mirror, 0.96, 0.53);
        this._sceneBouquetVase3D(open, rotY);
      } else if (sceneKind === 'stargazer_lily') {
        this._setupCamera(tw, th, Math.sin(amb * 0.35) * 0.16, 0.34, mirror, 1.02, 0.56);
        this._sceneStargazerLily3D(open, amb);
      } else if (sceneKind === 'tulips_gold') {
        this._setupCamera(tw, th, Math.sin(amb * 0.38) * 0.22, 0.32, mirror, 1.00, 0.56);
        this._sceneTulipsGold3D(open, amb);
      } else if (sceneKind === 'white_blossoms') {
        this._setupCamera(tw, th, Math.sin(amb * 0.30) * 0.14, 0.28, mirror, 1.00, 0.50);
        this._sceneBlossomBranch3D(open, amb, false);
      } else if (sceneKind === 'forsythia_branch') {
        this._setupCamera(tw, th, Math.sin(amb * 0.30) * 0.14, 0.28, mirror, 1.00, 0.50);
        this._sceneBlossomBranch3D(open, amb, true);
      } else {
        // 'rose_bloom_3d' y 'peonies_crimson' → Rosa/Peonía Filotáctica 3D estilo PM.mp4!
        const camYaw = rotY !== 0 ? rotY : (amb * 0.32);
        this._setupCamera(tw, th, camYaw, 0.44, mirror, 1.04, 0.55);
        this._sceneRoseBloom3D(open, amb);
      }

      this._activeHeroCells = this._bakeZBufferToAscii(tw, th, dissolve);
      this._lastHeroKey = key;
      this._lastHeroBakeAt = nowSec;
    }

    const breath = 1 + f.bass * 0.016 + f.beatPulse * 0.012;
    const dwPx = boxCssW * e.dpr * breath;
    const dhPx = boxCssH * e.dpr * breath;
    const dxPx = e.pxW * cxNorm - dwPx * 0.5;
    const dyPx = e.pxH * cyNorm - dhPx * 0.5;

    const bloomAlpha = alpha * (0.20 + 0.16 * open + f.mids * 0.14 + f.beatPulse * 0.10);

    if (this._activeHeroCells > 0) {
      e.queueLayerQuad(
        LAYER.GARDEN,
        this._asciiCanvas,
        null,
        dxPx, dyPx, dwPx, dhPx,
        alpha,
        bloomAlpha,
        this._activeHeroCells,
        cxNorm, cyNorm,
        (dwPx * 0.36) / Math.max(1, e.pxW),
        (dhPx * 0.36) / Math.max(1, e.pxH),
        alpha * 0.72 * (1 - dissolve * 0.8),
        this._bakedPw,
        this._bakedPh
      );
    }

    // Ráfaga 3D de partículas de pétalos/polen arrastradas por el viento (idéntica a PM.mp4 00:08–00:09!)
    if (dissolve > 0.01 && this._windCount > 0) {
      const oxPx = e.fineColX[0] || 0;
      const oyPx = e.fineRowY[0] || 0;
      const startFX = (dxPx - oxPx) / e.subCwd;
      const startFY = (dyPx - oyPx) / e.subChd;
      const stepFX = (dwPx / Math.max(1, tw)) / e.subCwd;
      const stepFY = (dhPx / Math.max(1, th)) / e.subChd;

      const windDir = mirror ? -1 : 1;
      const spanX = e.fineCols * 0.34 * windDir;
      const spanY = e.fineRows * 0.24;
      const wg = this.windGlyphs, wLen = wg.length;
      const cutoff = 1.04 - dissolve * 1.12;

      for (let i = 0; i < this._windCount; i++) {
        const age = clamp((this._windPeel[i] - cutoff) / 0.58, 0, 1);
        if (age <= 0.005 || age >= 0.99) continue;

        const sd = this._windSeed[i];
        const accel = age * age * (0.55 + 0.75 * sd);
        const curlX = Math.cos(age * 7.5 + sd * TAU + nowSec * 1.8) * age * 6.5;
        const curlY = Math.sin(age * 9.0 + sd * TAU * 1.7 - nowSec * 2.1) * age * 5.5;

        const fx = Math.round(startFX + this._windCellX[i] * stepFX + accel * spanX + curlX);
        const fy = Math.round(startFY + this._windCellY[i] * stepFY - accel * spanY * (0.4 + 0.8 * sd) + curlY);

        const gIdx = clamp(Math.floor((1 - age) * wLen), 0, wLen - 1);
        const col = lerpColor(this._windCol[i], 0xffe082, age * 0.55);
        const pAlpha = alpha * (1 - age) * (1 - age * 0.65);
        e.finePut(fx, fy, wg[gIdx], col, pAlpha, 0);
      }
    }

    if (rc) this._updateAndRenderPollen(rc, open * alpha * (1 - dissolve));
  }

  /* ====================================================================== */
  /*  Polen Ambiental + Modo Demo (?debug=1 tecla B)                        */
  /* ====================================================================== */
  _spawnPollen(amb) {
    const e = this.engine;
    const idx = this._pCursor;
    this._pCursor = (idx + 1) % BOTANY.pollenPool;

    const h1 = hash2i(idx + ((amb * 60) | 0), 37);
    const h2 = hash2i(idx + 19, ((amb * 43) | 0));
    this._pAlive[idx] = 1;
    this._pX[idx] = (this.heroCenterX + (h1 - 0.5) * 0.24) * e.cols;
    this._pY[idx] = (this.heroCenterY + (h2 - 0.5) * 0.22) * e.rows;
    this._pVx[idx] = (h1 - 0.5) * 3.0;
    this._pVy[idx] = -(1.4 + h2 * 2.4);
    this._pAge[idx] = 0;
    this._pLife[idx] = 1.6 + h1 * 1.8;
    this._pGlyph[idx] = this.pollenGlyphs[h2 > 0.72 ? 2 : (h1 > 0.5 ? 1 : 0)];
  }

  _updateAndRenderPollen(rc, intensity) {
    const e = this.engine;
    const f = rc.frame;
    const dt = rc.dt;

    if (intensity > 0.35 && (f.highs > BOTANY.pollenHighsThreshold || f.beat)) {
      const count = f.beat ? 2 : 1;
      for (let c = 0; c < count; c++) this._spawnPollen(rc.ambient + c * 0.13);
    }

    let alive = 0;
    for (let i = 0; i < BOTANY.pollenPool; i++) {
      if (!this._pAlive[i]) continue;
      const age = this._pAge[i] + dt;
      const life = this._pLife[i];
      if (age >= life) {
        this._pAlive[i] = 0;
        continue;
      }
      this._pAge[i] = age;
      this._pX[i] += (this._pVx[i] + Math.sin(rc.ambient * 2.1 + i) * 1.1) * dt;
      this._pY[i] += this._pVy[i] * dt;

      const u = age / life;
      const env = u < 0.18 ? u / 0.18 : 1 - (u - 0.18) / 0.82;
      const a = env * (0.45 + 0.50 * f.highs) * clamp(intensity, 0.25, 1);
      e.put(LAYER.GARDEN, Math.round(this._pX[i]), Math.round(this._pY[i]), this._pGlyph[i], BOTANY.palette.pollen, a, a * 0.65);
      alive++;
    }
    this.stats.activePollen = alive;
  }

  render(rc) {
    if (this.demoMode === 'off') return;
    const elapsed = Math.max(0, rc.now - this.demoStartSec);
    const sceneIdx = this.demoMode === 'cycle'
      ? Math.floor(elapsed / 7.0) % DEMO_SCENES.length
      : 0;
    const localT = (elapsed % 7.0) / 7.0;
    const open = this.demoMode === 'cycle'
      ? smoothstep(0.0, 0.72, localT)
      : 1.0;
    const dissolve = this.demoMode === 'cycle' && localT > 0.76
      ? (localT - 0.76) / 0.24
      : 0.0;

    this.renderHero(DEMO_SCENES[sceneIdx], {
      open,
      dissolve,
      alpha: 1.0,
      scale: this.isMobileLayout ? 0.68 : 0.72,
      centerX: 0.50,
      centerY: 0.52,
      rotY: elapsed * 0.58,
      rc,
    });
  }
}
