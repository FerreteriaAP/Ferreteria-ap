/**
 * Factura "Sin comprobante" = pro-forma: entra a CxC pero no se reporta a la DGII.
 * Cuando el cliente paga (o avisa que va a pagar) se le emite el e-CF.
 * Se puede usar en el servidor y en el navegador.
 */

export type TipoComprobanteProforma = "B01" | "B02"; // E31 / E32

/**
 * true si la factura no tiene comprobante (ni NCF ni e-CF) y todavía se le puede emitir uno.
 * No importa el tipoNcf guardado: muchas facturas viejas tienen B02/B01 guardado pero nunca
 * llevaron número, y al emitir siempre se elige el tipo.
 */
export function esProforma(v: { tipo: string; ncf: string | null; ecfEncf: string | null }) {
  return v.tipo === "FACTURADA" && !(v.ncf ?? "").trim() && !v.ecfEncf;
}

/** E31 si el cliente está como Crédito Fiscal o tiene RNC/cédula; si no, E32. */
export function tipoSugerido(cliente: { rnc?: string | null; tipoComprobante?: string | null }): TipoComprobanteProforma {
  if (cliente.tipoComprobante === "B01") return "B01";
  const d = (cliente.rnc ?? "").replace(/\D/g, "");
  return d.length === 9 || d.length === 11 ? "B01" : "B02";
}
