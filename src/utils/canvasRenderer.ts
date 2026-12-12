import type { LyricCue, OverlaySettings } from "../types/studio";

export interface RenderFrameParams {
  width: number;
  height: number;
  settings: OverlaySettings;
  logoImg: HTMLImageElement | null;
  bgImage: HTMLImageElement | null;
  bgVideoEl: HTMLVideoElement | null;
  bgVideoReady: boolean;
  lyricsCues: LyricCue[];
  progress: number;
  currentTimeSec: number;
}

/**
 * Caché en OffscreenCanvas (o HTMLCanvasElement fallback) para imágenes estáticas de fondo
 * con desenfoque y oscurecimiento, evitando ejecutar `ctx.filter = "blur(...)"` a 60 FPS.
 */
interface StaticBgCache {
  surface: OffscreenCanvas | HTMLCanvasElement;
  image: HTMLImageElement | null;
  width: number;
  height: number;
  blur: number;
  darken: number;
}

let staticBgCache: StaticBgCache | null = null;

function createOffscreenSurface(
  width: number,
  height: number,
): OffscreenCanvas | HTMLCanvasElement {
  if (typeof OffscreenCanvas !== "undefined") {
    return new OffscreenCanvas(width, height);
  }
  const el = document.createElement("canvas");
  el.width = width;
  el.height = height;
  return el;
}

/**
 * Caché de envoltura de líneas (`ctx.measureText`) para la frase activa de subtítulos.
 */
interface WrappedCueCache {
  cue: LyricCue | null;
  width: number;
  font: string;
  size: number;
  uppercase: boolean;
  lines: string[];
}

let wrappedCueCache: WrappedCueCache | null = null;

/**
 * Dibuja una imagen o video cubriendo todo el lienzo (object-fit: cover),
 * aplicando desenfoque y oscurecimiento configurados.
 */
function drawCoverMedia(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  media: CanvasImageSource,
  mediaW: number,
  mediaH: number,
  width: number,
  height: number,
  bgBlur: number,
  bgDarken: number,
): void {
  if (!mediaW || !mediaH) return;

  const canvasRatio = width / height;
  const mediaRatio = mediaW / mediaH;
  let drawW: number;
  let drawH: number;
  let offsetX: number;
  let offsetY: number;

  if (mediaRatio > canvasRatio) {
    drawH = height;
    drawW = mediaW * (height / mediaH);
    offsetX = (width - drawW) / 2;
    offsetY = 0;
  } else {
    drawW = width;
    drawH = mediaH * (width / mediaW);
    offsetX = 0;
    offsetY = (height - drawH) / 2;
  }

  ctx.save();
  if (bgBlur > 0) {
    const blurScaled = bgBlur * (width / 1920);
    ctx.filter = `blur(${blurScaled}px)`;
    const pad = blurScaled * 2.2;
    ctx.drawImage(
      media,
      offsetX - pad,
      offsetY - pad,
      drawW + pad * 2,
      drawH + pad * 2,
    );
  } else {
    ctx.drawImage(media, offsetX, offsetY, drawW, drawH);
  }
  ctx.restore();

  if (bgDarken > 0) {
    ctx.fillStyle = `rgba(0, 0, 0, ${bgDarken})`;
    ctx.fillRect(0, 0, width, height);
  }
}

function drawCachedImageBackground(
  ctx: CanvasRenderingContext2D,
  bgImage: HTMLImageElement,
  width: number,
  height: number,
  bgBlur: number,
  bgDarken: number,
): void {
  if (
    !staticBgCache ||
    staticBgCache.image !== bgImage ||
    staticBgCache.width !== width ||
    staticBgCache.height !== height ||
    staticBgCache.blur !== bgBlur ||
    staticBgCache.darken !== bgDarken
  ) {
    const surface =
      staticBgCache &&
      staticBgCache.width === width &&
      staticBgCache.height === height
        ? staticBgCache.surface
        : createOffscreenSurface(width, height);

    const offCtx = surface.getContext("2d") as
      | CanvasRenderingContext2D
      | OffscreenCanvasRenderingContext2D
      | null;
    if (!offCtx) {
      drawCoverMedia(
        ctx,
        bgImage,
        bgImage.naturalWidth,
        bgImage.naturalHeight,
        width,
        height,
        bgBlur,
        bgDarken,
      );
      return;
    }

    offCtx.clearRect(0, 0, width, height);
    drawCoverMedia(
      offCtx,
      bgImage,
      bgImage.naturalWidth,
      bgImage.naturalHeight,
      width,
      height,
      bgBlur,
      bgDarken,
    );

    staticBgCache = {
      surface,
      image: bgImage,
      width,
      height,
      blur: bgBlur,
      darken: bgDarken,
    };
  }

  ctx.drawImage(staticBgCache.surface, 0, 0);
}

/**
 * Búsqueda binaria O(log N) sobre frases de subtítulos ordenadas por `start`.
 * Devuelve el índice de la frase activa en `lyricTime` o `-1` si no hay ninguna.
 */
export function findActiveLyricCueIndex(
  cues: readonly LyricCue[],
  lyricTime: number,
): number {
  const n = cues.length;
  if (n === 0) return -1;

  let lo = 0;
  let hi = n - 1;
  let candidate = -1;

  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (cues[mid].start <= lyricTime) {
      candidate = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  if (candidate === -1) return -1;
  if (lyricTime <= cues[candidate].end) return candidate;

  // Soporte defensivo en caso de cues solapados donde un bloque anterior sea más largo
  for (let i = candidate - 1; i >= 0 && i >= candidate - 3; i--) {
    if (lyricTime >= cues[i].start && lyricTime <= cues[i].end) {
      return i;
    }
  }
  return -1;
}

export interface OverlayLayout {
  resScale: number;
  totalScale: number;
  r: number;
  lineW: number;
  cx: number;
  cy: number;
  textX: number;
  textAlign: CanvasTextAlign;
}

/**
 * Calcula las coordenadas del anillo y los datos de la canción según la esquina elegida
 * y los elementos visibles (logo, anillo y datos de la canción).
 */
export function computeOverlayLayout(
  width: number,
  height: number,
  settings: Pick<
    OverlaySettings,
    | "overlayCorner"
    | "marginX"
    | "marginY"
    | "overlayScale"
    | "ringRadius"
    | "ringWidth"
    | "textGap"
  > &
    Partial<
      Pick<
        OverlaySettings,
        "showLogo" | "showRing" | "title" | "artist" | "titleSize" | "artistSize"
      >
    >,
): OverlayLayout {
  const resScale = width / 1920;
  const totalScale = resScale * settings.overlayScale;
  const showLogo = settings.showLogo ?? true;
  const showRing = settings.showRing ?? true;
  const hasBadge = showLogo || showRing;

  const r = settings.ringRadius * totalScale;
  const lineW = settings.ringWidth * totalScale;

  if (!hasBadge) {
    const titlePx = (settings.titleSize ?? 40) * totalScale;
    const artistPx = (settings.artistSize ?? 30) * totalScale;
    const lineSpacing = 8 * totalScale;
    const hasTitle = (settings.title ?? "").trim().length > 0;
    const hasArtist = (settings.artist ?? "").trim().length > 0;

    let textHalfH = 0;
    if (hasTitle && hasArtist) {
      textHalfH = (titlePx + artistPx + lineSpacing) / 2;
    } else if (hasTitle) {
      textHalfH = titlePx / 2;
    } else if (hasArtist) {
      textHalfH = artistPx / 2;
    }

    const marginXPx = settings.marginX * resScale;
    const marginYPx = settings.marginY * resScale;

    if (settings.overlayCorner === "bottom-right") {
      const textX = width - marginXPx;
      const cy = height - marginYPx - textHalfH;
      return {
        resScale,
        totalScale,
        r,
        lineW,
        cx: textX,
        cy,
        textX,
        textAlign: "right",
      };
    }

    const textX = marginXPx;
    const cy = marginYPx + textHalfH;
    return {
      resScale,
      totalScale,
      r,
      lineW,
      cx: textX,
      cy,
      textX,
      textAlign: "left",
    };
  }

  const badgeHalfStroke = showRing ? lineW / 2 : 0;
  const outerOffsetX = settings.marginX * resScale + r + badgeHalfStroke;
  const outerOffsetY = settings.marginY * resScale + r + badgeHalfStroke;
  const gapPx = settings.textGap * totalScale;

  if (settings.overlayCorner === "bottom-right") {
    const cx = width - outerOffsetX;
    const cy = height - outerOffsetY;
    return {
      resScale,
      totalScale,
      r,
      lineW,
      cx,
      cy,
      textX: cx - r - badgeHalfStroke - gapPx,
      textAlign: "right",
    };
  }

  const cx = outerOffsetX;
  const cy = outerOffsetY;
  return {
    resScale,
    totalScale,
    r,
    lineW,
    cx,
    cy,
    textX: cx + r + badgeHalfStroke + gapPx,
    textAlign: "left",
  };
}

/**
 * Motor puro de renderizado 2D del overlay musical (base de referencia 1920x1080).
 */
export function renderOverlayFrame(
  ctx: CanvasRenderingContext2D,
  params: RenderFrameParams,
): void {
  const {
    width,
    height,
    settings,
    logoImg,
    bgImage,
    bgVideoEl,
    bgVideoReady,
    lyricsCues,
    progress,
    currentTimeSec,
  } = params;

  ctx.clearRect(0, 0, width, height);

  // --- A. FONDO ---
  if (settings.bgMode === "color") {
    ctx.fillStyle = settings.bgColor;
    ctx.fillRect(0, 0, width, height);
  } else if (settings.bgMode === "image") {
    if (bgImage && bgImage.naturalWidth > 0) {
      drawCachedImageBackground(
        ctx,
        bgImage,
        width,
        height,
        settings.bgBlur,
        settings.bgDarken,
      );
    } else {
      ctx.fillStyle = "#12141a";
      ctx.fillRect(0, 0, width, height);
    }
  } else if (settings.bgMode === "video") {
    if (bgVideoReady && bgVideoEl && bgVideoEl.readyState >= 2) {
      drawCoverMedia(
        ctx,
        bgVideoEl,
        bgVideoEl.videoWidth,
        bgVideoEl.videoHeight,
        width,
        height,
        settings.bgBlur,
        settings.bgDarken,
      );
    } else {
      ctx.fillStyle = "#12141a";
      ctx.fillRect(0, 0, width, height);
    }
  }

  // --- B. ESCALA PROPORCIONAL 1:1 (BASE 1920x1080) Y ESQUINA ---
  const { resScale, totalScale, r, lineW, cx, cy, textX, textAlign } =
    computeOverlayLayout(width, height, settings);

  // --- C. FONDO CIRCULAR OPCIONAL DETRÁS DEL LOGO ---
  if (settings.showLogo && settings.logoCircleBg) {
    ctx.save();
    ctx.globalAlpha = settings.logoCircleOpacity;
    ctx.beginPath();
    const innerBgRadius = Math.max(4, r * settings.logoCircleRadiusScale);
    ctx.arc(cx, cy, innerBgRadius, 0, Math.PI * 2);
    ctx.fillStyle = settings.logoCircleColor;
    ctx.fill();
    ctx.restore();
  }

  // --- D. LOGO CENTRAL ADAPTABLE ---
  if (settings.showLogo && logoImg && logoImg.naturalWidth > 0) {
    const maxBox = r * 2 * settings.logoScale;
    const imgW = logoImg.naturalWidth;
    const imgH = logoImg.naturalHeight;
    const fitScale = Math.min(maxBox / imgW, maxBox / imgH);
    const drawW = imgW * fitScale;
    const drawH = imgH * fitScale;

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    if (settings.textShadow && !settings.logoCircleBg) {
      ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
      ctx.shadowBlur = 10 * totalScale;
      ctx.shadowOffsetY = 2 * totalScale;
    }
    ctx.drawImage(logoImg, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
    ctx.restore();
  }

  // --- E. ANILLO GUÍA TENUE OPCIONAL (TRACK) ---
  if (settings.showRing && settings.trackOpacity > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = settings.ringColor;
    ctx.globalAlpha = settings.trackOpacity;
    ctx.lineWidth = lineW;
    ctx.stroke();
    ctx.restore();
  }

  // --- F. ANILLO DE PROGRESO CIRCULAR CON ROTACIÓN CONTINUA ---
  if (settings.showRing) {
    const clampedProgress = Math.max(0, Math.min(1, progress));
    if (clampedProgress > 0.0005) {
      const baseAngleRad = (settings.ringStartAngle * Math.PI) / 180;
      const orbitRad = settings.ringRotateEnabled
        ? (currentTimeSec *
            settings.ringRotateSpeed *
            settings.ringRotateDir *
            Math.PI) /
          180
        : 0;

      const startAngle = baseAngleRad + orbitRad;
      const endAngle = startAngle + clampedProgress * Math.PI * 2;

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, startAngle, endAngle, false);
      ctx.strokeStyle = settings.ringColor;
      ctx.lineWidth = lineW;
      ctx.lineCap = settings.ringCap;
      if (settings.ringShadow) {
        ctx.shadowColor = "rgba(0, 0, 0, 0.48)";
        ctx.shadowBlur = 8 * totalScale;
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  // --- G. DATOS DE LA CANCIÓN JUNTO AL ANILLO ---
  if (settings.showSongInfo) {
    const titlePx = settings.titleSize * totalScale;
    const artistPx = settings.artistSize * totalScale;
    const lineSpacing = 8 * totalScale;

    ctx.save();
    ctx.fillStyle = settings.textColor;
    ctx.textAlign = textAlign;
    ctx.textBaseline = "middle";

    if (settings.textShadow) {
      ctx.shadowColor = "rgba(0, 0, 0, 0.65)";
      ctx.shadowBlur = 12 * totalScale;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 2 * totalScale;
    }

    const hasTitle = settings.title.trim().length > 0;
    const hasArtist = settings.artist.trim().length > 0;

    const cssFont =
      settings.fontFamily === "system-ui"
        ? "system-ui, sans-serif"
        : `"${settings.fontFamily}", sans-serif`;

    if (hasTitle && hasArtist) {
      const totalTextHeight = titlePx + artistPx + lineSpacing;
      const titleY = cy - totalTextHeight / 2 + titlePx / 2;
      const artistY = cy + totalTextHeight / 2 - artistPx / 2;

      ctx.font = `700 ${titlePx}px ${cssFont}`;
      ctx.fillText(settings.title, textX, titleY);

      ctx.font = `400 ${artistPx}px ${cssFont}`;
      ctx.globalAlpha = 0.92;
      ctx.fillText(settings.artist, textX, artistY);
    } else if (hasTitle) {
      ctx.font = `700 ${titlePx}px ${cssFont}`;
      ctx.fillText(settings.title, textX, cy);
    } else if (hasArtist) {
      ctx.font = `400 ${artistPx}px ${cssFont}`;
      ctx.fillText(settings.artist, textX, cy);
    }
    ctx.restore();
  }

  // --- H. LETRAS SINCRONIZADAS (.SRT / .VTT) ---
  if (settings.lyricsEnabled && lyricsCues.length > 0) {
    renderLyrics(
      ctx,
      width,
      height,
      resScale,
      settings,
      lyricsCues,
      currentTimeSec,
    );
  }
}

const BOLD_LYRIC_FONTS = new Set(["Montserrat", "Oswald", "Inter"]);

function getWrappedCueLines(
  ctx: CanvasRenderingContext2D,
  activeCue: LyricCue,
  width: number,
  maxWidth: number,
  font: string,
  size: number,
  uppercase: boolean,
): string[] {
  if (
    wrappedCueCache &&
    wrappedCueCache.cue === activeCue &&
    wrappedCueCache.width === width &&
    wrappedCueCache.font === font &&
    wrappedCueCache.size === size &&
    wrappedCueCache.uppercase === uppercase
  ) {
    return wrappedCueCache.lines;
  }

  const wrappedLines: string[] = [];
  for (const rawLine of activeCue.lines) {
    const displayLine = uppercase ? rawLine.toUpperCase() : rawLine;
    if (ctx.measureText(displayLine).width <= maxWidth) {
      wrappedLines.push(displayLine);
    } else {
      const words = displayLine.split(/\s+/);
      let currentLine = "";
      for (const word of words) {
        const testLine = currentLine ? `${currentLine} ${word}` : word;
        if (ctx.measureText(testLine).width > maxWidth && currentLine) {
          wrappedLines.push(currentLine);
          currentLine = word;
        } else {
          currentLine = testLine;
        }
      }
      if (currentLine) wrappedLines.push(currentLine);
    }
  }

  wrappedCueCache = {
    cue: activeCue,
    width,
    font,
    size,
    uppercase,
    lines: wrappedLines,
  };
  return wrappedLines;
}

/**
 * Renderiza el subtítulo activo sincronizado con animación, ajuste de línea cacheado y estilo.
 */
function renderLyrics(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  resScale: number,
  settings: OverlaySettings,
  lyricsCues: LyricCue[],
  currentTimeSec: number,
): void {
  const lyricTime = currentTimeSec + settings.lyricsOffset;
  const activeIdx = findActiveLyricCueIndex(lyricsCues, lyricTime);
  if (activeIdx === -1) return;
  const activeCue = lyricsCues[activeIdx];

  const cueDur = Math.max(0.05, activeCue.end - activeCue.start);
  const fadeDur =
    settings.lyricsAnim === "none"
      ? 0
      : Math.min(settings.lyricsFadeDur, cueDur / 2);

  let alpha = 1;
  let animProgressIn = 1;
  let animProgressOut = 1;

  if (fadeDur > 0) {
    const elapsed = lyricTime - activeCue.start;
    const remaining = activeCue.end - lyricTime;
    if (elapsed < fadeDur) {
      animProgressIn = Math.max(0, Math.min(1, elapsed / fadeDur));
      alpha = animProgressIn;
    } else if (remaining < fadeDur) {
      animProgressOut = Math.max(0, Math.min(1, remaining / fadeDur));
      alpha = animProgressOut;
    }
  }

  if (alpha <= 0.005) return;

  const fontSizePx = settings.lyricsSize * resScale;
  const maxWidth = width * 0.86;
  const fontWeight = BOLD_LYRIC_FONTS.has(settings.lyricsFont) ? "800" : "400";

  ctx.save();
  ctx.font = `${fontWeight} ${fontSizePx}px "${settings.lyricsFont}", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.globalAlpha = alpha;

  const wrappedLines = getWrappedCueLines(
    ctx,
    activeCue,
    width,
    maxWidth,
    settings.lyricsFont,
    settings.lyricsSize,
    settings.lyricsUppercase,
  );

  const centerX = width / 2;
  const centerY = height * settings.lyricsPosY;
  const lineHeight = fontSizePx * 1.24;

  let translateY = 0;
  let scaleFactor = 1;
  if (settings.lyricsAnim === "fade-zoom") {
    scaleFactor = 0.92 + 0.08 * animProgressIn - 0.04 * (1 - animProgressOut);
  } else if (settings.lyricsAnim === "fade-slide") {
    translateY =
      (1 - animProgressIn) * 26 * resScale -
      (1 - animProgressOut) * 18 * resScale;
  }

  ctx.translate(centerX, centerY + translateY);
  if (scaleFactor !== 1) ctx.scale(scaleFactor, scaleFactor);

  if (settings.lyricsShadow) {
    ctx.shadowColor = "rgba(0, 0, 0, 0.78)";
    ctx.shadowBlur = 18 * resScale;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 4 * resScale;
  }

  const totalH = (wrappedLines.length - 1) * lineHeight;
  wrappedLines.forEach((line, idx) => {
    const y = -totalH / 2 + idx * lineHeight;
    if (settings.lyricsStroke) {
      ctx.lineWidth = Math.max(1, settings.lyricsStrokeWidth * resScale);
      ctx.strokeStyle = "rgba(0, 0, 0, 0.85)";
      ctx.lineJoin = "round";
      ctx.strokeText(line, 0, y);
    }
    ctx.fillStyle = settings.lyricsColor;
    ctx.fillText(line, 0, y);
  });

  ctx.restore();
}
