"use client";

import { useEffect, useState } from "react";

const EVENTO = "aviso-comprobante";

/** Muestra un aviso en la página aunque el componente que lo lanzó ya no exista (p. ej. una fila que se pagó). */
export function avisarComprobante(texto: string) {
  window.dispatchEvent(new CustomEvent(EVENTO, { detail: texto }));
}

export function AvisoComprobante() {
  const [avisos, setAvisos] = useState<string[]>([]);
  useEffect(() => {
    const h = (e: Event) => setAvisos((prev) => [...prev, (e as CustomEvent<string>).detail]);
    window.addEventListener(EVENTO, h);
    return () => window.removeEventListener(EVENTO, h);
  }, []);
  if (!avisos.length) return null;
  return (
    <div className="rounded-xl border px-4 py-3 flex items-start gap-3 text-sm"
      style={{ backgroundColor: "color-mix(in oklch, #16a34a 8%, var(--card))", borderColor: "color-mix(in oklch, #16a34a 35%, var(--border))" }}>
      <div className="flex-1 space-y-0.5">
        {avisos.map((a, i) => <p key={i}>{a}</p>)}
      </div>
      <button onClick={() => setAvisos([])} className="text-muted-foreground hover:text-foreground text-lg leading-none" aria-label="Cerrar aviso">×</button>
    </div>
  );
}
