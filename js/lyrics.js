/**
 * lyrics.js — Motor Editorial de Líricas Cinéticas 100% en ASCII Multi-Tipografía.
 * --------------------------------------------------------------------------
 *  · Sincronización milimétrica medida directamente sobre los frames MPEG de
 *    "Coldplay - Yellow.mp3" (inicio acústico 2.18 s, crash 13.34 s, Verso 1
 *    35.6 s, Coro 1 91.4 s, Drop 1 108.0 s, Verso 4 135.5 s, Coro 2 174.1 s,
 *    Clímax 196.0 s, "It's true" 217.5 s, Outro acústico 252.2 s).
 *  · Estética de Edit (`referencia.mp4` + `Referencia2.mp4`):
 *      - Bloques apilados palabra por palabra / frase corta al ritmo exacto de
 *        cada sílaba cantada por Chris Martin.
 *      - 100% caracteres ASCII reales (`· . : + * x % # & @ W` + contornos Sobel
 *        `- \ | /`) rasterizados desde `engine.fineAtlas` (cero texto plano).
 *      - Cambio dinámico entre 5 familias tipográficas (`Montserrat` 900 Black,
 *        `Playfair Display` Italic, `Great Vibes` Script, `Cinzel` Roman y
 *        `JetBrains Mono` Display) según la emoción de cada verso/palabra.
 *      - Ubicación editorial mobile/tablet-first en diálogo opuesto con las
 *        flores, mariposas y retratos (cero colisiones visuales).
 */
import { LAYER, LYRICS } from './config.js';
import { clamp, lerpColor, quantize12 } from './engine.js';

const RAD2DEG = 180 / Math.PI;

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

const easeOutBack = (t) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const u = clamp(t, 0, 1) - 1;
  return 1 + c3 * u * u * u + c1 * u * u;
};

/* ======================================================================== */
/*  37 Estrofas Oficiales Sincronizadas al MP3 Real + Coreografía Tipográfica */
/* ======================================================================== */
export const LYRIC_CUES = Object.freeze([
  // --- VERSO 1 (35.6 – 54.4 s · Ojos en firmamento superior → vPos 'bottom' en vertical) ---
  { start: 35.6, end: 38.2, text: 'Look at the stars', side: 'left', vPos: 'bottom', lines: [
    { t: 'LOOK AT',   at: 0.00, f: 'serif',  c: 'ivory', s: 1.00 },
    { t: 'THE STARS', at: 0.85, f: 'roman',  c: 'gold',  s: 1.12 },
  ]},
  { start: 38.4, end: 43.7, text: 'Look how they shine for you', side: 'right', vPos: 'bottom', lines: [
    { t: 'LOOK HOW',  at: 0.00, f: 'sans',   c: 'gold',  s: 1.00 },
    { t: 'THEY',      at: 0.70, f: 'sans',   c: 'ivory', s: 0.96 },
    { t: 'Shine',     at: 1.35, f: 'script', c: 'gold',  s: 1.42 },
    { t: 'FOR YOU',   at: 2.35, f: 'serif',  c: 'ivory', s: 0.98 },
  ]},
  { start: 44.0, end: 49.2, text: 'And everything you do', side: 'left', vPos: 'bottom', lines: [
    { t: 'AND',        at: 0.00, f: 'mono',   c: 'ivory', s: 0.88 },
    { t: 'EVERYTHING', at: 0.55, f: 'sans',   c: 'gold',  s: 0.98 },
    { t: 'you do',     at: 1.75, f: 'script', c: 'ivory', s: 1.34 },
  ]},
  { start: 49.5, end: 54.4, text: 'Yeah, they were all yellow', side: 'right', vPos: 'bottom', lines: [
    { t: 'YEAH, THEY WERE', at: 0.00, f: 'serif',  c: 'ivory', s: 0.86 },
    { t: 'ALL',             at: 0.95, f: 'sans',   c: 'gold',  s: 1.05 },
    { t: 'Yellow',          at: 1.55, f: 'script', c: 'gold',  s: 1.50 },
  ]},

  // --- VERSO 2 (54.9 – 74.1 s · Tulipanes dorados + Su ramo real) ---
  { start: 54.9, end: 57.5, text: 'I came along', side: 'left', vPos: 'top', lines: [
    { t: 'I CAME', at: 0.00, f: 'roman', c: 'ivory', s: 1.02 },
    { t: 'ALONG',  at: 0.80, f: 'sans',  c: 'gold',  s: 1.12 },
  ]},
  { start: 57.7, end: 63.0, text: 'I wrote a song for you', side: 'right', vPos: 'top', lines: [
    { t: 'I WROTE', at: 0.00, f: 'serif',  c: 'ivory', s: 1.00 },
    { t: 'A SONG',  at: 0.85, f: 'sans',   c: 'gold',  s: 1.06 },
    { t: 'for you', at: 1.85, f: 'script', c: 'rose',  s: 1.38 },
  ]},
  { start: 63.3, end: 68.6, text: 'And all the things you do', side: 'left', vPos: 'top', lines: [
    { t: 'AND ALL',    at: 0.00, f: 'sans',  c: 'gold',  s: 1.00 },
    { t: 'THE THINGS', at: 0.90, f: 'roman', c: 'ivory', s: 0.96 },
    { t: 'YOU DO',     at: 1.85, f: 'serif', c: 'gold',  s: 1.06 },
  ]},
  { start: 68.9, end: 74.1, text: 'And it was called Yellow', side: 'right', vPos: 'top', lines: [
    { t: 'AND IT WAS', at: 0.00, f: 'mono',   c: 'ivory', s: 0.86 },
    { t: 'CALLED',     at: 0.85, f: 'sans',   c: 'ivory', s: 1.00 },
    { t: 'Yellow',     at: 1.55, f: 'script', c: 'gold',  s: 1.50 },
  ]},

  // --- VERSO 3 (74.4 – 91.0 s · Lirio Stargazer macro + 4 crisálidas brillantes) ---
  { start: 74.4, end: 79.6, text: 'So then I took my turn', side: 'left', vPos: 'top', lines: [
    { t: 'SO THEN', at: 0.00, f: 'serif', c: 'ivory', s: 0.98 },
    { t: 'I TOOK',  at: 0.90, f: 'sans',  c: 'gold',  s: 1.06 },
    { t: 'MY TURN', at: 1.80, f: 'roman', c: 'ivory', s: 1.00 },
  ]},
  { start: 79.9, end: 85.1, text: 'Oh, what a thing to have done', side: 'right', vPos: 'top', lines: [
    { t: 'OH, WHAT A', at: 0.00, f: 'serif',  c: 'ivory', s: 0.94 },
    { t: 'THING TO',   at: 0.95, f: 'sans',   c: 'gold',  s: 1.02 },
    { t: 'have done',  at: 1.90, f: 'script', c: 'rose',  s: 1.34 },
  ]},
  { start: 85.4, end: 91.0, text: 'And it was all yellow', side: 'left', vPos: 'top', lines: [
    { t: 'AND IT WAS', at: 0.00, f: 'sans',   c: 'ivory', s: 0.94 },
    { t: 'ALL',        at: 0.90, f: 'roman',  c: 'gold',  s: 1.10 },
    { t: 'Yellow',     at: 1.50, f: 'script', c: 'gold',  s: 1.52 },
  ]},

  // --- CORO 1 + DROP ACÚSTICO (91.4 – 113.1 s · Siluetas 1 y 2 → Retrato en cama) ---
  { start: 91.4, end: 96.6, text: 'Your skin, oh yeah, your skin and bones', side: 'left', vPos: 'top', lines: [
    { t: 'YOUR',       at: 0.00, f: 'sans',  c: 'gold',  s: 1.12 },
    { t: 'SKIN',       at: 0.55, f: 'sans',  c: 'gold',  s: 1.12 },
    { t: 'OH YEAH',    at: 2.30, f: 'serif', c: 'ivory', s: 0.92 },
    { t: 'SKIN & BONES', at: 3.30, f: 'sans', c: 'gold', s: 0.92 },
  ]},
  { start: 96.8, end: 102.1, text: 'Turn into something beautiful', side: 'right', vPos: 'top', lines: [
    { t: 'TURN',      at: 0.00, f: 'sans',   c: 'gold',  s: 1.08 },
    { t: 'INTO',      at: 0.85, f: 'sans',   c: 'gold',  s: 1.08 },
    { t: 'SOMETHING', at: 2.15, f: 'roman',  c: 'ivory', s: 0.94 },
    { t: 'Beautiful', at: 3.05, f: 'script', c: 'rose',  s: 1.44 },
  ]},
  { start: 102.4, end: 107.8, text: 'And you know, you know I love you so', side: 'left', vPos: 'top', lines: [
    { t: 'AND YOU KNOW', at: 0.00, f: 'serif',  c: 'ivory', s: 0.92 },
    { t: 'YOU KNOW I',   at: 2.05, f: 'sans',   c: 'gold',  s: 0.98 },
    { t: 'Love you so',  at: 3.05, f: 'script', c: 'gold',  s: 1.42 },
  ]},
  { start: 108.0, end: 113.1, text: 'You know I love you so', side: 'right', vPos: 'top', lines: [
    { t: 'You know', at: 0.15, f: 'serif',  c: 'ivory', s: 1.02 },
    { t: 'I love',   at: 1.15, f: 'script', c: 'rose',  s: 1.42 },
    { t: 'you so',   at: 2.05, f: 'script', c: 'gold',  s: 1.46 },
  ]},

  // --- VERSO 4 (135.5 – 154.5 s · Sonrisas 1 y 2 en viñeta limpia) ---
  { start: 135.5, end: 138.1, text: 'I swam across', side: 'left', vPos: 'top', lines: [
    { t: 'I SWAM', at: 0.00, f: 'roman', c: 'ivory', s: 1.04 },
    { t: 'ACROSS', at: 0.80, f: 'sans',  c: 'gold',  s: 1.12 },
  ]},
  { start: 138.3, end: 143.6, text: 'I jumped across for you', side: 'right', vPos: 'top', lines: [
    { t: 'I JUMPED', at: 0.00, f: 'sans',   c: 'gold',  s: 1.02 },
    { t: 'ACROSS',   at: 0.90, f: 'serif',  c: 'ivory', s: 1.00 },
    { t: 'for you',  at: 1.85, f: 'script', c: 'gold',  s: 1.38 },
  ]},
  { start: 143.8, end: 149.1, text: 'Oh, what a thing to do', side: 'left', vPos: 'top', lines: [
    { t: 'OH, WHAT A', at: 0.00, f: 'serif',  c: 'ivory', s: 0.96 },
    { t: 'THING',      at: 0.95, f: 'sans',   c: 'gold',  s: 1.08 },
    { t: 'to do',      at: 1.80, f: 'script', c: 'ivory', s: 1.34 },
  ]},
  { start: 149.3, end: 154.5, text: "'Cause you were all yellow", side: 'right', vPos: 'top', lines: [
    { t: "'CAUSE YOU", at: 0.00, f: 'sans',   c: 'ivory', s: 0.94 },
    { t: 'WERE ALL',   at: 0.90, f: 'roman',  c: 'gold',  s: 1.00 },
    { t: 'Yellow',     at: 1.65, f: 'script', c: 'gold',  s: 1.50 },
  ]},

  // --- VERSO 5 (154.8 – 173.9 s · Sonrisas 3, 4 y Collage 2×2) ---
  { start: 154.8, end: 157.5, text: 'I drew a line', side: 'left', vPos: 'top', lines: [
    { t: 'I DREW', at: 0.00, f: 'serif', c: 'ivory', s: 1.04 },
    { t: 'A LINE', at: 0.80, f: 'sans',  c: 'gold',  s: 1.12 },
  ]},
  { start: 157.7, end: 163.0, text: 'I drew a line for you', side: 'right', vPos: 'top', lines: [
    { t: 'I DREW',  at: 0.00, f: 'roman',  c: 'ivory', s: 1.00 },
    { t: 'A LINE',  at: 0.90, f: 'sans',   c: 'gold',  s: 1.06 },
    { t: 'for you', at: 1.85, f: 'script', c: 'rose',  s: 1.38 },
  ]},
  { start: 163.2, end: 168.5, text: 'Oh, what a thing to do', side: 'left', vPos: 'top', lines: [
    { t: 'OH, WHAT A',  at: 0.00, f: 'serif', c: 'ivory', s: 0.96 },
    { t: 'THING TO DO', at: 1.05, f: 'sans',  c: 'gold',  s: 1.02 },
  ]},
  { start: 168.7, end: 173.9, text: 'And it was all yellow', side: 'right', vPos: 'top', lines: [
    { t: 'AND IT WAS', at: 0.00, f: 'sans',   c: 'ivory', s: 0.94 },
    { t: 'ALL',        at: 0.85, f: 'roman',  c: 'gold',  s: 1.08 },
    { t: 'Yellow',     at: 1.50, f: 'script', c: 'gold',  s: 1.50 },
  ]},

  // --- CORO 2 + DROP CLÍMAX (174.1 – 195.8 s · Video tierno frunciendo la nariz + Flores blancas) ---
  { start: 174.1, end: 179.4, text: 'And your skin, oh yeah, your skin and bones', side: 'left', vPos: 'top', lines: [
    { t: 'YOUR',         at: 0.00, f: 'sans',  c: 'gold',  s: 1.12 },
    { t: 'SKIN',         at: 0.55, f: 'sans',  c: 'gold',  s: 1.12 },
    { t: 'OH YEAH',      at: 2.30, f: 'serif', c: 'ivory', s: 0.92 },
    { t: 'SKIN & BONES', at: 3.30, f: 'sans',  c: 'gold',  s: 0.92 },
  ]},
  { start: 179.6, end: 185.0, text: 'Turn into something beautiful', side: 'right', vPos: 'top', lines: [
    { t: 'TURN',      at: 0.00, f: 'sans',   c: 'gold',  s: 1.08 },
    { t: 'INTO',      at: 0.85, f: 'sans',   c: 'gold',  s: 1.08 },
    { t: 'SOMETHING', at: 2.15, f: 'roman',  c: 'ivory', s: 0.94 },
    { t: 'Beautiful', at: 3.05, f: 'script', c: 'rose',  s: 1.44 },
  ]},
  { start: 185.2, end: 190.6, text: "And you know, for you I'd bleed myself dry", side: 'left', vPos: 'top', lines: [
    { t: 'AND YOU KNOW', at: 0.00, f: 'serif', c: 'ivory', s: 0.90 },
    { t: 'FOR YOU',      at: 1.95, f: 'sans',  c: 'gold',  s: 1.04 },
    { t: "I'D BLEED",    at: 2.75, f: 'sans',  c: 'gold',  s: 1.04 },
    { t: 'MYSELF DRY',   at: 3.55, f: 'roman', c: 'rose',  s: 0.96 },
  ]},
  { start: 190.8, end: 195.8, text: "For you I'd bleed myself dry", side: 'right', vPos: 'top', lines: [
    { t: 'FOR YOU',    at: 0.15, f: 'sans',   c: 'gold',  s: 1.08 },
    { t: "I'D BLEED",  at: 1.10, f: 'serif',  c: 'ivory', s: 1.04 },
    { t: 'myself dry', at: 2.05, f: 'script', c: 'gold',  s: 1.44 },
  ]},

  // --- REFRAIN ÉPICO (217.5 – 251.9 s · Fiel a referencia.mp4 00:44–00:58!) ---
  { start: 217.5, end: 220.5, text: "It's true", side: 'right', vPos: 'top', lines: [
    { t: "IT'S", at: 0.00, f: 'sans', c: 'gold', s: 1.28 },
    { t: 'TRUE', at: 0.65, f: 'sans', c: 'gold', s: 1.28 },
  ]},
  { start: 220.8, end: 226.0, text: 'Look how they shine for you', side: 'left', vPos: 'top', lines: [
    { t: 'LOOK',     at: 0.00, f: 'sans',  c: 'gold',  s: 1.06 },
    { t: 'HOW THEY', at: 0.65, f: 'sans',  c: 'gold',  s: 1.06 },
    { t: 'SHINE',    at: 1.40, f: 'sans',  c: 'gold',  s: 1.12 },
    { t: 'FOR YOU',  at: 2.20, f: 'serif', c: 'ivory', s: 1.00 },
  ]},
  { start: 226.3, end: 231.5, text: 'Look how they shine for you', side: 'right', vPos: 'top', lines: [
    { t: 'Look how',   at: 0.00, f: 'serif',  c: 'ivory', s: 1.02 },
    { t: 'they shine', at: 0.90, f: 'script', c: 'gold',  s: 1.44 },
    { t: 'FOR YOU',    at: 2.10, f: 'roman',  c: 'gold',  s: 1.04 },
  ]},
  { start: 231.8, end: 237.0, text: 'Look how they shine for...', side: 'left', vPos: 'top', lines: [
    { t: 'LOOK',       at: 0.00, f: 'sans',   c: 'gold',  s: 1.06 },
    { t: 'HOW THEY',   at: 0.70, f: 'serif',  c: 'ivory', s: 0.98 },
    { t: 'Shine for…', at: 1.60, f: 'script', c: 'rose',  s: 1.42 },
  ]},
  { start: 237.3, end: 242.5, text: 'Look how they shine for you', side: 'right', vPos: 'top', lines: [
    { t: 'LOOK HOW',   at: 0.00, f: 'roman',  c: 'gold',  s: 1.02 },
    { t: 'THEY SHINE', at: 0.90, f: 'sans',   c: 'gold',  s: 1.06 },
    { t: 'for you',    at: 2.00, f: 'script', c: 'ivory', s: 1.40 },
  ]},
  { start: 242.8, end: 248.0, text: 'Look how they shine for you', side: 'left', vPos: 'top', lines: [
    { t: 'LOOK',     at: 0.00, f: 'sans', c: 'gold', s: 1.08 },
    { t: 'HOW THEY', at: 0.65, f: 'sans', c: 'gold', s: 1.08 },
    { t: 'SHINE',    at: 1.40, f: 'sans', c: 'gold', s: 1.12 },
    { t: 'FOR YOU',  at: 2.20, f: 'sans', c: 'gold', s: 1.08 },
  ]},
  { start: 248.3, end: 251.9, text: 'Look how they shine', side: 'right', vPos: 'top', lines: [
    { t: 'Look how',   at: 0.00, f: 'serif',  c: 'ivory', s: 1.04 },
    { t: 'they shine', at: 0.95, f: 'script', c: 'gold',  s: 1.44 },
  ]},

  // --- OUTRO ACÚSTICO ÍNTIMO (252.2 – 266.8 s → Firma "Flor Angelina") ---
  { start: 252.2, end: 255.2, text: 'Look at the stars', side: 'left', vPos: 'top', lines: [
    { t: 'Look at',   at: 0.00, f: 'serif',  c: 'ivory', s: 1.02 },
    { t: 'the stars', at: 0.90, f: 'script', c: 'gold',  s: 1.38 },
  ]},
  { start: 255.4, end: 260.8, text: 'Look how they shine for you', side: 'right', vPos: 'top', lines: [
    { t: 'Look how',   at: 0.00, f: 'serif',  c: 'ivory', s: 0.98 },
    { t: 'they shine', at: 0.95, f: 'script', c: 'gold',  s: 1.38 },
    { t: 'for you',    at: 2.15, f: 'serif',  c: 'ivory', s: 0.96 },
  ]},
  { start: 261.2, end: 266.8, text: 'And all the things that you do', side: 'center', vPos: 'top', lines: [
    { t: 'And all the things', at: 0.00, f: 'serif',  c: 'ivory', s: 0.88 },
    { t: 'that you do',        at: 1.45, f: 'script', c: 'gold',  s: 1.32 },
  ]},
]);

/* ======================================================================== */
/*  LyricsEngine                                                            */
/* ======================================================================== */
export class LyricsEngine {
  /** @param {import('./engine.js').AsciiEngine} engine */
  constructor(engine) {
    this.engine = engine;
    this.alphaMul = 1.0;
    this.activeText = '';

    const rampStr = LYRICS.ramp;
    this.rampLen = rampStr.length;
    this.rampGlyphs = new Int32Array(this.rampLen);
    this.rampGlyphs[0] = 0;
    for (let i = 1; i < this.rampLen; i++) {
      this.rampGlyphs[i] = engine.fineGlyph(rampStr[i]);
    }
    const eg = LYRICS.edgeGlyphs;
    this.edgeGlyphs = new Int32Array([
      engine.fineGlyph(eg[0]),
      engine.fineGlyph(eg[1]),
      engine.fineGlyph(eg[2]),
      engine.fineGlyph(eg[3]),
    ]);

    const surf = createSurface(256, 64, true);
    this._measureCanvas = surf.canvas;
    this._measureCtx = surf.ctx;
    this._covBuf = new Float32Array(32768);

    // Caché LRU de líneas tipográficas ya horneadas en caracteres ASCII de `fineAtlas`
    this._cache = new Map();
    this._maxCache = 28;
    this._gridEpoch = 0;
  }

  reset() {
    this.activeText = '';
    this.alphaMul = 1.0;
  }

  onResize() {
    this._gridEpoch++;
    this._cache.clear();
  }

  _resolvePalette(tone) {
    if (tone === 'rose') return { core: 0xfff0f5, mid: LYRICS.roseAccent, rim: 0xc2185b };
    if (tone === 'ivory') return { core: 0xffffff, mid: LYRICS.ivoryColor, rim: 0xcfc2a5 };
    return { core: 0xfffde7, mid: LYRICS.goldColor, rim: 0xe68a00 };
  }

  /**
   * Rasteriza una línea tipográfica (`text`, `fontKey`, `scaleMul`) en celdas
   * Micro-ASCII reales (`fineAtlas` + contornos Sobel `- \ | /`) y la guarda en LRU.
   */
  _getBakedAsciiLine(text, fontKey, tone, scaleMul, maxWidthCss) {
    const e = this.engine;
    const isPortrait = e.viewW / Math.max(1, e.viewH) < 1.05;
    const basePx = isPortrait
      ? clamp(e.viewW * 0.088, 28, 52)
      : clamp(Math.min(e.viewW * 0.044, e.viewH * 0.072), 34, 68);
    const targetPx = Math.round(basePx * (scaleMul || 1.0));
    const key = `${this._gridEpoch}|${fontKey}|${tone}|${targetPx}|${Math.round(maxWidthCss / 16)}|${text}`;

    let hit = this._cache.get(key);
    if (hit) {
      // Renueva posición LRU
      this._cache.delete(key);
      this._cache.set(key, hit);
      return hit;
    }

    const template = LYRICS.fonts[fontKey] || LYRICS.fonts.sans;
    const mctx = this._measureCtx;
    let fontPx = targetPx;
    mctx.font = template.replace('{px}', String(fontPx));
    let measuredW = Math.ceil(mctx.measureText(text).width) + Math.ceil(fontPx * 0.35);

    if (measuredW > maxWidthCss && measuredW > 20) {
      fontPx = Math.max(18, Math.floor(fontPx * (maxWidthCss / measuredW)));
      mctx.font = template.replace('{px}', String(fontPx));
      measuredW = Math.ceil(mctx.measureText(text).width) + Math.ceil(fontPx * 0.35);
    }

    const padX = Math.ceil(fontPx * 0.22);
    const padY = Math.ceil(fontPx * 0.28);
    const cssW = Math.max(24, measuredW + padX * 2);
    const cssH = Math.max(20, Math.ceil(fontPx * (fontKey === 'script' ? 1.48 : 1.24)) + padY);

    // Muestrea a resolución de sub-celda física para que cada glifo ASCII forme los trazos reales de la fuente!
    const density = 1.15;
    const tw = clamp(Math.round((cssW * density) / e.fineCellW), 12, 320);
    const th = clamp(Math.round((cssH * density) / e.fineCellH), 8, 96);

    // Supermuestreo 2× por micro-celda para cobertura anti-alias sedosa
    const ssX = 2, ssY = 2;
    const bw = tw * ssX, bh = th * ssY;
    if (this._measureCanvas.width < bw) this._measureCanvas.width = bw;
    if (this._measureCanvas.height < bh) this._measureCanvas.height = bh;

    mctx.save();
    mctx.setTransform(1, 0, 0, 1, 0, 0);
    mctx.clearRect(0, 0, bw, bh);
    mctx.scale( bw / cssW, bh / cssH );
    mctx.font = template.replace('{px}', String(fontPx));
    mctx.textAlign = 'center';
    mctx.textBaseline = 'middle';
    mctx.fillStyle = '#ffffff';
    mctx.strokeStyle = '#ffffff';
    mctx.lineJoin = 'round';
    mctx.lineWidth = Math.max(0.8, fontPx * (fontKey === 'script' ? 0.032 : 0.015));
    mctx.strokeText(text, cssW * 0.5, cssH * 0.52);
    mctx.fillText(text, cssW * 0.5, cssH * 0.52);
    mctx.restore();

    const imgData = mctx.getImageData(0, 0, bw, bh).data;
    const n = tw * th;
    if (this._covBuf.length < n) this._covBuf = new Float32Array(n * 2);
    const cov = this._covBuf;
    const invSample = 1 / (ssX * ssY * 255);

    for (let cy = 0; cy < th; cy++) {
      const py0 = cy * ssY;
      for (let cx = 0; cx < tw; cx++) {
        const px0 = cx * ssX;
        let sum = 0;
        for (let dy = 0; dy < ssY; dy++) {
          let p = ((py0 + dy) * bw + px0) * 4 + 3;
          for (let dx = 0; dx < ssX; dx++, p += 4) sum += imgData[p];
        }
        cov[cy * tw + cx] = sum * invSample;
      }
    }

    const sw = e.subCwd, sh = e.subChd;
    const pw = tw * sw, ph = th * sh;
    const asciiSurf = createSurface(pw, ph, false);
    const actx = asciiSurf.ctx;
    actx.imageSmoothingEnabled = false;

    const pal = this._resolvePalette(tone);
    const A = e.fineAtlas;
    const aImg = A.canvas;
    const fGlyphs = e.fineGlyphs;
    const ramp = this.rampGlyphs, rampLen = this.rampLen;
    const edgeG = this.edgeGlyphs;
    const wMax = tw - 1, hMax = th - 1;

    let activeCells = 0;
    let lastAlpha = 1;

    for (let y = 0; y < th; y++) {
      const ym = (y > 0 ? y - 1 : 0) * tw;
      const yc = y * tw;
      const yp = (y < hMax ? y + 1 : hMax) * tw;
      const dy = y * sh;

      for (let x = 0; x < tw; x++) {
        const i = yc + x;
        const a = cov[i];
        if (a < 0.12) continue;

        const xm = x > 0 ? x - 1 : 0;
        const xp = x < wMax ? x + 1 : wMax;
        const gx = (cov[ym + xp] + 2 * cov[yc + xp] + cov[yp + xp]) -
                   (cov[ym + xm] + 2 * cov[yc + xm] + cov[yp + xm]);
        const gy = (cov[yp + xm] + 2 * cov[yp + x] + cov[yp + xp]) -
                   (cov[ym + xm] + 2 * cov[ym + x] + cov[ym + xp]);
        const mag = Math.hypot(gx, gy) * 0.25;

        let glyph = 0;
        // Contorno exterior nítido con trazos angulares Sobel (- \ | /), interior denso con @ # & % *
        if (a < 0.62 && mag > 0.24) {
          const ang = ((Math.atan2(gy, gx) * RAD2DEG + 90) % 180 + 180) % 180;
          const eIdx = (((ang + 22.5) % 180) / 45) | 0;
          glyph = edgeG[eIdx & 3];
        } else {
          const rIdx = clamp(Math.round(Math.pow(a, 0.75) * (rampLen - 1)), 2, rampLen - 1);
          glyph = ramp[rIdx];
        }

        const col = a > 0.78
          ? lerpColor(pal.mid, pal.core, (a - 0.78) / 0.22)
          : lerpColor(pal.rim, pal.mid, clamp((a - 0.12) / 0.66, 0, 1));

        const qa = a >= 0.55 ? 1 : 0.72;
        if (qa !== lastAlpha) { actx.globalAlpha = qa; lastAlpha = qa; }

        const slot = A.slot(glyph, fGlyphs[glyph], quantize12(col));
        actx.drawImage(aImg, A.slotX[slot], A.slotY[slot], sw, sh, x * sw, dy, sw, sh);
        activeCells++;
      }
    }
    actx.globalAlpha = 1;

    const blW = Math.max(12, pw >> 2), blH = Math.max(8, ph >> 2);
    const bloomSurf = createSurface(blW, blH, false);
    const bctx = bloomSurf.ctx;
    bctx.imageSmoothingEnabled = true;
    if ('filter' in bctx) bctx.filter = 'blur(2.5px)';
    bctx.drawImage(asciiSurf.canvas, 0, 0, blW, blH);
    if ('filter' in bctx) bctx.filter = 'none';

    hit = {
      canvas: asciiSurf.canvas,
      bloom: bloomSurf.canvas,
      cssW,
      cssH: Math.round(cssH * 0.84), // interlineado compacto estilo TikTok edit
      rawCssH: cssH,
      activeCells,
    };

    if (this._cache.size >= this._maxCache) {
      const oldest = this._cache.keys().next().value;
      this._cache.delete(oldest);
    }
    this._cache.set(key, hit);
    return hit;
  }

  render(rc) {
    const e = this.engine;
    if (e.fineCount === 0 || this.alphaMul <= 0.005) return;

    const f = rc.frame;
    const t = f.time;
    const exitDur = LYRICS.exitDuration;
    let currentLine = '';

    for (let c = 0; c < LYRIC_CUES.length; c++) {
      const cue = LYRIC_CUES[c];
      if (t < cue.start || t >= cue.end + exitDur) continue;
      if (t < cue.end) currentLine = cue.text;
      this._renderCueBlock(cue, t, f);
    }
    this.activeText = currentLine;
  }

  _renderCueBlock(cue, t, f) {
    const e = this.engine;
    const vw = e.viewW, vh = e.viewH, dpr = e.dpr;
    const isPortrait = vw / Math.max(1, vh) < 1.05;

    const maxWidthCss = isPortrait ? vw * 0.84 : vw * 0.41;
    const lines = cue.lines;
    const nLines = lines.length;

    // 1) Prepara cada renglón del bloque y calcula altura total apilada
    let totalH = 0;
    const baked = new Array(nLines);
    for (let i = 0; i < nLines; i++) {
      const ln = lines[i];
      const b = this._getBakedAsciiLine(ln.t, ln.f, ln.c, ln.s, maxWidthCss);
      baked[i] = b;
      totalH += b.cssH;
    }

    // 2) Ancla espacial editorial (móvil/tablet vertical vs escritorio/tablet horizontal)
    let anchorMode = 'left'; // 'left' | 'right' | 'center'
    let anchorXCss = vw * 0.08;
    let centerYCss = vh * 0.48;

    if (isPortrait) {
      centerYCss = cue.vPos === 'bottom' ? vh * 0.72 : vh * 0.21;
      if (cue.side === 'center') {
        anchorMode = 'center';
        anchorXCss = vw * 0.50;
      } else if (cue.side === 'right') {
        anchorMode = 'right';
        anchorXCss = vw * 0.92;
      } else {
        anchorMode = 'left';
        anchorXCss = vw * 0.08;
      }
    } else {
      if (cue.side === 'center') {
        anchorMode = 'center';
        anchorXCss = vw * 0.50;
        centerYCss = vh * 0.24;
      } else if (cue.side === 'right') {
        // Columna derecha alineada a la izquierda dentro del hemisferio derecho (idéntico a referencia.mp4!)
        anchorMode = 'left';
        anchorXCss = vw * 0.54;
        centerYCss = vh * 0.48;
      } else {
        anchorMode = 'left';
        anchorXCss = vw * 0.07;
        centerYCss = vh * 0.48;
      }
    }

    const elapsed = t - cue.start;
    const exitProg = t > cue.end ? clamp((t - cue.end) / LYRICS.exitDuration, 0, 1) : 0;
    const blockFade = (1 - exitProg) * (1 - exitProg) * this.alphaMul;
    const exitLiftCss = exitProg * exitProg * 18;

    let curYCss = centerYCss - totalH * 0.5 - exitLiftCss;

    for (let i = 0; i < nLines; i++) {
      const ln = lines[i];
      const b = baked[i];
      const wordElapsed = elapsed - ln.at;
      if (wordElapsed < 0) {
        curYCss += b.cssH;
        continue;
      }

      // Golpe cinético palabra por palabra al estilo Edit (pop elástico + destello dorado)
      const popT = clamp(wordElapsed / LYRICS.popDuration, 0, 1);
      const popScale = popT < 1 ? (0.86 + 0.14 * easeOutBack(popT)) : (1 + f.beatPulse * 0.018);
      const popAlpha = clamp(wordElapsed / 0.09, 0, 1) * blockFade;
      const slideYCss = (1 - popT) * 10;

      const drawWCss = b.cssW * popScale;
      const drawHCss = b.rawCssH * popScale;

      let xCss;
      if (anchorMode === 'center') xCss = anchorXCss - drawWCss * 0.5;
      else if (anchorMode === 'right') xCss = anchorXCss - drawWCss;
      else xCss = anchorXCss;

      const yCss = curYCss + (b.cssH - drawHCss) * 0.5 + slideYCss;
      const isGoldScript = ln.f === 'script' || ln.c === 'gold';
      const flash = (1 - popT) * 0.45;
      const bloomAlpha = popAlpha * ((isGoldScript ? 0.36 : 0.20) + flash + f.mids * 0.14);

      e.queueLayerQuad(
        LAYER.LYRICS,
        b.canvas,
        b.bloom,
        xCss * dpr,
        yCss * dpr,
        drawWCss * dpr,
        drawHCss * dpr,
        popAlpha,
        bloomAlpha,
        b.activeCells
      );

      curYCss += b.cssH;
    }
  }
}
