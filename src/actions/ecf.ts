"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ecfActivo, ESTADOS_ATENCION, ESTADOS_EN_CURSO, saludECF } from "@/lib/ecf";
import {
  documentoDesdeVenta, emitirNotaCredito, emitirVenta, formasDesdePagos, reemitir, reintentar, sincronizarPendientes,
} from "@/lib/ecf-servicio";
import { esProforma, type TipoComprobanteProforma } from "@/lib/proforma";

async function sesion() {
  const s = await auth();
  return s?.user?.id ? s : null;
}

function refrescar(tipo: "venta" | "nc", id: string) {
  revalidatePath("/ecf");
  if (tipo === "venta") revalidatePath(`/ventas/${id}`);
}

/** Botón "Emitir e-CF" para una factura que quedó sin comprobante (conector caído, datos). */
export async function emitirEcfVenta(ventaId: string) {
  if (!(await sesion())) return { error: "No autorizado" };
  if (!ecfActivo()) return { error: "La facturación electrónica no está activa" };
  const v = await prisma.venta.findUnique({ where: { id: ventaId }, select: { tipo: true, ecfEncf: true } });
  if (!v || v.tipo !== "FACTURADA") return { error: "Solo se emite e-CF de facturas" };
  if (v.ecfEncf) return { error: "Esta factura ya tiene e-CF" };
  // Si ya hubo cobros (p. ej. una pro-forma que falló al emitirse), el e-CF refleja lo cobrado.
  const conPagos = await prisma.pagoVenta.count({ where: { ventaId } });
  const r = await emitirVenta(ventaId, conPagos ? { formas: await formasDesdePagos(ventaId) } : {});
  refrescar("venta", ventaId);
  return r;
}

// ── Facturas "Sin comprobante" (pro-forma) ────────────────────────────────────
// Una factura hecha sin comprobante funciona como pro-forma: entra a CxC pero no
// se reporta a la DGII. Cuando el cliente paga (o avisa que va a pagar) se le
// emite el e-CF con el siguiente e-NCF de la secuencia y la fecha de ese día.

type CobroCaja = { metodo: string; monto: number };

async function emitirUnaProforma(ventaId: string, tipoNcf: TipoComprobanteProforma, cobroSinConfirmar?: CobroCaja) {
  if (tipoNcf !== "B01" && tipoNcf !== "B02") return { error: "Tipo de comprobante no válido" };
  const v = await prisma.venta.findUnique({
    where: { id: ventaId },
    select: { tipo: true, tipoNcf: true, ncf: true, ecfEncf: true, numero: true },
  });
  if (!v) return { error: "Factura no encontrada" };
  if (!esProforma(v)) return { error: `${v.numero} ya tiene comprobante` };

  // Validar antes de tocar nada (p. ej. E31 exige RNC del cliente): si falla, la factura queda igual.
  const formas = await formasDesdePagos(ventaId, cobroSinConfirmar);
  const pre = await documentoDesdeVenta(ventaId, { tipoNcf, formas });
  if ("error" in pre) return { error: `${v.numero}: ${pre.error}` };

  // Se marca el tipo solo si sigue sin comprobante (evita doble emisión con dos clics a la vez).
  const marcada = await prisma.venta.updateMany({
    where: { id: ventaId, tipoNcf: null, ncf: null, ecfEncf: null },
    data: { tipoNcf, ecfError: null },
  });
  if (marcada.count === 0) return { error: `${v.numero} ya tiene comprobante` };

  const r = await emitirVenta(ventaId, { formas });
  if ("error" in r) return { error: `${v.numero}: ${r.error}` };
  return r;
}

/** Emite el e-CF de una factura que se hizo "Sin comprobante". */
export async function emitirComprobanteProforma(
  ventaId: string,
  tipoNcf: TipoComprobanteProforma,
  /** Cobro que se va a registrar justo después (todavía no es un pago de la venta). */
  cobroSinConfirmar?: CobroCaja,
) {
  if (!(await sesion())) return { error: "No autorizado" };
  if (!ecfActivo()) return { error: "La facturación electrónica no está activa" };
  const r = await emitirUnaProforma(ventaId, tipoNcf, cobroSinConfirmar);
  refrescar("venta", ventaId);
  revalidatePath("/contabilidad/cxc");
  return r;
}

/** Igual que la anterior para varias facturas (al cobrar varias juntas). Devuelve el resultado de cada una. */
export async function emitirComprobantesProforma(
  items: { ventaId: string; tipoNcf: TipoComprobanteProforma; cobroSinConfirmar?: CobroCaja }[],
) {
  if (!(await sesion())) return { error: "No autorizado" };
  if (!ecfActivo()) return { error: "La facturación electrónica no está activa" };
  const resultados: { ventaId: string; encf?: string; error?: string }[] = [];
  for (const it of items) {
    const r = await emitirUnaProforma(it.ventaId, it.tipoNcf, it.cobroSinConfirmar);
    resultados.push("error" in r ? { ventaId: it.ventaId, error: r.error } : { ventaId: it.ventaId, encf: r.encf });
    refrescar("venta", it.ventaId);
  }
  revalidatePath("/contabilidad/cxc");
  return { resultados };
}

export async function emitirEcfNotaCredito(ncId: string) {
  if (!(await sesion())) return { error: "No autorizado" };
  if (!ecfActivo()) return { error: "La facturación electrónica no está activa" };
  const r = await emitirNotaCredito(ncId);
  refrescar("nc", ncId);
  return r;
}

export async function reintentarEcf(tipo: "venta" | "nc", id: string) {
  if (!(await sesion())) return { error: "No autorizado" };
  const r = await reintentar({ tipo, id });
  refrescar(tipo, id);
  return r;
}

export async function reemitirEcf(tipo: "venta" | "nc", id: string) {
  if (!(await sesion())) return { error: "No autorizado" };
  const r = await reemitir({ tipo, id });
  refrescar(tipo, id);
  return r;
}

export async function sincronizarEcf() {
  if (!(await sesion())) return { error: "No autorizado" };
  const r = await sincronizarPendientes();
  revalidatePath("/ecf");
  return r;
}

/** Datos para la pantalla "Comprobantes electrónicos". */
export async function getPanelEcf() {
  const enCurso = ESTADOS_EN_CURSO as string[];
  const atencion = ESTADOS_ATENCION as string[];
  const selVenta = {
    id: true, numero: true, total: true, createdAt: true, tipoNcf: true,
    ecfTipo: true, ecfEncf: true, ecfEstado: true, ecfMensajes: true, ecfError: true, ecfActualizado: true,
    cliente: { select: { nombre: true } },
  } as const;
  const selNc = {
    id: true, numero: true, monto: true, createdAt: true,
    ecfTipo: true, ecfEncf: true, ecfEstado: true, ecfMensajes: true, ecfError: true, ecfActualizado: true,
    cliente: { select: { nombre: true } },
  } as const;

  const [ventasAtencion, ventasSinEcf, ncsAtencion, enCursoCount, aceptadasHoy, salud] = await Promise.all([
    prisma.venta.findMany({ where: { ecfEstado: { in: atencion } }, select: selVenta, orderBy: { updatedAt: "desc" }, take: 100 }),
    // Facturas que deberían tener e-CF y no lo tienen (falló la llamada al conector).
    prisma.venta.findMany({
      where: { tipo: "FACTURADA", ecfEncf: null, ecfError: { not: null } },
      select: selVenta, orderBy: { updatedAt: "desc" }, take: 100,
    }),
    prisma.notaCredito.findMany({
      where: { OR: [{ ecfEstado: { in: atencion } }, { ecfEncf: null, ecfError: { not: null } }] },
      select: selNc, orderBy: { updatedAt: "desc" }, take: 100,
    }),
    prisma.venta.count({ where: { ecfEstado: { in: enCurso } } }),
    prisma.venta.count({
      where: {
        ecfEstado: { in: ["aceptado", "aceptado_condicional"] },
        ecfActualizado: { gte: new Date(Date.now() - 24 * 3600 * 1000) },
      },
    }),
    saludECF().then((s) => ({ ok: true as const, datos: s })).catch((e: unknown) => ({
      ok: false as const, error: e instanceof Error ? e.message : String(e),
    })),
  ]);

  return {
    activo: ecfActivo(),
    salud,
    enCurso: enCursoCount,
    aceptadasUltimas24h: aceptadasHoy,
    ventas: [...ventasAtencion, ...ventasSinEcf].map((v) => ({ ...v, total: Number(v.total) })),
    notasCredito: ncsAtencion.map((n) => ({ ...n, monto: Number(n.monto) })),
  };
}
