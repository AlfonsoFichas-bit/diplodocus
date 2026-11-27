/**
 * Formatea segundos en mm:ss.
 */
export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

/**
 * Sanitiza un título para usarlo como nombre de archivo exportado.
 */
export function sanitizeFilename(title: string): string {
  const cleaned = (title || "overlay_musical")
    .replace(/[^a-z0-9áéíóúñ\s\-_]/gi, "")
    .trim()
    .replace(/\s+/g, "_")
    .slice(0, 40);
  return cleaned || "overlay_musical";
}
