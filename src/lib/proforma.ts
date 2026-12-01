/**
 * Factura "Sin comprobante" = pro-forma: entra a CxC pero no se reporta a la DGII.
 * Cuando el cliente paga (o avisa que va a pagar) se le emite el e-CF.
 * Se puede usar en el servidor y en el navegador.
 */

export type TipoComprobanteProforma = "B01" | "B02"; // E31 / E32

/** true si la factura se hizo sin comprobante y todavía se le puede emitir uno. */
export function esProforma(v: { tipo: string; tipoNcf: string | null; ncf: string | null; ecfEncf: string | null }) {
  return v.tipo === "FACTURADA" && !v.tipoNcf && !v.ncf && !v.ecfEncf;
}

/** E31 si el cliente tiene RNC/cédula; si no, E32. */
export function tipoSugerido(rnc?: string | null): TipoComprobanteProforma {
  const d = (rnc ?? "").replace(/\D/g, "");
  return d.length === 9 || d.length === 11 ? "B01" : "B02";
}
