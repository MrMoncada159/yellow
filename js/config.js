/**
 * config.js — Fuente única de verdad de la obra cinematográfica "Flor Angelina".
 * --------------------------------------------------------------------------
 * Calibrado al milisegundo real sobre los 10 424 frames MPEG de
 * "Coldplay - Yellow.mp3" (272.300 s, guitarra inicial en 2.18 s) y diseñado
 * mobile/tablet-first como un Edit visual narrativo en código ASCII puro.
 */

/* ------------------------------------------------------------------------ */
/*  Capas de composición (orden estricto de abajo → arriba)                 */
/* ------------------------------------------------------------------------ */
export const LAYER = Object.freeze({
  SKY: 0,        // Cielo estrellado + Vía Láctea + estrellas fugaces
  GARDEN: 1,     // Flores volumétricas 3D + ramo giratorio en ASCII
  PORTRAIT: 2,   // Retratos, ramo real y video en ASCII nítido sin sobre-zoom
  BUTTERFLY: 3,  // Mariposas tropicales 2.5D y crisálidas
  LYRICS: 4,     // Líricas cinéticas en ASCII multi-tipografía + firma final
});
export const LAYER_COUNT = 5;
export const LAYER_NAMES = Object.freeze(['sky', 'garden', 'portrait', 'butterfly', 'lyrics']);

/* ------------------------------------------------------------------------ */
/*  Audio / reloj maestro                                                    */
/* ------------------------------------------------------------------------ */
export const AUDIO = Object.freeze({
  src: 'Coldplay - Yellow.mp3',
  startAtSec: 2.05,                      // salta los 2.05 s de silencio digital inicial del MP3
  syncOffsetDefault: 0.0,
  offsetStep: 0.1,
  offsetFineStep: 0.01,
  offsetStorageKey: 'yellow-ascii.syncOffset.v5',
  autoLatencyCompensation: false,
  clock: {
    maxExtrapolation: 0.20,
    hardResync: 0.045,
    slew: 0.22,
  },
});

/* ------------------------------------------------------------------------ */
/*  Análisis espectral principal (bandas)                                    */
/* ------------------------------------------------------------------------ */
export const ANALYSIS = Object.freeze({
  fftSize: 2048,
  smoothing: 0.80,
  minDecibels: -100,
  maxDecibels: -25,
  bands: Object.freeze({
    bass: [20, 150],
    mids: [150, 2000],
    highs: [2000, 12000],
  }),
  gain: Object.freeze({ bass: 1.18, mids: 1.65, highs: 2.6, energy: 3.2 }),
  curve: 1.55,
  agc: Object.freeze({ mix: 0.35, halfLife: 8, floor: 0.12 }),
  envelope: Object.freeze({ attack: 0.028, release: 0.20 }),
});

/* ------------------------------------------------------------------------ */
/*  Detector de transientes (beatPulse)                                      */
/* ------------------------------------------------------------------------ */
export const BEAT = Object.freeze({
  fftSize: 1024,
  smoothing: 0.0,
  kick: [40, 160],
  strum: [150, 4000],
  kickWeight: 0.62,
  strumWeight: 0.38,
  history: 43,
  sensitivity: 1.48,
  minFlux: 0.006,
  refractory: 0.16,
  decay: 0.16,
  warmup: 8,
  bpmRange: Object.freeze([60, 200]),
});

/* ------------------------------------------------------------------------ */
/*  Grilla ASCII responsiva + Subgrilla Micro-ASCII Ultra-Densa             */
/* ------------------------------------------------------------------------ */
export const GRID = Object.freeze({
  fontFamily: "'JetBrains Mono', 'Fira Code', 'Courier New', monospace",
  // Optimizado para nitidez fina en móviles (390px), tablets (768px) y PC (1080p)
  fontBase: 5.2,
  fontSlope: 0.0052,
  minFont: 7.5,
  maxFont: 18,
  fontStep: 0.5,
  lineHeight: 1.12,
  maxCells: 34000,
  maxCellsMobile: 12500,
  fineSub: 2,                            // 2×2 micro-celdas por celda base
  maxDpr: 2.5,
  maxDprMobile: 1.65,                    // blindaje total anti-Jetsam en Safari iOS (<15 MB VRAM estática)
  fallbackAdvance: 0.6,
});

export const COMPOSITE = Object.freeze({
  occlusion: 0.5,
  minAlpha: 0.012,
  glowMin: 0.06,
  fineGlowMin: 0.16,
});

export const ATLAS = Object.freeze({
  size: 1024,                            // 4 MB RGBA en escritorio
  sizeMobile: 768,                       // 2.25 MB RGBA en iOS/móvil (>3 600 glifos)
  fineSize: 512,                         // 1 MB RGBA (>6 000 micro-glifos HD)
  maxGlyphs: 256,
  maxFineGlyphs: 48,
  glowBlur: 4,
  fineGlowBlur: 2.5,
});

/* ------------------------------------------------------------------------ */
/*  Paleta                                                                   */
/* ------------------------------------------------------------------------ */
export const PALETTE = Object.freeze({
  black: 0x000000,
  gold: 0xffc83d,
  goldDeep: 0xb8730f,
  goldLight: 0xfff1c4,
  white: 0xffffff,
});

/* ------------------------------------------------------------------------ */
/*  Cielo estrellado (Layer 0)                                               */
/* ------------------------------------------------------------------------ */
export const STARFIELD = Object.freeze({
  seed: 0x59454c4c,
  layers: Object.freeze([
    {
      name: 'far', density: 0.0095, max: 820, glyphs: ['·', '·', '.'],
      colorA: 0x3c4766, colorB: 0x9aa8cc, alpha: [0.15, 0.46],
      drift: [-0.0030, 0.0009], parallax: 0.006, twinkle: [0.25, 0.9],
      breath: 0.006, beatGain: 0.12, glow: 0.0, flare: false,
    },
    {
      name: 'mid', density: 0.0048, max: 420, glyphs: ['.', '+', '*'],
      colorA: 0x7d8cb8, colorB: 0xe3e9ff, alpha: [0.28, 0.76],
      drift: [-0.0062, 0.0018], parallax: 0.014, twinkle: [0.45, 1.6],
      breath: 0.012, beatGain: 0.35, glow: 0.12, flare: false,
    },
    {
      name: 'near', density: 0.0018, max: 180, glyphs: ['+', '*', '✦'],
      colorA: 0xd9d2b8, colorB: 0xfff1c4, alpha: [0.48, 0.98],
      drift: [-0.0115, 0.0034], parallax: 0.03, twinkle: [0.7, 2.3],
      breath: 0.024, beatGain: 0.75, glow: 0.4, flare: true,
    },
  ]),
  beatTint: 0xffc83d,
  beatTintAmount: 0.65,
  baseTwinkle: 0.35,
  highsTwinkle: 0.55,
  energyDrift: 0.9,
  pointerEase: 2.5,
  autoSway: 0.35,
  flareThreshold: 0.88,
  waves: Object.freeze({
    max: 5,
    minPulse: 0.74,
    minInterval: 0.48,
    life: 2.6,
    speed: 0.42,
    glyph: '·',
    color: 0x9a7330,
    alpha: 0.20,
    wobble: 0.6,
    maxPoints: 800,
  }),
});

/* ------------------------------------------------------------------------ */
/*  Pulso dorado de la pantalla de inicio                                    */
/* ------------------------------------------------------------------------ */
export const PULSE = Object.freeze({
  radius: 0.072,
  breathPeriod: 2.6,
  igniteDuration: 1.6,
  rekindleDuration: 1.4,
  ramp: Object.freeze(['·', ':', '+', '*', '✦']),
  core: 0xfff7e0,
  mid: 0xffcc3d,
  edge: 0xa8650c,
  ringGlyph: '·',
  ringSpan: 3.4,
  ringAlpha: 0.38,
  glow: 0.85,
});

/* ------------------------------------------------------------------------ */
/*  Procesador Multimedia ASCII estilo @pythonascii (Sin Sobre-Zoom!)        */
/* ------------------------------------------------------------------------ */
export const MEDIA = Object.freeze({
  // Rampa de densidad óptica limpia + contornos Sobel (- \ | /) estilo Referencia2
  ramp: ' ·.:+o*x%#&8@W',
  edgeGlyphs: Object.freeze(['-', '\\', '|', '/']),
  dissolveGlyphs: Object.freeze(['·', '.', ':', '+', '*', '✦']),
  blackCutoff: 0.048,
  // Encuadre editorial respirable (54–62% del viewport → 0 exceso de zoom, máxima nitidez óptica!)
  fitMarginDesktop: 0.56,
  fitMarginMobile: 0.62,
  // Submuestreo interno extra (1.28× más celdas por retrato dentro del marco compacto)
  internalDensityBoost: 1.28,
  internalDensityBoostMobile: 1.12,
  videoFps: 24,
  temporalSmooth: 0.28,
  maxBakeSide: 340,
  maxBakeSideMobile: 224,
  grade: Object.freeze({
    amber: 0xffb300,
    gold: 0xffd54f,
    cream: 0xfff8e1,
    rose: 0xf48fb1,
    espresso: 0x7a5644,
  }),
  sources: Object.freeze({
    eyes: Object.freeze({
      kind: 'image',
      src: '940945165_1904935527311208_7674399911461368065_n_.jpg',
      label: '1 · Ojos (mirada limpia sin ruido JPEG)',
      crop: Object.freeze([0.015, 0.374, 0.970, 0.250]),
      rotQuarter: 0,
      denoise: 2,             // elimina bloques JPEG del archivo de 14 KB
      black: 0.03, white: 0.94, gamma: 0.86,
      shadowLift: 0.62, highlightCompress: 0.30,
      localContrast: 0.38, sobelGain: 0.42, edgeStrength: 0.52,
      hairSheen: 0.30, eyeSpecBoost: 1.0, vividMix: 0.48,
      wallSuppress: 0.0, tileSuppress: 0.0,
      warmth: 0.12, glowPeak: 0.24, mobileZoom: 1.04,
      vignette: Object.freeze({ cx: 0.50, cy: 0.51, rx: 0.50, ry: 0.49, inner: 0.36, sigma: 0.34 }),
    }),
    silhouette_1: Object.freeze({
      kind: 'image',
      src: 'WhatsApp Image 2026-12-05 at 10.46.36 PM (2).jpeg',
      label: '2 · Silueta 1 (cabello sedoso + ramo vibrante)',
      crop: Object.freeze([0.092, 0.065, 0.765, 0.895]),
      rotQuarter: 0,
      denoise: 1,
      black: 0.04, white: 0.93, gamma: 0.90,
      shadowLift: 0.34, highlightCompress: 0.14,
      localContrast: 0.48, sobelGain: 0.48, edgeStrength: 0.58,
      hairSheen: 0.92, eyeSpecBoost: 0.0, vividMix: 0.58,
      wallSuppress: 0.74, tileSuppress: 0.0,
      warmth: 0.10, glowPeak: 0.24, mobileZoom: 0.96,
      vignette: Object.freeze({ cx: 0.46, cy: 0.54, rx: 0.50, ry: 0.51, inner: 0.36, sigma: 0.34 }),
    }),
    silhouette_2: Object.freeze({
      kind: 'image',
      src: 'WhatsApp Image 2026-12-05 at 10.46.36 PM (3).jpeg',
      label: '3 · Silueta 2 (vestido blanco + ondas de cabello)',
      crop: Object.freeze([0.085, 0.150, 0.765, 0.820]),
      rotQuarter: 0,
      denoise: 1,
      black: 0.05, white: 0.95, gamma: 0.92,
      shadowLift: 0.32, highlightCompress: 0.12,
      localContrast: 0.46, sobelGain: 0.50, edgeStrength: 0.58,
      hairSheen: 0.96, eyeSpecBoost: 0.0, vividMix: 0.56,
      wallSuppress: 0.70, tileSuppress: 0.0, protectDress: true,
      warmth: 0.10, glowPeak: 0.25, mobileZoom: 0.96,
      vignette: Object.freeze({ cx: 0.47, cy: 0.53, rx: 0.49, ry: 0.51, inner: 0.36, sigma: 0.34 }),
    }),
    portrait_bed: Object.freeze({
      kind: 'image',
      src: 'WhatsApp Image 2026-12-05 at 10.46.36 PM (5).jpeg',
      label: '4 · Retrato en cama (encuadre medio limpio)',
      crop: Object.freeze([0.015, 0.145, 0.970, 0.610]),
      rotQuarter: 3,
      denoise: 1,
      black: 0.04, white: 0.94, gamma: 0.90,
      shadowLift: 0.38, highlightCompress: 0.18,
      localContrast: 0.46, sobelGain: 0.48, edgeStrength: 0.54,
      hairSheen: 0.68, eyeSpecBoost: 0.92, vividMix: 0.52,
      wallSuppress: 0.0, tileSuppress: 0.0,
      warmth: 0.10, glowPeak: 0.24, mobileZoom: 0.98,
      vignette: Object.freeze({ cx: 0.49, cy: 0.40, rx: 0.50, ry: 0.50, inner: 0.36, sigma: 0.34 }),
    }),
    smile_0: Object.freeze({
      kind: 'image',
      src: 'WhatsApp Image 2026-12-05 at 10.46.36 PM.jpeg',
      label: '5a · Sonrisa 1 (mirada serena · 0°)',
      crop: Object.freeze([0.010, 0.048, 0.470, 0.350]),
      rotQuarter: 0,
      denoise: 1,
      black: 0.05, white: 0.87, gamma: 0.89,
      shadowLift: 0.42, highlightCompress: 0.14,
      localContrast: 0.46, sobelGain: 0.48, edgeStrength: 0.52,
      hairSheen: 0.72, eyeSpecBoost: 0.80, vividMix: 0.50,
      wallSuppress: 0.0, tileSuppress: 0.0,
      warmth: 0.10, glowPeak: 0.22, mobileZoom: 0.96,
      vignette: Object.freeze({ cx: 0.45, cy: 0.42, rx: 0.49, ry: 0.50, inner: 0.35, sigma: 0.33 }),
    }),
    smile_1: Object.freeze({
      kind: 'image',
      src: 'WhatsApp Image 2026-12-05 at 10.46.36 PM.jpeg',
      label: '5b · Sonrisa 2 (gran sonrisa radiante)',
      crop: Object.freeze([0.525, 0.068, 0.468, 0.318]),
      rotQuarter: 3,
      denoise: 1,
      black: 0.05, white: 0.92, gamma: 0.90,
      shadowLift: 0.36, highlightCompress: 0.18,
      localContrast: 0.48, sobelGain: 0.48, edgeStrength: 0.54,
      hairSheen: 0.75, eyeSpecBoost: 0.68, vividMix: 0.52,
      wallSuppress: 0.0, tileSuppress: 0.72,
      warmth: 0.10, glowPeak: 0.22, mobileZoom: 0.98,
      vignette: Object.freeze({ cx: 0.46, cy: 0.42, rx: 0.48, ry: 0.49, inner: 0.34, sigma: 0.32 }),
    }),
    smile_2: Object.freeze({
      kind: 'image',
      src: 'WhatsApp Image 2026-12-05 at 10.46.36 PM.jpeg',
      label: '5c · Sonrisa 3 (gesto tierno limpio)',
      crop: Object.freeze([0.055, 0.465, 0.440, 0.298]),
      rotQuarter: 3,
      denoise: 1,
      black: 0.05, white: 0.92, gamma: 0.90,
      shadowLift: 0.38, highlightCompress: 0.18,
      localContrast: 0.48, sobelGain: 0.48, edgeStrength: 0.54,
      hairSheen: 0.75, eyeSpecBoost: 0.75, vividMix: 0.52,
      wallSuppress: 0.0, tileSuppress: 0.72,
      warmth: 0.10, glowPeak: 0.22, mobileZoom: 0.98,
      vignette: Object.freeze({ cx: 0.47, cy: 0.43, rx: 0.48, ry: 0.49, inner: 0.34, sigma: 0.32 }),
    }),
    smile_3: Object.freeze({
      kind: 'image',
      src: 'WhatsApp Image 2026-12-05 at 10.46.36 PM.jpeg',
      label: '5d · Sonrisa 4 (sonrisa dulce)',
      crop: Object.freeze([0.525, 0.458, 0.468, 0.285]),
      rotQuarter: 3,
      denoise: 1,
      black: 0.05, white: 0.92, gamma: 0.90,
      shadowLift: 0.38, highlightCompress: 0.18,
      localContrast: 0.48, sobelGain: 0.48, edgeStrength: 0.54,
      hairSheen: 0.75, eyeSpecBoost: 0.72, vividMix: 0.52,
      wallSuppress: 0.0, tileSuppress: 0.74,
      warmth: 0.10, glowPeak: 0.22, mobileZoom: 0.98,
      vignette: Object.freeze({ cx: 0.44, cy: 0.40, rx: 0.48, ry: 0.49, inner: 0.34, sigma: 0.32 }),
    }),
    bouquet_real: Object.freeze({
      kind: 'image',
      src: 'WhatsApp Image 2026-12-05 at 10.46.36 PM (4).jpeg',
      label: '7 · Su ramo real (Lirio Stargazer + Gerberas)',
      crop: Object.freeze([0.145, 0.040, 0.835, 0.920]),
      rotQuarter: 0,
      denoise: 1,
      black: 0.04, white: 0.96, gamma: 0.90,
      shadowLift: 0.28, highlightCompress: 0.14,
      localContrast: 0.48, sobelGain: 0.48, edgeStrength: 0.62,
      hairSheen: 0.0, eyeSpecBoost: 0.0, vividMix: 0.65,
      wallSuppress: 0.0, tileSuppress: 0.0,
      warmth: 0.06, glowPeak: 0.26, mobileZoom: 0.96,
      vignette: Object.freeze({ cx: 0.49, cy: 0.50, rx: 0.50, ry: 0.50, inner: 0.36, sigma: 0.34 }),
    }),
    video: Object.freeze({
      kind: 'video',
      src: 'WhatsApp Video 2026-12-05 at 10.46.36 PM.mp4',
      label: '6 · Video tierno (gesto nariz nítido · 28 FPS)',
      crop: Object.freeze([0.010, 0.215, 0.980, 0.595]),
      rotQuarter: 3,
      denoise: 2,             // elimina macrobloques H.264 del video de 54 KB!
      black: 0.03, white: 0.92, gamma: 0.85,
      shadowLift: 0.48, highlightCompress: 0.22,
      localContrast: 0.34, sobelGain: 0.34, edgeStrength: 0.46,
      hairSheen: 0.68, eyeSpecBoost: 0.92, vividMix: 0.56,
      wallSuppress: 0.0, tileSuppress: 0.0,
      warmth: 0.08, glowPeak: 0.24, mobileZoom: 0.96,
      vignette: Object.freeze({ cx: 0.50, cy: 0.46, rx: 0.49, ry: 0.50, inner: 0.36, sigma: 0.34 }),
    }),
  }),
});

/* ------------------------------------------------------------------------ */
/*  Motor Botánico Volumétrico 3D + Escenas Hero (Estilo Referencia1 y 2)    */
/* ------------------------------------------------------------------------ */
export const BOTANY = Object.freeze({
  demoDuration: 14.0,
  pollenPool: 140,
  pollenHighsThreshold: 0.14,
  restMax: 0.65,
  palette: Object.freeze({
    stemDark: 0x2e5718,
    stemMid: 0x558b2f,
    stemLight: 0x81c784,
    leafVein: 0xaed581,
    lilyEdge: 0xfffde7,
    lilyCrimson: 0xec407a,
    lilyPink: 0xf48fb1,
    lilyThroat: 0xc5e1a5,
    lilySpeck: 0xad1457,
    lilyAnther: 0xffb300,
    lilyAntherDeep: 0xe65100,
    gerberaYellowA: 0xfbc02d,
    gerberaYellowB: 0xffee58,
    gerberaYellowC: 0xfff59d,
    gerberaOrangeA: 0xe64a19,
    gerberaOrangeB: 0xff5722,
    gerberaOrangeC: 0xff7043,
    gerberaWhiteA: 0xcfd8dc,
    gerberaWhiteB: 0xfafafa,
    gerberaWhiteC: 0xffffff,
    gerberaDisk: 0x3e2723,
    gerberaDiskMid: 0x5d4037,
    gerberaRing: 0xffd54f,
    budGreen: 0x81c784,
    budTip: 0xf48fb1,
    solidagoGold: 0xffd54f,
    solidagoAmber: 0xffb300,
    roseDeep: 0x880e4f,
    roseMid: 0xd81b60,
    roseRim: 0xff80ab,
    tulipGold: 0xffea00,
    tulipFlame: 0xff3d00,
    pollen: 0xffe082,
  }),
  safeZone: Object.freeze({
    desktop: Object.freeze({ cx: 0.50, cy: 0.46, rx: 0.28, ry: 0.38 }),
    mobile: Object.freeze({ cx: 0.50, cy: 0.42, rx: 0.44, ry: 0.28 }),
  }),
});

/* ------------------------------------------------------------------------ */
/*  Motor de Mariposas Tropicales y Crisálidas (Layer 3)                     */
/* ------------------------------------------------------------------------ */
export const BUTTERFLIES = Object.freeze({
  catalogUrl: './mariposas.txt',
  maxPool: 36,
  swarmCount: 25,
  chrysalisCount: 6,
  stardustPool: 220,
  chrysalisDuration: 6.2,
  separationRadius: 0.092,
  separationForce: 480,
  maxSpeed: 150,
  flapHzRange: Object.freeze([2.2, 4.3]),
  archetypes: Object.freeze({
    glasswing:    Object.freeze({ border: 0xd87d4a, inner: 0xdfe8ec, accent: 0xfff8e1, body: 0x5d4037, alpha: 0.52, scale: 1.05 }),
    morpho:       Object.freeze({ border: 0x142238, inner: 0x00b0ff, accent: 0x40c4ff, flash: 0xe1f5fe, body: 0x1c2833, alpha: 0.96, scale: 1.18 }),
    sulphur:      Object.freeze({ border: 0xfbc02d, inner: 0xffee58, accent: 0xfff59d, body: 0x8d6e00, alpha: 0.96, scale: 1.12 }),
    monarch:      Object.freeze({ border: 0x2e1b14, inner: 0xff7043, accent: 0xffffff, vein: 0x3e2723, body: 0x211814, alpha: 0.96, scale: 1.10 }),
    malachite:    Object.freeze({ border: 0x3e2723, inner: 0x69f0ae, accent: 0xb9f6ca, body: 0x2e1f18, alpha: 0.95, scale: 1.08 }),
    pink_ghost:   Object.freeze({ border: 0xad6b7d, inner: 0xe8e0e5, accent: 0xf48fb1, hind: 0xec407a, body: 0x5c3a44, alpha: 0.62, scale: 1.04 }),
    giant_owl:    Object.freeze({ border: 0x3e2c22, inner: 0x8d6e63, accent: 0xffd54f, pupil: 0x18120e, body: 0x2b1e17, alpha: 0.96, scale: 1.34 }),
    eighty_eight: Object.freeze({ border: 0x24171c, inner: 0xff1744, accent: 0xffffff, body: 0x24161a, alpha: 0.96, scale: 1.02 }),
  }),
});

/* ------------------------------------------------------------------------ */
/*  Líricas Cinéticas en ASCII Multi-Tipografía (Layer 4 — Estilo Edit)      */
/* ------------------------------------------------------------------------ */
export const LYRICS = Object.freeze({
  ramp: ' ·.:+*x%#&@W',
  edgeGlyphs: Object.freeze(['-', '\\', '|', '/']),
  goldColor: 0xffd600,         // amarillo vibrante editorial (#FFD600, fiel a referencia.mp4)
  warmGold: 0xffe066,
  ivoryColor: 0xfff8e7,        // marfil luminoso para contraste tipográfico
  roseAccent: 0xff80ab,        // acento cálido en palabras románticas
  popDuration: 0.14,           // golpe elástico instantáneo en cada palabra cantada
  exitDuration: 0.34,          // corte limpio estilo Edit entre frases/subfrases
  fonts: Object.freeze({
    sans:   "900 {px}px 'Montserrat', 'Arial Black', 'Impact', sans-serif",
    serif:  "italic 700 {px}px 'Playfair Display', 'Georgia', 'Times New Roman', serif",
    script: "400 {px}px 'Great Vibes', 'Dancing Script', 'Brush Script MT', cursive",
    roman:  "700 {px}px 'Cinzel', 'Georgia', serif",
    mono:   "800 {px}px 'JetBrains Mono', 'Courier New', monospace",
  }),
});

/* ------------------------------------------------------------------------ */
/*  Firma Caligráfica Final "Flor Angelina" (Sincronizada al Outro Real)     */
/* ------------------------------------------------------------------------ */
export const SIGNATURE = Object.freeze({
  textFull: 'Flor Angelina',
  mobileLines: Object.freeze(['Flor', 'Angelina']),
  fontStack: "400 {px}px 'Great Vibes', 'Dancing Script', 'Segoe Script', cursive",
  startSec: 263.4,             // entra suave al cerrar "that you do" sobre el último acorde acústico
  sweepStartSec: 268.6,        // brisa lateral de pétalos tras extinguirse la guitarra (267.6s)
  endSec: 270.5,               // disolución completa hacia negro puro
  writeDuration: 4.5,
  breezePetals: 32,
  guidePointsCount: 32,
});

export const TIMELINE = Object.freeze({
  blackoutStartSec: 270.5,     // silencio final real del MP3 (270.5 – 272.0 s)
  loopRestartSec: 272.0,       // ~1.5 s de paz en #000000 y reinicio limpio en startAtSec (2.05s)
});
