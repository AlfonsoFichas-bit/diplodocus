export const DEFAULT_LOGO_SVG = `
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 150" width="480" height="300">
    <g fill="none" stroke="#ffffff" stroke-width="11" stroke-linecap="round" stroke-linejoin="round">
      <path d="M22 92 L58 92 L78 34 L106 118 L138 22 L166 102 L186 72 L218 72" />
    </g>
    <circle cx="138" cy="22" r="9" fill="#38bdf8" />
    <circle cx="78" cy="34" r="7" fill="#ffffff" />
  </svg>
`;

/**
 * Genera el logo SVG geométrico por defecto (no circular) como HTMLImageElement.
 */
export function createDefaultLogoImage(): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const blob = new Blob([DEFAULT_LOGO_SVG], {
      type: "image/svg+xml;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

/**
 * Carga una imagen desde una URL (asset:// de Tauri o blob: del navegador) con CORS habilitado
 * para mantener limpio el canvas en previsualización y MediaRecorder.
 */
export function loadImageFromUrl(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = url;
  });
}

/**
 * Carga una imagen desde un archivo File del usuario.
 */
export function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}
