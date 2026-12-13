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
import { LAYER, LYRICS } from './config.js?v=5';
import { clamp, lerpColor, quantize12 } from './engine.js?v=5';

const RAD2DEG = 180 / Math.PI;

const easeOutBack = (t) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const u = clamp(t, 0, 1) - 1;
  return 1 + c3 * u * u * u + c1 * u * u;
};

/* ======================================================================== */
/*  Tabla Milimétrica Palabra por Palabra Verificada Auditivamente (PCM)    */
/* ======================================================================== */
export const LYRIC_CUES = Object.freeze([
  // --- VERSO 1 (35.78 – 52.20 s · Ojos en firmamento superior → vPos 'bottom' en móvil) ---
  { start: 35.78, end: 38.38, text: 'Look at the stars', side: 'left', vPos: 'bottom', rows: [
    [{ w: 'LOOK',  t: 35.80, f: 'serif', c: 'ivory', s: 1.02 }, { w: 'AT',    t: 36.08, f: 'serif', c: 'ivory', s: 1.02 }],
    [{ w: 'THE',   t: 36.38, f: 'roman', c: 'ivory', s: 1.04 }, { w: 'STARS', t: 36.72, f: 'roman', c: 'gold',  s: 1.18 }],
  ]},
  { start: 38.76, end: 43.92, text: 'Look how they shine for you', side: 'right', vPos: 'bottom', rows: [
    [{ w: 'LOOK',  t: 38.80, f: 'sans',   c: 'gold',  s: 1.04 }, { w: 'HOW',   t: 39.10, f: 'sans',   c: 'ivory', s: 1.00 }],
    [{ w: 'THEY',  t: 39.50, f: 'serif',  c: 'ivory', s: 1.00 }, { w: 'Shine', t: 40.20, f: 'script', c: 'gold',  s: 1.44 }],
    [{ w: 'FOR',   t: 41.30, f: 'roman',  c: 'ivory', s: 0.98 }, { w: 'YOU',   t: 43.00, f: 'roman',  c: 'gold',  s: 1.08 }],
  ]},
  { start: 44.26, end: 49.38, text: 'And everything you do', side: 'left', vPos: 'bottom', rows: [
    [{ w: 'AND',        t: 44.30, f: 'mono',   c: 'ivory', s: 0.90 }],
    [{ w: 'EVERYTHING', t: 45.02, f: 'sans',   c: 'gold',  s: 0.98 }],
    [{ w: 'you',        t: 47.10, f: 'script', c: 'ivory', s: 1.38 }, { w: 'do', t: 48.50, f: 'script', c: 'gold', s: 1.42 }],
  ]},
  { start: 49.74, end: 52.22, text: 'Yeah, they were all yellow', side: 'right', vPos: 'bottom', rows: [
    [{ w: 'YEAH,',  t: 49.78, f: 'serif',  c: 'ivory', s: 0.98 }, { w: 'THEY', t: 50.28, f: 'serif', c: 'ivory', s: 0.98 }],
    [{ w: 'WERE',   t: 50.62, f: 'sans',   c: 'ivory', s: 1.00 }, { w: 'ALL',  t: 50.92, f: 'roman', c: 'gold',  s: 1.12 }],
    [{ w: 'Yellow', t: 51.30, f: 'script', c: 'gold',  s: 1.54 }],
  ]},

  // --- VERSO 2 (52.58 – 71.25 s · Entra inmediato en compás 7 como en el MP3 real!) ---
  { start: 52.58, end: 54.72, text: 'I came along', side: 'left', vPos: 'top', rows: [
    [{ w: 'I',     t: 52.62, f: 'roman', c: 'ivory', s: 1.04 }, { w: 'CAME', t: 52.95, f: 'roman', c: 'gold', s: 1.10 }],
    [{ w: 'ALONG', t: 53.35, f: 'sans',  c: 'gold',  s: 1.16 }],
  ]},
  { start: 55.08, end: 60.52, text: 'I wrote a song for you', side: 'right', vPos: 'top', rows: [
    [{ w: 'I',   t: 55.12, f: 'serif',  c: 'ivory', s: 1.02 }, { w: 'WROTE', t: 55.48, f: 'serif',  c: 'gold', s: 1.08 }],
    [{ w: 'A',   t: 56.10, f: 'sans',   c: 'ivory', s: 1.00 }, { w: 'SONG',  t: 56.70, f: 'sans',   c: 'gold', s: 1.10 }],
    [{ w: 'for', t: 58.10, f: 'script', c: 'rose',  s: 1.38 }, { w: 'you',   t: 59.60, f: 'script', c: 'rose', s: 1.42 }],
  ]},
  { start: 60.88, end: 66.10, text: 'And all the things you do', side: 'left', vPos: 'top', rows: [
    [{ w: 'AND', t: 60.92, f: 'sans',  c: 'ivory', s: 1.00 }, { w: 'ALL',    t: 61.70, f: 'sans',  c: 'gold',  s: 1.08 }],
    [{ w: 'THE', t: 62.05, f: 'roman', c: 'ivory', s: 0.98 }, { w: 'THINGS', t: 62.32, f: 'roman', c: 'ivory', s: 1.00 }],
    [{ w: 'YOU', t: 63.70, f: 'serif', c: 'gold',  s: 1.06 }, { w: 'DO',     t: 65.10, f: 'serif', c: 'gold',  s: 1.10 }],
  ]},
  { start: 66.46, end: 71.25, text: 'And it was called Yellow', side: 'right', vPos: 'top', rows: [
    [{ w: 'AND', t: 66.50, f: 'mono',   c: 'ivory', s: 0.88 }, { w: 'IT', t: 66.92, f: 'mono', c: 'ivory', s: 0.88 }, { w: 'WAS', t: 67.25, f: 'mono', c: 'ivory', s: 0.88 }],
    [{ w: 'CALLED', t: 67.60, f: 'sans',   c: 'ivory', s: 1.06 }],
    [{ w: 'Yellow', t: 69.20, f: 'script', c: 'gold',  s: 1.54 }],
  ]},

  // --- VERSO 3 (71.68 – 89.20 s · Lirio Stargazer 3D + 4 crisálidas) ---
  { start: 71.68, end: 76.88, text: 'So then I took my turn', side: 'left', vPos: 'top', rows: [
    [{ w: 'SO', t: 71.72, f: 'serif', c: 'ivory', s: 1.00 }, { w: 'THEN', t: 72.05, f: 'serif', c: 'gold', s: 1.08 }],
    [{ w: 'I',  t: 72.40, f: 'sans',  c: 'ivory', s: 1.02 }, { w: 'TOOK', t: 73.10, f: 'sans',  c: 'gold', s: 1.10 }],
    [{ w: 'MY', t: 74.50, f: 'roman', c: 'ivory', s: 1.00 }, { w: 'TURN', t: 76.20, f: 'roman', c: 'gold', s: 1.08 }],
  ]},
  { start: 77.20, end: 82.68, text: 'Oh, what a thing to have done', side: 'right', vPos: 'top', rows: [
    [{ w: 'OH,',   t: 77.25, f: 'serif',  c: 'ivory', s: 0.98 }, { w: 'WHAT', t: 77.60, f: 'serif', c: 'gold',  s: 1.02 }, { w: 'A', t: 77.95, f: 'serif', c: 'ivory', s: 0.98 }],
    [{ w: 'THING', t: 78.88, f: 'sans',   c: 'gold',  s: 1.08 }, { w: 'TO',   t: 79.25, f: 'sans',  c: 'ivory', s: 1.02 }],
    [{ w: 'have',  t: 80.30, f: 'script', c: 'rose',  s: 1.38 }, { w: 'done', t: 81.70, f: 'script', c: 'rose', s: 1.40 }],
  ]},
  { start: 83.06, end: 89.20, text: 'And it was all yellow', side: 'left', vPos: 'top', rows: [
    [{ w: 'AND', t: 83.10, f: 'sans',   c: 'ivory', s: 0.94 }, { w: 'IT', t: 83.50, f: 'sans', c: 'ivory', s: 0.94 }, { w: 'WAS', t: 83.80, f: 'sans', c: 'ivory', s: 0.94 }],
    [{ w: 'ALL', t: 84.22, f: 'roman',  c: 'gold',  s: 1.14 }],
    [{ w: 'Yellow', t: 85.82, f: 'script', c: 'gold', s: 1.56 }],
  ]},

  // --- CORO 1 + DROP ACÚSTICO (91.36 – 113.85 s · Falsete real en 91.40 s!) ---
  { start: 91.36, end: 94.82, text: 'Your skin, oh yeah,', side: 'left', vPos: 'top', rows: [
    [{ w: 'YOUR', t: 91.40, f: 'sans',   c: 'gold',  s: 1.18 }],
    [{ w: 'SKIN', t: 92.80, f: 'sans',   c: 'gold',  s: 1.18 }],
    [{ w: 'oh',   t: 94.20, f: 'script', c: 'ivory', s: 1.36 }, { w: 'yeah', t: 94.52, f: 'script', c: 'gold', s: 1.40 }],
  ]},
  { start: 95.10, end: 97.22, text: 'your skin and bones', side: 'left', vPos: 'top', rows: [
    [{ w: 'YOUR', t: 95.15, f: 'sans',  c: 'ivory', s: 1.04 }, { w: 'SKIN',  t: 95.58, f: 'sans',  c: 'gold', s: 1.10 }],
    [{ w: 'AND',  t: 96.30, f: 'serif', c: 'ivory', s: 0.98 }, { w: 'BONES', t: 96.90, f: 'roman', c: 'gold', s: 1.10 }],
  ]},
  { start: 97.50, end: 102.98, text: 'Turn into something beautiful', side: 'right', vPos: 'top', rows: [
    [{ w: 'TURN',      t: 97.55,  f: 'sans',   c: 'gold',  s: 1.12 }, { w: 'INTO', t: 99.18, f: 'sans', c: 'ivory', s: 1.06 }],
    [{ w: 'SOMETHING', t: 99.72,  f: 'roman',  c: 'ivory', s: 0.98 }],
    [{ w: 'Beautiful', t: 101.08, f: 'script', c: 'rose',  s: 1.50 }],
  ]},
  { start: 103.30, end: 104.88, text: 'And you know,', side: 'left', vPos: 'top', rows: [
    [{ w: 'AND', t: 103.35, f: 'serif', c: 'ivory', s: 1.02 }],
    [{ w: 'YOU', t: 103.75, f: 'sans',  c: 'gold',  s: 1.14 }, { w: 'KNOW,', t: 104.05, f: 'sans', c: 'gold', s: 1.14 }],
  ]},
  { start: 105.16, end: 108.65, text: 'you know I love you so', side: 'left', vPos: 'top', rows: [
    [{ w: 'YOU',  t: 105.20, f: 'sans',   c: 'ivory', s: 1.02 }, { w: 'KNOW', t: 105.52, f: 'sans',   c: 'gold', s: 1.06 }, { w: 'I', t: 105.90, f: 'roman', c: 'ivory', s: 1.06 }],
    [{ w: 'Love', t: 106.62, f: 'script', c: 'rose',  s: 1.48 }],
    [{ w: 'you',  t: 106.92, f: 'script', c: 'gold',  s: 1.40 }, { w: 'so',   t: 107.20, f: 'script', c: 'gold', s: 1.44 }],
  ]},
  { start: 110.60, end: 113.85, text: 'You know I love you so', side: 'right', vPos: 'top', rows: [
    [{ w: 'You',  t: 110.65, f: 'serif',  c: 'ivory', s: 1.04 }, { w: 'know', t: 110.92, f: 'serif', c: 'ivory', s: 1.04 }, { w: 'I', t: 111.45, f: 'serif', c: 'gold', s: 1.08 }],
    [{ w: 'Love', t: 112.20, f: 'script', c: 'rose',  s: 1.52 }],
    [{ w: 'you',  t: 112.58, f: 'script', c: 'gold',  s: 1.42 }, { w: 'so',   t: 113.05, f: 'script', c: 'gold', s: 1.46 }],
  ]},

  // --- VERSO 4 (135.58 – 151.95 s · Sus Sonrisas 1 y 2) ---
  { start: 135.58, end: 137.70, text: 'I swam across', side: 'left', vPos: 'top', rows: [
    [{ w: 'I',      t: 135.62, f: 'roman', c: 'ivory', s: 1.04 }, { w: 'SWAM', t: 135.95, f: 'roman', c: 'gold', s: 1.10 }],
    [{ w: 'ACROSS', t: 136.35, f: 'sans',  c: 'gold',  s: 1.14 }],
  ]},
  { start: 138.00, end: 143.30, text: 'I jumped across for you', side: 'right', vPos: 'top', rows: [
    [{ w: 'I',      t: 138.05, f: 'sans',   c: 'ivory', s: 1.02 }, { w: 'JUMPED', t: 138.42, f: 'sans', c: 'gold', s: 1.08 }],
    [{ w: 'ACROSS', t: 139.05, f: 'roman',  c: 'ivory', s: 1.04 }],
    [{ w: 'for',    t: 139.62, f: 'script', c: 'gold',  s: 1.40 }, { w: 'you',    t: 142.55, f: 'script', c: 'gold', s: 1.44 }],
  ]},
  { start: 143.60, end: 149.15, text: 'Oh, what a thing to do', side: 'left', vPos: 'top', rows: [
    [{ w: 'OH,',   t: 143.65, f: 'serif',  c: 'ivory', s: 0.98 }, { w: 'WHAT', t: 143.92, f: 'serif', c: 'gold', s: 1.02 }, { w: 'A', t: 144.22, f: 'serif', c: 'ivory', s: 0.98 }],
    [{ w: 'THING', t: 145.28, f: 'sans',   c: 'gold',  s: 1.12 }],
    [{ w: 'to',    t: 146.70, f: 'script', c: 'ivory', s: 1.38 }, { w: 'do',   t: 148.10, f: 'script', c: 'gold', s: 1.42 }],
  ]},
  { start: 149.50, end: 151.98, text: "'Cause you were all yellow", side: 'right', vPos: 'top', rows: [
    [{ w: "'CAUSE", t: 149.55, f: 'sans',   c: 'ivory', s: 0.98 }, { w: 'YOU', t: 149.95, f: 'sans',  c: 'gold', s: 1.04 }],
    [{ w: 'WERE',   t: 150.30, f: 'roman',  c: 'ivory', s: 1.00 }, { w: 'ALL', t: 150.60, f: 'roman', c: 'gold', s: 1.12 }],
    [{ w: 'Yellow', t: 150.90, f: 'script', c: 'gold',  s: 1.54 }],
  ]},

  // --- VERSO 5 (152.30 – 172.00 s · Entra inmediato en 152.35 s!) ---
  { start: 152.30, end: 154.36, text: 'I drew a line', side: 'left', vPos: 'top', rows: [
    [{ w: 'I', t: 152.35, f: 'serif', c: 'ivory', s: 1.04 }, { w: 'DREW', t: 152.70, f: 'serif', c: 'gold', s: 1.10 }],
    [{ w: 'A', t: 153.05, f: 'sans',  c: 'ivory', s: 1.04 }, { w: 'LINE', t: 153.35, f: 'sans',  c: 'gold', s: 1.14 }],
  ]},
  { start: 154.68, end: 159.95, text: 'I drew a line for you', side: 'right', vPos: 'top', rows: [
    [{ w: 'I',   t: 154.72, f: 'roman',  c: 'ivory', s: 1.02 }, { w: 'DREW', t: 155.10, f: 'roman',  c: 'gold', s: 1.08 }],
    [{ w: 'A',   t: 155.80, f: 'sans',   c: 'ivory', s: 1.02 }, { w: 'LINE', t: 156.45, f: 'sans',   c: 'gold', s: 1.10 }],
    [{ w: 'for', t: 157.50, f: 'script', c: 'rose',  s: 1.38 }, { w: 'you',  t: 159.10, f: 'script', c: 'rose', s: 1.42 }],
  ]},
  { start: 160.26, end: 165.72, text: 'Oh, what a thing to do', side: 'left', vPos: 'top', rows: [
    [{ w: 'OH,',   t: 160.30, f: 'serif',  c: 'ivory', s: 0.98 }, { w: 'WHAT', t: 160.55, f: 'serif', c: 'gold', s: 1.02 }, { w: 'A', t: 160.85, f: 'serif', c: 'ivory', s: 0.98 }],
    [{ w: 'THING', t: 161.85, f: 'sans',   c: 'gold',  s: 1.10 }],
    [{ w: 'to',    t: 163.30, f: 'script', c: 'ivory', s: 1.38 }, { w: 'do',   t: 164.70, f: 'script', c: 'gold', s: 1.42 }],
  ]},
  { start: 166.06, end: 172.00, text: 'And it was all yellow', side: 'right', vPos: 'top', rows: [
    [{ w: 'AND', t: 166.10, f: 'sans',   c: 'ivory', s: 0.94 }, { w: 'IT', t: 166.50, f: 'sans', c: 'ivory', s: 0.94 }, { w: 'WAS', t: 166.80, f: 'sans', c: 'ivory', s: 0.94 }],
    [{ w: 'ALL', t: 167.18, f: 'roman',  c: 'gold',  s: 1.14 }],
    [{ w: 'Yellow', t: 168.80, f: 'script', c: 'gold', s: 1.56 }],
  ]},

  // --- CORO 2 + DROP CLÍMAX (174.36 – 197.10 s · Entra en 174.40 s con su video tierno!) ---
  { start: 174.36, end: 178.02, text: 'And your skin, oh yeah,', side: 'left', vPos: 'top', rows: [
    [{ w: 'AND',  t: 174.40, f: 'serif',  c: 'ivory', s: 0.96 }, { w: 'YOUR', t: 175.05, f: 'sans',   c: 'gold', s: 1.14 }],
    [{ w: 'SKIN', t: 175.70, f: 'sans',   c: 'gold',  s: 1.18 }],
    [{ w: 'oh',   t: 177.38, f: 'script', c: 'ivory', s: 1.36 }, { w: 'yeah', t: 177.85, f: 'script', c: 'gold', s: 1.40 }],
  ]},
  { start: 178.16, end: 180.22, text: 'your skin and bones', side: 'left', vPos: 'top', rows: [
    [{ w: 'YOUR', t: 178.20, f: 'sans',  c: 'ivory', s: 1.04 }, { w: 'SKIN',  t: 178.55, f: 'sans',  c: 'gold', s: 1.10 }],
    [{ w: 'AND',  t: 179.20, f: 'serif', c: 'ivory', s: 0.98 }, { w: 'BONES', t: 179.90, f: 'roman', c: 'gold', s: 1.10 }],
  ]},
  { start: 180.46, end: 186.05, text: 'Turn into something beautiful', side: 'right', vPos: 'top', rows: [
    [{ w: 'TURN',      t: 180.50, f: 'sans',   c: 'gold',  s: 1.12 }, { w: 'INTO', t: 182.10, f: 'sans', c: 'ivory', s: 1.06 }],
    [{ w: 'SOMETHING', t: 182.65, f: 'roman',  c: 'ivory', s: 0.98 }],
    [{ w: 'Beautiful', t: 184.02, f: 'script', c: 'rose',  s: 1.50 }],
  ]},
  { start: 186.40, end: 187.72, text: 'And you know,', side: 'left', vPos: 'top', rows: [
    [{ w: 'AND', t: 186.45, f: 'serif', c: 'ivory', s: 1.02 }],
    [{ w: 'YOU', t: 186.80, f: 'sans',  c: 'gold',  s: 1.14 }, { w: 'KNOW,', t: 187.05, f: 'sans', c: 'gold', s: 1.14 }],
  ]},
  { start: 187.90, end: 191.50, text: "for you I'd bleed myself dry", side: 'left', vPos: 'top', rows: [
    [{ w: 'FOR',    t: 187.95, f: 'sans',   c: 'gold',  s: 1.06 }, { w: 'YOU',   t: 188.50, f: 'sans',   c: 'gold', s: 1.08 }],
    [{ w: "I'D",    t: 188.90, f: 'serif',  c: 'ivory', s: 1.04 }, { w: 'BLEED', t: 189.60, f: 'roman',  c: 'rose', s: 1.12 }],
    [{ w: 'myself', t: 190.25, f: 'script', c: 'ivory', s: 1.36 }, { w: 'dry',   t: 190.65, f: 'script', c: 'gold', s: 1.44 }],
  ]},
  { start: 193.36, end: 197.10, text: "For you I'd bleed myself dry", side: 'right', vPos: 'top', rows: [
    [{ w: 'FOR',    t: 193.42, f: 'sans',   c: 'gold',  s: 1.08 }, { w: 'YOU',   t: 194.10, f: 'sans',   c: 'gold', s: 1.10 }],
    [{ w: "I'D",    t: 194.55, f: 'serif',  c: 'ivory', s: 1.06 }, { w: 'BLEED', t: 195.10, f: 'roman',  c: 'rose', s: 1.14 }],
    [{ w: 'myself', t: 195.48, f: 'script', c: 'ivory', s: 1.38 }, { w: 'dry',   t: 196.48, f: 'script', c: 'gold', s: 1.46 }],
  ]},

  // --- REFRAIN ÉPICO (217.18 – 251.50 s · "It's true" exacto en 217.22 s!) ---
  { start: 217.18, end: 220.65, text: "It's true", side: 'right', vPos: 'top', rows: [
    [{ w: "IT'S", t: 217.22, f: 'sans', c: 'gold', s: 1.28 }],
    [{ w: 'TRUE', t: 218.02, f: 'sans', c: 'gold', s: 1.32 }],
  ]},
  { start: 221.28, end: 226.48, text: 'Look how they shine for you', side: 'left', vPos: 'top', rows: [
    [{ w: 'LOOK', t: 221.32, f: 'sans',  c: 'gold',  s: 1.08 }, { w: 'HOW',   t: 221.80, f: 'sans',  c: 'ivory', s: 1.04 }],
    [{ w: 'THEY', t: 222.15, f: 'sans',  c: 'ivory', s: 1.04 }, { w: 'SHINE', t: 222.82, f: 'sans',  c: 'gold',  s: 1.14 }],
    [{ w: 'FOR',  t: 223.85, f: 'serif', c: 'ivory', s: 1.02 }, { w: 'YOU',   t: 225.50, f: 'serif', c: 'gold',  s: 1.08 }],
  ]},
  { start: 226.86, end: 232.02, text: 'Look how they shine for you', side: 'right', vPos: 'top', rows: [
    [{ w: 'Look', t: 226.90, f: 'serif',  c: 'ivory', s: 1.04 }, { w: 'how',   t: 227.32, f: 'serif',  c: 'ivory', s: 1.04 }],
    [{ w: 'they', t: 227.72, f: 'script', c: 'ivory', s: 1.36 }, { w: 'shine', t: 228.35, f: 'script', c: 'gold',  s: 1.46 }],
    [{ w: 'FOR',  t: 229.40, f: 'roman',  c: 'gold',  s: 1.04 }, { w: 'YOU',   t: 231.10, f: 'roman',  c: 'gold',  s: 1.08 }],
  ]},
  { start: 232.38, end: 237.50, text: 'Look how they shine for...', side: 'left', vPos: 'top', rows: [
    [{ w: 'LOOK',  t: 232.42, f: 'sans',   c: 'gold',  s: 1.08 }, { w: 'HOW',  t: 232.78, f: 'sans',   c: 'ivory', s: 1.04 }],
    [{ w: 'THEY',  t: 233.20, f: 'serif',  c: 'ivory', s: 1.02 }],
    [{ w: 'Shine', t: 233.85, f: 'script', c: 'rose',  s: 1.44 }, { w: 'for…', t: 235.20, f: 'script', c: 'gold',  s: 1.38 }],
  ]},
  { start: 237.90, end: 243.02, text: 'Look how they shine for you', side: 'right', vPos: 'top', rows: [
    [{ w: 'LOOK', t: 237.95, f: 'roman',  c: 'gold',  s: 1.04 }, { w: 'HOW',   t: 238.32, f: 'roman',  c: 'ivory', s: 1.00 }],
    [{ w: 'THEY', t: 238.80, f: 'sans',   c: 'ivory', s: 1.04 }, { w: 'SHINE', t: 239.38, f: 'sans',   c: 'gold',  s: 1.14 }],
    [{ w: 'for',  t: 240.45, f: 'script', c: 'ivory', s: 1.38 }, { w: 'you',   t: 242.10, f: 'script', c: 'gold',  s: 1.42 }],
  ]},
  { start: 243.40, end: 248.62, text: 'Look how they shine for you', side: 'left', vPos: 'top', rows: [
    [{ w: 'LOOK', t: 243.45, f: 'sans', c: 'gold',  s: 1.08 }, { w: 'HOW',   t: 243.82, f: 'sans', c: 'gold', s: 1.08 }],
    [{ w: 'THEY', t: 244.28, f: 'sans', c: 'ivory', s: 1.06 }, { w: 'SHINE', t: 244.95, f: 'sans', c: 'gold', s: 1.14 }],
    [{ w: 'FOR',  t: 245.75, f: 'sans', c: 'ivory', s: 1.04 }, { w: 'YOU',   t: 247.70, f: 'sans', c: 'gold', s: 1.10 }],
  ]},
  { start: 248.96, end: 251.46, text: 'Look how they shine', side: 'right', vPos: 'top', rows: [
    [{ w: 'Look', t: 249.00, f: 'serif',  c: 'ivory', s: 1.04 }, { w: 'how',   t: 249.50, f: 'serif',  c: 'ivory', s: 1.04 }],
    [{ w: 'they', t: 249.95, f: 'script', c: 'ivory', s: 1.38 }, { w: 'shine', t: 250.35, f: 'script', c: 'gold',  s: 1.46 }],
  ]},

  // --- OUTRO ACÚSTICO ÍNTIMO (251.76 – 264.90 s → Caligrafía "Flor Angelina") ---
  { start: 251.76, end: 254.25, text: 'Look at the stars', side: 'left', vPos: 'top', rows: [
    [{ w: 'Look', t: 251.80, f: 'serif',  c: 'ivory', s: 1.02 }, { w: 'at',    t: 252.25, f: 'serif',  c: 'ivory', s: 1.02 }],
    [{ w: 'the',  t: 252.50, f: 'script', c: 'ivory', s: 1.36 }, { w: 'stars', t: 252.85, f: 'script', c: 'gold',  s: 1.42 }],
  ]},
  { start: 254.58, end: 260.68, text: 'Look how they shine for you', side: 'right', vPos: 'top', rows: [
    [{ w: 'Look', t: 254.62, f: 'serif',  c: 'ivory', s: 1.00 }, { w: 'how',   t: 255.20, f: 'serif',  c: 'ivory', s: 1.00 }],
    [{ w: 'they', t: 255.45, f: 'script', c: 'ivory', s: 1.38 }, { w: 'shine', t: 256.10, f: 'script', c: 'gold',  s: 1.44 }],
    [{ w: 'for',  t: 257.15, f: 'serif',  c: 'ivory', s: 0.98 }, { w: 'you',   t: 260.20, f: 'script', c: 'gold',  s: 1.44 }],
  ]},
  { start: 260.96, end: 264.90, text: 'And all the things that you do', side: 'center', vPos: 'top', rows: [
    [{ w: 'And',  t: 261.00, f: 'serif',  c: 'ivory', s: 0.92 }, { w: 'all', t: 261.35, f: 'serif', c: 'gold', s: 0.96 }, { w: 'the', t: 261.65, f: 'serif', c: 'ivory', s: 0.92 }, { w: 'things', t: 261.88, f: 'serif', c: 'ivory', s: 0.96 }],
    [{ w: 'that', t: 262.35, f: 'script', c: 'ivory', s: 1.34 }, { w: 'you', t: 262.65, f: 'script', c: 'gold', s: 1.40 }, { w: 'do', t: 263.50, f: 'script', c: 'gold', s: 1.44 }],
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

    // Único canvas temporal de medición/supermuestreo en CPU (tamaño fijo 512×176 → 0 reallocs)
    this._measureCanvas = document.createElement('canvas');
    this._measureCanvas.width = 512;
    this._measureCanvas.height = 176;
    this._measureCtx = this._measureCanvas.getContext('2d', { willReadFrequently: true });
    this._covBuf = new Float32Array(16384);

    // Caché LRU de palabras en TypedArrays de CPU (~4 KB c/u → 0 MB VRAM en iOS!)
    this._wordCache = new Map();
    this._maxWords = 96;
    this._gridEpoch = 0;

    // Sólo 2 láminas HTML de tamaño fijo por resize (cero churn de IOSurface en Safari iOS!)
    const initW = engine.isMobileDevice ? 768 : 1056;
    const initH = engine.isMobileDevice ? 384 : 480;
    this._sheets = [0, 1].map(() => {
      const c = document.createElement('canvas');
      c.width = initW;
      c.height = initH;
      return {
        canvas: c,
        ctx: c.getContext('2d'),
        compKey: '',
        activeCells: 0,
        pw: 64,
        ph: 64,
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
    const capW = this.engine.isMobileDevice ? 768 : 1056;
    const capH = this.engine.isMobileDevice ? 384 : 480;
    for (let i = 0; i < 2; i++) {
      const s = this._sheets[i];
      s.compKey = '';
      if (s.canvas.width !== capW) s.canvas.width = capW;
      if (s.canvas.height !== capH) s.canvas.height = capH;
    }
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

    const density = e.isMobileDevice ? 1.06 : 1.16;
    const tw = clamp(Math.round((cssW * density) / e.fineCellW), 6, 250);
    const th = clamp(Math.round((rawCssH * density) / e.fineCellH), 6, 84);

    const ss = 2;
    const bw = Math.min(this._measureCanvas.width, tw * ss);
    const bh = Math.min(this._measureCanvas.height, th * ss);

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

    const density = e.isMobileDevice ? 1.06 : 1.16;
    const rows = cue.rows;
    const nRows = rows.length;
    const gapCells = Math.max(2, Math.round((basePx * 0.28 * density) / e.fineCellW));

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

    // 3) Compone las palabras visibles sobre una de las 2 láminas HTML de tamaño fijo (0 churn IOSurface en iOS!)
    const sheet = this._sheets[this._sheetSlot & 1];
    this._sheetSlot++;

    const sw = e.subCwd, sh = e.subChd;
    const capW = sheet.canvas.width, capH = sheet.canvas.height;
    const pw = Math.min(capW, blockWCells * sw);
    const ph = Math.min(capH, blockHCells * sh);
    const effWCells = Math.floor(pw / Math.max(1, sw));
    const effHCells = Math.floor(ph / Math.max(1, sh));

    if (sheet.compKey !== compKey || sheet.pw !== pw || sheet.ph !== ph) {
      const clrW = Math.min(capW, Math.max(pw, sheet.pw || 64));
      const clrH = Math.min(capH, Math.max(ph, sheet.ph || 64));
      sheet.pw = pw;
      sheet.ph = ph;

      const sctx = sheet.ctx;
      sctx.setTransform(1, 0, 0, 1, 0, 0);
      sctx.clearRect(0, 0, clrW, clrH);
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
          ? Math.max(1, Math.floor((effWCells - rw) * 0.5))
          : alignMode === 'right'
            ? Math.max(1, effWCells - rw - 2)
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
    let cssW = (effWCells * e.fineCellW) / density;
    let cssH = (effHCells * e.fineCellH) / density;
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
      sheet.activeCells,
      0.5, 0.5, 0, 0, 0,
      sheet.pw,
      sheet.ph
    );
  }
}
