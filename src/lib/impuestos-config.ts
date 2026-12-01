// Constantes compartidas del módulo de impuestos.
// Este archivo NO es "use server" — puede importarse desde cualquier lado.

export const TIPOS_IMPUESTO = ["ISR", "ANTICIPO_ISR", "INFOTEP", "TSS"] as const;
export type TipoImpuesto = typeof TIPOS_IMPUESTO[number];

export const LABELS_IMPUESTO: Record<TipoImpuesto, { label: string; icon: string; hint: string }> = {
 ISR: { label: "ISR Mensual", icon: "", hint: "Impuesto sobre la renta — declaración mensual" },
 ANTICIPO_ISR: { label: "Anticipo ISR", icon: "", hint: "Anticipo mensual DGII (forma IT-1 o IT-2)" },
 INFOTEP: { label: "Infotep", icon: "", hint: "1% sobre la nómina bruta del mes" },
 TSS: { label: "TSS", icon: "", hint: "AFP + SFS — cuota empleador del mes" },
};

/**
 * TSS e Infotep se pagan fijos cada mes: el sistema los registra solos el día 5
 * como pagados (desde septiembre 2026). ISR y Anticipo se crean pendientes con su
 * monto y cuentan como gasto solo cuando se marcan pagados.
 * El monto de cada mes nuevo copia el del mes anterior; si no hay, usa este.
 */
export const MONTO_DEFAULT_IMPUESTO: Record<TipoImpuesto, number> = {
 TSS: 38675,
 INFOTEP: 1820,
 ANTICIPO_ISR: 16940,
 ISR: 4723,
};
export const IMPUESTOS_AUTOMATICOS: TipoImpuesto[] = ["TSS", "INFOTEP"];
export const DIA_PAGO_AUTOMATICO = 5;
/** Primer período (año, mes) desde el que se registran TSS e Infotep automáticos. */
export const INICIO_IMPUESTOS_AUTOMATICOS = { anio: 2026, mes: 9 };

// Tipo plano serializable al cliente (sin Decimal de Prisma)
export type PagoImpuestoRow = {
 id: string;
 tipo: string;
 mes: number;
 anio: number;
 monto: number;
 pagado: boolean;
 fechaPago: string | null;
 referencia: string | null;
 notas: string | null;
};
