/**
 * Límite de intentos de inicio de sesión (revisión de seguridad, 28 dic 2026).
 *
 * El sistema está abierto a internet (túnel de Cloudflare), así que sin límite cualquiera podía probar
 * contraseñas sin parar. Dos topes, como en Atrio Home:
 * - 8 fallos en 5 minutos desde un mismo lugar con el mismo correo → ese lugar espera.
 * - 20 fallos en 1 hora sobre una misma cuenta, desde donde sea → la cuenta espera (frena a muchos bots a la vez).
 *
 * Vive en memoria: el servidor corre un solo proceso (pm2, modo fork). Un reinicio lo pone en cero.
 */

const POR_LUGAR = { max: 8, ventanaMs: 5 * 60_000 };
const POR_CUENTA = { max: 20, ventanaMs: 60 * 60_000 };

const fallos = new Map<string, number[]>();

const recientes = (clave: string, ventanaMs: number, ahora: number) =>
  (fallos.get(clave) ?? []).filter((t) => ahora - t < ventanaMs);

/** Quita las claves viejas para que el mapa no crezca sin fin. */
function limpiar(ahora: number) {
  if (fallos.size < 500) return;
  for (const [clave, tiempos] of fallos) {
    if (!tiempos.some((t) => ahora - t < POR_CUENTA.ventanaMs)) fallos.delete(clave);
  }
}

/** La dirección real del cliente: Cloudflare la manda en cf-connecting-ip. */
export function ipDe(request: Request | undefined): string {
  const h = request?.headers;
  return h?.get("cf-connecting-ip") ?? h?.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
}

/** true si ese correo (desde ese lugar, o en total) ya no puede intentar por ahora. */
export function bloqueado(email: string, ip: string, ahora = Date.now()): boolean {
  limpiar(ahora);
  return (
    recientes(`${email}|${ip}`, POR_LUGAR.ventanaMs, ahora).length >= POR_LUGAR.max ||
    recientes(`cuenta|${email}`, POR_CUENTA.ventanaMs, ahora).length >= POR_CUENTA.max
  );
}

export function anotarFallo(email: string, ip: string, ahora = Date.now()) {
  for (const [clave, ventanaMs] of [[`${email}|${ip}`, POR_LUGAR.ventanaMs], [`cuenta|${email}`, POR_CUENTA.ventanaMs]] as const) {
    fallos.set(clave, [...recientes(clave, ventanaMs, ahora), ahora]);
  }
}

/** Entró bien: se olvidan los fallos de ese lugar (los de la cuenta siguen contando su hora). */
export function anotarExito(email: string, ip: string) {
  fallos.delete(`${email}|${ip}`);
}
