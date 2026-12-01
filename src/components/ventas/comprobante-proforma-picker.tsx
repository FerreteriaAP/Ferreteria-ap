"use client";

import type { TipoComprobanteProforma } from "@/lib/proforma";

export interface EleccionComprobante {
  emitir: boolean;
  tipo: TipoComprobanteProforma;
}

/**
 * Casilla "Emitir comprobante" + selector E32/E31 para una factura hecha
 * "Sin comprobante" (pro-forma). Se usa al cobrar en CxC y en caja.
 */
export function ComprobanteProformaPicker({
  value, onChange, compacto = false,
}: {
  value: EleccionComprobante;
  onChange: (v: EleccionComprobante) => void;
  compacto?: boolean;
}) {
  return (
    <div className={compacto ? "flex items-center gap-2 text-xs" : "flex flex-wrap items-center gap-2 text-sm"}>
      <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
        <input
          type="checkbox"
          checked={value.emitir}
          onChange={(e) => onChange({ ...value, emitir: e.target.checked })}
          className="h-4 w-4 accent-[var(--accent-hex)]"
        />
        <span className="font-medium">Emitir comprobante</span>
      </label>
      <select
        value={value.tipo}
        disabled={!value.emitir}
        onChange={(e) => onChange({ ...value, tipo: e.target.value as TipoComprobanteProforma })}
        aria-label="Tipo de comprobante"
        className={`${compacto ? "h-7 text-xs" : "h-8 text-sm"} rounded-md border bg-background pl-2 pr-7 disabled:opacity-40`}
      >
        <option value="B02">E32 — Consumo</option>
        <option value="B01">E31 — Crédito Fiscal</option>
      </select>
    </div>
  );
}
