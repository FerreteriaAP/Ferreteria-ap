import { notFound } from "next/navigation";
import { getEstadoCuenta } from "@/actions/contabilidad";
import { getVenta } from "@/actions/ventas";
import { PrintCloseButtons } from "@/components/contabilidad/print-close-buttons";
import { FacturaCarta, FACTURA_CARTA_CSS } from "@/components/print/factura-carta";
import { getBancosEmpresa } from "@/lib/empresa";
import { asegurarCodigoFactura } from "@/lib/codigo-factura";
import { prisma } from "@/lib/prisma";
import { hoyRD } from "@/lib/fechas";
import { tituloImpresion } from "@/lib/titulo-impresion";

/**
 * Todas las facturas del estado de cuenta de un cliente, una tras otra, en un solo PDF
 * (la más vieja primero). Para enviarle al cliente sus facturas junto con el estado.
 * Muestra las mismas facturas que el estado: pendientes, o también pagadas con ?todas=1.
 */

interface Props {
  params: Promise<{ clienteId: string }>;
  searchParams: Promise<{ todas?: string }>;
}

export async function generateMetadata({ params }: { params: Promise<{ clienteId: string }> }) {
  const { clienteId } = await params;
  const c = await prisma.contacto.findUnique({ where: { id: clienteId }, select: { nombre: true } });
  const [a, m, d] = hoyRD().split("-");
  return { title: tituloImpresion("Facturas", c?.nombre ?? "Cliente", `${d}-${m}-${a}`) };
}

export default async function ImprimirFacturasEstadoPage({ params, searchParams }: Props) {
  const { clienteId } = await params;
  const sp = await searchParams;

  const [data, bancos] = await Promise.all([
    getEstadoCuenta(clienteId, sp.todas === "1"),
    getBancosEmpresa(),
  ]);
  if (!data) notFound();

  // Más vieja primero. Las CxC sin venta (saldos manuales) no tienen factura que imprimir.
  const ids = [...new Set(
    [...data.facturas]
      .filter((f) => f.ventaId)
      .sort((a, b) => new Date(a.fechaFactura).getTime() - new Date(b.fechaFactura).getTime())
      .map((f) => f.ventaId as string),
  )];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ventas = ((await Promise.all(ids.map((id) => getVenta(id)))) as any[])
    .filter((v) => v && v.tipo === "FACTURADA");

  // Facturas viejas sin código: se les asigna al imprimir (igual que la factura individual).
  const codigos: (string | null)[] = [];
  for (const v of ventas) codigos.push(v.codigoSeguridad ?? await asegurarCodigoFactura(v.id));

  return (
    <>
      <PrintCloseButtons />
      <p className="no-print" style={{ textAlign: "center", fontSize: 13, color: "#666", padding: "20px 0 8px" }}>
        {ventas.length} factura{ventas.length !== 1 ? "s" : ""} de <strong>{data.cliente.nombre}</strong>, de la más vieja a la más nueva.
        Presiona <strong>Ctrl+P</strong> (Windows) o <strong>⌘+P</strong> (Mac) y elige &quot;Guardar como PDF&quot;.
      </p>
      <div className="wrap">
        {ventas.length === 0 ? (
          <div className="doc" style={{ textAlign: "center", color: "#888" }}>
            Este estado de cuenta no tiene facturas para imprimir.
          </div>
        ) : (
          ventas.map((v, i) => (
            <FacturaCarta
              key={v.id}
              v={v}
              bancos={bancos}
              codigoFactura={codigos[i]}
              saltoFinal={i < ventas.length - 1}
            />
          ))
        )}
      </div>
      <style>{FACTURA_CARTA_CSS}</style>
    </>
  );
}
