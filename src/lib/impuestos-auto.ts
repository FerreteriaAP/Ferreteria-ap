/**
 * Registro automático mensual de impuestos (lo llama src/instrumentation.ts).
 *
 * - TSS e Infotep: desde INICIO_IMPUESTOS_AUTOMATICOS hasta el mes actual (el mes
 *   actual solo a partir del día 5), se crean PAGADOS con fecha de pago día 5.
 * - ISR y Anticipo: se crea el registro del mes actual PENDIENTE con su monto, para
 *   que solo haya que marcarlo pagado.
 * Nunca modifica registros que ya existen (si se editaron a mano, se respetan).
 */
import { prisma } from "@/lib/prisma";
import { fechaInputRD, fechaRD } from "@/lib/fechas";
import {
  DIA_PAGO_AUTOMATICO, IMPUESTOS_AUTOMATICOS, INICIO_IMPUESTOS_AUTOMATICOS,
  MONTO_DEFAULT_IMPUESTO, TIPOS_IMPUESTO, type TipoImpuesto,
} from "@/lib/impuestos-config";

async function montoPara(tipo: TipoImpuesto, anio: number, mes: number): Promise<number> {
  // El monto del último registro anterior de ese tipo; si no hay, el de configuración.
  const previo = await prisma.pagoImpuesto.findFirst({
    where: { tipo, OR: [{ anio: { lt: anio } }, { anio, mes: { lt: mes } }] },
    orderBy: [{ anio: "desc" }, { mes: "desc" }],
    select: { monto: true },
  });
  const m = previo ? Number(previo.monto) : 0;
  return m > 0 ? m : MONTO_DEFAULT_IMPUESTO[tipo];
}

export async function asegurarImpuestosMensuales(ahora: Date = new Date()) {
  const [anioHoy, mesHoy, diaHoy] = fechaRD(ahora).split("-").map(Number);
  const creados: string[] = [];

  // TSS e Infotep automáticos (pagados) desde el inicio configurado
  let { anio, mes } = INICIO_IMPUESTOS_AUTOMATICOS;
  while (anio < anioHoy || (anio === anioHoy && mes <= mesHoy)) {
    const esMesActual = anio === anioHoy && mes === mesHoy;
    if (!esMesActual || diaHoy >= DIA_PAGO_AUTOMATICO) {
      for (const tipo of IMPUESTOS_AUTOMATICOS) {
        const existe = await prisma.pagoImpuesto.findUnique({ where: { tipo_mes_anio: { tipo, mes, anio } } });
        if (!existe) {
          const dia = String(DIA_PAGO_AUTOMATICO).padStart(2, "0");
          await prisma.pagoImpuesto.create({
            data: {
              tipo, mes, anio,
              monto: await montoPara(tipo, anio, mes),
              pagado: true,
              fechaPago: fechaInputRD(`${anio}-${String(mes).padStart(2, "0")}-${dia}`),
            },
          });
          creados.push(`${tipo} ${anio}-${mes}`);
        }
      }
    }
    mes++;
    if (mes > 12) { mes = 1; anio++; }
  }

  // ISR y Anticipo del mes actual: pendientes, con su monto
  for (const tipo of TIPOS_IMPUESTO.filter((t) => !IMPUESTOS_AUTOMATICOS.includes(t))) {
    const existe = await prisma.pagoImpuesto.findUnique({ where: { tipo_mes_anio: { tipo, mes: mesHoy, anio: anioHoy } } });
    if (!existe) {
      await prisma.pagoImpuesto.create({
        data: { tipo, mes: mesHoy, anio: anioHoy, monto: await montoPara(tipo, anioHoy, mesHoy), pagado: false },
      });
      creados.push(`${tipo} ${anioHoy}-${mesHoy} (pendiente)`);
    }
  }
  return creados;
}

/** Impuestos PAGADOS por mes (1..12) de un año, para sumarlos a los gastos. */
export async function impuestosPagadosPorMes(anio: number): Promise<Map<number, number>> {
  const filas = await prisma.pagoImpuesto.findMany({ where: { anio, pagado: true }, select: { mes: true, monto: true } });
  const mapa = new Map<number, number>();
  for (const f of filas) mapa.set(f.mes, (mapa.get(f.mes) ?? 0) + Number(f.monto));
  return mapa;
}
