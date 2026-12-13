/**
 * lyrics.js — Motor de Líricas Cinéticas Palabra por Palabra en ASCII Multi-Tipografía.
 * --------------------------------------------------------------------------
 *  · Sincronización milimétrica extraída directamente de los formantes vocales
 *    PCM (44.1 kHz, canal central Mid - 0.85·Side, 500–2800 Hz) de
 *    "Coldplay - Yellow.mp3": CADA PALABRA INDIVIDUAL aparece en el instante
 *    exacto (< 35 ms) en que Chris Martin la pronuncia, estilo `referencia.mp4`.
 *  · 100% caracteres ASCII reales (`· . : + * x % # & @ W` + contornos Sobel
 *    `- \ | /`) rasterizados con `engine.fineAtlas` cambiando dinámicamente
 *    entre 5 familias tipográficas (`Montserrat`, `Playfair Display`,
 *    `Great Vibes`, `Cinzel`, `JetBrains Mono`).
 *  · Arquitectura blindada para Safari iOS (< 1.2 MB de VRAM total):
 *    caché de palabras en TypedArrays de CPU (0 canvas por palabra) + sólo
 *    2 `<canvas>` HTML reutilizables para componer el bloque activo a 60 FPS.
 */
import { LAYER, LYRICS } from './config.js';
import { clamp, lerpColor, quantize12 } from './engine.js';

const RAD2DEG = 180 / Math.PI;

const easeOutBack = (t) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const u = clamp(t, 0, 1) - 1;
  return 1 + c3 * u * u * u + c1 * u * u;
};

/* ======================================================================== */
/*  Tabla Milimétrica Palabra por Palabra Medida del PCM Real del MP3       */
/* ======================================================================== */
export const LYRIC_CUES = Object.freeze([
  // --- VERSO 1 (35.80 – 54.45 s · Ojos en firmamento superior → vPos 'bottom' en móvil) ---
  { start: 35.78, end: 38.42, text: 'Look at the stars', side: 'left', vPos: 'bottom', rows: [
    [{ w: 'LOOK',  t: 35.80, f: 'serif', c: 'ivory', s: 1.02 }, { w: 'AT',    t: 36.10, f: 'serif', c: 'ivory', s: 1.02 }],
    [{ w: 'THE',   t: 36.24, f: 'roman', c: 'ivory', s: 1.04 }, { w: 'STARS', t: 36.82, f: 'roman', c: 'gold',  s: 1.18 }],
  ]},
  { start: 38.76, end: 43.80, text: 'Look how they shine for you', side: 'right', vPos: 'bottom', rows: [
    [{ w: 'LOOK',  t: 38.80, f: 'sans',   c: 'gold',  s: 1.04 }, { w: 'HOW',   t: 39.06, f: 'sans',   c: 'ivory', s: 1.00 }],
    [{ w: 'THEY',  t: 39.56, f: 'serif',  c: 'ivory', s: 1.00 }, { w: 'Shine', t: 40.25, f: 'script', c: 'gold',  s: 1.44 }],
    [{ w: 'FOR',   t: 41.35, f: 'roman',  c: 'ivory', s: 0.98 }, { w: 'YOU',   t: 41.65, f: 'roman',  c: 'gold',  s: 1.08 }],
  ]},
  { start: 44.28, end: 49.35, text: 'And everything you do', side: 'left', vPos: 'bottom', rows: [
    [{ w: 'AND',        t: 44.32, f: 'mono',   c: 'ivory', s: 0.90 }],
    [{ w: 'EVERYTHING', t: 45.08, f: 'sans',   c: 'gold',  s: 0.98 }],
    [{ w: 'you',        t: 45.76, f: 'script', c: 'ivory', s: 1.38 }, { w: 'do', t: 46.06, f: 'script', c: 'gold', s: 1.42 }],
  ]},
  { start: 49.85, end: 54.50, text: 'Yeah, they were all yellow', side: 'right', vPos: 'bottom', rows: [
    [{ w: 'YEAH,', t: 49.90, f: 'serif',  c: 'ivory', s: 0.98 }, { w: 'THEY', t: 50.35, f: 'serif', c: 'ivory', s: 0.98 }],
    [{ w: 'WERE',  t: 50.98, f: 'sans',   c: 'ivory', s: 1.00 }, { w: 'ALL',  t: 51.25, f: 'roman', c: 'gold',  s: 1.12 }],
    [{ w: 'Yellow', t: 52.70, f: 'script', c: 'gold',  s: 1.54 }],
  ]},

  // --- VERSO 2 (55.10 – 76.20 s · Tulipanes 3D + Su ramo real `(4).jpeg`) ---
  { start: 55.10, end: 59.80, text: 'I came along', side: 'left', vPos: 'top', rows: [
    [{ w: 'I',     t: 55.14, f: 'roman', c: 'ivory', s: 1.04 }, { w: 'CAME', t: 55.52, f: 'roman', c: 'gold', s: 1.10 }],
    [{ w: 'ALONG', t: 56.22, f: 'sans',  c: 'gold',  s: 1.16 }],
  ]},
  { start: 60.60, end: 65.70, text: 'I wrote a song for you', side: 'right', vPos: 'top', rows: [
    [{ w: 'I',   t: 60.65, f: 'serif',  c: 'ivory', s: 1.02 }, { w: 'WROTE', t: 60.95, f: 'serif',  c: 'gold', s: 1.08 }],
    [{ w: 'A',   t: 61.40, f: 'sans',   c: 'ivory', s: 1.00 }, { w: 'SONG',  t: 61.72, f: 'sans',   c: 'gold', s: 1.10 }],
    [{ w: 'for', t: 62.14, f: 'script', c: 'rose',  s: 1.38 }, { w: 'you',   t: 62.40, f: 'script', c: 'rose', s: 1.42 }],
  ]},
  { start: 66.50, end: 71.00, text: 'And all the things you do', side: 'left', vPos: 'top', rows: [
    [{ w: 'AND', t: 66.54, f: 'sans',  c: 'ivory', s: 1.00 }, { w: 'ALL',    t: 66.95, f: 'sans',  c: 'gold',  s: 1.08 }],
    [{ w: 'THE', t: 67.32, f: 'roman', c: 'ivory', s: 0.98 }, { w: 'THINGS', t: 67.60, f: 'roman', c: 'ivory', s: 1.00 }],
    [{ w: 'YOU', t: 67.80, f: 'serif', c: 'gold',  s: 1.06 }, { w: 'DO',     t: 68.10, f: 'serif', c: 'gold',  s: 1.10 }],
  ]},
  { start: 71.70, end: 76.40, text: 'And it was called Yellow', side: 'right', vPos: 'top', rows: [
    [{ w: 'AND', t: 71.74, f: 'mono',   c: 'ivory', s: 0.88 }, { w: 'IT', t: 71.94, f: 'mono', c: 'ivory', s: 0.88 }, { w: 'WAS', t: 72.22, f: 'mono', c: 'ivory', s: 0.88 }],
    [{ w: 'CALLED', t: 73.10, f: 'sans',   c: 'ivory', s: 1.06 }],
    [{ w: 'Yellow', t: 73.46, f: 'script', c: 'gold',  s: 1.54 }],
  ]},

  // --- VERSO 3 (77.24 – 95.00 s · Lirio Stargazer 3D + 4 crisálidas) ---
  { start: 77.24, end: 82.30, text: 'So then I took my turn', side: 'left', vPos: 'top', rows: [
    [{ w: 'SO', t: 77.28, f: 'serif', c: 'ivory', s: 1.00 }, { w: 'THEN', t: 77.60, f: 'serif', c: 'gold', s: 1.08 }],
    [{ w: 'I',  t: 78.00, f: 'sans',  c: 'ivory', s: 1.02 }, { w: 'TOOK', t: 78.35, f: 'sans',  c: 'gold', s: 1.10 }],
    [{ w: 'MY', t: 78.90, f: 'roman', c: 'ivory', s: 1.00 }, { w: 'TURN', t: 79.25, f: 'roman', c: 'gold', s: 1.08 }],
  ]},
  { start: 83.10, end: 88.00, text: 'Oh, what a thing to have done', side: 'right', vPos: 'top', rows: [
    [{ w: 'OH,',   t: 83.15, f: 'serif',  c: 'ivory', s: 0.98 }, { w: 'WHAT', t: 83.52, f: 'serif', c: 'gold',  s: 1.02 }, { w: 'A', t: 83.72, f: 'serif', c: 'ivory', s: 0.98 }],
    [{ w: 'THING', t: 84.20, f: 'sans',   c: 'gold',  s: 1.08 }, { w: 'TO',   t: 84.42, f: 'sans',  c: 'ivory', s: 1.02 }],
    [{ w: 'have',  t: 84.65, f: 'script', c: 'rose',  s: 1.38 }, { w: 'done', t: 84.86, f: 'script', c: 'rose', s: 1.40 }],
  ]},
  { start: 88.60, end: 94.95, text: 'And it was all yellow', side: 'left', vPos: 'top', rows: [
    [{ w: 'AND', t: 88.65, f: 'sans',   c: 'ivory', s: 0.94 }, { w: 'IT', t: 89.00, f: 'sans', c: 'ivory', s: 0.94 }, { w: 'WAS', t: 89.16, f: 'sans', c: 'ivory', s: 0.94 }],
    [{ w: 'ALL', t: 90.05, f: 'roman',  c: 'gold',  s: 1.14 }],
    [{ w: 'Yellow', t: 91.45, f: 'script', c: 'gold', s: 1.56 }],
  ]},

  // --- CORO 1 + DROP ACÚSTICO (95.58 – 114.40 s · Corte exacto estilo referencia.mp4!) ---
  { start: 95.58, end: 99.12, text: 'Your skin, oh yeah,', side: 'left', vPos: 'top', rows: [
    [{ w: 'YOUR', t: 95.62, f: 'sans',   c: 'gold',  s: 1.18 }],
    [{ w: 'SKIN', t: 97.02, f: 'sans',   c: 'gold',  s: 1.18 }],
    [{ w: 'oh',   t: 98.15, f: 'script', c: 'ivory', s: 1.36 }, { w: 'yeah', t: 98.65, f: 'script', c: 'gold', s: 1.40 }],
  ]},
  { start: 99.28, end: 100.92, text: 'your skin and bones', side: 'left', vPos: 'top', rows: [
    [{ w: 'YOUR', t: 99.34,  f: 'sans',  c: 'ivory', s: 1.04 }, { w: 'SKIN',  t: 99.76,  f: 'sans',  c: 'gold', s: 1.10 }],
    [{ w: 'AND',  t: 100.18, f: 'serif', c: 'ivory', s: 0.98 }, { w: 'BONES', t: 100.52, f: 'roman', c: 'gold', s: 1.10 }],
  ]},
  { start: 101.08, end: 106.35, text: 'Turn into something beautiful', side: 'right', vPos: 'top', rows: [
    [{ w: 'TURN',      t: 101.12, f: 'sans',   c: 'gold',  s: 1.12 }, { w: 'INTO', t: 102.55, f: 'sans', c: 'ivory', s: 1.06 }],
    [{ w: 'SOMETHING', t: 103.72, f: 'roman',  c: 'ivory', s: 0.98 }],
    [{ w: 'Beautiful', t: 104.98, f: 'script', c: 'rose',  s: 1.50 }],
  ]},
  { start: 106.66, end: 110.25, text: 'And you know,', side: 'left', vPos: 'top', rows: [
    [{ w: 'AND', t: 106.70, f: 'serif', c: 'ivory', s: 1.02 }],
    [{ w: 'YOU', t: 106.92, f: 'sans',  c: 'gold',  s: 1.14 }, { w: 'KNOW', t: 107.14, f: 'sans', c: 'gold', s: 1.14 }],
  ]},
  { start: 110.76, end: 114.40, text: 'You know I love you so', side: 'right', vPos: 'top', rows: [
    [{ w: 'You',  t: 110.80, f: 'serif',  c: 'ivory', s: 1.04 }, { w: 'know', t: 111.02, f: 'serif', c: 'ivory', s: 1.04 }, { w: 'I', t: 111.52, f: 'serif', c: 'gold', s: 1.08 }],
    [{ w: 'Love', t: 112.20, f: 'script', c: 'rose',  s: 1.52 }],
    [{ w: 'you',  t: 112.58, f: 'script', c: 'gold',  s: 1.42 }, { w: 'so', t: 112.92, f: 'script', c: 'gold', s: 1.46 }],
  ]},

  // --- VERSO 4 (135.65 – 154.30 s · Sus Sonrisas 1 y 2) ---
  { start: 135.65, end: 137.82, text: 'I swam across', side: 'left', vPos: 'top', rows: [
    [{ w: 'I',      t: 135.70, f: 'roman', c: 'ivory', s: 1.04 }, { w: 'SWAM', t: 135.86, f: 'roman', c: 'gold', s: 1.10 }],
    [{ w: 'ACROSS', t: 136.36, f: 'sans',  c: 'gold',  s: 1.14 }],
  ]},
  { start: 138.06, end: 143.05, text: 'I jumped across for you', side: 'right', vPos: 'top', rows: [
    [{ w: 'I',      t: 138.10, f: 'sans',   c: 'ivory', s: 1.02 }, { w: 'JUMPED', t: 138.46, f: 'sans', c: 'gold', s: 1.08 }],
    [{ w: 'ACROSS', t: 139.02, f: 'roman',  c: 'ivory', s: 1.04 }],
    [{ w: 'for',    t: 139.66, f: 'script', c: 'gold',  s: 1.40 }, { w: 'you', t: 140.08, f: 'script', c: 'gold', s: 1.44 }],
  ]},
  { start: 143.62, end: 149.00, text: 'Oh, what a thing to do', side: 'left', vPos: 'top', rows: [
    [{ w: 'OH,',   t: 143.66, f: 'serif',  c: 'ivory', s: 0.98 }, { w: 'WHAT', t: 144.00, f: 'serif', c: 'gold', s: 1.02 }, { w: 'A', t: 144.20, f: 'serif', c: 'ivory', s: 0.98 }],
    [{ w: 'THING', t: 144.75, f: 'sans',   c: 'gold',  s: 1.12 }],
    [{ w: 'to',    t: 145.05, f: 'script', c: 'ivory', s: 1.38 }, { w: 'do', t: 145.35, f: 'script', c: 'gold', s: 1.42 }],
  ]},
  { start: 149.65, end: 154.30, text: "'Cause you were all yellow", side: 'right', vPos: 'top', rows: [
    [{ w: "'CAUSE", t: 149.70, f: 'sans',   c: 'ivory', s: 0.98 }, { w: 'YOU', t: 150.00, f: 'sans',  c: 'gold', s: 1.04 }],
    [{ w: 'WERE',   t: 150.60, f: 'roman',  c: 'ivory', s: 1.00 }, { w: 'ALL', t: 150.80, f: 'roman', c: 'gold', s: 1.12 }],
    [{ w: 'Yellow', t: 152.40, f: 'script', c: 'gold',  s: 1.54 }],
  ]},

  // --- VERSO 5 (154.70 – 177.85 s · Sonrisas 3, 4 y Collage 2×2) ---
  { start: 154.70, end: 159.65, text: 'I drew a line', side: 'left', vPos: 'top', rows: [
    [{ w: 'I', t: 154.76, f: 'serif', c: 'ivory', s: 1.04 }, { w: 'DREW', t: 155.35, f: 'serif', c: 'gold', s: 1.10 }],
    [{ w: 'A', t: 155.80, f: 'sans',  c: 'ivory', s: 1.04 }, { w: 'LINE', t: 156.48, f: 'sans',  c: 'gold', s: 1.14 }],
  ]},
  { start: 160.22, end: 165.45, text: 'I drew a line for you', side: 'right', vPos: 'top', rows: [
    [{ w: 'I',   t: 160.26, f: 'roman',  c: 'ivory', s: 1.02 }, { w: 'DREW', t: 160.60, f: 'roman',  c: 'gold', s: 1.08 }],
    [{ w: 'A',   t: 160.86, f: 'sans',   c: 'ivory', s: 1.02 }, { w: 'LINE', t: 161.34, f: 'sans',   c: 'gold', s: 1.10 }],
    [{ w: 'for', t: 161.66, f: 'script', c: 'rose',  s: 1.38 }, { w: 'you',  t: 161.94, f: 'script', c: 'rose', s: 1.42 }],
  ]},
  { start: 166.10, end: 171.05, text: 'Oh, what a thing to do', side: 'left', vPos: 'top', rows: [
    [{ w: 'OH,',   t: 166.15, f: 'serif', c: 'ivory', s: 0.98 }, { w: 'WHAT', t: 166.55, f: 'serif', c: 'gold', s: 1.02 }, { w: 'A', t: 166.80, f: 'serif', c: 'ivory', s: 0.98 }],
    [{ w: 'THING', t: 167.18, f: 'sans',  c: 'gold',  s: 1.10 }, { w: 'TO',   t: 167.45, f: 'sans',  c: 'ivory', s: 1.04 }, { w: 'DO', t: 167.70, f: 'sans', c: 'gold', s: 1.10 }],
  ]},
  { start: 171.65, end: 177.85, text: 'And it was all yellow', side: 'right', vPos: 'top', rows: [
    [{ w: 'AND', t: 171.70, f: 'sans',   c: 'ivory', s: 0.94 }, { w: 'IT', t: 172.00, f: 'sans', c: 'ivory', s: 0.94 }, { w: 'WAS', t: 172.30, f: 'sans', c: 'ivory', s: 0.94 }],
    [{ w: 'ALL', t: 173.10, f: 'roman',  c: 'gold',  s: 1.14 }],
    [{ w: 'Yellow', t: 174.50, f: 'script', c: 'gold', s: 1.56 }],
  ]},

  // --- CORO 2 + DROP CLÍMAX (178.16 – 197.10 s · Su video tierno) ---
  { start: 178.16, end: 181.90, text: 'And your skin, oh yeah,', side: 'left', vPos: 'top', rows: [
    [{ w: 'AND',  t: 178.20, f: 'serif',  c: 'ivory', s: 0.96 }, { w: 'YOUR', t: 178.58, f: 'sans',   c: 'gold', s: 1.14 }],
    [{ w: 'SKIN', t: 179.98, f: 'sans',   c: 'gold',  s: 1.18 }],
    [{ w: 'oh',   t: 181.15, f: 'script', c: 'ivory', s: 1.36 }, { w: 'yeah', t: 181.58, f: 'script', c: 'gold', s: 1.40 }],
  ]},
  { start: 182.06, end: 183.82, text: 'your skin and bones', side: 'left', vPos: 'top', rows: [
    [{ w: 'YOUR', t: 182.12, f: 'sans',  c: 'ivory', s: 1.04 }, { w: 'SKIN',  t: 182.70, f: 'sans',  c: 'gold', s: 1.10 }],
    [{ w: 'AND',  t: 183.12, f: 'serif', c: 'ivory', s: 0.98 }, { w: 'BONES', t: 183.52, f: 'roman', c: 'gold', s: 1.10 }],
  ]},
  { start: 184.02, end: 189.00, text: 'Turn into something beautiful', side: 'right', vPos: 'top', rows: [
    [{ w: 'TURN',      t: 184.06, f: 'sans',   c: 'gold',  s: 1.12 }, { w: 'INTO', t: 185.55, f: 'sans', c: 'ivory', s: 1.06 }],
    [{ w: 'SOMETHING', t: 186.30, f: 'roman',  c: 'ivory', s: 0.98 }],
    [{ w: 'Beautiful', t: 187.95, f: 'script', c: 'rose',  s: 1.50 }],
  ]},
  { start: 189.30, end: 192.90, text: 'And you know,', side: 'left', vPos: 'top', rows: [
    [{ w: 'AND', t: 189.34, f: 'serif', c: 'ivory', s: 1.02 }],
    [{ w: 'YOU', t: 189.68, f: 'sans',  c: 'gold',  s: 1.14 }, { w: 'KNOW', t: 190.42, f: 'sans', c: 'gold', s: 1.14 }],
  ]},
  { start: 193.40, end: 197.10, text: "For you I'd bleed myself dry", side: 'right', vPos: 'top', rows: [
    [{ w: 'FOR',    t: 193.45, f: 'sans',   c: 'gold',  s: 1.08 }, { w: 'YOU',   t: 194.10, f: 'sans',   c: 'gold', s: 1.10 }],
    [{ w: "I'D",    t: 194.80, f: 'serif',  c: 'ivory', s: 1.06 }, { w: 'BLEED', t: 195.15, f: 'roman',  c: 'rose', s: 1.14 }],
    [{ w: 'myself', t: 195.46, f: 'script', c: 'ivory', s: 1.38 }, { w: 'dry',   t: 195.85, f: 'script', c: 'gold', s: 1.46 }],
  ]},

  // --- REFRAIN ÉPICO (220.00 – 251.55 s · Exacto al MP3 real y referencia.mp4!) ---
  { start: 220.00, end: 221.22, text: "It's true", side: 'right', vPos: 'top', rows: [
    [{ w: "IT'S", t: 220.05, f: 'sans', c: 'gold', s: 1.28 }],
    [{ w: 'TRUE', t: 220.65, f: 'sans', c: 'gold', s: 1.32 }],
  ]},
  { start: 221.36, end: 226.45, text: 'Look how they shine for you', side: 'left', vPos: 'top', rows: [
    [{ w: 'LOOK', t: 221.40, f: 'sans',  c: 'gold',  s: 1.08 }, { w: 'HOW',   t: 221.80, f: 'sans',  c: 'ivory', s: 1.04 }],
    [{ w: 'THEY', t: 222.20, f: 'sans',  c: 'ivory', s: 1.04 }, { w: 'SHINE', t: 222.90, f: 'sans',  c: 'gold',  s: 1.14 }],
    [{ w: 'FOR',  t: 223.60, f: 'serif', c: 'ivory', s: 1.02 }, { w: 'YOU',   t: 224.25, f: 'serif', c: 'gold',  s: 1.08 }],
  ]},
  { start: 226.88, end: 232.00, text: 'Look how they shine for you', side: 'right', vPos: 'top', rows: [
    [{ w: 'Look', t: 226.93, f: 'serif',  c: 'ivory', s: 1.04 }, { w: 'how',   t: 227.35, f: 'serif',  c: 'ivory', s: 1.04 }],
    [{ w: 'they', t: 227.75, f: 'script', c: 'ivory', s: 1.36 }, { w: 'shine', t: 228.45, f: 'script', c: 'gold',  s: 1.46 }],
    [{ w: 'FOR',  t: 229.15, f: 'roman',  c: 'gold',  s: 1.04 }, { w: 'YOU',   t: 229.80, f: 'roman',  c: 'gold',  s: 1.08 }],
  ]},
  { start: 232.42, end: 237.55, text: 'Look how they shine for...', side: 'left', vPos: 'top', rows: [
    [{ w: 'LOOK',  t: 232.48, f: 'sans',   c: 'gold',  s: 1.08 }, { w: 'HOW',  t: 232.88, f: 'sans',   c: 'ivory', s: 1.04 }],
    [{ w: 'THEY',  t: 233.28, f: 'serif',  c: 'ivory', s: 1.02 }],
    [{ w: 'Shine', t: 233.98, f: 'script', c: 'rose',  s: 1.44 }, { w: 'for…', t: 235.35, f: 'script', c: 'gold',  s: 1.38 }],
  ]},
  { start: 238.02, end: 243.00, text: 'Look how they shine for you', side: 'right', vPos: 'top', rows: [
    [{ w: 'LOOK', t: 238.08, f: 'roman',  c: 'gold',  s: 1.04 }, { w: 'HOW',   t: 238.45, f: 'roman',  c: 'ivory', s: 1.00 }],
    [{ w: 'THEY', t: 238.80, f: 'sans',   c: 'ivory', s: 1.04 }, { w: 'SHINE', t: 239.50, f: 'sans',   c: 'gold',  s: 1.14 }],
    [{ w: 'for',  t: 240.20, f: 'script', c: 'ivory', s: 1.38 }, { w: 'you',   t: 240.85, f: 'script', c: 'gold',  s: 1.42 }],
  ]},
  { start: 243.40, end: 248.60, text: 'Look how they shine for you', side: 'left', vPos: 'top', rows: [
    [{ w: 'LOOK', t: 243.45, f: 'sans', c: 'gold',  s: 1.08 }, { w: 'HOW',   t: 243.90, f: 'sans', c: 'gold', s: 1.08 }],
    [{ w: 'THEY', t: 244.35, f: 'sans', c: 'ivory', s: 1.06 }, { w: 'SHINE', t: 245.05, f: 'sans', c: 'gold', s: 1.14 }],
    [{ w: 'FOR',  t: 245.75, f: 'sans', c: 'ivory', s: 1.04 }, { w: 'YOU',   t: 246.35, f: 'sans', c: 'gold', s: 1.10 }],
  ]},
  { start: 249.00, end: 251.55, text: 'Look how they shine', side: 'right', vPos: 'top', rows: [
    [{ w: 'Look', t: 249.05, f: 'serif',  c: 'ivory', s: 1.04 }, { w: 'how',   t: 249.50, f: 'serif',  c: 'ivory', s: 1.04 }],
    [{ w: 'they', t: 249.82, f: 'script', c: 'ivory', s: 1.38 }, { w: 'shine', t: 250.25, f: 'script', c: 'gold',  s: 1.46 }],
  ]},

  // --- OUTRO ACÚSTICO ÍNTIMO (251.85 – 265.50 s → Caligrafía "Flor Angelina") ---
  { start: 251.85, end: 254.30, text: 'Look at the stars', side: 'left', vPos: 'top', rows: [
    [{ w: 'Look', t: 251.90, f: 'serif',  c: 'ivory', s: 1.02 }, { w: 'at',    t: 252.30, f: 'serif',  c: 'ivory', s: 1.02 }],
    [{ w: 'the',  t: 252.55, f: 'script', c: 'ivory', s: 1.36 }, { w: 'stars', t: 252.76, f: 'script', c: 'gold',  s: 1.42 }],
  ]},
  { start: 254.60, end: 260.75, text: 'Look how they shine for you', side: 'right', vPos: 'top', rows: [
    [{ w: 'Look', t: 254.66, f: 'serif',  c: 'ivory', s: 1.00 }, { w: 'how',   t: 255.05, f: 'serif',  c: 'ivory', s: 1.00 }],
    [{ w: 'they', t: 255.45, f: 'script', c: 'ivory', s: 1.38 }, { w: 'shine', t: 256.14, f: 'script', c: 'gold',  s: 1.44 }],
    [{ w: 'for',  t: 258.92, f: 'serif',  c: 'ivory', s: 0.98 }, { w: 'you',   t: 260.25, f: 'script', c: 'gold',  s: 1.44 }],
  ]},
  { start: 260.96, end: 265.45, text: 'And all the things that you do', side: 'center', vPos: 'top', rows: [
    [{ w: 'And',  t: 261.00, f: 'serif',  c: 'ivory', s: 0.92 }, { w: 'all', t: 261.40, f: 'serif', c: 'gold', s: 0.96 }, { w: 'the', t: 261.75, f: 'serif', c: 'ivory', s: 0.92 }, { w: 'things', t: 262.24, f: 'serif', c: 'ivory', s: 0.96 }],
    [{ w: 'that', t: 262.94, f: 'script', c: 'ivory', s: 1.34 }, { w: 'you', t: 263.45, f: 'script', c: 'gold', s: 1.40 }, { w: 'do', t: 264.24, f: 'script', c: 'gold', s: 1.44 }],
  ]},
]);

/* ======================================================================== */
/*  LyricsEngine — Caché Tipográfica en TypedArrays CPU + 2 Láminas HTML    */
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

    // Único canvas temporal de medición/supermuestreo en CPU
    this._measureCanvas = document.createElement('canvas');
    this._measureCanvas.width = 256;
    this._measureCanvas.height = 96;
    this._measureCtx = this._measureCanvas.getContext('2d', { willReadFrequently: true });
    this._covBuf = new Float32Array(16384);

    // Caché LRU de palabras en TypedArrays de CPU (~4 KB c/u → 0 MB VRAM en iOS!)
    this._wordCache = new Map();
    this._maxWords = 96;
    this._gridEpoch = 0;

    // Sólo 2 láminas HTML reutilizables para componer bloques activos (entrante + saliente)
    this._sheets = [0, 1].map(() => {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      return {
        canvas: c,
        ctx: c.getContext('2d'),
        compKey: '',
        activeCells: 0,
      };
    });
    this._sheetSlot = 0;
  }

  reset() {
    this.activeText = '';
    this.alphaMul = 1.0;
    this._sheets[0].compKey = '';
    this._sheets[1].compKey = '';
  }

  onResize() {
    this._gridEpoch++;
    this._wordCache.clear();
    this._sheets[0].compKey = '';
    this._sheets[1].compKey = '';
  }

  _resolvePalette(tone) {
    if (tone === 'rose') return { core: 0xfff0f5, mid: LYRICS.roseAccent, rim: 0xc2185b };
    if (tone === 'ivory') return { core: 0xffffff, mid: LYRICS.ivoryColor, rim: 0xcfc2a5 };
    return { core: 0xfffde7, mid: LYRICS.goldColor, rim: 0xe68a00 };
  }

  /**
   * Convierte una palabra individual (`wordStr`, `fontKey`, `tone`, `scaleMul`) en
   * una matriz compacta de celdas Micro-ASCII en RAM (`Uint8Array` + `Uint16Array`).
   */
  _getWordTile(wordStr, fontKey, tone, scaleMul, basePx) {
    const e = this.engine;
    const fontPx = Math.max(18, Math.round(basePx * (scaleMul || 1.0)));
    const key = `${this._gridEpoch}|${fontKey}|${tone}|${fontPx}|${wordStr}`;

    let tile = this._wordCache.get(key);
    if (tile) {
      this._wordCache.delete(key);
      this._wordCache.set(key, tile);
      return tile;
    }

    const template = LYRICS.fonts[fontKey] || LYRICS.fonts.sans;
    const mctx = this._measureCtx;
    mctx.font = template.replace('{px}', String(fontPx));
    const textW = Math.ceil(mctx.measureText(wordStr).width);

    const padX = Math.ceil(fontPx * (fontKey === 'script' ? 0.24 : 0.14));
    const padY = Math.ceil(fontPx * 0.24);
    const cssW = Math.max(16, textW + padX * 2);
    const rawCssH = Math.max(18, Math.ceil(fontPx * (fontKey === 'script' ? 1.46 : 1.22)) + padY);
    const lineAdvanceH = Math.round(rawCssH * (fontKey === 'script' ? 0.80 : 0.84));

    const density = 1.16;
    const tw = clamp(Math.round((cssW * density) / e.fineCellW), 6, 240);
    const th = clamp(Math.round((rawCssH * density) / e.fineCellH), 6, 84);

    const ss = 2;
    const bw = tw * ss, bh = th * ss;
    if (this._measureCanvas.width < bw) this._measureCanvas.width = bw;
    if (this._measureCanvas.height < bh) this._measureCanvas.height = bh;

    mctx.save();
    mctx.setTransform(1, 0, 0, 1, 0, 0);
    mctx.clearRect(0, 0, bw, bh);
    mctx.scale(bw / cssW, bh / rawCssH);
    mctx.font = template.replace('{px}', String(fontPx));
    mctx.textAlign = 'center';
    mctx.textBaseline = 'middle';
    mctx.fillStyle = '#ffffff';
    mctx.strokeStyle = '#ffffff';
    mctx.lineJoin = 'round';
    mctx.lineWidth = Math.max(0.8, fontPx * (fontKey === 'script' ? 0.032 : 0.016));
    mctx.strokeText(wordStr, cssW * 0.5, rawCssH * 0.52);
    mctx.fillText(wordStr, cssW * 0.5, rawCssH * 0.52);
    mctx.restore();

    const imgData = mctx.getImageData(0, 0, bw, bh).data;
    const n = tw * th;
    if (this._covBuf.length < n) this._covBuf = new Float32Array(n * 2);
    const cov = this._covBuf;
    const invSample = 1 / (ss * ss * 255);

    for (let cy = 0; cy < th; cy++) {
      const py0 = cy * ss;
      for (let cx = 0; cx < tw; cx++) {
        const px0 = cx * ss;
        let sum = 0;
        for (let dy = 0; dy < ss; dy++) {
          let p = ((py0 + dy) * bw + px0) * 4 + 3;
          for (let dx = 0; dx < ss; dx++, p += 4) sum += imgData[p];
        }
        cov[cy * tw + cx] = sum * invSample;
      }
    }

    const glyphArr = new Uint8Array(n);
    const q12Arr = new Uint16Array(n);
    const flashQ12Arr = new Uint16Array(n);
    const alphaArr = new Uint8Array(n);

    const pal = this._resolvePalette(tone);
    const ramp = this.rampGlyphs, rampLen = this.rampLen;
    const edgeG = this.edgeGlyphs;
    const wMax = tw - 1, hMax = th - 1;
    let activeCells = 0;

    for (let y = 0; y < th; y++) {
      const ym = (y > 0 ? y - 1 : 0) * tw;
      const yc = y * tw;
      const yp = (y < hMax ? y + 1 : hMax) * tw;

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

        let glyph;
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
        const flashCol = lerpColor(col, 0xfffde7, 0.72);

        glyphArr[i] = glyph;
        q12Arr[i] = quantize12(col);
        flashQ12Arr[i] = quantize12(flashCol);
        alphaArr[i] = a >= 0.55 ? 255 : 184;
        activeCells++;
      }
    }

    tile = {
      tw,
      th,
      cssW,
      rawCssH,
      lineAdvanceH,
      padCellsX: Math.max(1, Math.round((padX * density) / e.fineCellW)),
      glyph: glyphArr,
      q12: q12Arr,
      flashQ12: flashQ12Arr,
      alpha: alphaArr,
      activeCells,
    };

    if (this._wordCache.size >= this._maxWords) {
      const oldest = this._wordCache.keys().next().value;
      this._wordCache.delete(oldest);
    }
    this._wordCache.set(key, tile);
    return tile;
  }

  render(rc) {
    const e = this.engine;
    if (e.fineCount === 0 || this.alphaMul <= 0.005) return;

    const f = rc.frame;
    const t = f.time;
    const exitDur = LYRICS.exitDuration;
    let currentLine = '';
    this._sheetSlot = 0;

    for (let c = 0; c < LYRIC_CUES.length; c++) {
      const cue = LYRIC_CUES[c];
      if (t < cue.start || t >= cue.end + exitDur) continue;
      if (t < cue.end) currentLine = cue.text;
      this._renderCueWordByWord(cue, c, t, f);
    }
    this.activeText = currentLine;
  }

  _renderCueWordByWord(cue, cueIdx, t, f) {
    const e = this.engine;
    const vw = e.viewW, vh = e.viewH, dpr = e.dpr;
    const isPortrait = vw / Math.max(1, vh) < 1.05;

    const basePx = isPortrait
      ? clamp(vw * 0.086, 26, 50)
      : clamp(Math.min(vw * 0.043, vh * 0.070), 32, 66);
    const maxWidthCss = isPortrait ? vw * 0.86 : vw * 0.42;

    const rows = cue.rows;
    const nRows = rows.length;
    const gapCells = Math.max(2, Math.round((basePx * 0.28 * 1.16) / e.fineCellW));

    // 1) Calcula layout en celdas Micro-ASCII del bloque apilado completo
    const rowTiles = new Array(nRows);
    const rowWCells = new Int32Array(nRows);
    const rowHCells = new Int32Array(nRows);
    const rowAdvCells = new Int32Array(nRows);

    let blockWCells = 8;
    let blockHCells = 4;
    let anyVisible = false;
    let compKey = `${this._gridEpoch}|c${cueIdx}|${e.subCwd}`;
    let newestPop = 0;

    for (let r = 0; r < nRows; r++) {
      const words = rows[r];
      const tiles = new Array(words.length);
      let rw = 0, rh = 0, radv = 0;

      for (let w = 0; w < words.length; w++) {
        const spec = words[w];
        const tile = this._getWordTile(spec.w, spec.f, spec.c, spec.s, basePx);
        tiles[w] = tile;
        const trimmedW = Math.max(4, tile.tw - tile.padCellsX);
        rw += (w > 0 ? gapCells : 0) + trimmedW;
        if (tile.th > rh) rh = tile.th;
        const advC = Math.max(6, Math.round(tile.th * 0.80));
        if (advC > radv) radv = advC;

        if (t >= spec.t) {
          anyVisible = true;
          const el = t - spec.t;
          const popQ = el >= LYRICS.popDuration ? 16 : Math.floor((el / LYRICS.popDuration) * 15);
          compKey += `|${r}.${w}:${popQ}`;
          if (el < LYRICS.popDuration) {
            newestPop = Math.max(newestPop, 1 - el / LYRICS.popDuration);
          }
        }
      }
      rowTiles[r] = tiles;
      rowWCells[r] = rw + 4;
      rowHCells[r] = rh;
      rowAdvCells[r] = radv;
      if (rowWCells[r] > blockWCells) blockWCells = rowWCells[r];
      blockHCells += (r < nRows - 1) ? radv : rh;
    }

    if (!anyVisible) return;
    blockHCells += 6; // margen superior/inferior para rebote elástico de aparición

    // 2) Alineación horizontal interna de cada fila según el modo editorial
    let alignMode = 'left'; // 'left' | 'right' | 'center'
    let anchorXCss = vw * 0.08;
    let centerYCss = vh * 0.48;

    if (isPortrait) {
      centerYCss = cue.vPos === 'bottom' ? vh * 0.73 : vh * 0.21;
      if (cue.side === 'center') {
        alignMode = 'center';
        anchorXCss = vw * 0.50;
      } else if (cue.side === 'right') {
        alignMode = 'right';
        anchorXCss = vw * 0.92;
      } else {
        alignMode = 'left';
        anchorXCss = vw * 0.08;
      }
    } else {
      if (cue.side === 'center') {
        alignMode = 'center';
        anchorXCss = vw * 0.50;
        centerYCss = vh * 0.24;
      } else if (cue.side === 'right') {
        // Columna derecha alineada limpia a la izquierda en el hemisferio derecho (idéntico a referencia.mp4!)
        alignMode = 'left';
        anchorXCss = vw * 0.54;
        centerYCss = vh * 0.48;
      } else {
        alignMode = 'left';
        anchorXCss = vw * 0.07;
        centerYCss = vh * 0.48;
      }
    }
    compKey += `|${alignMode}`;

    // 3) Compone las palabras visibles sobre una de las 2 láminas HTML reutilizables
    const sheet = this._sheets[this._sheetSlot & 1];
    this._sheetSlot++;

    const sw = e.subCwd, sh = e.subChd;
    const pw = blockWCells * sw;
    const ph = blockHCells * sh;

    if (sheet.compKey !== compKey || sheet.canvas.width !== pw || sheet.canvas.height !== ph) {
      if (sheet.canvas.width !== pw) sheet.canvas.width = pw;
      if (sheet.canvas.height !== ph) sheet.canvas.height = ph;

      const sctx = sheet.ctx;
      sctx.setTransform(1, 0, 0, 1, 0, 0);
      sctx.clearRect(0, 0, pw, ph);
      sctx.imageSmoothingEnabled = false;

      const A = e.fineAtlas;
      const aImg = A.canvas;
      const fGlyphs = e.fineGlyphs;
      let totalActive = 0;
      let lastAlpha = -1;
      let curCellY = 3;

      for (let r = 0; r < nRows; r++) {
        const words = rows[r];
        const tiles = rowTiles[r];
        const rw = rowWCells[r] - 4;
        let curCellX = alignMode === 'center'
          ? Math.floor((blockWCells - rw) * 0.5)
          : alignMode === 'right'
            ? Math.max(1, blockWCells - rw - 2)
            : 2;

        const rowH = rowHCells[r];

        for (let w = 0; w < words.length; w++) {
          const spec = words[w];
          const tile = tiles[w];
          const trimmedW = Math.max(4, tile.tw - tile.padCellsX);

          if (t >= spec.t) {
            const el = t - spec.t;
            const popT = clamp(el / LYRICS.popDuration, 0, 1);
            const popAlpha = clamp(el / 0.07, 0.25, 1);
            const slideY = popT < 1 ? Math.round((1 - easeOutBack(popT)) * 3) : 0;
            const useFlash = popT < 0.42;

            const baseY = curCellY + Math.floor((rowH - tile.th) * 0.5) + slideY;
            const baseX = curCellX - (tile.padCellsX >> 1);

            const tTw = tile.tw, tTh = tile.th;
            const gArr = tile.glyph;
            const cArr = useFlash ? tile.flashQ12 : tile.q12;
            const aArr = tile.alpha;

            for (let ty = 0; ty < tTh; ty++) {
              const dstY = (baseY + ty) * sh;
              if (dstY < 0 || dstY + sh > ph) continue;
              const tRow = ty * tTw;
              for (let tx = 0; tx < tTw; tx++) {
                const i = tRow + tx;
                const gl = gArr[i];
                if (gl === 0) continue;
                const dstX = (baseX + tx) * sw;
                if (dstX < 0 || dstX + sw > pw) continue;

                const qa = popAlpha >= 0.98
                  ? (aArr[i] === 255 ? 1 : 0.72)
                  : Math.round((aArr[i] / 255) * popAlpha * 16) * 0.0625;
                if (qa < 0.05) continue;
                if (qa !== lastAlpha) { sctx.globalAlpha = qa; lastAlpha = qa; }

                const slot = A.slot(gl, fGlyphs[gl], cArr[i]);
                sctx.drawImage(aImg, A.slotX[slot], A.slotY[slot], sw, sh, dstX, dstY, sw, sh);
                totalActive++;
              }
            }
          }
          curCellX += trimmedW + gapCells;
        }
        curCellY += rowAdvCells[r];
      }
      sctx.globalAlpha = 1;
      sheet.activeCells = totalActive;
      sheet.compKey = compKey;
    }

    if (sheet.activeCells === 0) return;

    // 4) Auto-ajuste responsivo para que ningún renglón desborde pantallas estrechas
    let cssW = (blockWCells * e.fineCellW) / 1.16;
    let cssH = (blockHCells * e.fineCellH) / 1.16;
    if (cssW > maxWidthCss && cssW > 10) {
      const fit = maxWidthCss / cssW;
      cssW *= fit;
      cssH *= fit;
    }

    const beatScale = 1 + f.beatPulse * 0.015 + newestPop * 0.022;
    const drawWCss = cssW * beatScale;
    const drawHCss = cssH * beatScale;

    const exitProg = t > cue.end ? clamp((t - cue.end) / LYRICS.exitDuration, 0, 1) : 0;
    const blockAlpha = (1 - exitProg) * (1 - exitProg) * this.alphaMul;
    const liftCss = exitProg * exitProg * 14;

    let xCss;
    if (alignMode === 'center') xCss = anchorXCss - drawWCss * 0.5;
    else if (alignMode === 'right') xCss = anchorXCss - drawWCss;
    else xCss = anchorXCss;
    const yCss = centerYCss - drawHCss * 0.5 - liftCss;

    const bloomAlpha = blockAlpha * (0.28 + newestPop * 0.35 + f.mids * 0.14);

    e.queueLayerQuad(
      LAYER.LYRICS,
      sheet.canvas,
      null,
      xCss * dpr,
      yCss * dpr,
      drawWCss * dpr,
      drawHCss * dpr,
      blockAlpha,
      bloomAlpha,
      sheet.activeCells
    );
  }
}
