/**
 * Título de las páginas de impresión = nombre que propone el navegador al "Guardar como PDF".
 * Formato: "FAC-2026-0760 - Cliente - 02-12-2026".
 * Los nombres de archivo no admiten "/" (se cambia por "-") y en la Mac un punto se toma
 * como inicio de la extensión (p. ej. "R. Lopez"), así que se quitan.
 */
import { fechaRD } from "@/lib/fechas";

function limpiar(s: string) {
  return s.replace(/[/\\]+/g, "-").replace(/[.:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim();
}

/** DD-MM-AAAA en hora de RD. */
export function fechaTitulo(d: Date | string | null | undefined): string | null {
  if (!d) return null;
  // "AAAA-MM-DD" (fecha sin hora): se usa tal cual, sin pasar por zona horaria.
  if (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)) return d.split("-").reverse().join("-");
  const [a, m, dd] = fechaRD(new Date(d)).split("-");
  return `${dd}-${m}-${a}`;
}

/** Une las partes con " - ", limpias para nombre de archivo, omitiendo las vacías. */
export function tituloImpresion(...partes: (string | null | undefined)[]): string {
  return partes.map((p) => limpiar(p ?? "")).filter(Boolean).join(" - ");
}
