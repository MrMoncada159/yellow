/**
 * butterflies.js — Motor de Mariposas Tropicales y Crisálidas (Paso 4).
 * --------------------------------------------------------------------------
 *  · Lee dinámicamente `./mariposas.txt` (50 especies reales) y las clasifica
 *    en sus 5 familias documentadas, asignando a cada una su paleta fiel y uno
 *    de los 8 arquetipos procedurales 2.5D:
 *      glasswing (Greta oto) · morpho (Morpho helenor/cypris) · sulphur
 *      (Phoebis sennae) · monarch (Danaus plexippus) · malachite (Siproeta
 *      stelenes) · pink_ghost (Cithaerias pireta) · giant_owl (Caligo memnon)
 *      · eighty_eight (Diaethria anna).
 *  · Aleteo 2.5D real: ancho proyectado con Math.cos(wingPhase), alabeo e
 *    inclinación según el vector velocidad y transición dinámica de glifos
 *    entre ala abierta, semiabierta y cerrada: ()[]{}<>\/|#*+=:.- (+ O, 8, ·).
 *  · Metamorfosis completa desde crisálidas colgantes ancladas a tallos/hojas
 *    vivos de `botany.js` (0.0 → 1.0: pupa → pulso bass → grieta → eclosión).
 *  · Física fluida con campo de flujo rotacional (curl-noise sin sumideros) +
 *    separación Boids anti-aglomeración y 4 modos coreográficos:
 *      'wander' | 'orbit' | 'vortex' | 'guideToTarget'.
 *  · Cero basura por frame (pools tipados preasignados) sobre `LAYER.BUTTERFLY`.
 */
import { LAYER, BUTTERFLIES } from './config.js?v=5';
import { clamp, lerpColor } from './engine.js?v=5';

const PI = Math.PI;
const TAU = PI * 2;

/* ======================================================================== */
/*  Familias taxonómicas / cromáticas de mariposas.txt                      */
/* ======================================================================== */
export const BUTTERFLY_FAMILIES = Object.freeze([
  { id: 'morpho_blue',        name: 'Azules Morpho e iridiscentes' },
  { id: 'glasswing',          name: 'Alas de cristal y fantasmas del bosque' },
  { id: 'warm_vibrant',       name: 'Rojas, naranjas y amarillas vibrantes' },
  { id: 'emerald_green',      name: 'Verdes y tonos esmeralda' },
  { id: 'giants_owls_unique', name: 'Gigantes, búhos y patrones únicos' },
]);

/** Mapea el título de sección del archivo mariposas.txt a una de las 5 familias. */
function classifySectionHeader(line) {
  const s = line.toLowerCase();
  if (s.includes('transparentes') || s.includes('fantasmas')) return 1;
  if (s.includes('rojas') || s.includes('naranjas') || s.includes('amarillas')) return 2;
  if (s.includes('verdes') || s.includes('esmeralda')) return 3;
  if (s.includes('gigantes') || s.includes('búhos') || s.includes('curiosos') || s.includes('patrones')) return 4;
  return 0;
}

/**
 * Deriva el arquetipo visual y la paleta cromática exacta de cada una de las
 * 50 especies a partir de su nombre científico y descripción en mariposas.txt.
 */
function buildSpeciesVisuals(num, common, sci, desc, familyIdx) {
  const s = sci.toLowerCase();
  const d = desc.toLowerCase();
  const A = BUTTERFLIES.archetypes;

  // 1) Los 8 protagonistas explícitos + parientes directos de género
  if (s.includes('greta oto')) {
    return { archetype: 'glasswing', ...A.glasswing, hasTails: false };
  }
  if (s.includes('cithaerias')) {
    const merolina = s.includes('merolina');
    return {
      archetype: 'pink_ghost',
      ...A.pink_ghost,
      accent: merolina ? 0xce93d8 : 0xf48fb1,
      hind: merolina ? 0xba68c8 : 0xec407a,
      hasTails: false,
    };
  }
  if (s.includes('phoebis sennae')) {
    return { archetype: 'sulphur', ...A.sulphur, hasTails: false };
  }
  if (s.includes('danaus')) {
    const queen = s.includes('gilippus');
    return {
      archetype: 'monarch',
      ...A.monarch,
      inner: queen ? 0xc84b28 : 0xff7043,
      hasTails: false,
    };
  }
  if (s.includes('siproeta stelenes') || s.includes('philaethria')) {
    const dido = s.includes('philaethria');
    return {
      archetype: 'malachite',
      ...A.malachite,
      inner: dido ? 0x00e676 : 0x69f0ae,
      scale: dido ? 1.10 : 1.02,
      hasTails: false,
    };
  }
  if (s.includes('caligo')) {
    const atreus = s.includes('atreus');
    const euri = s.includes('eurilochus');
    return {
      archetype: 'giant_owl',
      ...A.giant_owl,
      inner: atreus ? 0x7e57c2 : euri ? 0x90a4ae : 0x8d6e63,
      accent: 0xffd54f,
      scale: euri ? 1.38 : 1.32,
      hasTails: false,
    };
  }
  if (s.includes('diaethria')) {
    const clymena = s.includes('clymena');
    return {
      archetype: 'eighty_eight',
      ...A.eighty_eight,
      inner: clymena ? 0xd50000 : 0xff1744,
      hasTails: false,
    };
  }
  if (s.includes('morpho')) {
    if (s.includes('polyphemus')) {
      return { archetype: 'morpho', border: 0x455a64, inner: 0xeceff1, accent: 0xffffff, flash: 0xffffff, body: 0x37474f, alpha: 0.88, scale: 1.16, hasTails: false };
    }
    if (s.includes('theseus')) {
      return { archetype: 'morpho', border: 0x3e2723, inner: 0xd7ccc8, accent: 0xffe0b2, flash: 0xfff8e1, body: 0x3e2723, alpha: 0.94, scale: 1.24, hasTails: false };
    }
    if (s.includes('cypris')) {
      return { archetype: 'morpho', border: 0x101820, inner: 0x00e5ff, accent: 0xffffff, flash: 0xffffff, body: 0x102027, alpha: 0.96, scale: 1.14, hasTails: false };
    }
    if (s.includes('menelaus')) {
      return { archetype: 'morpho', border: 0x101820, inner: 0x0091ea, accent: 0x40c4ff, flash: 0xe1f5fe, body: 0x102027, alpha: 0.96, scale: 1.20, hasTails: false };
    }
    return { archetype: 'morpho', ...A.morpho, hasTails: false };
  }

  // 2) Herencia inteligente para las restantes especies de las 5 familias
  const hasTails = d.includes('colas');

  if (familyIdx === 0) {
    // Onda azul, Reina azul, Agrias, Espejo azul, Licénido
    let inner = 0x29b6f6, accent = 0x80d8ff;
    if (d.includes('rojo')) { inner = 0xff1744; accent = 0x2979ff; }
    else if (d.includes('turquesa')) { inner = 0x1de9b6; accent = 0x1e272c; }
    else if (d.includes('violáceo')) { inner = 0x7c4dff; accent = 0x82b1ff; }
    else if (d.includes('celeste')) { inner = 0x4fc3f7; accent = 0xe1f5fe; }
    return {
      archetype: 'morpho',
      border: 0x141e28, inner, accent, flash: 0xe1f5fe, body: 0x1a242f,
      alpha: 0.94, scale: d.includes('pequeña') ? 0.82 : 1.04, hasTails,
    };
  }

  if (familyIdx === 1) {
    // Tigre de ala clara, Alas de vidrio rayada, Sátiro transparente
    let border = 0xd87d4a, accent = 0xfff8e1;
    if (d.includes('naranjas')) { border = 0xff8f00; accent = 0xffee58; }
    else if (d.includes('venas oscuras')) { border = 0x3e2723; accent = 0xd7ccc8; }
    else if (d.includes('ámbar')) { border = 0xffb300; accent = 0xffe082; }
    return {
      archetype: 'glasswing',
      border, inner: 0xe0e6ea, accent, body: 0x4e342e, alpha: 0.48, scale: 0.96, hasTails,
    };
  }

  if (familyIdx === 2) {
    // Rojas, naranjas y amarillas (#17–#30)
    if (s.includes('anteos') || s.includes('jatrophae')) {
      return {
        archetype: 'sulphur',
        border: d.includes('anaranjados') ? 0xff9100 : 0xaed581,
        inner: d.includes('verdoso') ? 0xe8f5e9 : 0xfafafa,
        accent: 0xff9100, body: 0x558b2f, alpha: 0.94, scale: 1.05, hasTails,
      };
    }
    let inner = 0xff7043, accent = 0xffffff, border = 0x1e1410;
    if (s.includes('charithonia') || s.includes('sara')) {
      inner = 0xffee58; accent = 0xffee58; border = 0x14181f;
    } else if (s.includes('erato') || s.includes('melpomene') || s.includes('doris')) {
      inner = 0xff1744; accent = d.includes('amarill') ? 0xffee58 : 0xff5252; border = 0x161214;
    } else if (s.includes('iulia') || s.includes('vanillae')) {
      inner = 0xff6d00; accent = d.includes('plateadas') ? 0xeceff1 : 0xffab40;
    } else if (s.includes('fatima')) {
      inner = 0xfff3e0; accent = 0xff1744; border = 0x3e2723;
    }
    return {
      archetype: 'monarch',
      border, inner, accent, vein: border, body: 0x211814, alpha: 0.95, scale: 1.0, hasTails,
    };
  }

  if (familyIdx === 3) {
    // Siproeta epaphus, Urania fulgens, Sarota chrysus
    let inner = 0x69f0ae, border = 0x3e2723, accent = 0xffffff;
    if (s.includes('epaphus')) { inner = 0xff6e40; accent = 0xffffff; border = 0x3e2723; }
    else if (s.includes('urania')) { inner = 0x00e676; accent = 0xffffff; border = 0x121816; }
    else if (s.includes('sarota')) { inner = 0xffd54f; accent = 0xffe082; border = 0x4e342e; }
    return {
      archetype: 'malachite',
      border, inner, accent, body: border, alpha: 0.94, scale: s.includes('sarota') ? 0.84 : 1.04, hasTails,
    };
  }

  // familyIdx === 4: Colas de golondrina, Parides, Hamadryas, Memphis, Urbanus
  if (s.includes('hamadryas')) {
    const amph = s.includes('amphinome');
    return {
      archetype: 'eighty_eight',
      border: 0x263238,
      inner: amph ? 0x4fc3f7 : 0xb0bec5,
      accent: amph ? 0xff5722 : 0xeceff1,
      body: 0x263238, alpha: 0.93, scale: 1.02, hasTails: false,
    };
  }
  if (s.includes('memphis')) {
    return {
      archetype: 'monarch',
      border: 0x4e342e, inner: 0xff6d00, accent: 0xd7ccc8, vein: 0x3e2723,
      body: 0x3e2723, alpha: 0.95, scale: 0.98, hasTails: false,
    };
  }
  if (s.includes('urbanus')) {
    return {
      archetype: 'malachite',
      border: 0x4e342e, inner: 0x26c6da, accent: 0xb2ebf2, body: 0x00acc1,
      alpha: 0.94, scale: 0.94, hasTails: true,
    };
  }
  // Papilio, Parides, Battus, Protographium
  let inner = 0xffee58, accent = 0xfff59d, border = 0x161412;
  if (s.includes('iphidamas')) { inner = 0xf50057; accent = 0xffffff; }
  else if (s.includes('childrenae')) { inner = 0x00e676; accent = 0xff1744; }
  else if (s.includes('philolaus')) { inner = 0xfafafa; accent = 0x212121; }
  return {
    archetype: 'giant_owl',
    border, inner, accent, pupil: 0x161412, body: 0x1b1815,
    alpha: 0.96, scale: 1.22, hasTails,
  };
}

/** Parsea el texto completo de `mariposas.txt` en las 50 fichas estructuradas. */
export function parseButterflyCatalog(text) {
  const lines = text.split(/\r?\n/);
  const catalog = [];
  let familyIdx = 0;
  let currentSection = BUTTERFLY_FAMILIES[0].name;
  const rx = /^(\d+)\.\s+(.+?)\s*\(([^)]+)\)\s*[–—-]\s*(.+)$/;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const m = rx.exec(line);
    if (!m) {
      currentSection = line;
      familyIdx = classifySectionHeader(line);
      continue;
    }
    const id = parseInt(m[1], 10);
    const commonName = m[2].trim();
    const scientificName = m[3].trim();
    const description = m[4].trim();
    const vis = buildSpeciesVisuals(id, commonName, scientificName, description, familyIdx);
    catalog.push(Object.freeze({
      id,
      commonName,
      scientificName,
      description,
      rawSection: currentSection,
      familyIdx,
      familyId: BUTTERFLY_FAMILIES[familyIdx].id,
      familyName: BUTTERFLY_FAMILIES[familyIdx].name,
      ...vis,
    }));
  }
  return catalog;
}

/* ======================================================================== */
/*  Campo de flujo rotacional (Curl-Noise suave sin sumideros)              */
/* ======================================================================== */
let _curlX = 0, _curlY = 0;
function evalCurlFlow(nx, ny, t) {
  // Potencial escalar ψ(nx, ny, t) de 2 octavas armónicas → F = (∂ψ/∂y, -∂ψ/∂x)
  const ax = 3.1 * nx + 0.42 * t;
  const ay = 2.7 * ny - 0.36 * t;
  const bx = 6.2 * nx - 0.78 * t + 1.7;
  const by = 5.6 * ny + 0.64 * t + 0.9;

  const dPsiDx = 3.1 * Math.cos(ax) * Math.cos(ay) + 0.45 * 6.2 * Math.cos(bx) * Math.sin(by);
  const dPsiDy = -2.7 * Math.sin(ax) * Math.sin(ay) + 0.45 * 5.6 * Math.sin(bx) * Math.cos(by);
  _curlX = dPsiDy;
  _curlY = -dPsiDx;
}

function hash2i(a, b) {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/* ======================================================================== */
/*  ButterflyScene (Capa 3 — LAYER.BUTTERFLY)                               */
/* ======================================================================== */
// Selección curada de 25 especies (cubre los 8 arquetipos + las 5 familias, con Phoebis sennae #28 en cabeza)
const FEATURED_SWARM_IDS = Object.freeze([
  28, 1, 11, 13, 21, 31, 36, 45,  // los 8 arquetipos estrella
  5, 2, 3, 7, 8,                  // Morpho cypris, menelaus, polyphemus, Reina azul, Agrias
  12, 14, 16,                     // Tigre cristal, Fantasma ruborizado, Sátiro transparente
  17, 19, 27, 29,                 // Cartero, Julia, Cebra amarilla, Azufre nube
  32, 34,                         // Falsa malaquita, Urania
  37, 39, 46,                     // Búho púrpura, Cola golondrina, 88 de Cramer
]);

// Las 6 especies protagonistas que eclosionan desde crisálida
const CHRYSALIS_HERO_IDS = Object.freeze([28, 1, 11, 13, 21, 45]);

export class ButterflyScene {
  /**
   * @param {import('./engine.js').AsciiEngine} engine
   * @param {import('./botany.js').GardenScene} [garden]
   */
  constructor(engine, garden = null) {
    this.engine = engine;
    this.garden = garden;

    this.catalog = [];
    this.byId = new Map();
    this.familyCounts = new Int32Array(5);
    this.catalogLoaded = false;

    // Modo coreográfico actual
    this.mode = 'wander';      // 'wander' | 'orbit' | 'vortex' | 'guideToTarget'
    this.debugState = 'off';   // 'off' | 'chrysalis' | 'wander' | 'orbit' | 'vortex' | 'guideToTarget'
    this._debugStartSec = 0;
    this._gardenBorrowed = false;

    // Centro de órbita / vórtice normalizado
    this.orbitCx = 0.50;
    this.orbitCy = 0.46;
    this.orbitRx = 0.30;
    this.orbitRy = 0.34;

    // Objetivos normalizados para 'guideToTarget' (preasignado, soporta hasta 128 puntos)
    this._maxTargets = 128;
    this._targetU = new Float32Array(this._maxTargets);
    this._targetV = new Float32Array(this._maxTargets);
    this._targetCount = 0;
    this._initDefaultGuideTargets();

    // Registro de todos los glifos requeridos para aleteo 2.5D y patrones:
    // ()[]{}<>\/|#*+=:.-  más O, 8, ·, ', ✦, !
    this.g = {
      lp: engine.glyph('('),
      rp: engine.glyph(')'),
      lb: engine.glyph('['),
      rb: engine.glyph(']'),
      lc: engine.glyph('{'),
      rc: engine.glyph('}'),
      lt: engine.glyph('<'),
      gt: engine.glyph('>'),
      bs: engine.glyph('\\'),
      fs: engine.glyph('/'),
      bar: engine.glyph('|'),
      hash: engine.glyph('#'),
      star: engine.glyph('*'),
      plus: engine.glyph('+'),
      eq: engine.glyph('='),
      colon: engine.glyph(':'),
      dot: engine.glyph('.'),
      dash: engine.glyph('-'),
      midDot: engine.glyph('·'),
      apos: engine.glyph("'"),
      comma: engine.glyph(','),
      O: engine.glyph('O'),
      eight: engine.glyph('8'),
      spark: engine.glyph('✦'),
      bang: engine.glyph('!'),
      v: engine.glyph('v'),
    };
    this.dustGlyphs = Int32Array.from(['·', '.', '*', '✦'].map((c) => engine.glyph(c)));

    // Pool fijo de mariposas / crisálidas (cero asignaciones en runtime)
    const maxB = BUTTERFLIES.maxPool;
    this.pool = [];
    for (let i = 0; i < maxB; i++) {
      this.pool.push({
        state: 0,              // 0 = inactiva, 1 = crisálida, 2 = en vuelo
        species: null,
        x: 0, y: 0,
        vx: 0, vy: 0,
        ax: 0, ay: 0,
        wingPhase: 0,
        flapHz: 3.0,
        bank: 0,
        heading: 0,            // inclinación aerodinámica 2D suavizada (rad)
        glideTimer: 0,         // > 0: fase de planeo con alas extendidas; <= 0: ráfaga de aleteo
        perchTimer: 0,         // > 0: posada suavemente sobre una corola viva del jardín
        scale: 1.0,
        alpha: 1.0,
        anchorSlot: 0,
        chrysalisProg: 0,      // 0.0 → 1.0
        autoEclose: false,
        unfold: 1.0,           // 0.25 → 1.0 recién eclosionada
        waypointSlot: i,
        waypointTimer: 0,
        orbitPhase: 0,
        seed: i * 1.6180339,
      });
    }

    // Pool fijo de polvo estelar (estelas de eclosión, vórtice y guideToTarget)
    const nd = BUTTERFLIES.stardustPool;
    this._dAlive = new Uint8Array(nd);
    this._dX = new Float32Array(nd);
    this._dY = new Float32Array(nd);
    this._dVx = new Float32Array(nd);
    this._dVy = new Float32Array(nd);
    this._dAge = new Float32Array(nd);
    this._dLife = new Float32Array(nd);
    this._dCol = new Uint32Array(nd);
    this._dGlyph = new Int32Array(nd);
    this._dCursor = 0;

    // Punto temporal reutilizable para consultas a botany.js y zona facial
    this._tmpPt = { x: 0, y: 0 };
    this._portraitZone = { cx: 0.5, cy: 0.5, rx: 0.25, ry: 0.25, strength: 0 };

    this.stats = {
      catalogCount: 0,
      activeFlying: 0,
      activeChrysalis: 0,
      activeDust: 0,
    };
  }

  /* ---------------------------------------------------------------------- */
  /*  Carga real y clasificación de `./mariposas.txt`                       */
  /* ---------------------------------------------------------------------- */
  /** Ingresa directamente el texto precargado por `AssetPreloader`. */
  ingestCatalogText(text) {
    this._ingestCatalog(parseButterflyCatalog(text));
    this._loadPromise = Promise.resolve(this.catalog);
    return this.catalog;
  }

  async loadCatalog(url = BUTTERFLIES.catalogUrl) {
    if (this.catalogLoaded) return this.catalog;
    if (this._loadPromise) return this._loadPromise;
    const safeUrl = './' + url.replace(/^\.\//, '').split('/').map((s) => encodeURIComponent(s)).join('/');
    this._loadPromise = (async () => {
      try {
        const res = await fetch(safeUrl);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const text = await res.text();
        this._ingestCatalog(parseButterflyCatalog(text));
      } catch (err) {
        console.warn('[butterflies] Fallo cargando mariposas.txt, usando respaldo mínimo:', err);
        this._ingestCatalog(parseButterflyCatalog(
          '1. Morpho azul común (Morpho helenor) – Azul cobalto brillante con bordes negros.\n' +
          '11. Alas de cristal (Greta oto) – Transparente con bordes rojizos.\n' +
          '13. Fantasma rosado (Cithaerias pireta) – Transparente con mancha rosa fucsia.\n' +
          '21. Monarca (Danaus plexippus) – Naranja con venas negras y puntos blancos.\n' +
          '28. Azufre gigante (Phoebis sennae) – Amarillo limón sólido.\n' +
          '31. Malaquita (Siproeta stelenes) – Verde lima brillante con bordes marrón.\n' +
          '36. Búho gigante (Caligo memnon) – Enorme, con ojos amarillos y negros.\n' +
          '45. Ochenta y ocho (Diaethria anna) – Lleva dibujado el número 88.'
        ));
      }
      return this.catalog;
    })();
    return this._loadPromise;
  }

  _ingestCatalog(list) {
    this.catalog = list;
    this.byId.clear();
    this.familyCounts.fill(0);
    for (let i = 0; i < list.length; i++) {
      const sp = list[i];
      this.byId.set(sp.id, sp);
      this.familyCounts[sp.familyIdx]++;
    }
    this.catalogLoaded = true;
    this.stats.catalogCount = list.length;

    // Si se activó un modo antes de terminar fetch(), hidrata especies pendientes
    for (let i = 0; i < this.pool.length; i++) {
      const b = this.pool[i];
      if (b.state !== 0 && !b.species && list.length > 0) {
        const sid = FEATURED_SWARM_IDS[i % FEATURED_SWARM_IDS.length];
        b.species = this.byId.get(sid) || list[i % list.length];
      }
    }
  }

  getSpecies(idOrIdx) {
    if (this.byId.has(idOrIdx)) return this.byId.get(idOrIdx);
    if (this.catalog.length > 0) return this.catalog[Math.abs(idOrIdx | 0) % this.catalog.length];
    return null;
  }

  /* ---------------------------------------------------------------------- */
  /*  Constelación por defecto y API pública de coreografía                 */
  /* ---------------------------------------------------------------------- */
  _initDefaultGuideTargets() {
    // Doble arco caligráfico / corazón luminoso de prueba (Paso 5 inyectará "Flor Angelina")
    const N = 32;
    this._targetCount = N;
    for (let i = 0; i < N; i++) {
      const t = (i / N) * TAU;
      const sx = Math.sin(t);
      const hx = 16 * sx * sx * sx;
      const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
      this._targetU[i] = 0.50 + (hx / 18) * 0.24;
      this._targetV[i] = 0.47 + (hy / 18) * 0.27;
    }
  }

  /**
   * Define puntos destino normalizados `[{x, y}, ...]` (0..1) para `'guideToTarget'`.
   * Listo para recibir los trazos cursivos de *"Flor Angelina"* en el Paso 5.
   */
  setGuideTargets(points) {
    if (!points || !points.length) {
      this._initDefaultGuideTargets();
      return;
    }
    const n = Math.min(this._maxTargets, points.length);
    for (let i = 0; i < n; i++) {
      const p = points[i];
      this._targetU[i] = p.x;
      this._targetV[i] = p.y;
    }
    this._targetCount = n;
  }

  setOrbitCenter(cx = 0.50, cy = 0.46, rx = 0.30, ry = 0.34) {
    this.orbitCx = cx;
    this.orbitCy = cy;
    this.orbitRx = rx;
    this.orbitRy = ry;
  }

  setMode(mode, opts) {
    this.mode = mode;
    if (opts) {
      if (opts.cx !== undefined) this.orbitCx = opts.cx;
      if (opts.cy !== undefined) this.orbitCy = opts.cy;
      if (opts.rx !== undefined) this.orbitRx = opts.rx;
      if (opts.ry !== undefined) this.orbitRy = opts.ry;
      if (opts.targets) this.setGuideTargets(opts.targets);
    }
  }

  clearAll() {
    for (let i = 0; i < this.pool.length; i++) this.pool[i].state = 0;
    this._dAlive.fill(0);
    this.stats.activeFlying = 0;
    this.stats.activeChrysalis = 0;
    this.stats.activeDust = 0;
  }

  /** Ancla una crisálida colgante a un tallo/hoja vivo de `botany.js`. */
  spawnChrysalis(slotIndex, speciesId, autoEclose = false) {
    if (slotIndex < 0 || slotIndex >= this.pool.length) return null;
    const b = this.pool[slotIndex];
    b.state = 1;
    b.species = this.getSpecies(speciesId);
    b.anchorSlot = slotIndex;
    b.chrysalisProg = 0.0;
    b.autoEclose = autoEclose;
    b.unfold = 0.25;
    b.vx = 0;
    b.vy = -24;
    b.wingPhase = (slotIndex * 1.1) % TAU;
    b.flapHz = 2.6 + (slotIndex % 4) * 0.35;
    b.alpha = 1.0;
    b.scale = b.species ? b.species.scale : 1.0;
    b.orbitPhase = (slotIndex / BUTTERFLIES.chrysalisCount) * TAU;
    return b;
  }

  /** Actualiza el progreso biológico (0.0 → 1.0) de las crisálidas activas. */
  setChrysalisProgress(progress) {
    const p = clamp(progress, 0, 1);
    for (let i = 0; i < this.pool.length; i++) {
      const b = this.pool[i];
      if (b.state === 1) {
        b.chrysalisProg = p;
        if (p >= 0.999) this._triggerEclosionTakeoff(b, i);
      }
    }
  }

  /** Despliega un enjambre diverso de `count` mariposas (por defecto 25). */
  spawnSwarm(count = BUTTERFLIES.swarmCount) {
    const e = this.engine;
    const vw = e.viewW || 1920, vh = e.viewH || 1080;
    const n = Math.min(this.pool.length, count);

    for (let i = 0; i < this.pool.length; i++) {
      const b = this.pool[i];
      if (i >= n) {
        b.state = 0;
        continue;
      }
      const sid = i < FEATURED_SWARM_IDS.length
        ? FEATURED_SWARM_IDS[i]
        : ((i * 7 + 3) % 50) + 1;
      const sp = this.getSpecies(sid);

      // Si ya estaba volando, conserva su posición para transiciones suaves entre modos
      if (b.state !== 2) {
        const ang = (i / n) * TAU;
        const rad = 0.18 + 0.26 * hash2i(i + 5, 31);
        b.x = vw * (0.5 + Math.cos(ang) * rad);
        b.y = vh * (0.5 + Math.sin(ang) * rad);
        b.vx = Math.cos(ang + 1.2) * 55;
        b.vy = Math.sin(ang + 1.2) * 45;
      }
      b.state = 2;
      b.species = sp;
      b.scale = sp ? sp.scale : 1.0;
      b.unfold = 1.0;
      b.alpha = 1.0;
      b.wingPhase = (i * 0.93) % TAU;
      b.flapHz = BUTTERFLIES.flapHzRange[0] + hash2i(i, 19) * (BUTTERFLIES.flapHzRange[1] - BUTTERFLIES.flapHzRange[0]);
      b.glideTimer = -0.8 - hash2i(i, 67) * 1.6;
      b.perchTimer = 0;
      b.orbitPhase = (i / n) * TAU;
      b.waypointSlot = i;
      b.waypointTimer = 1.5 + hash2i(i, 43) * 3.5;
    }
  }

  /**
   * Cicla con tecla M en `?debug=1`:
   *   off → chrysalis (eclosión real en tallos) → wander (25) → orbit (25)
   *   → vortex (25) → guideToTarget (25) → off
   */
  cycleDebugMode(nowSec) {
    const order = ['off', 'chrysalis', 'wander', 'orbit', 'vortex', 'guideToTarget'];
    const nextIdx = (order.indexOf(this.debugState) + 1) % order.length;
    this.debugState = order[nextIdx];
    this._debugStartSec = nowSec;

    if (this.debugState === 'off') {
      this.clearAll();
      if (this._gardenBorrowed && this.garden && this.garden.demoMode === 'off') {
        this.garden.setState(0, 0);
      }
      this._gardenBorrowed = false;
      return this.debugState;
    }

    if (this.debugState === 'chrysalis') {
      this.clearAll();
      this.mode = 'wander';
      // Si el jardín estaba apagado, eleva tallos/hojas de soporte para colgar las crisálidas
      if (this.garden && this.garden.demoMode === 'off' && this.garden.growth < 0.45) {
        this.garden.setState(0.50, 0);
        this._gardenBorrowed = true;
      }
      for (let i = 0; i < CHRYSALIS_HERO_IDS.length; i++) {
        this.spawnChrysalis(i, CHRYSALIS_HERO_IDS[i], true);
      }
      return this.debugState;
    }

    // En modos de vuelo (wander, orbit, vortex, guideToTarget) puebla 25 mariposas
    if (this._gardenBorrowed && this.garden && this.garden.demoMode === 'off') {
      this.garden.setState(0.85, 0);
    }
    this.setMode(this.debugState);
    this.spawnSwarm(BUTTERFLIES.swarmCount);
    return this.debugState;
  }

  onResize() {
    const vw = this.engine.viewW, vh = this.engine.viewH;
    for (let i = 0; i < this.pool.length; i++) {
      const b = this.pool[i];
      if (b.state === 2) {
        b.x = clamp(b.x, 12, vw - 12);
        b.y = clamp(b.y, 12, vh - 12);
      }
    }
  }

  /* ---------------------------------------------------------------------- */
  /*  Polvo estelar cero-GC                                                 */
  /* ---------------------------------------------------------------------- */
  _spawnDust(x, y, vx, vy, color, boost = 1) {
    const i = this._dCursor;
    this._dCursor = (i + 1) % this._dAlive.length;
    const h = hash2i(i + 17, (x + y) | 0);
    this._dAlive[i] = 1;
    this._dX[i] = x + (h - 0.5) * 8;
    this._dY[i] = y + (hash2i(i, 73) - 0.5) * 8;
    this._dVx[i] = vx * 0.22 + (h - 0.5) * 22;
    this._dVy[i] = vy * 0.22 - (8 + h * 18) * boost;
    this._dAge[i] = 0;
    this._dLife[i] = 0.85 + h * 1.15;
    this._dCol[i] = color;
    this._dGlyph[i] = this.dustGlyphs[((h * 39) | 0) & 3];
  }

  _updateAndRenderDust(dt) {
    const e = this.engine;
    const cw = e.cellW, ch = e.cellH;
    let active = 0;
    for (let i = 0; i < this._dAlive.length; i++) {
      if (!this._dAlive[i]) continue;
      const age = this._dAge[i] + dt;
      const life = this._dLife[i];
      if (age >= life) {
        this._dAlive[i] = 0;
        continue;
      }
      this._dAge[i] = age;
      this._dX[i] += this._dVx[i] * dt;
      this._dY[i] += this._dVy[i] * dt;
      this._dVx[i] *= 0.96;
      this._dVy[i] *= 0.97;

      const k = 1 - age / life;
      const alpha = k * k * 0.82;
      if (alpha > 0.03) {
        e.put(
          LAYER.BUTTERFLY,
          (this._dX[i] / cw) | 0,
          (this._dY[i] / ch) | 0,
          this._dGlyph[i],
          this._dCol[i],
          alpha,
          alpha * 0.65
        );
      }
      active++;
    }
    this.stats.activeDust = active;
  }

  /* ---------------------------------------------------------------------- */
  /*  Eclosión crisálida → vuelo libre                                      */
  /* ---------------------------------------------------------------------- */
  _triggerEclosionTakeoff(b, idx) {
    b.state = 2;
    b.unfold = 1.0;
    const side = (idx & 1) === 0 ? 1 : -1;
    b.vx = side * (42 + (idx % 3) * 18);
    b.vy = -(68 + (idx % 4) * 14);
    const col = b.species ? b.species.inner : 0xffee58;
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * TAU;
      this._spawnDust(b.x, b.y, Math.cos(a) * 65, Math.sin(a) * 65 - 25, lerpColor(col, 0xfff8e1, 0.45), 1.4);
    }
  }

  /* ---------------------------------------------------------------------- */
  /*  Bucle principal por frame                                             */
  /* ---------------------------------------------------------------------- */
  render(rc) {
    const e = this.engine;
    if (e.cellCount === 0) return;

    const dt = rc.dt;
    const f = rc.frame;
    const amb = rc.ambient;

    // Primero actualiza crisálidas y cuenta mariposas activas
    let flyingCount = 0, chrysalisCount = 0;
    for (let i = 0; i < this.pool.length; i++) {
      const b = this.pool[i];
      if (b.state === 1) {
        if (b.autoEclose) {
          const delay = b.anchorSlot * 0.42;
          const elapsed = Math.max(0, rc.now - this._debugStartSec - delay);
          b.chrysalisProg = clamp(elapsed / BUTTERFLIES.chrysalisDuration, 0, 1);
          if (b.chrysalisProg >= 1.0) {
            this._triggerEclosionTakeoff(b, i);
            flyingCount++;
            continue;
          }
        }
        this._updateAndRenderChrysalis(b, rc, f);
        chrysalisCount++;
      } else if (b.state === 2) {
        flyingCount++;
      }
    }

    if (flyingCount > 0) {
      this._stepFlightPhysics(dt, amb, rc.now, f, flyingCount);
      for (let i = 0; i < this.pool.length; i++) {
        const b = this.pool[i];
        if (b.state === 2) this._renderButterfly25D(b, f);
      }
    }

    this._updateAndRenderDust(dt);
    this.stats.activeFlying = flyingCount;
    this.stats.activeChrysalis = chrysalisCount;
  }

  /* ---------------------------------------------------------------------- */
  /*  Renderizado de Crisálida Colgante (4 etapas 0.0 → 1.0)                */
  /* ---------------------------------------------------------------------- */
  _updateAndRenderChrysalis(b, rc, f) {
    const e = this.engine;
    const cw = e.cellW, ch = e.cellH;

    // Anclaje vivo al tallo/hoja mecido por el viento en `botany.js`
    if (this.garden) {
      this.garden.getChrysalisAnchor(b.anchorSlot, rc.ambient, this._tmpPt);
      b.x = this._tmpPt.x;
      b.y = this._tmpPt.y;
    } else {
      b.x = e.viewW * (0.16 + (b.anchorSlot % 3) * 0.34);
      b.y = e.viewH * 0.55;
    }

    const prog = b.chrysalisProg;
    const sp = b.species;
    const wingCol = sp ? sp.inner : 0xffee58;
    const jade = 0x81c784, gold = 0xffd54f, whiteGold = 0xfffde7;

    // Péndulo suave colgante + micro-temblor previo a la eclosión
    const tremor = prog > 0.55 && prog < 0.86 ? Math.sin(rc.now * 38 + b.seed) * 0.35 : 0;
    const pendX = Math.round(Math.sin(rc.ambient * 1.9 + b.seed) * 0.7 + tremor);
    const ax = ((b.x / cw) | 0) + pendX;
    const ay = (b.y / ch) | 0;

    // 1) Hilo de seda cremaster desde la hoja/tallo
    const silkGrow = clamp(prog / 0.14, 0, 1);
    if (silkGrow > 0.05) {
      e.putForce(LAYER.BUTTERFLY, ax, ay, this.g.bar, 0xc5e1a5, 0.85 * silkGrow, 0.08);
    }
    if (prog < 0.06) return;

    // 2) Fase 0.00–0.30: Formación de pupa verde/dorada
    // 3) Fase 0.30–0.60: Pulso luminoso interno con audioSync.bass
    // 4) Fase 0.60–0.84: Grieta brillante dorsal
    const form = clamp((prog - 0.05) / 0.25, 0, 1);
    const bassBeat = prog >= 0.30 ? clamp((prog - 0.30) / 0.30, 0, 1) * (0.35 + 0.65 * f.bass + 0.35 * f.beatPulse) : 0;
    const crack = prog >= 0.60 ? clamp((prog - 0.60) / 0.24, 0, 1) : 0;
    const emerge = prog >= 0.82 ? clamp((prog - 0.82) / 0.18, 0, 1) : 0;

    const shellAlpha = (1 - emerge * 0.78) * form;
    const pupaCol = lerpColor(jade, lerpColor(gold, wingCol, 0.55), clamp(bassBeat * 0.85 + crack * 0.5, 0, 1));
    const glow = clamp(0.12 + bassBeat * 0.55 + crack * 0.75, 0, 1);

    // Cuerpo fusiforme colgante de la crisálida (3 filas bajo el hilo)
    if (shellAlpha > 0.05) {
      e.putForce(LAYER.BUTTERFLY, ax, ay + 1, this.g.colon, gold, shellAlpha, glow * 0.7);
      e.putForce(LAYER.BUTTERFLY, ax - 1, ay + 2, this.g.lp, pupaCol, shellAlpha, glow * 0.5);
      e.putForce(LAYER.BUTTERFLY, ax + 1, ay + 2, this.g.rp, pupaCol, shellAlpha, glow * 0.5);
      const coreGlyph = crack > 0.25 ? (crack > 0.65 ? this.g.spark : this.g.bang) : this.g.hash;
      const coreCol = crack > 0.15 ? lerpColor(gold, whiteGold, crack) : lerpColor(jade, gold, 0.45 + 0.55 * bassBeat);
      e.putForce(LAYER.BUTTERFLY, ax, ay + 2, coreGlyph, coreCol, Math.min(1, shellAlpha * 1.15), glow);
      if (form > 0.55) {
        e.putForce(LAYER.BUTTERFLY, ax, ay + 3, this.g.v, pupaCol, shellAlpha * 0.9, glow * 0.4);
      }
    }

    // Chispas de la grieta brillante (0.62 – 0.88)
    if (crack > 0.25 && emerge < 0.8 && hash2i((rc.now * 60) | 0, b.anchorSlot * 31) < 0.28) {
      this._spawnDust(b.x, b.y + ch * 2, 0, -18, lerpColor(gold, wingCol, 0.4), 0.9);
    }

    // 5) Fase 0.82–1.00: Eclosión y despliegue gradual de alas antes del despegue
    if (emerge > 0.02) {
      b.unfold = 0.25 + 0.75 * emerge;
      b.wingPhase = rc.now * 4.5 + b.seed;
      b.bank = 0;
      const savedY = b.y;
      b.y = savedY + ch * 2.0 * (1 - emerge * 0.6);
      this._renderButterfly25D(b, f);
      b.y = savedY;
    }
  }

  /* ---------------------------------------------------------------------- */
  /*  Física de Vuelo: Curl-Noise + Boids Anti-Aglomeración + 4 Modos       */
  /* ---------------------------------------------------------------------- */
  _stepFlightPhysics(dt, amb, nowSec, f, flyingCount) {
    const e = this.engine;
    const vw = e.viewW, vh = e.viewH;
    const shortSide = Math.min(vw, vh);
    const sepR = Math.max(24, shortSide * BUTTERFLIES.separationRadius);
    const sepR2 = sepR * sepR;
    const maxSpdBase = BUTTERFLIES.maxSpeed * (shortSide / 900 + 0.42) * (1 + 0.28 * f.energy);
    const hasPortraitZone = this.mode !== 'guideToTarget' && typeof e.getActivePortraitZone === 'function'
      ? e.getActivePortraitZone(this._portraitZone)
      : false;

    // 1) Fuerzas de modo + campo de flujo para cada mariposa en vuelo
    let flyRank = 0;
    for (let i = 0; i < this.pool.length; i++) {
      const b = this.pool[i];
      if (b.state !== 2) continue;

      evalCurlFlow(b.x / vw, b.y / vh, amb * 0.55 + b.seed * 0.2);
      let fx = _curlX * 54;
      let fy = _curlY * 54;

      // Si cambió el modo fuera de 'wander', despega de inmediato si estaba posada
      if (this.mode !== 'wander' && b.perchTimer > 0) {
        b.perchTimer = 0;
      }

      if (this.mode === 'wander') {
        const hasFlowers = Boolean(this.garden && this.garden.growth > 0.35 && this.garden.plants.length > 0);
        const nPlants = hasFlowers ? this.garden.plants.length : 11;

        // Estado posado sobre corola viva: acompaña el vaivén del viento y respira lento
        if (b.perchTimer > 0 && hasFlowers) {
          b.perchTimer -= dt;
          this.garden.getFlowerWaypoint(b.waypointSlot, amb, this._tmpPt);
          const perchX = this._tmpPt.x;
          const perchY = this._tmpPt.y - shortSide * 0.022;
          b.x += (perchX - b.x) * Math.min(1, dt * 8.5);
          b.y += (perchY - b.y) * Math.min(1, dt * 8.5);
          b.vx *= 0.75;
          b.vy *= 0.75;
          b.ax = 0;
          b.ay = 0;
          if (b.perchTimer <= 0) {
            // Despegue delicado con polen dorado
            b.waypointSlot = (b.waypointSlot + 3 + (i & 1)) % nPlants;
            b.waypointTimer = 3.2 + hash2i(i, (nowSec * 10) | 0) * 3.8;
            b.vy = -52;
            b.vx = ((i & 1) ? 1 : -1) * 36;
            const spCol = b.species ? b.species.accent : 0xffd54f;
            this._spawnDust(b.x, b.y, b.vx * 0.4, -22, lerpColor(spCol, 0xffe082, 0.55), 0.9);
          }
          flyRank++;
          continue;
        }

        // Visita suave entre corolas del jardín + brisa libre
        b.waypointTimer -= dt;
        if (b.waypointTimer <= 0) {
          b.waypointSlot = (b.waypointSlot + 3) % nPlants;
          b.waypointTimer = 2.8 + hash2i(i, (nowSec * 10) | 0) * 3.8;
        }
        if (hasFlowers) {
          this.garden.getFlowerWaypoint(b.waypointSlot, amb, this._tmpPt);
          const dx = this._tmpPt.x - b.x;
          const dy = (this._tmpPt.y - shortSide * 0.028) - b.y;
          const dist2 = dx * dx + dy * dy;
          fx += dx * 0.48;
          fy += dy * 0.48;
          // Al llegar suavemente a la flor, se posa 1.6–3.0 s para libar
          if (dist2 < (shortSide * 0.028) * (shortSide * 0.028) && b.waypointTimer > 0.8 && hash2i(i + 5, (nowSec * 4) | 0) < 0.35) {
            b.perchTimer = 1.6 + hash2i(i, (nowSec * 7) | 0) * 1.5;
          }
        } else {
          // Deriva armónica por todo el cielo cuando no hay flores activas
          const gx = vw * (0.5 + 0.34 * Math.sin(amb * 0.31 + b.seed * 2.1));
          const gy = vh * (0.48 + 0.28 * Math.cos(amb * 0.27 + b.seed * 1.7));
          fx += (gx - b.x) * 0.35;
          fy += (gy - b.y) * 0.35;
        }
      } else if (this.mode === 'orbit') {
        // Espiral ascendente ordenada alrededor de (orbitCx, orbitCy)
        b.orbitPhase += dt * (0.85 + 0.35 * f.mids);
        const cx = this.orbitCx * vw, cy = this.orbitCy * vh;
        const rx = this.orbitRx * vw, ry = this.orbitRy * vh;
        const liftCycle = ((amb * 0.14 + flyRank / Math.max(1, flyingCount)) % 1) - 0.5;
        const tx = cx + Math.cos(b.orbitPhase) * rx * (1 - 0.18 * Math.abs(liftCycle));
        const ty = cy + Math.sin(b.orbitPhase) * ry * 0.65 - liftCycle * ry * 1.1;
        fx += (tx - b.x) * 2.1 - Math.sin(b.orbitPhase) * 45;
        fy += (ty - b.y) * 2.1 - 22;
      } else if (this.mode === 'vortex') {
        // Remolino luminoso amplio para el clímax instrumental
        const cx = this.orbitCx * vw, cy = this.orbitCy * vh;
        const dx = b.x - cx, dy = b.y - cy;
        const r = Math.sqrt(dx * dx + dy * dy) + 1;
        const targetR = shortSide * (0.20 + 0.18 * ((flyRank % 5) / 4)) * (1 + 0.12 * f.bass + 0.10 * f.beatPulse);
        const tangX = -dy / r, tangY = dx / r;
        const radPull = (targetR - r) * 2.4;
        const swirlSpd = 185 * (1 + 0.45 * f.energy);
        fx = fx * 0.35 + tangX * swirlSpd + (dx / r) * radPull;
        fy = fy * 0.35 + tangY * swirlSpd + (dy / r) * radPull;

        if (hash2i(((nowSec * 60) | 0) + i * 13, 29) < 0.22 + 0.35 * f.highs) {
          const spCol = b.species ? b.species.inner : 0xffee58;
          this._spawnDust(b.x, b.y, b.vx, b.vy, lerpColor(spCol, 0xffd54f, 0.45), 0.7);
        }
      } else if (this.mode === 'guideToTarget' && this._targetCount > 0) {
        // Guía con amortiguamiento ('arrive') hacia puntos específicos del lienzo
        const tIdx = Math.floor((flyRank * this._targetCount) / Math.max(1, flyingCount)) % this._targetCount;
        const tx = this._targetU[tIdx] * vw + Math.cos(amb * 2.2 + b.seed) * 6;
        const ty = this._targetV[tIdx] * vh + Math.sin(amb * 2.5 + b.seed) * 6;
        const dx = tx - b.x, dy = ty - b.y;
        fx = dx * 3.6 - b.vx * 2.1 + _curlX * 14;
        fy = dy * 3.6 - b.vy * 2.1 + _curlY * 14;

        if (dx * dx + dy * dy < sepR2 * 0.8 && hash2i(((nowSec * 50) | 0) + i * 7, 11) < 0.26) {
          const spCol = b.species ? b.species.accent : 0xfff8e1;
          this._spawnDust(tx, ty, 0, -6, lerpColor(spCol, 0xffd54f, 0.55), 0.45);
        }
      }

      // Desvío suave alrededor del núcleo facial de retratos activos (enmarca su mirada sin tapar ojos/boca)
      if (hasPortraitZone) {
        const pz = this._portraitZone;
        const pcx = pz.cx * vw, pcy = pz.cy * vh;
        const prx = Math.max(40, pz.rx * vw * 0.78), pry = Math.max(40, pz.ry * vh * 0.78);
        const ndx = (b.x - pcx) / prx;
        const ndy = (b.y - pcy) / pry;
        const nd2 = ndx * ndx + ndy * ndy;
        if (nd2 < 1.0 && nd2 > 1e-4) {
          const nd = Math.sqrt(nd2);
          const repel = (1 - nd) * 260 * pz.strength;
          fx += (ndx / nd) * repel;
          fy += (ndy / nd) * repel;
        }
      }

      // Contención suave dentro de los márgenes de la pantalla
      const padX = vw * 0.05, padY = vh * 0.06;
      if (b.x < padX) fx += (padX - b.x) * 4.5;
      else if (b.x > vw - padX) fx -= (b.x - (vw - padX)) * 4.5;
      if (b.y < padY) fy += (padY - b.y) * 4.5;
      else if (b.y > vh - padY) fy -= (b.y - (vh - padY)) * 4.5;

      b.ax = fx;
      b.ay = fy;
      flyRank++;
    }

    // 2) Separación tipo Boids O(N²) (N ≤ 36 → evita apilamientos en un mismo punto)
    const sepStrength = this.mode === 'guideToTarget'
      ? BUTTERFLIES.separationForce * 0.45
      : BUTTERFLIES.separationForce;

    for (let i = 0; i < this.pool.length; i++) {
      const bi = this.pool[i];
      if (bi.state !== 2) continue;
      for (let j = i + 1; j < this.pool.length; j++) {
        const bj = this.pool[j];
        if (bj.state !== 2) continue;
        const dx = bi.x - bj.x, dy = bi.y - bj.y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= sepR2 || d2 < 1e-4) continue;
        const d = Math.sqrt(d2);
        const w = (sepR - d) / sepR;
        const push = (sepStrength * w * w) / d;
        const px = dx * push, py = dy * push;
        bi.ax += px; bi.ay += py;
        bj.ax -= px; bj.ay -= py;
      }
    }

    // 3) Integración semi-implícita + fase de aleteo e inclinación 2.5D
    const drag = Math.exp(-dt * 1.65);
    const maxSpd = this.mode === 'vortex' ? maxSpdBase * 1.38 : maxSpdBase;

    for (let i = 0; i < this.pool.length; i++) {
      const b = this.pool[i];
      if (b.state !== 2) continue;

      // Mariposa posada en flor: respiración lenta de alas al sol/estrellas
      if (b.perchTimer > 0) {
        b.wingPhase = Math.sin(nowSec * 1.85 + b.seed) * 1.05; // oscila suave entre semiabierta y abierta
        b.bank += (0 - b.bank) * Math.min(1, dt * 6);
        b.heading += (Math.sin(amb * 1.1 + b.seed) * 0.12 - b.heading) * Math.min(1, dt * 5);
        continue;
      }

      b.vx = (b.vx + b.ax * dt) * drag;
      b.vy = (b.vy + b.ay * dt) * drag;
      const spd = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
      if (spd > maxSpd) {
        const k = maxSpd / spd;
        b.vx *= k;
        b.vy *= k;
      }

      // Biomecánica real de aleteo y planeo (flap-and-glide):
      // alterna ráfagas activas de aleteo (glideTimer < 0) con planeos cortos de alas abiertas (> 0)
      let liftImpulse = 0;
      if (b.glideTimer > 0) {
        b.glideTimer -= dt;
        // Durante el planeo mantiene las alas extendidas en diedro suave (cos ≈ 0.90)
        const targetGlidePhase = 0.36 + 0.12 * Math.sin(nowSec * 3.2 + b.seed);
        const dPh = ((targetGlidePhase - b.wingPhase + PI) % TAU) - PI;
        b.wingPhase = (b.wingPhase + dPh * Math.min(1, dt * 9) + TAU) % TAU;
        liftImpulse = -6; // ligero descenso aerodinámico de planeo
        if (b.glideTimer <= 0) {
          b.glideTimer = -(1.1 + hash2i(i + 3, (nowSec * 5) | 0) * 1.8);
        }
      } else {
        b.glideTimer += dt;
        const flapBoost = 1 + (spd / Math.max(1, maxSpd)) * 0.45 + f.beatPulse * 0.30;
        // Asimetría muscular: batida descendente rápida y potente, recuperación ascendente sedosa
        const asym = 1 + 0.24 * Math.sin(b.wingPhase);
        b.wingPhase = (b.wingPhase + dt * b.flapHz * flapBoost * asym * TAU) % TAU;
        liftImpulse = Math.sin(b.wingPhase) * 20;
        // Entra en breve planeo cuando las alas están abiertas y vuela con brisa serena
        if (b.glideTimer >= 0 && this.mode !== 'vortex' && Math.abs(Math.cos(b.wingPhase)) > 0.84) {
          b.glideTimer = 0.38 + hash2i(i + 11, (nowSec * 3) | 0) * 0.58;
        } else if (b.glideTimer >= 0) {
          b.glideTimer = -(0.9 + hash2i(i + 7, (nowSec * 4) | 0) * 1.4);
        }
      }

      b.x += b.vx * dt;
      b.y += (b.vy - liftImpulse) * dt;

      // Ángulo de alabeo (bank) e inclinación 2D de rumbo (heading) suavizados
      const targetBank = clamp(b.vx / Math.max(38, maxSpd * 0.80), -0.62, 0.62);
      b.bank += (targetBank - b.bank) * Math.min(1, dt * 8.5);

      const targetHeading = clamp(
        (b.vx / Math.max(45, maxSpd)) * 0.58 + clamp(b.vy / 220, -0.22, 0.22) * (b.vx >= 0 ? 1 : -1),
        -0.72,
        0.72
      );
      b.heading += (targetHeading - b.heading) * Math.min(1, dt * 7.0);
    }
  }

  /* ---------------------------------------------------------------------- */
  /*  Renderizador 2.5D de Alta Fidelidad (8 Arquetipos Procedurales)       */
  /* ---------------------------------------------------------------------- */
  _renderButterfly25D(b, f) {
    const sp = b.species;
    if (!sp) return;
    const e = this.engine;
    const cw = e.cellW, ch = e.cellH;
    const g = this.g;

    const cxCol = Math.round(b.x / cw);
    const cyRow = Math.round(b.y / ch);
    if (cxCol < -8 || cxCol >= e.cols + 8 || cyRow < -6 || cyRow >= e.rows + 6) return;

    // Proyección 2.5D de alta resolución anatómica (alas lobuladas con nervaduras finas)
    const cosW = Math.cos(b.wingPhase);
    const openness = Math.abs(cosW); // 1 = abierta plana, 0.24..0.66 = semiabierta, <0.24 = cerrada
    const isMobile = e.cols < 110;
    const sizeMul = b.scale * b.unfold * (isMobile ? 0.92 : 1.08);
    const maxCols = Math.max(4, Math.round(6.6 * sizeMul));

    const roll = b.bank;
    const headAng = b.heading || 0;
    const cosH = Math.cos(headAng), sinH = Math.sin(headAng);
    const aspectComp = cw / Math.max(1, ch); // compensa relación ancho/alto de celda al rotar en 2D
    const wLeft = Math.max(1, Math.round(maxCols * Math.max(0.16, openness) * (1 + 0.22 * roll)));
    const wRight = Math.max(1, Math.round(maxCols * Math.max(0.16, openness) * (1 - 0.22 * roll)));

    const arch = sp.archetype;
    const baseAlpha = sp.alpha * b.alpha;
    // Iridiscencia estructural dependiente del ángulo de ala + alabeo hacia la luz estelar
    const lightCatch = clamp(Math.abs(Math.cos(b.wingPhase - roll * 0.55)), 0, 1);
    const iridFlash = arch === 'morpho' && lightCatch > 0.82
      ? (lightCatch - 0.82) / 0.18
      : 0;
    const glowBase = (0.16 + 0.22 * f.highs + 0.32 * iridFlash) * b.alpha;

    // Transforma desplazamiento local (lx, ly) de celdas al espacio rotado 2D de la mariposa
    const putRot = (lx, ly, gl, col, al, gw, force) => {
      const px = lx * cosH - (ly / aspectComp) * sinH;
      const py = (lx * sinH) * aspectComp + ly * cosH;
      const rx = cxCol + Math.round(px);
      const ry = cyRow + Math.round(py);
      if (force) e.putForce(LAYER.BUTTERFLY, rx, ry, gl, col, al, gw);
      else e.put(LAYER.BUTTERFLY, rx, ry, gl, col, al, gw);
    };

    // --- CASO 1: Ala cerrada vertical (< 0.24) ---
    if (openness < 0.24) {
      const closedCol = arch === 'morpho'
        ? lerpColor(sp.border, sp.inner, 0.35)
        : arch === 'eighty_eight'
          ? sp.accent
          : lerpColor(sp.border, sp.inner, 0.65);
      const leanGlyph = (roll + headAng * 0.6) > 0.18 ? g.fs : (roll + headAng * 0.6) < -0.18 ? g.bs : g.bar;
      const tipGlyph = roll >= 0 ? g.rb : g.lb;
      putRot(0, -2, tipGlyph, sp.accent, Math.min(1, baseAlpha + 0.15), glowBase, true);
      putRot(0, -1, arch === 'eighty_eight' ? g.eight : leanGlyph, closedCol, Math.min(1, baseAlpha + 0.2), glowBase, true);
      putRot(0, 0, leanGlyph, sp.body, 0.96 * b.alpha, 0.08, true);
      putRot(0, 1, g.colon, sp.body, 0.85 * b.alpha, 0.05, true);
      return;
    }

    const semiOpen = openness < 0.66;

    // --- CASO 2 y 3: Ala semiabierta (0.24..0.66) y totalmente abierta (>= 0.66) ---
    for (let side = -1; side <= 1; side += 2) {
      const span = side < 0 ? wLeft : wRight;
      for (let dx = 1; dx <= span; dx++) {
        const u = dx / span;
        const lx = side * dx;
        const dihedralLift = semiOpen && u > 0.45 ? -0.6 : 0;

        // Silueta anatómica bilobulada orgánica: ala anterior arqueada (dy=-1..-3) + ala posterior redondeada (dy=0..+2)
        const foreSweep = u > 0.28 && u < 0.92 ? -3 : (u > 0.14 ? -2 : -1);
        const yTop = maxCols >= 6 ? foreSweep : (u > 0.32 ? -2 : -1);
        const yBot = u < 0.72 ? (maxCols >= 6 && u > 0.22 && u < 0.58 ? 2 : 1) : 0;

        for (let dy = yTop; dy <= yBot; dy++) {
          if (dx === span && dy === 1) continue;
          if (dx === 1 && dy === -2) continue;

          const ly = dy + dihedralLift;
          const isHind = dy >= 0;
          const isRim = dx === span || dy === yTop || (dy === yBot && u > 0.35);
          const isApex = dx === span && dy === yTop;

          let glyph = g.star;
          let color = sp.inner;
          let cellAlpha = baseAlpha;
          let cellGlow = glowBase;

          if (arch === 'glasswing') {
            if (isRim) {
              color = isApex ? sp.accent : sp.border;
              glyph = isApex
                ? (side < 0 ? g.lt : g.gt)
                : dx === span ? (side < 0 ? g.lp : g.rp) : g.dash;
              cellAlpha = 0.92 * b.alpha;
              cellGlow = 0.22 * b.alpha;
            } else {
              color = sp.inner;
              glyph = (dx + dy) & 1 ? g.midDot : g.apos;
              cellAlpha = 0.36 * b.alpha;
              cellGlow = 0.06;
            }
          } else if (arch === 'pink_ghost') {
            if (isRim) {
              color = isHind ? sp.accent : sp.border;
              glyph = dx === span ? (side < 0 ? g.lp : g.rp) : g.colon;
              cellAlpha = 0.84 * b.alpha;
            } else if (isHind) {
              color = lerpColor(sp.hind || 0xec407a, sp.accent, u * 0.6);
              glyph = semiOpen ? g.plus : g.star;
              cellAlpha = 0.86 * b.alpha;
              cellGlow = 0.38 * b.alpha;
            } else {
              color = sp.inner;
              glyph = g.midDot;
              cellAlpha = 0.34 * b.alpha;
            }
          } else if (arch === 'morpho') {
            if (isRim && dx === span) {
              color = (dy & 1) === 0 ? sp.accent : sp.border;
              glyph = semiOpen ? (side < 0 ? g.lb : g.rb) : (side < 0 ? g.lp : g.rp);
            } else {
              // Gradiente estructural zafiro → cian eléctrico → destello nacarado
              const deepCobalt = lerpColor(0x0d47a1, sp.inner, lightCatch);
              color = lerpColor(deepCobalt, sp.accent, u * 0.68);
              if (iridFlash > 0.05) color = lerpColor(color, sp.flash || 0xe1f5fe, iridFlash * 0.82);
              glyph = semiOpen ? g.eq : u < 0.5 ? g.hash : g.star;
              cellGlow = (0.30 + 0.46 * iridFlash) * b.alpha;
            }
          } else if (arch === 'sulphur') {
            if (isRim && dx === span) {
              color = sp.border;
              glyph = semiOpen ? (side < 0 ? g.lt : g.gt) : (side < 0 ? g.lp : g.rp);
            } else {
              color = lerpColor(sp.inner, sp.accent, 0.35 + 0.65 * (1 - u));
              glyph = semiOpen ? g.plus : u < 0.55 ? g.hash : g.star;
              cellGlow = (0.34 + 0.20 * f.mids) * b.alpha;
            }
          } else if (arch === 'monarch') {
            if (isRim && dx === span) {
              color = (dy & 1) === 0 ? sp.accent : sp.border;
              glyph = (dy & 1) === 0 ? g.colon : (side < 0 ? g.lb : g.rb);
            } else if (dy === 0 && dx > 1 && dx < span) {
              color = sp.vein || sp.border;
              glyph = side < 0 ? g.bs : g.fs;
            } else {
              color = sp.inner;
              glyph = semiOpen ? g.eq : g.star;
            }
          } else if (arch === 'malachite') {
            if (isRim) {
              color = sp.border;
              glyph = dx === span ? (side < 0 ? g.lc : g.rc) : g.hash;
            } else {
              color = lerpColor(sp.inner, sp.accent, 0.35 * (1 - u));
              glyph = semiOpen ? g.colon : g.plus;
              cellGlow = 0.26 * b.alpha;
            }
          } else if (arch === 'giant_owl') {
            const ocellusCol = Math.max(2, Math.round(span * 0.54));
            if (!semiOpen && dy === 0 && dx === ocellusCol) {
              color = sp.accent;
              glyph = g.O;
              cellGlow = 0.42 * b.alpha;
            } else if (!semiOpen && dy === 0 && dx === ocellusCol - 1 && span >= 4) {
              color = sp.pupil || 0x18120e;
              glyph = side < 0 ? g.rp : g.lp;
            } else if (isRim && dx === span) {
              color = sp.border;
              glyph = semiOpen ? (side < 0 ? g.lb : g.rb) : (side < 0 ? g.lc : g.rc);
            } else {
              color = dy < 0 ? lerpColor(sp.inner, sp.accent, u * 0.45) : sp.inner;
              glyph = semiOpen ? g.eq : u < 0.45 ? g.hash : g.plus;
            }
          } else {
            const eightCol = Math.max(1, Math.min(span - 1, 2));
            if (isHind && dy === 0 && dx === eightCol) {
              color = sp.accent;
              glyph = g.eight;
              cellGlow = 0.38 * b.alpha;
            } else if (isRim && dx === span) {
              color = sp.accent;
              glyph = side < 0 ? g.lp : g.rp;
            } else {
              color = dy < 0 ? sp.inner : lerpColor(sp.border, sp.inner, 0.45);
              glyph = semiOpen ? g.dash : g.plus;
            }
          }

          putRot(lx, ly, glyph, color, cellAlpha, cellGlow, cellAlpha >= 0.72);
        }

        // Colas finas posteriores para golondrinas, Urania y licénidos
        if (sp.hasTails && !semiOpen && dx === Math.max(1, Math.round(span * 0.45))) {
          putRot(lx, yBot + 1, side < 0 ? g.apos : g.comma, sp.accent, 0.85 * b.alpha, 0.15, false);
        }
      }
    }

    // Tórax, abdomen y antenas finas orientadas según el rumbo 2D
    const bodyGlyph = headAng > 0.28 ? g.fs : headAng < -0.28 ? g.bs : g.bar;
    putRot(0, -1, g.dot, sp.body, 0.95 * b.alpha, 0.06, true);
    putRot(0, 0, bodyGlyph, sp.body, 0.98 * b.alpha, 0.08, true);
    putRot(0, 1, g.colon, sp.body, 0.88 * b.alpha, 0.04, true);
    if (maxCols >= 4 && openness > 0.45) {
      putRot(-1, -2, g.bs, sp.accent, 0.58 * b.alpha, 0.08, false);
      putRot(1, -2, g.fs, sp.accent, 0.58 * b.alpha, 0.08, false);
    }
  }
}
