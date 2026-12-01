"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { emitirComprobanteProforma } from "@/actions/ecf";
import type { TipoComprobanteProforma } from "@/lib/proforma";

/**
 * Factura hecha "Sin comprobante" (pro-forma): permite emitirle el e-CF cuando el
 * cliente paga o avisa que va a pagar. Toma el siguiente e-NCF y la fecha de hoy.
 */
export function ProformaCard({ ventaId, tipoInicial, error: errorGuardado }: {
  ventaId: string;
  tipoInicial: TipoComprobanteProforma;
  /** Último error al intentar emitir (p. ej. conector caído). */
  error?: string | null;
}) {
  const router = useRouter();
  const [tipo, setTipo] = useState<TipoComprobanteProforma>(tipoInicial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const emitir = () => {
    const nombre = tipo === "B01" ? "E31 (Crédito Fiscal)" : "E32 (Consumo)";
    if (!confirm(`Se emitirá un comprobante ${nombre} con el siguiente e-NCF y la fecha de hoy, y se reportará a la DGII. ¿Continuar?`)) return;
    setError(null);
    start(async () => {
      const r = await emitirComprobanteProforma(ventaId, tipo);
      if ("error" in r && r.error) setError(r.error);
      router.refresh();
    });
  };

  return (
    <div
      className="rounded-xl border p-4 space-y-2 text-sm"
      style={{ backgroundColor: "color-mix(in oklch, #f59e0b 6%, var(--card))", borderColor: "color-mix(in oklch, #f59e0b 30%, var(--border))" }}
    >
      <p className="text-xs font-bold uppercase tracking-widest" style={{ color: "var(--muted-foreground)" }}>Comprobante fiscal</p>
      <p className="text-xs font-semibold" style={{ color: "#d97706" }}>Sin comprobante: no se ha reportado a la DGII.</p>
      <p className="text-xs" style={{ color: "var(--muted-foreground)" }}>
        Cuando el cliente pague o avise que va a pagar, emite el comprobante aquí o al registrar el cobro.
      </p>
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <select
          value={tipo}
          onChange={(e) => setTipo(e.target.value as TipoComprobanteProforma)}
          aria-label="Tipo de comprobante"
          className="h-8 rounded-md border bg-background pl-2 pr-7 text-xs"
        >
          <option value="B02">E32 — Consumo</option>
          <option value="B01">E31 — Crédito Fiscal</option>
        </select>
        <button
          className="text-xs font-semibold px-3 py-1.5 rounded-lg border disabled:opacity-50"
          disabled={pending}
          onClick={emitir}
        >
          {pending ? "Emitiendo…" : "Emitir comprobante"}
        </button>
      </div>
      {(error ?? errorGuardado) && <p className="text-xs" style={{ color: "#dc2626" }}>{error ?? errorGuardado}</p>}
    </div>
  );
}
