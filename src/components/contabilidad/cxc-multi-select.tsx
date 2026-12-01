"use client";

import { Fragment, useState, useTransition, useEffect } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { GrupoColapsable } from "./grupo-colapsable";
import { pagarMultiplesCxC, type PagoMasivoCxCItem } from "@/actions/contabilidad";
import { cn } from "@/lib/utils";
import { FileText, Printer, CheckCircle2 } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { hoyRD } from "@/lib/fechas";
import { emitirComprobantesProforma } from "@/actions/ecf";
import { ComprobanteProformaPicker, type EleccionComprobante } from "@/components/ventas/comprobante-proforma-picker";

// Tipos 

interface Factura {
 id: string; // cxcId
 ventaId?: string | null; // null para SALDO_ANTERIOR
 numero: string;
 monto: number;
 saldo: number;
 fechaVencimiento: Date;
 fechaEmision: Date | null;
 ncf: string | null;
 proforma: boolean; // factura "Sin comprobante": se le puede emitir el e-CF al cobrar
 tipoSugerido: "B01" | "B02";
 estado: string;
 diasVencida: number;
 diasRestantes: number;
}

interface Grupo {
 cliente: { id: string; nombre: string; rnc: string | null };
 totalSaldo: number;
 totalVencido: number;
 facturas: Factura[];
}

interface Props {
 grupos: Grupo[];
}

// Helpers visuales 

const fmt = (n: number) => `RD$ ${n.toLocaleString("es-DO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function agingLabel(dias: number) {
 if (dias <= 0) return "Al día";
 return "Vencida";
}
function agingColor(dias: number) {
 if (dias <= 0) return "text-green-700 dark:text-green-400";
 if (dias <= 30) return "text-yellow-600 dark:text-yellow-400";
 if (dias <= 60) return "text-orange-600 dark:text-orange-400";
 return "text-destructive";
}

// Modal Planilla de pago 

interface ModalProps {
 facturas: Factura[];
 grupos: Grupo[];
 onClose: () => void;
 onOk: () => void;
}

const METODOS = [
 { value: "EFECTIVO", label: "Efectivo" },
 { value: "TRANSFERENCIA", label: "Transferencia" },
 { value: "CHEQUE", label: "Cheque" },
 { value: "TARJETA", label: "Tarjeta" },
];

interface PagoExitoso {
 cliente: string;
 rnc: string | null;
 monto: number;
 metodo: string;
 fecha: string;
 ref: string;
 facturas: { numero: string; monto: number }[];
 notas: string;
 comprobantes: { numero: string; encf?: string; error?: string }[];
}

function ModalPlanillaPago({ facturas, grupos, onClose, onOk }: ModalProps) {
  const [isPending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [metodo, setMetodo] = useState("EFECTIVO");
  const [referencia, setRef] = useState("");
  const [notas, setNotas] = useState("");
  const [fecha, setFecha] = useState(() => hoyRD());
  const [pagoExitoso, setPagoExitoso] = useState<PagoExitoso | null>(null);
  // Facturas sin comprobante: emitir el e-CF al cobrar (se marca factura por factura)
  const [comprobantes, setComprobantes] = useState<Record<string, EleccionComprobante>>(
    () => Object.fromEntries(facturas.filter(f => f.proforma).map(f => [f.id, { emitir: false, tipo: f.tipoSugerido }]))
  );

  // Monto editable por factura (inicializa con el saldo completo)
  const [montos, setMontos] = useState<Record<string, string>>(
    () => Object.fromEntries(facturas.map(f => [f.id, f.saldo.toFixed(2)]))
  );

  const montoNum = (id: string) => parseFloat((montos[id] ?? "0").replace(",", ".")) || 0;
  const total = facturas.reduce((s, f) => s + montoNum(f.id), 0);

  // Buscar cliente por cxcId (funciona también con SALDO_ANTERIOR donde ventaId es null)
  const getCliente = (cxcId: string) => {
    for (const g of grupos) {
      if (g.facturas.some(f => f.id === cxcId)) return g.cliente.nombre;
    }
    return "—";
  };
  const getGrupo = (cxcId: string) =>
    grupos.find(g => g.facturas.some(f => f.id === cxcId));

  const handleSubmit = () => {
    if (!metodo) { setError("Selecciona la forma de pago"); return; }
    for (const f of facturas) {
      const m = montoNum(f.id);
      if (m <= 0) { setError(`Ingresa un monto válido para ${f.numero}`); return; }
      if (m > f.saldo + 0.01) { setError(`El monto de ${f.numero} supera el saldo (${fmt(f.saldo)})`); return; }
    }
    setError(null);

    const pagos: PagoMasivoCxCItem[] = facturas.map(f => ({
      cxcId: f.id,
      ventaId: f.ventaId,
      monto: montoNum(f.id),
    }));

    const primerCxcId = facturas[0]?.id ?? "";
    const primerCliente = getCliente(primerCxcId);
    const primerGrupo = getGrupo(primerCxcId);
    const clienteRnc = primerGrupo?.cliente.rnc ?? null;

    start(async () => {
      const res = await pagarMultiplesCxC(pagos, metodo, fecha, referencia || undefined, notas || undefined);
      if ("error" in res && res.error) { setError(res.error); return; }

      // Emitir los comprobantes marcados (el cobro ya quedó registrado)
      const aEmitir = facturas.filter(f => f.proforma && f.ventaId && comprobantes[f.id]?.emitir);
      let comprobantesRes: PagoExitoso["comprobantes"] = [];
      if (aEmitir.length) {
        const r = await emitirComprobantesProforma(aEmitir.map(f => ({ ventaId: f.ventaId!, tipoNcf: comprobantes[f.id].tipo })));
        const numeroDe = (ventaId: string) => aEmitir.find(f => f.ventaId === ventaId)?.numero ?? ventaId;
        comprobantesRes = "error" in r
          ? aEmitir.map(f => ({ numero: f.numero, error: r.error }))
          : r.resultados.map(x => ({ numero: numeroDe(x.ventaId), encf: x.encf, error: x.error }));
      }
      setPagoExitoso({
        cliente: primerCliente,
        rnc: clienteRnc,
        monto: total,
        metodo,
        fecha,
        ref: referencia,
        facturas: facturas.map(f => ({ numero: f.numero, monto: montoNum(f.id) })),
        notas,
        comprobantes: comprobantesRes,
      });
    });
  };

 // ── PANTALLA DE ÉXITO ────────────────────────────────────────────────────
 if (pagoExitoso) {
  const params = new URLSearchParams({
   cliente: pagoExitoso.cliente,
   ...(pagoExitoso.rnc ? { rnc: pagoExitoso.rnc } : {}),
   monto: pagoExitoso.monto.toFixed(2),
   metodo: pagoExitoso.metodo,
   fecha: pagoExitoso.fecha,
   ...(pagoExitoso.ref ? { ref: pagoExitoso.ref } : {}),
   facturas: pagoExitoso.facturas.map(f => `${f.numero}:${f.monto.toFixed(2)}`).join(","),
   ...(pagoExitoso.notas ? { notas: pagoExitoso.notas } : {}),
  });
  return (
   <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
    <div className="bg-background rounded-2xl border shadow-2xl w-full max-w-sm p-6 flex flex-col items-center gap-4 text-center">
     <CheckCircle2 size={48} className="text-green-500" />
     <div>
      <p className="text-sm text-muted-foreground">Cobro registrado exitosamente</p>
      <p className="text-xl font-bold mt-1" style={{ color: "var(--accent-hex)" }}>
       {`RD$ ${pagoExitoso.monto.toLocaleString("es-DO", { minimumFractionDigits: 2 })}`}
      </p>
      <p className="text-xs text-muted-foreground mt-1">
       {pagoExitoso.facturas.length} factura{pagoExitoso.facturas.length !== 1 ? "s" : ""} · {pagoExitoso.cliente}
      </p>
     </div>
     {pagoExitoso.comprobantes.length > 0 && (
      <div className="w-full text-left space-y-1 rounded-lg border px-3 py-2">
       <p className="text-xs font-semibold text-muted-foreground">Comprobantes emitidos</p>
       {pagoExitoso.comprobantes.map(c => (
        <p key={c.numero} className="text-xs">
         <span className="font-mono">{c.numero}</span>{" → "}
         {c.encf
          ? <span className="font-mono font-bold">{c.encf}</span>
          : <span className="text-destructive">no se emitió: {c.error}. Puedes emitirlo desde la factura.</span>}
        </p>
       ))}
      </div>
     )}
     <div className="flex flex-col gap-2 w-full">
      <a
       href={`/comprobante-cxc?${params.toString()}`}
       target="_blank"
       rel="noopener noreferrer"
       className="flex items-center justify-center gap-2 w-full h-10 rounded-xl text-white font-semibold text-sm transition-colors"
       style={{ backgroundColor: "var(--accent-hex, #f5821f)" }}
      >
       <Printer size={16} />
       Imprimir comprobante
      </a>
      <button
       onClick={() => { onOk(); onClose(); }}
       className="w-full h-10 rounded-xl border text-sm font-medium hover:bg-accent transition-colors"
      >
       Cerrar
      </button>
     </div>
    </div>
   </div>
  );
 }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-background border rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b">
          <h2 className="font-bold text-base">Planilla de pago CxC</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground text-xl leading-none">×</button>
        </div>

        <div className="px-5 py-4 space-y-4">

          {/* Tabla de facturas con monto editable */}
          <div className="border rounded-lg overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="bg-muted text-muted-foreground text-xs uppercase tracking-wide">
                  <th className="px-3 py-2 text-left">Factura</th>
                  <th className="px-3 py-2 text-left">Cliente</th>
                  <th className="px-3 py-2 text-right">Saldo</th>
                  <th className="px-3 py-2 text-right">A cobrar</th>
                </tr>
              </thead>
              <tbody>
                {facturas.map((f, i) => {
                  const m = montoNum(f.id);
                  const esAbono = m > 0 && m < f.saldo - 0.01;
                  return (
                    <Fragment key={f.id}>
                    <tr className={i % 2 === 0 ? "bg-background" : "bg-muted/20"}>
                      <td className="px-3 py-2 font-mono text-xs font-medium whitespace-nowrap" style={{ color: "var(--accent-hex)" }}>
                        {f.numero}
                      </td>
                      <td className="px-3 py-2 text-xs text-muted-foreground whitespace-nowrap">
                        {getCliente(f.id)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-xs text-muted-foreground whitespace-nowrap">
                        {fmt(f.saldo)}
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          {esAbono && (
                            <span className="text-[10px] text-amber-600 dark:text-amber-400 font-medium hidden sm:block">
                              abono
                            </span>
                          )}
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              inputMode="decimal"
                              value={montos[f.id] ?? ""}
                              onChange={e => setMontos(prev => ({ ...prev, [f.id]: e.target.value }))}
                              className="w-28 h-7 rounded border bg-background px-2 text-right font-mono text-xs focus:outline-none focus:ring-1 focus:ring-primary tabular-nums"
                            />
                            <button
                              type="button"
                              onClick={() => setMontos(prev => ({ ...prev, [f.id]: f.saldo.toFixed(2) }))}
                              className="h-7 px-2 rounded text-[10px] font-bold border transition-all hover:brightness-110 whitespace-nowrap"
                              style={{
                                background: "color-mix(in oklch, var(--accent-hex) 15%, transparent)",
                                color: "var(--accent-hex)",
                                borderColor: "color-mix(in oklch, var(--accent-hex) 30%, transparent)",
                              }}
                            >
                              Exacto
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                    {f.proforma && f.ventaId && comprobantes[f.id] && (
                      <tr className={i % 2 === 0 ? "bg-background" : "bg-muted/20"}>
                        <td colSpan={4} className="px-3 pb-2 pt-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[11px] font-semibold" style={{ color: "#d97706" }}>Sin comprobante</span>
                            <ComprobanteProformaPicker
                              compacto
                              value={comprobantes[f.id]}
                              onChange={v => setComprobantes(prev => ({ ...prev, [f.id]: v }))}
                            />
                          </div>
                        </td>
                      </tr>
                    )}
                    </Fragment>
                  );
                })}
                <tr className="bg-muted/40 border-t font-bold">
                  <td className="px-3 py-2.5" colSpan={4}>
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-xs">Total a cobrar</span>
                      <span className="tabular-nums text-base" style={{ color: "var(--accent-hex)" }}>{fmt(total)}</span>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Forma de pago */}
          <div>
            <label className="text-xs font-medium text-muted-foreground block mb-1.5">Forma de pago</label>
            <div className="grid grid-cols-2 gap-2">
              {METODOS.map(m => (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => setMetodo(m.value)}
                  className={cn(
                    "flex items-center gap-2 px-3 py-2 rounded-lg border text-sm font-medium transition-colors",
                    metodo === m.value
                      ? "border-orange-400 text-orange-500 font-semibold"
                      : "border-border hover:bg-accent text-muted-foreground hover:text-foreground"
                  )}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* Fecha */}
          <div>
            <label className="text-xs font-medium text-muted-foreground block mb-1">Fecha de pago</label>
            <input
              type="date"
              value={fecha}
              onChange={e => setFecha(e.target.value)}
              className="w-full border rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>

          {/* Referencia */}
          <div>
            <label className="text-xs font-medium text-muted-foreground block mb-1">
              Referencia <span className="text-muted-foreground/60">(No. cheque, transferencia…)</span>
            </label>
            <input
              type="text"
              value={referencia}
              onChange={e => setRef(e.target.value)}
              placeholder="Ej: CHQ-001234 o TRF-567890"
              className="w-full border rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>

          {/* Notas */}
          <div>
            <label className="text-xs font-medium text-muted-foreground block mb-1">Notas</label>
            <textarea
              value={notas}
              onChange={e => setNotas(e.target.value)}
              rows={2}
              placeholder="Observaciones adicionales…"
              className="w-full border rounded-lg px-3 py-2 text-sm resize-none bg-background focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>

          {error && (
            <p className="text-xs text-destructive bg-destructive/10 rounded px-3 py-2">{error}</p>
          )}

          <div className="flex gap-2 justify-end pt-1">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-lg border text-sm font-medium hover:bg-accent transition-colors"
            >
              Cancelar
            </button>
            <button
              onClick={handleSubmit}
              disabled={isPending || total <= 0}
              className={cn(
                "px-4 py-2 rounded-lg bg-orange-500 text-white text-sm font-medium",
                "hover:bg-orange-600 transition-colors",
                (isPending || total <= 0) && "opacity-50 cursor-not-allowed"
              )}
            >
              {isPending ? "Registrando…" : `Registrar ${fmt(total)}`}
            </button>
          </div>

        </div>
      </div>
    </div>
  );
}

// Componente principal 

export function CxCMultiSelect({ grupos }: Props) {
 const router = useRouter();
 const [seleccionadas, setSeleccionadas] = useState<Set<string>>(new Set());
 const [showModal, setShowModal] = useState(false);
 const [pillSlot, setPillSlot] = useState<Element | null>(null);

 useEffect(() => {
  setPillSlot(document.getElementById("cxc-selection-bar"));
 }, []);

 const toggle = (id: string) => setSeleccionadas(prev => {
 const next = new Set(prev);
 next.has(id) ? next.delete(id) : next.add(id);
 return next;
 });

 const toggleGrupo = (facturas: Factura[]) => {
 const pendientes = facturas.filter(f => f.estado !== "PAGADO");
 const ids = pendientes.map(f => f.id);
 const todasSeleccionadas = ids.every(id => seleccionadas.has(id));
 setSeleccionadas(prev => {
 const next = new Set(prev);
 if (todasSeleccionadas) { ids.forEach(id => next.delete(id)); }
 else { ids.forEach(id => next.add(id)); }
 return next;
 });
 };

 const facturasSeleccionadas = grupos
 .flatMap(g => g.facturas)
 .filter(f => seleccionadas.has(f.id));

 const handlePagoOk = () => {
 setShowModal(false);
 setSeleccionadas(new Set());
 router.refresh();
 };

 return (
 <>
 {seleccionadas.size > 0 && pillSlot && createPortal(
 <div className="flex items-center gap-3 bg-background border shadow-md rounded-xl px-4 py-2">
 <span className="text-xs font-medium text-muted-foreground shrink-0">
 {seleccionadas.size} factura{seleccionadas.size !== 1 ? "s" : ""}
 </span>
 <span className="text-xs font-bold tabular-nums shrink-0" style={{ color: "var(--accent-hex)" }}>
 {fmt(facturasSeleccionadas.reduce((s, f) => s + f.saldo, 0))}
 </span>
 <button onClick={() => setShowModal(true)}
 className="ml-auto px-3 py-1 rounded-full border text-xs font-semibold transition-colors shrink-0"
 style={{ borderColor: "#f97316", color: "#f97316" }}>
 Pago Facturas
 </button>
 <button onClick={() => setSeleccionadas(new Set())}
 className="text-muted-foreground hover:text-foreground text-base leading-none shrink-0">×</button>
 </div>,
 pillSlot
 )}
 <div className="space-y-3"> {grupos.map((g) => {
 const pendientes = g.facturas.filter(f => f.estado !== "PAGADO");
 const idsPendientes = pendientes.map(f => f.id);
 const todasSel = idsPendientes.length > 0 && idsPendientes.every(id => seleccionadas.has(id));
 const algunaSel = idsPendientes.some(id => seleccionadas.has(id));

 return (
 <GrupoColapsable
 key={g.cliente.id}
 nombre={g.cliente.nombre}
 rnc={g.cliente.rnc}
 count={g.facturas.length}
 totalSaldo={g.totalSaldo}
 totalVencido={g.totalVencido}
 etiqueta="factura" defaultOpen={false}
 accion={
 <div className="flex items-center gap-2" onClick={e => e.stopPropagation()}> {pendientes.length > 0 && (
 <label className="flex items-center gap-1.5 cursor-pointer text-xs text-muted-foreground hover:text-foreground"> <input
 type="checkbox" checked={todasSel}
 ref={el => { if (el) el.indeterminate = algunaSel && !todasSel; }}
 onChange={() => toggleGrupo(g.facturas)}
 className="w-3.5 h-3.5 cursor-pointer" /> <span className="hidden sm:inline">Seleccionar</span> </label> )}
 <Link
 href={`/contabilidad/cxc/estado/${g.cliente.id}`}
 className={cn(
 buttonVariants({ variant: "ghost", size: "sm" }),
 "h-7 gap-1 text-xs text-muted-foreground hover:text-foreground px-2" )}
 title="Ver estado de cuenta" > <FileText className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Estado</span> </Link> </div> }
 > <div className="overflow-x-auto">
 {g.facturas.map((f) => (
 <div key={f.id} className={cn(
 "px-3 py-2 flex items-center gap-2 border-b last:border-0 min-w-[760px]",
 seleccionadas.has(f.id) && "bg-orange-500/5"
 )}>
 {/* Checkbox — 20px */}
 <div className="w-5 shrink-0 flex items-center">
 {f.estado !== "PAGADO"
 ? <input type="checkbox" checked={seleccionadas.has(f.id)} onChange={() => toggle(f.id)} className="w-4 h-4 cursor-pointer" />
 : null}
 </div>
 {/* Número factura — 150px (FAC/2026/XXXX cabe completo) */}
 <div className="w-[150px] shrink-0">
 {f.ventaId ? (
   <Link href={`/ventas/${f.ventaId}?from=cxc`}
   className="font-mono text-xs font-semibold hover:underline block"
   style={{ color: "var(--accent-hex)" }}>
   {f.numero}
   </Link>
 ) : (
   <span className="font-mono text-xs font-semibold block" style={{ color: "var(--accent-hex)" }}>
   {f.numero}
   </span>
 )}
 </div>
 {/* Fecha — 62px */}
 <div className="w-[62px] shrink-0">
 <span className="text-xs text-muted-foreground">
 {f.fechaEmision ? new Date(f.fechaEmision).toLocaleDateString("es-DO", { day: "2-digit", month: "2-digit", year: "2-digit" }) : "—"}
 </span>
 </div>
 {/* NCF — 116px */}
 <div className="w-[116px] shrink-0">
 {f.proforma ? (
 <span className="text-[11px] font-semibold" style={{ color: "#d97706" }}>Sin comprobante</span>
 ) : (
 <span className="font-mono text-xs text-muted-foreground block truncate">
 {f.ncf ?? "—"}
 </span>
 )}
 </div>
 {/* Referencia — 84px (CxC no aplica) */}
 <div className="w-[84px] shrink-0">
 <span className="text-xs text-muted-foreground">—</span>
 </div>
 {/* Spacer */}
 <div className="flex-1" />
 {/* Días a vencer — 76px, derecha */}
 <div className="w-[76px] shrink-0 text-right">
 <span className={cn(
 "text-xs",
 f.diasRestantes < 0 ? "text-destructive font-semibold" : "text-muted-foreground"
 )}>
 {f.diasRestantes === 0 ? "hoy"
 : `${Math.abs(f.diasRestantes)} Días`}
 </span>
 </div>
 {/* Estado badge — 92px, derecha */}
 <div className="w-[92px] shrink-0 flex justify-end">
 <Badge
  variant="outline"
  className={cn(
   "text-xs",
   f.diasVencida > 0
    ? "border-red-500 text-red-500 dark:border-red-400 dark:text-red-400"
    : ""
  )}
 >{agingLabel(f.diasVencida)}</Badge>
 </div>
 {/* Saldo — 120px, derecha */}
 <div className="w-[120px] shrink-0 text-right">
 <p className={cn("font-mono text-sm font-semibold whitespace-nowrap", agingColor(f.diasVencida))}>{fmt(f.saldo)}</p>
 </div>
 </div>
 ))}
 </div>
 </GrupoColapsable> );
 })}
 </div>

 {/* Modal planilla */}
 {showModal && (
 <ModalPlanillaPago
 facturas={facturasSeleccionadas}
 grupos={grupos}
 onClose={() => setShowModal(false)}
 onOk={handlePagoOk}
 /> )}
 </> );
}
