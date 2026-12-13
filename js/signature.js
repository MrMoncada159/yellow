/**
 * signature.js — Caligrafía Cursiva Luminosa "Flor Angelina" (Paso 5).
 * --------------------------------------------------------------------------
 *  · Rasteriza "Flor Angelina" en un lienzo oculto supermuestreado con
 *    compensación exacta de `cellAspect` (1 línea majestuosa en escritorio,
 *    2 líneas equilibradas "Flor" / "Angelina" en móvil vertical para 100%
 *    de legibilidad).
 *  · Convierte los trazos cursivos en partículas ASCII ordenadas por recorrido
 *    caligráfico (`strokeOrder ∈ [0, 1]`), combinando glifos estelares y
 *    destellos florales (#FFF8E1, #FFD54F, #FFB300, #F48FB1) sobre `LAYER.LYRICS`.
 *  · Expone 32 puntos guía normalizados para que `butterflies.js` (`guideToTarget`)
 *    escolte la pluma y enmarque su nombre (`4:12.5 – 4:24.5`).
 *  · Ejecuta el barrido lateral por brisa de pétalos de izquierda a derecha
 *    (`4:24.5 – 4:27.5`), disolviendo cada trazo en polvo luminoso antes del
 *    negro puro final (`4:27.5`). Cero basura en memoria por frame.
 */
import { LAYER, SIGNATURE } from './config.js?v=5';
import { clamp, lerpColor } from './engine.js?v=5';

const PI = Math.PI;

function createOffscreen(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  return { canvas, ctx };
}

function hash2i(a, b) {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const easeOutCubic = (t) => {
  const inv = 1 - clamp(t, 0, 1);
  return 1 - inv * inv * inv;
};

/* ======================================================================== */
/*  SignatureScene                                                          */
/* ======================================================================== */
export class SignatureScene {
  /** @param {import('./engine.js').AsciiEngine} engine */
  constructor(engine) {
    this.engine = engine;

    // Glifos caligráficos, estelares y florales
    this.g = {
      spark: engine.glyph('✦'),
      star: engine.glyph('*'),
      hash: engine.glyph('#'),
      at: engine.glyph('@'),
      W: engine.glyph('W'),
      pct: engine.glyph('%'),
      plus: engine.glyph('+'),
      o: engine.glyph('o'),
      tilde: engine.glyph('~'),
      fs: engine.glyph('/'),
      bs: engine.glyph('\\'),
      lp: engine.glyph('('),
      rp: engine.glyph(')'),
      colon: engine.glyph(':'),
      dot: engine.glyph('.'),
      midDot: engine.glyph('·'),
    };
    this.coreGlyphs = Int32Array.from(['*', '#', '%', '✦', '@'].map((c) => engine.glyph(c)));
    this.dustGlyphs = Int32Array.from(['✦', '*', '.', '·'].map((c) => engine.glyph(c)));
    this.petalGlyphs = Int32Array.from(['o', '*', '~', '(', ')', '✦'].map((c) => engine.glyph(c)));

    // Superficie oculta reutilizable para hornear la caligrafía en onResize()
    const surf = createOffscreen(256, 128);
    this._bakeCanvas = surf.canvas;
    this._bakeCtx = surf.ctx;

    // Arrays tipados de celdas ordenadas por trazo caligráfico
    this.count = 0;
    this._cap = 0;
    this._col = null;         // Int16Array columna destino en pantalla
    this._row = null;         // Int16Array fila destino en pantalla
    this._uNorm = null;       // Float32Array posición horizontal normalizada 0..1
    this._order = null;       // Float32Array orden de escritura 0..1
    this._glyph = null;       // Int32Array glifo base
    this._color = null;       // Uint32Array color base (marfil/oro/rosa)
    this._alpha = null;       // Float32Array opacidad base
    this._glow = null;        // Float32Array halo base
    this._seed = null;        // Float32Array semilla determinista 0..1

    // Puntos guía preasignados para `butterflies.setGuideTargets()`
    this.guideTargets = [];
    for (let i = 0; i < SIGNATURE.guidePointsCount; i++) {
      this.guideTargets.push({ x: 0.5, y: 0.5 });
    }
    this._coreIndices = new Int32Array(SIGNATURE.guidePointsCount);

    // Pétalos flotantes deterministas de la brisa final (4:24.5 – 4:27.5)
    const np = SIGNATURE.breezePetals;
    this._petSeedX = new Float32Array(np);
    this._petSeedY = new Float32Array(np);
    this._petPhase = new Float32Array(np);
    this._petColor = new Uint32Array(np);
    this._petGlyph = new Int32Array(np);
    for (let i = 0; i < np; i++) {
      const h1 = hash2i(i + 11, 53);
      const h2 = hash2i(i + 29, 97);
      this._petSeedX[i] = h1 * 0.28;
      this._petSeedY[i] = 0.28 + h2 * 0.38;
      this._petPhase[i] = h1 * PI * 2;
      this._petColor[i] = (i % 3 === 0) ? 0xf48fb1 : (i % 3 === 1) ? 0xffd54f : 0xfff8e1;
      this._petGlyph[i] = this.petalGlyphs[i % this.petalGlyphs.length];
    }

    this.boxStartX = 0;
    this.boxStartY = 0;
    this.boxCols = 0;
    this.boxRows = 0;
    this.isStacked = false;
  }

  _ensureCap(n) {
    if (n <= this._cap) return;
    const cap = Math.max(256, Math.ceil(n * 1.25));
    this._cap = cap;
    this._col = new Int16Array(cap);
    this._row = new Int16Array(cap);
    this._uNorm = new Float32Array(cap);
    this._order = new Float32Array(cap);
    this._glyph = new Int32Array(cap);
    this._color = new Uint32Array(cap);
    this._alpha = new Float32Array(cap);
    this._glow = new Float32Array(cap);
    this._seed = new Float32Array(cap);
  }

  /**
   * Hornea la caligrafía cursiva de "Flor Angelina" adaptada a las dimensiones
   * actuales de la grilla (ejecutado sólo en init/resize, cero coste por frame).
   */
  onResize() {
    const e = this.engine;
    if (!e.cols || !e.rows) return;

    const cols = e.cols, rows = e.rows;
    const isPortrait = (e.viewW || cols) / Math.max(1, e.viewH || rows) < 1.05;
    this.isStacked = cols < 104; // Móvil estrecho (73 cols): 2 renglones grandes ("Flor" / "Angelina")

    const boxCols = this.isStacked
      ? Math.max(24, Math.min(cols - 8, Math.round(cols * 0.88)))
      : Math.max(48, Math.min(cols - 12, Math.round(cols * (isPortrait ? 0.84 : 0.80))));
    const boxRows = this.isStacked
      ? Math.max(20, Math.min(rows - 16, Math.round(rows * 0.44)))
      : Math.max(16, Math.min(rows - 16, Math.round(rows * (isPortrait ? 0.32 : 0.38))));

    this.boxCols = boxCols;
    this.boxRows = boxRows;
    this.boxStartX = Math.round((cols - boxCols) * 0.5);
    // Centrado majestuoso bajo la última línea suave del outro ("And all the things that you do")
    const centerRowFrac = isPortrait ? 0.52 : 0.55;
    this.boxStartY = Math.round(rows * centerRowFrac - boxRows * 0.5);

    // Supermuestreo isotrópico: cada celda cubre exactamente (cwS × chS) px físicos
    const cwS = Math.max(4, Math.round(e.cellW));
    const chS = Math.max(8, Math.round(e.cellH));
    const pixW = boxCols * cwS;
    const pixH = boxRows * chS;

    const bc = this._bakeCanvas, bctx = this._bakeCtx;
    if (bc.width !== pixW) bc.width = pixW;
    if (bc.height !== pixH) bc.height = pixH;

    bctx.setTransform(1, 0, 0, 1, 0, 0);
    bctx.clearRect(0, 0, pixW, pixH);
    bctx.fillStyle = '#ffffff';
    bctx.strokeStyle = '#ffffff';
    bctx.lineJoin = 'round';
    bctx.lineCap = 'round';
    bctx.textAlign = 'center';
    bctx.textBaseline = 'middle';

    // Ajuste exacto del tamaño de fuente cursiva para máxima presencia sin recortes
    const refPx = 100;
    bctx.font = SIGNATURE.fontStack.replace('{px}', String(refPx));

    if (!this.isStacked) {
      const m = bctx.measureText(SIGNATURE.textFull);
      const refW = Math.max(80, m.width || SIGNATURE.textFull.length * 48);
      const fontPx = Math.floor(Math.min((pixW * 0.92 / refW) * refPx, pixH * 0.68));
      bctx.font = SIGNATURE.fontStack.replace('{px}', String(fontPx));
      bctx.lineWidth = Math.max(1.6, fontPx * 0.030);
      bctx.strokeText(SIGNATURE.textFull, pixW * 0.5, pixH * 0.50);
      bctx.fillText(SIGNATURE.textFull, pixW * 0.5, pixH * 0.50);
    } else {
      const l1 = SIGNATURE.mobileLines[0], l2 = SIGNATURE.mobileLines[1];
      const m2 = bctx.measureText(l2);
      const refW = Math.max(60, m2.width || l2.length * 48);
      const fontPx2 = Math.floor(Math.min((pixW * 0.94 / refW) * refPx, pixH * 0.38));
      const fontPx1 = Math.floor(Math.min(fontPx2 * 1.18, pixH * 0.42));

      bctx.font = SIGNATURE.fontStack.replace('{px}', String(fontPx1));
      bctx.lineWidth = Math.max(1.0, fontPx1 * 0.016);
      bctx.strokeText(l1, pixW * 0.5, pixH * 0.27);
      bctx.fillText(l1, pixW * 0.5, pixH * 0.27);

      bctx.font = SIGNATURE.fontStack.replace('{px}', String(fontPx2));
      bctx.lineWidth = Math.max(1.0, fontPx2 * 0.015);
      bctx.strokeText(l2, pixW * 0.5, pixH * 0.74);
      bctx.fillText(l2, pixW * 0.5, pixH * 0.74);
    }

    // Integra cobertura de cada bloque (cwS × chS) → matriz cov[boxCols × boxRows]
    const imgData = bctx.getImageData(0, 0, pixW, pixH).data;
    const nCells = boxCols * boxRows;
    const cov = new Float32Array(nCells);
    const invBlock = 1 / (cwS * chS * 255);

    for (let cy = 0; cy < boxRows; cy++) {
      const py0 = cy * chS;
      for (let cx = 0; cx < boxCols; cx++) {
        const px0 = cx * cwS;
        let sumA = 0;
        for (let dy = 0; dy < chS; dy++) {
          let p = ((py0 + dy) * pixW + px0) * 4 + 3;
          for (let dx = 0; dx < cwS; dx++, p += 4) sumA += imgData[p];
        }
        cov[cy * boxCols + cx] = sumA * invBlock;
      }
    }
    // Libera inmediatamente el bitmap temporal para ahorrar VRAM en iOS
    bc.width = 1;
    bc.height = 1;

    // Extrae celdas activas con orientación tangencial Sobel y orden de escritura
    const rawCells = [];
    for (let cy = 0; cy < boxRows; cy++) {
      const ym = Math.max(0, cy - 1) * boxCols;
      const yc = cy * boxCols;
      const yp = Math.min(boxRows - 1, cy + 1) * boxCols;

      for (let cx = 0; cx < boxCols; cx++) {
        const a = cov[yc + cx];
        if (a < 0.15) continue;

        const xm = Math.max(0, cx - 1), xp = Math.min(boxCols - 1, cx + 1);
        const gx = (cov[ym + xp] + 2 * cov[yc + xp] + cov[yp + xp]) -
                   (cov[ym + xm] + 2 * cov[yc + xm] + cov[yp + xm]);
        const gy = (cov[yp + xm] + 2 * cov[yp + cx] + cov[yp + xp]) -
                   (cov[ym + xm] + 2 * cov[ym + cx] + cov[ym + xp]);

        const u = cx / Math.max(1, boxCols - 1);
        const v = cy / Math.max(1, boxRows - 1);
        // Orden caligráfico continuo: en móvil escribe "Flor" primero y "Angelina" después
        const sortKey = this.isStacked
          ? (v < 0.50 ? u * 0.36 + v * 0.04 : 0.38 + u * 0.60 + (v - 0.5) * 0.04)
          : (u + v * 0.06);

        rawCells.push({ cx, cy, a, gx, gy, u, v, sortKey });
      }
    }

    rawCells.sort((p, q) => p.sortKey - q.sortKey);

    const total = rawCells.length;
    this._ensureCap(total);
    this.count = total;

    const cream = 0xfff8e1, gold = 0xffd54f, amber = 0xffb300, rose = 0xf48fb1;
    const coreCandidates = [];

    for (let i = 0; i < total; i++) {
      const cell = rawCells[i];
      const screenCol = this.boxStartX + cell.cx;
      const screenRow = this.boxStartY + cell.cy;
      const h = hash2i(cell.cx + 17, cell.cy + 41);

      this._col[i] = screenCol;
      this._row[i] = screenRow;
      this._uNorm[i] = cell.u;
      this._order[i] = total > 1 ? i / (total - 1) : 0;
      this._seed[i] = h;

      let gl, col, al, gw;
      if (cell.a >= 0.68) {
        // Espina caligráfica brillante: marfil/oro y destellos estelares
        gl = this.coreGlyphs[((h * 37) | 0) % this.coreGlyphs.length];
        col = lerpColor(gold, cream, clamp((cell.a - 0.68) * 3.1, 0, 1));
        al = 0.98;
        gw = 0.78;
        coreCandidates.push(i);
      } else if (cell.a >= 0.34) {
        // Contorno direccional + acentos florales rosados (#F48FB1)
        const tx = -cell.gy, ty = cell.gx;
        const slope = Math.abs(tx) > 1e-4 ? ty / tx : 99;
        if (Math.abs(slope) < 0.45) gl = this.g.tilde;
        else if (Math.abs(slope) > 2.2) gl = h > 0.5 ? this.g.lp : this.g.rp;
        else gl = slope > 0 ? this.g.bs : this.g.fs;

        if (h > 0.78) {
          gl = this.g.o;
          col = rose;
        } else {
          col = lerpColor(amber, gold, (cell.a - 0.34) / 0.34);
        }
        al = 0.88;
        gw = 0.45;
      } else {
        // Filigrana exterior de polvo dorado
        gl = h > 0.5 ? this.g.midDot : this.g.dot;
        col = lerpColor(amber, gold, h * 0.5);
        al = 0.58;
        gw = 0.24;
      }

      this._glyph[i] = gl;
      this._color[i] = col;
      this._alpha[i] = al;
      this._glow[i] = gw;
    }

    // Selecciona 32 puntos ancla a lo largo del trazo para `butterflies.js`
    const srcPool = coreCandidates.length >= 8 ? coreCandidates : rawCells.map((_, idx) => idx);
    const ng = SIGNATURE.guidePointsCount;
    for (let k = 0; k < ng; k++) {
      if (srcPool.length === 0) {
        this._coreIndices[k] = 0;
        this.guideTargets[k].x = 0.5;
        this.guideTargets[k].y = 0.5;
      } else {
        const pick = srcPool[Math.floor((k * srcPool.length) / ng)];
        this._coreIndices[k] = pick;
        this.guideTargets[k].x = (this._col[pick] + 0.5) / cols;
        this.guideTargets[k].y = (this._row[pick] + 0.5) / rows;
      }
    }
  }

  /**
   * Actualiza y devuelve los 32 puntos guía normalizados: durante la escritura
   * agrupa mariposas alrededor de la punta viva de la pluma y luego corona el nombre.
   */
  getLiveGuideTargets(tSec) {
    const e = this.engine;
    if (this.count === 0 || !e.cols || !e.rows) return this.guideTargets;

    const writeProg = clamp((tSec - SIGNATURE.startSec) / SIGNATURE.writeDuration, 0, 1);
    const cols = e.cols, rows = e.rows;
    const ng = SIGNATURE.guidePointsCount;

    for (let k = 0; k < ng; k++) {
      let cellIdx;
      if (writeProg < 0.96) {
        // La mitad escolta la punta activa de escritura; la otra mitad se posa en lo ya escrito
        const maxIdx = Math.max(1, Math.floor(writeProg * (this.count - 1)));
        if ((k & 1) === 0) {
          const nibSpread = Math.floor(((k >> 1) / (ng >> 1) - 0.5) * 28);
          cellIdx = clamp(maxIdx + nibSpread, 0, this.count - 1);
        } else {
          cellIdx = Math.floor(((k >> 1) / Math.max(1, (ng >> 1))) * maxIdx);
        }
      } else {
        cellIdx = this._coreIndices[k];
      }
      this.guideTargets[k].x = (this._col[cellIdx] + 0.5) / cols;
      this.guideTargets[k].y = (this._row[cellIdx] + 0.5) / rows;
    }
    return this.guideTargets;
  }

  /**
   * Renderiza "Flor Angelina" y su barrido final por pétalos (`252.5 s → 267.5 s`).
   */
  render(rc) {
    const e = this.engine;
    const f = rc.frame;
    const t = f.time;

    if (t < SIGNATURE.startSec || t >= SIGNATURE.endSec || e.cellCount === 0) return;
    if (this.count === 0) this.onResize();
    if (this.count === 0) return;

    const writeProg = clamp((t - SIGNATURE.startSec) / SIGNATURE.writeDuration, 0, 1);
    const sweepProg = t >= SIGNATURE.sweepStartSec
      ? clamp((t - SIGNATURE.sweepStartSec) / (SIGNATURE.endSec - SIGNATURE.sweepStartSec), 0, 1)
      : 0;
    const waveU = -0.10 + sweepProg * 1.38;

    const amb = rc.ambient;
    const shimmerBoost = 0.12 * f.highs + 0.14 * f.mids;
    const convergeSpanX = e.cols * 0.16;
    const convergeSpanY = e.rows * 0.22;
    const sweepSpanX = Math.max(16, e.cols * 0.22);
    const sweepSpanY = Math.max(5, e.rows * 0.10);

    for (let i = 0; i < this.count; i++) {
      const ord = this._order[i];
      // Progreso local de aparición trazo por trazo
      const appear = clamp((writeProg * 1.16 - ord * 0.96) / 0.20, 0, 1);
      if (appear <= 0.005) continue;

      const h = this._seed[i];
      let gx = this._col[i];
      let gy = this._row[i];
      let gl = this._glyph[i];
      let col = this._color[i];
      let al = this._alpha[i];
      let gw = this._glow[i] + shimmerBoost;

      // 1) Convergencia de estrellas y pétalos hacia la punta caligráfica
      if (appear < 0.999) {
        const ease = easeOutCubic(appear);
        const pull = 1 - ease;
        const ang = h * PI * 2 + ord * 9.0;
        gx = Math.round(gx + Math.cos(ang) * convergeSpanX * pull);
        gy = Math.round(gy + Math.sin(ang) * convergeSpanY * pull - pull * 4);
        al *= appear;
        // Destello blanco-dorado vivo en la punta de la pluma
        if (appear > 0.55) {
          const nib = 1 - Math.abs(appear - 0.78) / 0.22;
          if (nib > 0) {
            col = lerpColor(col, 0xffffff, nib * 0.75);
            gw = Math.max(gw, 0.92 * nib);
          }
        } else {
          gl = h > 0.5 ? this.g.spark : this.g.midDot;
        }
      } else {
        // Centelleo vivo sutil cuando el trazo ya está asentado
        const tw = 0.5 + 0.5 * Math.sin(amb * 2.8 + h * 12.0);
        gw += tw * 0.16;
      }

      // 2) Barrido lateral de izquierda a derecha por brisa con pétalos (264.5 – 267.5 s)
      if (sweepProg > 0) {
        const sLocal = clamp((waveU - this._uNorm[i] - (h - 0.5) * 0.08) / 0.28, 0, 1);
        if (sLocal >= 0.995) continue;
        if (sLocal > 0.005) {
          const accel = sLocal * sLocal;
          gx = Math.round(gx + accel * sweepSpanX + sLocal * 4);
          gy = Math.round(gy - sLocal * sweepSpanY * (0.3 + 0.7 * h) + Math.sin(sLocal * 6 + h * 6.28) * 1.6);
          const di = Math.min(3, Math.floor(sLocal * 4));
          gl = this.dustGlyphs[di];
          col = lerpColor(col, h > 0.65 ? 0xf48fb1 : 0xffd54f, clamp(sLocal * 1.2, 0, 1));
          const fade = 1 - sLocal;
          al *= fade * fade;
          gw = Math.max(gw * fade, fade * 0.55);
        }
      }

      if (al >= 0.80 && sweepProg === 0 && appear >= 0.99) {
        e.putForce(LAYER.LYRICS, gx, gy, gl, col, al, gw);
      } else {
        e.put(LAYER.LYRICS, gx, gy, gl, col, al, gw);
      }
    }

    // 3) Pétalos flotantes de la brisa cruzando de izquierda a derecha (264.5 – 267.5 s)
    if (sweepProg > 0 && sweepProg < 0.99) {
      const envBreeze = sweepProg < 0.15
        ? sweepProg / 0.15
        : sweepProg > 0.80 ? (1 - sweepProg) / 0.20 : 1;

      for (let p = 0; p < SIGNATURE.breezePetals; p++) {
        const pu = -0.12 + sweepProg * 1.30 - this._petSeedX[p];
        if (pu < -0.02 || pu > 1.02) continue;
        const pv = this._petSeedY[p] + Math.sin(pu * 7.5 + this._petPhase[p]) * 0.045 - sweepProg * 0.05;
        const px = Math.round(pu * (e.cols - 1));
        const py = Math.round(pv * (e.rows - 1));
        const pa = 0.85 * envBreeze;
        e.put(LAYER.LYRICS, px, py, this._petGlyph[p], this._petColor[p], pa, pa * 0.55);
      }
    }
  }
}
