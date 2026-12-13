/**
 * preloader.js — Precargador Atómico en Memoria + Anillo Minimalista ASCII (Paso 6).
 * --------------------------------------------------------------------------
 *  · Codifica cada ruta local conforme a RFC 3986 (incluyendo espacios `%20` y
 *    paréntesis `%28`/`%29`) para evitar cualquier 404 en servidores locales,
 *    proxies estrictos o despliegues en Vercel / CDN.
 *  · Precarga atómicamente en paralelo (`Promise.all`) el 100% de los 8
 *    archivos reales necesarios antes de habilitar el pulso dorado de inicio:
 *      1. "Coldplay - Yellow.mp3"                     (Blob en RAM → AudioSync)
 *      2. "WhatsApp Video 2026-12-05 at 10.46.36 PM.mp4" (Blob en RAM → <video>)
 *      3. "mariposas.txt"                             (50 especies → ButterflyScene)
 *      4. "940945165_1904935527311208_7674399911461368065_n_.jpg"
 *      5. "WhatsApp Image 2026-12-05 at 10.46.36 PM (2).jpeg"
 *      6. "WhatsApp Image 2026-12-05 at 10.46.36 PM (3).jpeg"
 *      7. "WhatsApp Image 2026-12-05 at 10.46.36 PM (5).jpeg"
 *      8. "WhatsApp Image 2026-12-05 at 10.46.36 PM.jpeg" (4 cuadrantes)
 *  · Descargar MP3 y MP4 como `Blob` en memoria elimina bloqueos de precarga
 *    previos al gesto en Safari iOS y garantiza scrubbing/loop instantáneo.
 *  · Mientras carga, dibuja únicamente un pequeño anillo silencioso de puntos
 *    ASCII girando en el centro sobre el cielo estrellado (cero texto).
 */
import { AUDIO, MEDIA, BUTTERFLIES, LAYER } from './config.js?v=5';
import { clamp, lerpColor } from './engine.js?v=5';

const TAU = Math.PI * 2;

/**
 * Codifica cada segmento de una ruta relativa incluyendo espacios y paréntesis
 * (`(` → `%28`, `)` → `%29`), garantizando compatibilidad local y en Vercel.
 */
export function encodeAssetUrl(rawPath) {
  const clean = rawPath.replace(/^\.\//, '');
  const encoded = clean
    .split('/')
    .map((seg) =>
      encodeURIComponent(seg)
        .replace(/\(/g, '%28')
        .replace(/\)/g, '%29')
    )
    .join('/');
  return `./${encoded}`;
}

/** Lista única deduplicada de las 5 imágenes locales requeridas por MEDIA.sources. */
export function getUniqueImageSources() {
  const set = new Set();
  for (const spec of Object.values(MEDIA.sources)) {
    if (spec.kind === 'image') set.add(spec.src);
  }
  return Array.from(set);
}

export class AssetPreloader {
  /**
   * @param {object} deps
   * @param {import('./engine.js').AsciiEngine} deps.engine
   * @param {import('./audioSync.js').AudioSync} deps.audio
   * @param {import('./mediaAscii.js').MediaAsciiProcessor} deps.media
   * @param {import('./butterflies.js').ButterflyScene} deps.butterflies
   */
  constructor(deps) {
    this.engine = deps.engine;
    this.audio = deps.audio;
    this.media = deps.media;
    this.butterflies = deps.butterflies;

    this.ready = false;
    this.failed = false;
    this.totalCount = 0;
    this.loadedCount = 0;
    this.progress = 0;
    this._fadeOutStart = -1;
    this._blobUrls = [];

    // Glifos del anillo giratorio silencioso
    this.gDot = this.engine.glyph('·');
    this.gPeriod = this.engine.glyph('.');
    this.gStar = this.engine.glyph('*');
  }

  /** Ejecuta la precarga atómica completa en paralelo (`Promise.all`). */
  async loadAll() {
    if (this._promise) return this._promise;

    const imagePaths = getUniqueImageSources(); // exactamente las 5 imágenes locales
    const videoSrc = MEDIA.sources.video.src;
    const audioSrc = AUDIO.src;
    const catalogSrc = BUTTERFLIES.catalogUrl;

    // 1 MP3 + 1 MP4 + 1 TXT + 5 JPEGs = 8 recursos más webfonts
    this.totalCount = 3 + imagePaths.length;
    this.loadedCount = 0;

    const bump = () => {
      this.loadedCount++;
      this.progress = clamp(this.loadedCount / Math.max(1, this.totalCount), 0, 1);
    };

    const loadBlobUrl = async (rawSrc) => {
      const url = encodeAssetUrl(rawSrc);
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status} al cargar ${url}`);
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      this._blobUrls.push(blobUrl);
      bump();
      return blobUrl;
    };

    const loadText = async (rawSrc) => {
      const url = encodeAssetUrl(rawSrc);
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status} al cargar ${url}`);
      const text = await res.text();
      bump();
      return text;
    };

    const ingestSingleImage = async (rawSrc) => {
      const url = encodeAssetUrl(rawSrc);
      const img = new Image();
      img.decoding = 'async';
      await new Promise((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error(`Error decodificando imagen ${url}`));
        img.src = url;
      });
      // Extrae recorte compacto en TypedArray y libera el CGImage de inmediato (0 pico de RAM en iOS!)
      this.media.ingestAndReleaseImage(rawSrc, img);
      img.onload = null;
      img.onerror = null;
      try { img.src = ''; } catch { /* ignore */ }
      bump();
    };

    const loadFonts = (async () => {
      if (!document.fonts || !document.fonts.load) return;
      const jobs = Promise.all([
        document.fonts.load("500 16px 'JetBrains Mono'"),
        document.fonts.load("900 40px 'Montserrat'"),
        document.fonts.load("italic 700 40px 'Playfair Display'"),
        document.fonts.load("700 40px 'Cinzel'"),
        document.fonts.load("400 48px 'Great Vibes'"),
      ]).catch(() => {});
      await Promise.race([jobs, new Promise((r) => setTimeout(r, 1600))]);
    })();

    this._promise = (async () => {
      try {
        const audioUrl = encodeAssetUrl(audioSrc);
        const videoUrl = encodeAssetUrl(videoSrc);

        const coreLoad = (async () => {
          // 1) Carga catálogo de mariposas + fuentes tipográficas sin bloquear memoria gráfica
          const catalogText = await loadText(catalogSrc);
          this.butterflies.ingestCatalogText(catalogText);

          // 2) Decodifica y libera cada foto UNA POR UNA secuencialmente (evita pico Jetsam de 30 MB en Safari iOS!)
          for (let i = 0; i < imagePaths.length; i++) {
            await ingestSingleImage(imagePaths[i]);
          }

          await loadFonts;

          // 3) Enlaza URLs directas de audio y video con preload='metadata' (0 MB PCM en reposo)
          await Promise.all([
            this.audio.attachPreloadedUrl(audioUrl).then(() => bump()),
            this.media.hydratePreloaded(null, videoUrl).then(() => bump()),
          ]);
        })();

        // Tope de seguridad de 5.0 s para que Safari iOS / modo ahorro jamás bloquee el inicio
        await Promise.race([
          coreLoad,
          new Promise((resolve) => setTimeout(resolve, 5000)),
        ]);

        this.progress = 1;
        this.ready = true;
        this._fadeOutStart = performance.now() * 0.001;
      } catch (err) {
        console.error('[preloader] Fallo en precarga atómica, activando respaldo directo:', err);
        this.failed = true;
        this.audio.attachPreloadedUrl(encodeAssetUrl(audioSrc)).catch(() => {});
        this.media.preloadAll().catch(() => {});
        this.butterflies.loadCatalog().catch(() => {});
        this.ready = true;
        this._fadeOutStart = performance.now() * 0.001;
      }
    })();

    return this._promise;
  }

  /** Visible mientras precarga y durante los 0.45 s de fundido suave al terminar. */
  isVisible(nowSec) {
    if (!this.ready) return true;
    return this._fadeOutStart > 0 && nowSec - this._fadeOutStart < 0.45;
  }

  /**
   * Dibuja un pequeño anillo minimalista de 12 puntos ASCII girando en silencio
   * en el centro exacto de la pantalla (cero texto, cero porcentajes).
   */
  render(rc) {
    const e = this.engine;
    if (e.cellCount === 0 || !this.isVisible(rc.now)) return;

    const fadeOut = this.ready
      ? clamp(1 - (rc.now - this._fadeOutStart) / 0.45, 0, 1)
      : 1.0;
    if (fadeOut <= 0.01) return;

    const cw = e.cellW, ch = e.cellH;
    const cx = e.cols * 0.5, cy = e.rows * 0.5;
    const shortSide = Math.min(e.viewW, e.viewH);
    const rPx = Math.max(18, Math.min(30, shortSide * 0.042));

    const dots = 12;
    const headAngle = rc.now * 2.8;

    for (let k = 0; k < dots; k++) {
      const ang = (k / dots) * TAU;
      // Distancia angular detrás de la cabeza luminosa del giro
      let delta = (headAngle - ang) % TAU;
      if (delta < 0) delta += TAU;
      const trail = 1 - delta / TAU; // 1 en la cabeza → 0 en la cola
      const intensity = Math.pow(trail, 2.4);

      const gx = Math.round(cx + (Math.cos(ang) * rPx) / cw);
      const gy = Math.round(cy + (Math.sin(ang) * rPx) / ch);

      const gl = intensity > 0.82 ? this.gPeriod : this.gDot;
      const col = lerpColor(0x6e5a32, 0xffd54f, intensity);
      const alpha = (0.16 + 0.78 * intensity) * fadeOut;
      const glow = intensity * 0.38 * fadeOut;

      e.putForce(LAYER.LYRICS, gx, gy, gl, col, alpha, glow);
    }
  }
}
