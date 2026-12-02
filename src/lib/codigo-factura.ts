/**
 * Código de factura (campo codigoSeguridad, formato XXXX-XXXX). Se imprime en la factura
 * y se pide en caja para hacer notas de crédito (devoluciones). Es distinto del código de
 * seguridad de la DGII (ecfCodigoSeguridad). Solo servidor.
 */
import { prisma } from "@/lib/prisma";

const CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sin O/0/I/1 para evitar confusiones

function aleatorio(): string {
  const bloque = () => Array.from({ length: 4 }, () => CHARS[Math.floor(Math.random() * CHARS.length)]).join("");
  return `${bloque()}-${bloque()}`;
}

/** Código nuevo que no tenga ninguna otra venta (PDV/caja o Ventas). */
export async function generarCodigoFactura(): Promise<string> {
  for (let i = 0; i < 10; i++) {
    const c = aleatorio();
    const existe = await prisma.venta.findFirst({ where: { codigoSeguridad: c }, select: { id: true } });
    if (!existe) return c;
  }
  throw new Error("No se pudo generar un código de factura único");
}

/** Devuelve el código de la factura; si no tiene (facturas viejas de Ventas), le asigna uno. */
export async function asegurarCodigoFactura(ventaId: string): Promise<string | null> {
  const v = await prisma.venta.findUnique({ where: { id: ventaId }, select: { tipo: true, codigoSeguridad: true } });
  if (!v || v.tipo !== "FACTURADA") return null;
  if (v.codigoSeguridad) return v.codigoSeguridad;
  const codigo = await generarCodigoFactura();
  // Solo si sigue vacío (dos impresiones a la vez no lo cambian).
  await prisma.venta.updateMany({ where: { id: ventaId, codigoSeguridad: null }, data: { codigoSeguridad: codigo } });
  const r = await prisma.venta.findUnique({ where: { id: ventaId }, select: { codigoSeguridad: true } });
  return r?.codigoSeguridad ?? null;
}
