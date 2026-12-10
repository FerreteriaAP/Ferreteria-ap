import { notFound } from "next/navigation";
import { getVenta } from "@/actions/ventas";
import { PrintButtons } from "@/components/nominas/print-buttons";
import { getBancosEmpresa } from "@/lib/empresa";
import { fechaEcf } from "@/components/print/ecf-representacion";
import { FacturaCarta, FACTURA_CARTA_CSS } from "@/components/print/factura-carta";
import { fechaTitulo, tituloImpresion } from "@/lib/titulo-impresion";
import { asegurarCodigoFactura } from "@/lib/codigo-factura";

interface PageProps { params: Promise<{ id: string }> }

export async function generateMetadata({ params }: PageProps) {
  const { id } = await params;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const v = (await getVenta(id)) as any;
  if (!v) return {};
  const f = fechaEcf(v);
  return { title: tituloImpresion(v.numero, v.cliente?.nombre, f ? f.ymd.split("-").reverse().join("-") : fechaTitulo(v.fechaEmision)) };
}

export default async function ImprimirFacturaPage({ params }: PageProps) {
  const { id } = await params;
  const [v, bancos] = await Promise.all([
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    getVenta(id) as Promise<any>,
    getBancosEmpresa(),
  ]);
  if (!v || v.tipo !== "FACTURADA") notFound();
  // Facturas viejas hechas desde Ventas no tienen código: se le asigna al imprimir.
  const codigoFactura = v.codigoSeguridad ?? await asegurarCodigoFactura(v.id);

  return (
    <>
      <PrintButtons />
      <p className="no-print" style={{ textAlign: "center", fontSize: 13, color: "#666", padding: "20px 0 8px" }}>
        Presiona <strong>Ctrl+P</strong> (Windows) o <strong>⌘+P</strong> (Mac) para imprimir
      </p>
      <div className="wrap">
        <FacturaCarta v={v} bancos={bancos} codigoFactura={codigoFactura} />
      </div>
      <style>{FACTURA_CARTA_CSS}</style>
    </>
  );
}
